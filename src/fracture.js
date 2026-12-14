import {Box3,BufferAttribute,BufferGeometry,Vector3} from 'three'

// A welded strip can run from bow to stern. Cut its faces together so the
// armour, lights and trim inside each section still tumble as one piece.
const maxSpan=2.8
function divide(faces,limit,pieces){
  const box=new Box3()
  for(const {points} of faces)for(const p of points)box.expandByPoint(p)
  const span=box.getSize(new Vector3())
  const axis=span.y>Math.max(span.x,span.z)?'y':span.x>span.z?'x':'z'
  const center=box.getCenter(new Vector3())
  if(span[axis]<=limit){
    pieces.push({faces,center})
    return
  }
  const left=[],right=[]
  for(const face of faces){
    const {points,index}=face
    if(points.every(p=>p[axis]<=center[axis])){left.push(face);continue}
    if(points.every(p=>p[axis]>=center[axis])){right.push(face);continue}
    const low=[],high=[]
    let a=points.at(-1)
    for(const b of points){
      const da=a[axis]-center[axis],db=b[axis]-center[axis]
      if(da*db<0){
        const edge=a.clone().lerp(b,da/(da-db))
        low.push(edge)
        high.push(edge)
      }
      if(db<=0)low.push(b)
      if(db>=0)high.push(b)
      a=b
    }
    left.push({points:low,index})
    right.push({points:high,index})
  }
  divide(left,limit,pieces)
  divide(right,limit,pieces)
}

export function splitHull(geo,scale){
  const {position,assembly,normal,paint,fixture}=geo.attributes
  const pieces=[]
  for(let i=0;i<position.count;){
    const faces=[],id=assembly.getW(i)
    do{
      const points=[0,1,2].map(j=>new Vector3().fromBufferAttribute(position,i+j))
      faces.push({points,index:i})
      i+=3
    }while(i<position.count&&assembly.getW(i)===id)
    divide(faces,maxSpan/scale,pieces)
  }
  // The hull uses flat normals, paint and fixture IDs per triangle. Only
  // positions and the new rigid pivots need to change at a cut.
  let count=0
  for(const {faces} of pieces)for(const {points} of faces)count+=(points.length-2)*3
  const wreck=new BufferGeometry()
  for(const name of ['position','assembly','normal','paint','fixture']){
    const {array,itemSize}=geo.attributes[name]
    wreck.setAttribute(name,new BufferAttribute(new array.constructor(count*itemSize),itemSize))
  }
  const out=wreck.attributes
  let k=0
  for(const {faces,center} of pieces){
    const seed=(k*.61803398875)%1
    for(const {points,index} of faces)for(let j=2;j<points.length;j++){
      for(const p of [points[0],points[j-1],points[j]]){
        out.position.setXYZ(k,p.x,p.y,p.z)
        out.assembly.setXYZW(k,center.x,center.y,center.z,seed)
        out.normal.copyAt(k,normal,index)
        out.paint.copyAt(k,paint,index)
        out.fixture.copyAt(k,fixture,index)
        k++
      }
    }
  }
  return wreck
}

// Rasterise only load-bearing geometry in local XZ. A flood from the damaged
// plate must travel around a cutout, including on twin-boom frames. Retain
// the highest triangle at each sample for placement of the vents.
const size=64,unit=16/size,mid=size/2
const decks=new WeakMap()
const coordinate=i=>(i-mid+.5)*unit
function deck(geo){
  if(decks.has(geo))return decks.get(geo)
  const {position,fixture}=geo.attributes
  const h=new Float32Array(size*size).fill(-Infinity)
  for(let i=0;i<position.count;i+=3){
    if(fixture.getX(i))continue
    const ax=position.getX(i),az=position.getZ(i)
    const bx=position.getX(i+1),bz=position.getZ(i+1)
    const cx=position.getX(i+2),cz=position.getZ(i+2)
    const area=(bx-ax)*(cz-az)-(cx-ax)*(bz-az)
    if(Math.abs(area)<1e-7)continue
    const x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx)/unit+mid-.5))
    const z0=Math.max(0,Math.ceil(Math.min(az,bz,cz)/unit+mid-.5))
    const x1=Math.min(size-1,Math.max(ax,bx,cx)/unit+mid-.5)
    const z1=Math.min(size-1,Math.max(az,bz,cz)/unit+mid-.5)
    for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
      const dx=coordinate(x)-ax,dz=coordinate(z)-az
      const a=(dx*(cz-az)-dz*(cx-ax))/area,b=(dz*(bx-ax)-dx*(bz-az))/area
      if(a<0||b<0||a+b>1)continue
      const k=x+z*size
      h[k]=Math.max(h[k],position.getY(i)*(1-a-b)+a*position.getY(i+1)+b*position.getY(i+2))
    }
  }
  decks.set(geo,h)
  return h
}
export function fracture(geo,origin,scale){
  const height=deck(geo)
  const wave=new Uint8Array(size*size).fill(255),queue=new Uint16Array(size*size)
  let start=0,nearest=Infinity
  for(let i=0;i<height.length;i++)if(Number.isFinite(height[i])){
    const d=(coordinate(i%size)-origin.x)**2+(coordinate(i>>6)-origin.z)**2
    if(d<nearest){nearest=d;start=i}
  }
  let end=1
  queue[0]=start
  wave[start]=0
  for(let j=0;j<end;j++){
    const k=queue[j]
    for(const d of [1,-1,size,-size]){
      const n=k+d
      if(wave[n]!==255||!Number.isFinite(height[n])||Math.abs(n%size-k%size)>1)continue
      wave[n]=wave[k]+1
      queue[end++]=n
    }
  }
  // Sample successive fronts, preserving large quiet gaps between vents.
  const vents=[]
  for(const f of [.08,.32,.55,.8,.98]){
    const k=queue[Math.floor(end*f)]
    const local=new Vector3(coordinate(k%size),height[k],coordinate(k>>6))
    if(vents.some(v=>v.local.distanceTo(local)<.48))continue
    vents.push({local,delay:.054+wave[k]*unit*scale*.091})
  }
  return {wave,vents,size}
}
