import {applyPaint} from './fleet-paint.js'
import {projectHull} from './patrol-project-yard.js'
import {patrolProjects} from './patrol-profiles.js'
import {arenaDetails,patrolDetails} from './patrol-yard.js'
import * as T from 'three'
import {splitHull} from './fracture.js'
import {bakeSurface,rayState} from './rays.js'
import {shipSpec} from './fleet.js'
import {buildFrame} from './fleet-yard.js'
import {MOUNTS,mountLayout,engineLayout,rcsLayout,rcsAxis} from './systems.js'
import {defaultLoadout} from './equipment.js'
import {addTurret,addFittings,addBarrels,turretProfile,addDrillHead} from './hardware.js'

// Local coordinates in the shipyard: +x starboard, +y dorsal, -z forward.
// All armour, frame, engine, glass and luminous faces share a draw call per ship.
import {vertexShader,fragmentShader,surfaceMap} from './finish.js'
export const illumination={flashPoint:{value:new T.Vector3()},heat:{value:0}}

// Project the hull onto a small height field once. This keeps the soft shadow
// between armour plates without a shadow pass for each moving ship.
function heightField(vertices,n=768) {
  const data=new Uint8Array(n*n)
  const scale=n/16,half=n/2
  for(let i=0;i<vertices.length;i+=9) {
    const az=vertices[i+1],bz=vertices[i+4],cz=vertices[i+7]
    const ax=(vertices[i]+az*.97)*scale+half,ay=(vertices[i+2]+az*.42)*scale+half
    const bx=(vertices[i+3]+bz*.97)*scale+half,by=(vertices[i+5]+bz*.42)*scale+half
    const cx=(vertices[i+6]+cz*.97)*scale+half,cy=(vertices[i+8]+cz*.42)*scale+half
    const det=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy)
    if(Math.abs(det)<.001) continue
    // Walk the long edge and one short edge of the triangle together.
    // Thin diagonal ribs can cover only a few samples inside a large box.
    let x0=ax,y0=ay,x1=bx,y1=by,x2=cx,y2=cy
    if(by<ay){x0=bx;y0=by;x1=ax;y1=ay}
    if(cy<y1){
      x2=x1;y2=y1
      if(cy<y0){x1=x0;y1=y0;x0=cx;y0=cy}
      else {x1=cx;y1=cy}
    }
    const lo=Math.max(0,Math.ceil(y0-.5)),hi=Math.min(n-1,y2-.5)
    if(lo>hi)continue
    const slope=(x2-x0)/(y2-y0)
    const lower=y1===y0?0:(x1-x0)/(y1-y0),upper=y2===y1?0:(x1-x2)/(y1-y2)
    for(let y=lo;y<=hi;y++){
      const h=y+.5
      const left=x0+slope*(h-y0)
      const right=h<y1?x0+lower*(h-y0):x1+upper*(h-y1)
      const start=Math.max(0,Math.floor(Math.min(left,right))),end=Math.min(n-1,Math.max(left,right))
      const du=(cx-bx)*(h-cy),dv=(ax-cx)*(h-cy)
      for(let x=start;x<=end;x++){
        const u=((by-cy)*(x+.5-cx)+du)/det
        const v=((cy-ay)*(x+.5-cx)+dv)/det
        if(u<0||v<0||u+v>1)continue
        const k=x+y*n
        data[k]=Math.min(255,Math.max(data[k],(u*az+v*bz+(1-u-v)*cz+2)*63.75))
      }
    }
  }
  const tex=new T.DataTexture(data,n,n,T.RedFormat)
  tex.magFilter=T.LinearFilter
  tex.needsUpdate=true
  return tex
}

class Yard {
  pos = []
  faces = []
  seams = []
  engines = []
  lamps = []
  pieces = []
  // Contiguous vertex ranges also serve as a source for tumbling debris.
  piece(build){
    const start=this.pos.length/3
    this.weld(build)
    this.pieces.push([start,this.pos.length/3])
  }
  // Brackets, lights and fasteners stay attached to their panel on breakup.
  weld(build){
    const start=this.seams.length
    build()
    this.seams.splice(start,this.seams.length-start,this.pos.length)
  }
  surface(path,m) {
    // Keep metric distances to the physical sides of a plate so the shader
    // can scuff its edges without outlining the triangles in the middle.
    const [a,b,c,d]=path
    const span=(v,w)=>Math.hypot(v[0]-w[0],v[1]-w[1],v[2]-w[2])
    const width=path.length===4?(span(a,b)+span(c,d))*.5:0
    const height=path.length===4?(span(a,d)+span(b,c))*.5:0
    for(let i=2;i<path.length;i++) {
      const p=path[i-1],q=path[i]
      this.pos.push(a[0],a[1],a[2],p[0],p[1],p[2],q[0],q[1],q[2])
    }
    // Store paint and edge distances once per face until the final
    // vertex count is known. Large cruisers have over 100k vertices.
    const swatch=Array.isArray(m)
    this.faces.push(this.pos.length/3,swatch?m[0]:m,swatch?m[1]??0:0,width,height)
  }
  finishPaint(geo){
    const count=this.pos.length/3
    const paint=new Float32Array(count*4),margins=new Float32Array(count*4).fill(1)
    let start=0
    for(let i=0;i<this.faces.length;i+=5){
      const end=this.faces[i]*4,col=this.faces[i+1],mode=this.faces[i+2]
      const w=this.faces[i+3],h=this.faces[i+4]
      const r=(col>>16)/255,g=((col>>8)&255)/255,b=(col&255)/255
      for(let j=start;j<end;j+=4){
        paint[j]=r;paint[j+1]=g;paint[j+2]=b;paint[j+3]=mode
      }
      // Triangle fan order of a four-corner plate is ABC, ACD.
      if(Math.min(w,h)>.048)margins.set([
        0,0,w,h, w,0,0,h, w,h,0,0,
        0,0,w,h, w,h,0,0, 0,h,w,0
      ],start)
      start=end
    }
    geo.setAttribute('paint',new T.BufferAttribute(paint,4))
    geo.setAttribute('margins',new T.BufferAttribute(margins,4))
  }
  connect(a,b,m) {
    for(let i=0;i<a.length;i++) {
      const j=(i+1)%a.length
      this.surface([a[i],a[j],b[j],b[i]],typeof m==='function' ? m(i) : m)
    }
  }
  // Each station defines z, half width, bottom, top and optionally the centre x.
  shell(x,stations,m,bevel=.23) {
    let prev
    for(const [z,w,b,t,dx=0] of stations) {
      const d=Math.min((t-b)*.37,w*bevel), cut=Math.min((t-b)*bevel,w*.5)
      const loop=[[-w+d,t],[w-d,t],[w,t-cut],[w,b+cut],[w-d,b],[-w+d,b],[-w,b+cut],[-w,t-cut]]
        .map(([a,h])=>[x+dx+a,h,z])
      if(!prev) this.surface(loop,m)
      else this.connect(prev,loop,m)
      prev=loop
    }
    this.surface(prev,m)
    this.seams.push(this.pos.length)
  }
  box(x,y,z,w,h,l,m,bevel=.13) {
    this.shell(x,[[z-l/2,w/2,y-h/2,y+h/2],[z+l/2,w/2,y-h/2,y+h/2]],m,bevel)
  }
  // Convex armour plate with a narrow, light-catching chamfer.
  plate(path,y,h,m,b=.04) {
    let cx=0,cz=0
    for(const [x,z] of path){cx+=x/path.length;cz+=z/path.length}
    const base=path.map(([x,z])=>[x,y-h,z])
    const mid=path.map(([x,z])=>[x,y-Math.min(h,b*.42),z])
    const top=path.map(([x,z])=>[x+(cx-x)*b,y,z+(cz-z)*b])
    this.surface(base,m)
    this.connect(base,mid,m)
    this.connect(mid,top,m)
    this.surface(top,m)
    this.seams.push(this.pos.length)
  }
  tube(x,y,z1,z2,r1,r2,m,steps=12) {
    const ring=(z,r)=>Array.from({length:steps},(_,i)=>{
      const a=(i+.5)*Math.PI*2/steps
      return [x+r*Math.cos(a),y+r*Math.sin(a),z]
    })
    const a=ring(z1,r1),b=ring(z2,r2)
    this.connect(a,b,m)
    this.surface(a,m)
    this.surface(b,m)
    this.seams.push(this.pos.length)
  }
  hub(x,y,z,r,h,m,n=18){
    const a=[],b=[]
    for(let i=0;i<n;i++){
      const t=i*2*Math.PI/n
      a.push([x+r*Math.cos(t),y,z+r*Math.sin(t)])
      b.push([x+r*Math.cos(t),y+h,z+r*Math.sin(t)])
    }
    this.surface(a,m);this.surface(b,m);this.connect(a,b,m)
    this.seams.push(this.pos.length)
  }
  engine(x,y,z,r,color=0x214aff) {
    const start=this.seams.length
    for(const [a,b,c,d,m] of [
      [-1.5,-.68,1.04,1.2,iron],[-.72,-.6,1.22,1.22,steel],[-.6,-.38,1.18,1.04,black],
      [-.51,-.434,1.18,1.16,[color,1]],[-.431,-.39,1.16,1.13,iron]
    ]) this.tube(x,y,z+a*r,z+b*r,c*r,d*r,m,20)
    // Hollow thrust chamber. Build the lips as annuli so the shaded
    // throat remains visible between the shutters when viewed from aft.
    const ring=(depth,radius)=>Array.from({length:32},(_,i)=>{
      const a=i*Math.PI/16
      return [x+Math.cos(a)*radius*r,y+Math.sin(a)*radius*r,z+depth*r]
    })
    let prev=ring(-.39,1.13)
    const lip=(z,r,m)=>{
      const next=ring(z,r)
      this.connect(prev,next,m)
      prev=next
    }
    lip(-.15,1.064,i=>i%2?gunmetal:iron)
    lip(-.13,1.093,titanium)
    lip(-.082,1.093,black)
    lip(-.04,1.036,titanium)
    lip(.048,1.012,i=>i%4===1?steel:iron)
    lip(.068,.963,steel)
    lip(.068,.932,black)
    lip(.054,.901,i=>i%4?[color,1]:iron)
    lip(.052,.836,iron)
    lip(.021,.788,titanium)
    lip(-.163,.694,i=>i%2?black:iron)
    lip(-.197,.666,[color,1])
    lip(-.278,.619,black)
    this.surface(prev,[color,4])
    for(let i=0;i<24;i++){
      const a=i*Math.PI/12
      this.tube(x+Math.cos(a)*r*1.06,y+Math.sin(a)*r*1.06,z-r*.68,z+r*.008,r*.095,r*.049,i%2===0?steel:iron,6)
    }
    this.seams.splice(start,this.seams.length-start,this.pos.length)
    this.engines.push({x,y,z,r,color})
  }
  lamp(x,y,z,size,color=0x22dfff) {
    this.box(x,y,z,size,size*.5,size,[color,1])
    this.lamps.push({x,y,z,size,color})
  }
  finish(size) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(this.pos,3))
    this.finishPaint(geo)
    geo.computeVertexNormals()
    // Keep a common pivot and a stable seed for each welded assembly.
    const parts=new Float32Array(this.pos.length/3*4)
    const center=new T.Vector3()
    let start=0
    for(const end of this.seams){
      if(end===start)continue
      center.set(0,0,0)
      for(let i=start;i<end;i+=3){
        center.x+=this.pos[i];center.y+=this.pos[i+1];center.z+=this.pos[i+2]
      }
      center.multiplyScalar(3/(end-start))
      for(let i=start;i<end;i+=3){
        const k=i/3*4
        center.toArray(parts,k)
        parts[k+3]=(start*.61803398875)%1
      }
      start=end
    }
    geo.setAttribute('assembly',new T.BufferAttribute(parts,4))
    const fixture=new Uint8Array(parts.length/4)
    this.pieces.forEach(([start,end],i)=>fixture.fill(i+1,start,end))
    geo.setAttribute('fixture',new T.BufferAttribute(fixture,1))
    return {geo, depth:heightField(this.pos,size), engines:this.engines, lamps:this.lamps,pieces:this.pieces}
  }
}
const white=0xe5dfd0, pearl=0xb6b6b0, silver=0x7b8994, steel=0x505b69
const iron=0x2a3447, black=0x101623, orange=0xff7d16, glass=[0x144c72,2]
const ice=[0x80faff,1], blue=[0x009fff,1], gold=[0xff912b,1], red=[0xff2449,1]
const titanium=[0x687586,3],gunmetal=[0x3b4757,3],clad=[0xb0ac9b,3]

// Drives and lateral ports are detachable. Their indices match systems.js.
function propulsion(b,kind,engine,fit){
  const friend=kind==='player'
  const tint=friend?engine.color:0xff1333
  for(const point of engineLayout(kind,engine?.nozzles,fit))b.piece(()=>b.engine(...point,tint))
  for(const [x,y,z,r] of rcsLayout(kind,fit)){
    const {dx,dz}=rcsAxis({x,z})
    // The socket is part of the frame and survives a detached nozzle.
    const w=Math.abs(x)-.58
    if(dz)b.box(Math.sign(x)*(.42+(w+.47)*.5),y-.19,z+.64,w+.47,.48,.65,gunmetal)
    else if(fit?.classId)b.box(x-dx*r*2,y,z,r*2.59,r*2.16,r*2.12,gunmetal)
    else b.box(Math.sign(x)*(.37+w*.5),y,z,w,r*2.16,r*2.12,gunmetal)
    const ring=(depth,radius)=>Array.from({length:16},(_,i)=>{
      const a=i*Math.PI/8,b=Math.cos(a)*radius
      return [x+r*(dz*b+dx*depth),y+r*radius*Math.sin(a),z+r*(dz*depth-dx*b)]
    })
    b.weld(()=>{
      const rear=ring(-2.41,1.44),face=ring(-1.12,1.35)
      b.connect(rear,face,steel)
      b.surface(rear,iron)
      b.surface(face,black)
    })
    b.piece(()=>{
      let prev=ring(-1.23,1.25)
      for(const [d,radius,m] of [[-.64,1.21,iron],[-.46,1.26,friend?orange:steel],
        [-.21,1.16,titanium],[0,1.06,clad],[0,.93,iron],[-.014,.79,friend?ice:red],
        [-.13,.61,black]]){
        const next=ring(d,radius)
        b.connect(prev,next,m)
        prev=next
      }
      b.surface(prev,black)
    })
  }
}

// Continuous bridge canopy. Loft the sill, raked glass and overhanging lip
// from one footprint so their common edges stay watertight at grazing angles.
function bridge(b){
  const side=[[.395,-.383],[.701,-.098],[.766,.261],[.762,.946],[.623,1.324],[.392,1.525]]
  const path=[...side,...side.map(([x,z])=>[-x,z]).reverse()]
  const ring=(h,k)=>path.map(([x,z])=>[k*x,h+.058*z,.57+k*(z-.57)])
  const visor=[0x0c6084,2],glint=[0x24b7ed,1]
  const sill=ring(1.288,.973),brow=ring(1.544,1.029)
  b.weld(()=>{
    b.connect(ring(1.073,.872),ring(1.213,1.008),gunmetal)
    b.connect(ring(1.213,1.008),ring(1.257,1.013),silver)
    b.connect(ring(1.257,1.013),sill,black)
    // Split each face into panes, with a dark frame and a narrow
    // strip of cabin light at the bottom. No translucent overlay geometry.
    for(let i=0;i<path.length;i++){
      const j=(i+1)%path.length
      const n=Math.ceil(Math.hypot(path[j][0]-path[i][0],path[j][1]-path[i][1])/.29)
      const at=(t,v)=>sill[i].map((a,k)=>T.MathUtils.lerp(
        T.MathUtils.lerp(a,sill[j][k],t),T.MathUtils.lerp(brow[i][k],brow[j][k],t),v))
      const pane=(l,r,lo,hi,m)=>b.surface([at(l,lo),at(r,lo),at(r,hi),at(l,hi)],m)
      for(let k=0;k<n;k++){
        const l=(k+.062)/n,r=(k+.938)/n
        pane(k/n,l,0,1,iron)
        pane(l,r,0,.088,black)
        pane(l,r,.088,.194,(i+k)%4===0?visor:glint)
        pane(l,r,.194,1,visor)
        pane(r,(k+1)/n,0,1,iron)
      }
    }
    b.connect(brow,ring(1.567,1.076),black)
    b.connect(ring(1.567,1.076),ring(1.624,1.053),titanium)
    b.connect(ring(1.624,1.053),ring(1.707,.839),white)
    b.surface(ring(1.707,.839),steel)
  })
  b.shell(0,[[-.143,.261,1.592,1.721],[.564,.382,1.669,1.867],[1.246,.269,1.632,1.819]],pearl)
  b.hub(0,1.846,.764,.211,.077,gunmetal,12)
  b.hub(0,1.919,.764,.167,.055,titanium,12)
  b.hub(0,1.968,.764,.146,.052,glass,12)
  b.hub(0,2.016,.764,.119,.018,ice,12)
}

// A long-armoured frigate, with spaced armour and open radiator galleries.
function frigate(engine){
  const b=new Yard()
  const wingtips=[]
  const chalk=0xd7d4c5, ochre=0xeb5a0a, trim=0x354454, lamp=[0xffde9b,1]
  const enamel=0x123451,band=0x082138
  b.shell(0,[[-6.29,.66,-.58,.21],[-5.35,1.04,-.75,.48],[-1.65,1.44,-.84,.59],[2.9,1.53,-.77,.73],[4.53,1.17,-.7,.5],[5,.7,-.5,.42]],iron,.34)
  b.shell(0,[[-6.62,.48,-.43,.1],[-5.72,.84,-.75,.1],[-4.52,1.135,-.98,.08],[-2.22,1.18,-.91,.07]],silver,.43)
  b.shell(0,[[-6.41,.51,-.06,.31],[-5.52,1,-.06,.59],[-4.03,1.09,-.09,.72]],gunmetal,.35)
  b.shell(0,[[-3.974,1.093,.03,.725],[-2.76,1.15,-.03,.78],[-2.63,.952,-.03,.78]],white,.42)
  b.shell(0,[[-2.59,.942,.07,.783],[-1.06,1.082,.01,.87],[-.84,.92,.02,.92]],steel,.4)
  b.shell(0,[[-5.79,.127,.486,.555],[-4.16,.288,.642,.733]],black)
  b.box(0,.748,-4.28,.56,.046,.29,ochre)
  b.box(0,.76,-4.23,.582,.038,.045,black)
  b.box(0,-.168,-6.51,.931,.191,.245,black)
  b.box(0,-.12,-6.642,.582,.048,.043,ice)
  b.box(0,.673,-3.34,.881,.243,1.21,iron)
  b.box(0,.807,-3.34,.763,.029,1.147,black)
  for(let j=0;j<11;j++)b.box(0,.84,-3.875+j*.104,.722,.049,.054,j%4===1?steel:titanium)
  b.box(0,.858,-3.34,.061,.052,1.17,trim)
  for(const z of [-2.22,-1.09]) {
    b.weld(()=>{
      b.hub(0,.812,z,.522,.1,black,32)
      b.hub(0,.873,z,.437,.09,titanium,32)
      b.hub(0,.946,z,.364,.035,black,28)
      b.hub(0,.948,z,.237,.066,gunmetal,12)
      b.hub(0,.992,z,.166,.035,glass,16)
      for(let i=0;i<12;i++){
        const a=i*Math.PI/6
        b.hub(.318*Math.cos(a),.969,z+.318*Math.sin(a),.034,.021,i%3?clad:gold,6)
      }
      b.box(0,1.03,z,.18,.016,.024,z===-2.22?ice:gold)
    })
  }
  b.shell(0,[[-.97,.56,.57,.919],[-.19,.794,.51,1.182],[1.48,.748,.62,1.237],[2.06,.608,.58,.99]],trim,.43)
  b.shell(0,[[-.72,.36,.782,1.08],[-.31,.511,.74,1.239],[1.44,.48,1.1,1.254],[1.927,.283,.78,1.132]],pearl,.32)
  bridge(b)
  b.shell(0,[[1.89,1.22,.231,.813],[2.94,1.22,.23,.813],[3.95,1.01,.1,.628]],steel)
  const [aftX,aftY,aftZ]=MOUNTS.player[2]
  b.hub(aftX,.788,aftZ,.52,aftY-.828,black)
  b.hub(aftX,aftY-.094,aftZ,.431,.107,ochre)
  b.shell(0,[[2.91,.484,.493,.891],[3.68,.398,.537,.902],[4.624,.269,.23,.729],[4.96,.229,.21,.336]],pearl)
  for(let i=0;i<5;i++) b.box(0,.919,3.037+i*.137,.648,.04,.078,black)
  // Twin V insignia follows the fall of the stern plate.
  b.weld(()=>{
    const mark=(x,z)=>[x,.913-(z-3.68)*.173/.944,z]
    for(const side of [-1,1])for(const [z,w,h,color] of [[3.79,.24,.21,band],[4.082,.191,.096,ochre]]){
      const x=w*side
      b.surface([mark(0,z),mark(x,z+.234),mark(x,z+.234+h),mark(0,z+h)],color)
    }
  })
  for(const s of [-1,1]){
    const box=(x,...args)=>b.box(s*x,...args)
    const tube=(x,...args)=>b.tube(s*x,...args)
    const shell=(x,p,...args)=>b.shell(s*x,p.map(([z,w,lo,hi,o=0])=>[z,w,lo,hi,o*s]),...args)
    const plate=(p,...args)=>b.plate(p.map(([x,z])=>[x*s,z]),...args)
    // Recessed side galleries use the same rake as the hull. The aperture
    // strips sit between the rails, with an uninterrupted dark backing.
    const gallery=(x,z,endX,endZ,count)=>b.weld(()=>{
      const station=(w,lo,hi,offset)=>[[z,w,lo,hi,offset],[endZ,w,lo,hi,offset+endX-x]]
      shell(x,station(.169,-.234,.274,-.169),black)
      shell(x,station(.187,.14,.314,-.153),enamel,.39)
      shell(x,station(.178,-.317,-.131,-.137),gunmetal,.4)
      const pane=(l,r,h,dy,m)=>{
        const p=(t,y)=>[s*(x+(m===glass?.006:.012)+(endX-x)*t),y,z+(endZ-z)*t]
        b.surface([p(l,h),p(r,h),p(r,h+dy),p(l,h+dy)],m)
      }
      for(let j=0;j<count;j++){
        pane((j+.076)/count,(j+.879)/count,.004,.096,glass)
        pane((j+.117)/count,(j+.827)/count,.039,.037,j%5===1?lamp:j%3?ice:steel)
        pane((j+.087)/count,(j+.548)/count,-.086,.024,j%4===1?gold:trim)
      }
    })
    // Prow clamps, inset running lights, lateral plating.
    tube(.419,-.28,-6.87,-5.994,.033,.064,steel)
    tube(.415,-.29,-6.914,-6.717,.05,.055,ochre)
    b.lamp(s*.456,.079,-6.529,.065)
    // Chamfered shrouds fair the braking ports into the twin bow castings.
    shell(.894,[[-6.498,.288,.101,.704],[-6.201,.332,-.237,.762],[-5.29,.347,-.464,.637,.062]],enamel,.35)
    shell(.846,[[-6.421,.164,.537,.722],[-6.161,.217,.473,.792],[-5.478,.277,.306,.718,.054]],chalk,.37)
    shell(.864,[[-5.959,.271,.412,.795],[-5.766,.273,.39,.773,.015]],ochre,.36)
    shell(.71,[[-6.326,.061,-.41,.273,-.119],[-5.454,.253,-.583,.521,.21],[-4.806,.259,-.631,.542,.331]],chalk,.36)
    shell(.711,[[-5.926,.161,-.283,.421,.036],[-5.661,.202,-.42,.499,.156]],ochre)
    shell(1.067,[[-4.763,.227,-.62,.568],[-4.53,.322,-.635,.65,.045],[-3.858,.329,-.646,.666,.081]],silver)
    shell(1.139,[[-3.817,.339,-.633,.673],[-3.309,.456,-.678,.692,.085],[-2.91,.459,-.619,.668,.084]],white)
    // Spaced glacis over a graphite pressure frame. The break between the two
    // castings opens onto a second tier of lit observation ports.
    shell(.48,[[-6.377,.154,.127,.328,-.164],[-5.528,.391,.34,.643,.052],[-5.019,.365,.419,.716,.095]],white,.36)
    shell(.546,[[-5.618,.39,.362,.634,-.044],[-5.505,.391,.352,.657,-.013]],ochre,.38)
    shell(.61,[[-4.938,.363,.374,.724,-.026],[-4.264,.398,.458,.798,.061],[-4.102,.317,.483,.818,.059]],chalk,.39)
    shell(.943,[[-5.04,.139,.377,.612],[-4.71,.218,.527,.743,.062],[-4.121,.195,.514,.768,.159]],titanium,.44)
    shell(.792,[[-6.22,.035,-.43,-.203,-.178],[-5.46,.235,-.689,-.365,.118],[-4.12,.213,-.731,-.397,.31]],steel)
    shell(.812,[[-6.18,.024,-.361,-.294,-.177],[-5.43,.238,-.532,-.395,.127],[-4.136,.243,-.573,-.436,.303]],pearl)
    tube(.343,.064,-6.884,-6.338,.042,.093,gunmetal)
    tube(.343,.064,-6.904,-6.861,.043,.055,ice)
    b.weld(()=>{
      for(let j=0;j<6;j++){
        box(.28+.016*j,.639+j*.016,-5.461+j*.077,.113,.037,.044,j===3?gold:iron)
        box(.39+.02*j,.731+j*.009,-4.845+j*.097,.1,.042,.049,j===1?clad:gunmetal)
      }
      for(let j=0;j<3;j++){
        tube(.874+.099*j,.679,-3.903,-3.251,.073,.066,steel,8)
        tube(.874+.099*j,.679,-3.861,-3.772,.082,.082,gold,8)
      }
      box(.637,.789,-3.354,.156,.102,1.169,gunmetal)
      for(let j=0;j<8;j++)box(.637,.843,-3.806+j*.131,.107,.047,.075,j%5?pearl:ochre)
    })
    plate([[1.498,-3.336],[1.763,-3.192],[1.985,-2.49],[1.812,-1.612],[1.62,-1.591]],.351,.586,gunmetal)
    plate([[1.542,-3.143],[1.707,-3.038],[1.93,-2.44],[1.87,-1.936],[1.667,-1.78]],.432,.242,chalk)
    box(1.732,.003,-3.463,.091,.198,.25,black)
    box(1.782,.003,-3.463,.023,.127,.162,gunmetal)
    box(1.795,.003,-3.463,.014,.063,.119,glass)
    shell(1.386,[[-3.666,.166,-.33,.346],[-2.897,.372,-.48,.486,.09],[.637,.626,-.55,.534,.122],[2.441,.745,-.657,.561,.264]],iron)
    shell(1.35,[[-2.877,.377,-.18,.667],[-2.497,.475,-.35,.74,.034],[-1.527,.521,-.272,.749,.054]],pearl)
    const [seatX,seatY,seatZ]=MOUNTS.player[s<0?0:1]
    b.hub(seatX,.711,seatZ,.45,seatY-.737,iron,28)
    b.hub(seatX,seatY-.057,seatZ,.471,.044,titanium,28)
    b.hub(seatX,seatY-.031,seatZ,.363,.043,steel,28)
    box(1.37,.663,-2.705,.57,.13,.119,ochre)
    gallery(1.479,-4.661,1.679,-3.759,5)
    gallery(1.814,-3.197,2.028,-2.377,4)
    gallery(2.028,-2.337,2.062,-.711,7)
    shell(1.919,[[-3.181,.075,-.313,.078,-.232],[-2.518,.161,-.536,-.227,-.109],[-1.757,.185,-.616,-.312],[-.337,.209,-.506,-.239,.041]],silver,.42)
    shell(1.979,[[-2.347,.105,-.548,-.216,-.095],[-2.069,.123,-.589,-.263,-.051]],ochre,.4)
    // Open midship engine bay: coolant manifolds, ribs, exposed conduits.
    for(let j=0;j<4;j++){
      const x=1.06+j*.181
      tube(x,.553,-1.558,1.347,.079,.079,j===1?ochre:titanium)
      for(const z of [-1.363,-.46,.398,.82])tube(x,.55,z,z+.114,.095,.095,gunmetal)
    }
    for(const z of [-1.28,-.41,.77]){
      box(1.345,.656,z,.821,.103,.082,black)
      box(1.345,.727,z,.678,.042,.069,titanium)
      box(1.085,.73,z,.102,.063,.122,ochre)
    }
    // Aft buttresses leave the centre of the observation gallery open.
    shell(.756,[[1.09,.091,1.07,1.373],[1.327,.136,.781,1.702,-.064],[1.986,.072,.73,1.319,-.183]],steel)
    shell(.732,[[1.251,.076,1.048,1.679],[1.379,.103,.951,1.72,-.021],[1.948,.061,.919,1.417,-.114]],white)
    shell(.675,[[1.493,.117,1.359,1.669],[1.591,.109,1.314,1.617,-.015]],ochre)
    for(let j=0;j<8;j++){
      box(.922,.912,.248+j*.186,.347,.185,.139,black)
      box(.948,1.016,.251+j*.186,.307,.034,.095,j===5?blue:steel)
    }
    shell(.544,[[.148,.048,1.69,1.743],[.464,.109,1.603,1.812],[.958,.093,1.601,1.842]],gunmetal)
    for(let j=0;j<3;j++){
      const height=.325+.134*((j+(s>0?2:0))%3)
      box(.568,1.612+height*.5,.544+j*.137,.034,height,.034,steel)
      if(j===1)b.lamp(s*.568,1.619+height,.68,.072,0xff1d07)
    }
    plate([[1.513,-1.382],[1.805,-1.212],[2.548,.667],[2.568,1.939],[1.576,1.94]],.441,.873,steel)
    plate([[1.689,-1.067],[1.806,-.969],[2.348,.425],[2.388,.923],[1.746,.92]],.563,.241,pearl)
    plate([[1.694,-.591],[1.985,-.519],[2.106,-.234],[1.709,-.286]],.593,.054,ochre)
    for(let j=0;j<4;j++) box(1.942,.572,.005+j*.124,.312,.043,.065,iron)
    // Reinforced outboard galleries and armoured main engines.
    shell(2.08,[[-.432,.096,-.453,.163],[.237,.425,-.564,.424],[.815,.618,-.718,.721],[3.836,.79,-.799,.826],[4.556,.706,-.611,.676]],iron)
    // The chevron is part of the cowling itself. Sweep each section back
    // towards its shoulders so the paint runs around the curved edge.
    b.weld(()=>{
      let previous
      for(const [z,w,h,sweep,m] of [
        [.366,.264,.47,0],[.867,.591,.779,.178,enamel],
        [1.044,.666,.854,.216,band],[1.368,.705,.95,.204,chalk],
        [1.425,.711,.962,.201,band],[1.501,.714,.967,.195,ochre],
        [1.927,.741,.991,.049,enamel],[2.612,.77,.998,0,enamel]
      ]){
        const d=Math.min(.343,w*.471)
        const half=[[w-d,h,z+sweep],[w,h-d,z+1.68*sweep],[w,.22,z+1.68*sweep],[w-d,.104,z+1.68*sweep]]
        const section=[[0,h,z],...half,...half.map(([x,y,z])=>[-x,y,z]).reverse()]
          .map(([x,y,z])=>[s*(2.121+x),y,z])
        if(previous)b.connect(previous,section,m)
        else b.surface(section,enamel)
        previous=section
      }
      b.surface(previous,enamel)
    })
    shell(2.121,[[2.657,.781,.168,1.018],[3.824,.81,.176,.946],[4.282,.723,.26,.841]],chalk,.44)
    shell(2.121,[[2.763,.797,.278,1.036],[3.123,.812,.291,1.021]],ochre,.459)
    shell(2.121,[[3.19,.818,.291,1.018],[3.263,.818,.291,1.014]],band,.441)
    shell(2.123,[[4.32,.701,.156,.854],[4.591,.62,.232,.788],[4.809,.543,.231,.64]],enamel)
    // Swept radiator roots and external ribs cut a deeper silhouette into
    // the sides of the drive. The black gaps separate the ceramic shield.
    plate([[1.947,-.726],[2.79,.024],[3.435,1.574],[3.25,2.239],[2.404,1.928]],.133,.427,gunmetal)
    plate([[2.031,-.578],[2.735,.041],[3.365,1.535],[3.213,1.841],[2.422,1.458]],.275,.178,black)
    plate([[2.051,-.56],[2.514,-.214],[3.258,1.205],[2.87,1.318]],.368,.243,chalk)
    for(let j=0;j<6;j++){
      const x=2.814+j*.089,z=.375+j*.201
      box(x,.317,z,.232,.135,.159,j===4?ochre:gunmetal)
      box(x+.029,.39,z,.13,.036,.086,j===5?ice:titanium)
    }
    shell(3.26,[[1.13,.05,-.115,.259,-.128],[1.765,.188,-.323,.495],[2.92,.166,-.276,.344,.025],[3.27,.124,-.237,.263,.065]],steel)
    shell(3.26,[[1.358,.075,.138,.376,-.068],[1.786,.183,.183,.518],[2.087,.183,.172,.493]],chalk)
    shell(3.264,[[2.112,.176,.178,.482],[2.284,.172,.172,.461,.014]],ochre)
    shell(3.28,[[2.292,.146,.151,.461],[2.86,.147,.144,.377],[3.25,.099,.084,.287,.041]],titanium)
    box(3.439,.018,1.861,.072,.164,.43,iron)
    box(3.482,.018,1.861,.024,.094,.247,ice)
    box(3.295,.047,3.263,.178,.186,.088,black)
    box(3.299,.047,3.319,.129,.069,.044,blue)
    for(let j=0;j<4;j++){
      const z=1.881+j*.317
      box(3.062,-.099,z,.508,.271,.091,gunmetal)
      box(3.049,.109,z,.398,.153,.057,j===0?ochre:steel)
    }
    // Raked cooling vanes flank the drive. Chamfered leading edges frame a
    // recessed graphite field, with the navigation beacon at the trailing tip.
    shell(2.781,[[2.369,.068,.368,.727],[3.697,.137,.324,1.363,.105],[4.539,.111,.142,1.474,.173],[4.978,.062,.383,1.396,.206]],enamel,.3)
    shell(2.808,[[2.397,.073,.637,.756],[3.689,.154,.911,1.395,.097],[4.576,.125,1.068,1.483,.163],[4.911,.096,1.194,1.436,.177]],chalk,.29)
    shell(2.867,[[3.228,.156,.701,1.194],[3.546,.178,.782,1.359,.026]],ochre,.3)
    shell(2.874,[[3.599,.177,.796,1.374,.023],[3.677,.178,.811,1.401,.026]],band,.31)
    shell(3.063,[[3.779,.027,.67,.862,-.044],[4.289,.076,.436,1.088],[4.908,.037,.447,.972,.029]],band,.38)
    for(let j=0;j<4;j++){
      shell(3.114,[[4.09+j*.169,.044,.463,.95],[4.179+j*.169,.039,.539,.962]],j===3?ochre:titanium,.44)
    }
    box(2.974,1.453,4.818,.184,.081,.247,black)
    box(2.974,1.442,4.68,.196,.111,.056,titanium)
    const tip=new T.Vector3(s*2.974,1.52,4.818)
    wingtips.push(tip)
    b.lamp(...tip,.139,0xff6909)
    box(2.133,1.007,2.135,.695,.067,.535,trim)
    for(let j=0;j<6;j++)box(2.134,1.047,1.944+j*.078,.556,.051,.035,j===0?ice:steel)
    for(const sign of [-1,1]){
      box(2.132+sign*.399,.988,2.097,.071,.102,.761,titanium)
      box(2.132+sign*.402,1.044,2.361,.059,.037,.143,ochre)
      for(let j=0;j<4;j++)box(2.132+sign*.397,1.047,1.856+j*.1,.038,.02,.061,black)
    }
    gallery(3.017,1.31,3.054,2.937,8)
    gallery(3.093,3.59,3.015,4.281,4)
    shell(2.843,[[1.163,.112,-.478,-.216],[2.253,.218,-.616,-.16],[3.659,.246,-.654,-.126],[4.419,.121,-.461,-.176]],gunmetal)
    shell(2.859,[[1.426,.171,-.395,-.182],[2.141,.227,-.512,-.168],[3.228,.249,-.509,-.246]],silver)
    shell(2.875,[[2.309,.238,-.538,-.161],[2.574,.243,-.576,-.184]],ochre)
    shell(2.84,[[1.52,.056,.263,.594],[2.128,.12,.201,.802,.078],[4.097,.157,.234,.728,.172],[4.71,.103,.032,.336,.233]],trim)
    shell(2.84,[[2.05,.081,.684,.797,.08],[3.756,.115,.639,.793,.147],[4.066,.117,.467,.736,.17]],white)
    b.lamp(s*3.094,.328,4.617,.098,s===1?0x1beaff:0xff2b05)
    shell(1.271,[[1.235,.049,.518,.844],[1.782,.104,.629,.922],[3.412,.083,.538,.875],[4.264,.061,.439,.715]],band)
    shell(1.271,[[1.657,.045,.815,.922],[1.819,.058,.83,.951],[2.643,.056,.803,.928]],titanium)
    shell(1.271,[[2.709,.059,.837,.928],[3.392,.042,.773,.902]],blue)
    // The smaller reactor pair is sunk below the dorsal spine.
    tube(.721,-.064,3.266,4.937,.672,.676,iron,20)
    for(let j=0;j<6;j++) tube(.721,-.064,3.87+j*.149,3.963+j*.149,.703,.714,j===4?ochre:steel,20)
    tube(2.087,.017,3.444,4.907,.813,.797,black,20)
    for(let j=0;j<6;j++){
      const a=j*.49+.214
      const x=2.09+.815*Math.cos(a),y=.028+.815*Math.sin(a)
      tube(x,y,4.047,4.991,.093,.077,j===0||j===5?ochre:silver,8)
    }
    b.lamp(s*2.086,.863,4.644,.089)
    b.lamp(s*1.193,.718,-3.122,.067)
    b.lamp(s*.793,.623,-5.11,.049)
  }
  propulsion(b,'player',engine)
  return {...b.finish(),wingtips}
}

function hostileTurret(){
  const b=new Yard()
  const band=0xc3332a
  const color=red
  b.hub(0,-.09,0,.397,.179,black,28)
  b.hub(0,.066,0,.357,.183,titanium,28)
  b.hub(0,.053,0,.401,.034,gunmetal,28)
  for(let j=0;j<18;j++){
    const a=j*Math.PI/9
    b.hub(.374*Math.sin(a),.081,.374*Math.cos(a),.021,.032,j%6?clad:band,6)
  }
  b.hub(0,.142,0,.316,.132,steel,28)
  const start=b.pos.length
  b.shell(0,[[-.292,.278,.115,.319],[-.01,.41,.056,.423],[.309,.327,.056,.336]],0x7d3036)
  b.box(0,.416,0,.206,.064,.265,iron)
  b.box(0,.449,-.054,.131,.017,.057,color)
  b.box(0,.381,.24,.368,.039,.109,gunmetal)
  for(let j=-2;j<=2;j++)b.box(j*.063,.388,.244,.037,.047,.084,steel)
  b.box(0,.245,.298,.455,.117,.072,black)
  b.box(0,.248,.338,.241,.026,.013,color)
  for(const side of [-1,1]){
    const x=side*.178
    b.shell(x,[[-.215,.074,.229,.367],[-.028,.131,.318,.452,.054*side],[.202,.106,.266,.389,.038*side]],0xaf4757,.32)
    b.box(side*.378,.22,.039,.089,.158,.342,gunmetal)
    b.box(side*.425,.218,.032,.032,.078,.134,band)
  }
  for(let i=start+1;i<b.pos.length;i+=3)b.pos[i]+=.1
  return b.finish()
}
function hostileBarrels(){
  const b=new Yard()
  const band=0xc3332a,color=red
  for(const side of [-1,1]){
    const x=side*.178,end=-1.19
    b.tube(x,.19,end,-.16,.068,.102,iron)
    b.tube(x,.19,end-.01,end+.16,.084,.09,silver)
    b.tube(x,.19,end-.02,end-.006,.046,.054,color)
    b.tube(x,.19,-.635,-.255,.129,.124,steel)
    b.tube(x,.19,-.518,-.46,.132,.132,band)
    b.tube(x,.19,-.679,-.622,.102,.136,titanium)
    b.tube(x,.19,-.736,-.688,.097,.103,gunmetal)
    b.box(x,.294,-.365,.093,.066,.175,black)
    b.box(x,.331,-.369,.039,.013,.108,color)
  }
  for(let i=1;i<b.pos.length;i+=3)b.pos[i]-=.19
  return b.finish()
}
function hostile(heavy,classId) {
  const b=new Yard()
  if(classId){
    patrolDetails(b,classId)
    propulsion(b,heavy?'heavy':'scout',null,{classId})
    return b.finish()
  }
  const carmine=0x9f3540, bone=0xbfadb5
  const core=[[-3,.44,-.32,.18,0],[-1.28,.96,-.64,.69,0],[1.7,1.04,-.68,.65,0],[2.23,.79,-.52,.41,0]]
  const strips=[core]
  b.shell(0,core,iron)
  b.shell(0,[[-2.9,.313,.152,.264],[-1.18,.501,.362,.79],[.9,.583,.437,.87]],carmine)
  b.shell(0,[[-2.14,.331,.423,.58],[-1.36,.438,.418,.86],[-1.015,.395,.627,.879]],black)
  b.shell(0,[[-2.072,.198,.513,.581],[-1.412,.356,.524,.916],[-1.112,.311,.644,.936]],heavy?[0xb91739,2]:[0xfb4d39,2])
  b.shell(0,[[-2.034,.087,.573,.617],[-1.454,.116,.85,.954],[-1.092,.093,.861,.969]],gunmetal)
  b.shell(0,[[.285,.33,.701,.905],[1.447,.546,.248,heavy?1.14:.822],[2.217,.475,.117,.722]],gunmetal)
  for(let i=0;i<6;i++)b.box(0,(heavy?1.121:.808)-i*(heavy?.062:.018),1.466+i*.116,.665,.079,.063,i===2?carmine:iron)
  for(const s of [-1,1]) {
    const arm=heavy ? [[-3.38,.46,-.418,.3],[-1.3,.65,-.677,.799],[2.55,.71,-.633,.617]] :
      [[-3.2,.089,-.131,.062,.46*s],[-.4,.375,-.33,.439],[1.53,.52,-.28,.401,-.613*s]]
    b.plate([[.48*s,-1.91],[2.4*s,-1.17],[2.53*s,.47],[1.06*s,1.936],[.44*s,1.878]],.15,.396,steel)
    b.shell(1.822*s,arm,heavy ? steel : carmine)
    strips.push(arm.map(([z,w,lo,hi,x=0])=>[z,w,lo,hi,x+s*1.822]))
    b.shell(1.822*s,arm.map(([z,w,bt,t,x])=>[z+.083,w*.61,t*.84,t+.088,x]),heavy?carmine:bone)
    b.box(.857*s,.46,.31,.22,.315,1.658,black)
    b.box(.857*s,.623,.31,.148,.041,1.529,red)
    b.lamp(.873*s,.65,.04,.191,0xff1033)
    if (heavy) {
      b.shell(s*2.502,[[-2,.111,-.256,.081],[-.2,.55,-.433,.57],[1.19,.53,-.473,.508],[1.84,.323,-.271,.248]],carmine)
      for(let j=0;j<5;j++) b.box(1.814*s,.89-j*.012,-.79+j*.518,.624,.111,.169,j===0 ? red : black)
      b.tube(s*1.83,0,-4,-2,.208,.262,iron)
    }
    b.lamp((heavy?1.822:2.268)*s,heavy?.431:.123,heavy?-3.195:-3.038,.116,0xff3344)
  }
  for(const s of [-1,1]){
    const box=(x,...args)=>b.box(x*s,...args)
    const shell=(x,p,...args)=>b.shell(s*x,p.map(([z,w,lo,hi,o=0])=>[z,w,lo,hi,o*s]),...args)
    const plate=(p,...args)=>b.plate(p.map(([x,z])=>[x*s,z]),...args)
    shell(.498,[[-2.723,.072,-.043,.282,-.124],[-1.719,.166,.189,.739],[-.859,.144,.26,.751,.051]],bone,.3)
    shell(.631,[[-1.765,.043,.191,.443],[-1.231,.111,.38,.689,.087],[-.468,.128,.423,.676,.094]],titanium)
    for(let j=0;j<5;j++){
      box(.594+j*.042,.37+j*.038,-2.08+j*.146,.185,.057,.068,j===1?red:gunmetal)
      box(.854,.651,-.236+j*.299,.276,.091,.097,j===2?carmine:steel)
    }
    for(let j=0;j<3;j++){
      const x=1.111+j*.181
      b.tube(s*x,.241,-1.416,.83,.075,.082,j===1?carmine:titanium,8)
      for(const z of [-1.189,-.918,-.738])b.tube(s*x,.237,z,z+.064,.094,.097,gunmetal,8)
    }
    plate([[.739,-1.474],[1.694,-1.204],[1.649,-.884],[.819,-1.113]],.463,.16,carmine)
    plate([[.939,.735],[1.632,.39],[1.647,.983],[.821,1.228]],.512,.265,steel)
    plate([[.925,1.306],[1.687,1.043],[1.51,1.247],[.839,1.581]],.457,.246,carmine)
    for(let j=0;j<5;j++)box(.976+j*.113,.535,.887-j*.049,.055,.047,.186,j===4?red:black)
    const x=heavy?1.83:1.49
    for(let j=0;j<6;j++){
      b.box(s*x,heavy?.846:.463,-.24+j*.252,heavy?.81:.379,.091,.157,j===2?steel:iron)
      b.box(s*(heavy?2.989:1.23),.066,-.662+j*.244,.066,.054,.168,j%3===0?iron:red)
    }
    if(heavy){
      b.shell(s*.84,[[.44,.173,.416,.64],[1.11,.181,.639,1.31],[2.21,.138,.382,1.468]],iron)
      b.lamp(s*.84,1.448,2.167,.107,0xff4318)
      for(let j=0;j<4;j++)b.tube(s*(1.43+j*.245),.142,-3.79,-3.278,.045,.093,steel)
      // Armoured split forecastle and angled aft fins.
      shell(1.829,[[-3.306,.312,.05,.428],[-2.716,.412,.064,.537],[-2.12,.354,.35,.721]],carmine,.36)
      shell(1.827,[[-2.737,.42,.074,.535],[-2.569,.435,.091,.603]],bone,.37)
      shell(1.84,[[1.177,.518,.407,.777],[1.745,.485,.253,.91],[2.403,.385,.169,.873]],carmine)
      b.hub(s*1.568,.769,-.746,.436,.087,black)
      for(let j=0;j<7;j++){
        box(2.323,.747,-1.696+j*.436,.172,.179,.297,j===2?bone:gunmetal)
        box(2.722,.524,-.298+j*.226,.546,.186,.127,j===5?red:titanium)
        box(2.984,.139,-.302+j*.188,.063,.05,.117,j===2?gold:red)
        box(1.811,.786+j*.016,1.139+j*.143,.494,.127,.079,j===5?bone:iron)
      }
      shell(2.367,[[.418,.123,.036,.543],[1.427,.174,.034,1.097,.189],[2.702,.094,.275,1.403,.391]],carmine)
      shell(2.377,[[1.481,.164,.435,1.143,.189],[2.647,.085,1.181,1.432,.386]],titanium)
      box(2.721,1.321,2.471,.179,.073,.227,red)
      for(let j=0;j<3;j++){
        box(.829,1.327+j*.037,1.331+j*.235,.381,.084,.158,carmine)
        box(.828,1.374+j*.037,1.338+j*.235,.239,.033,.067,j===2?red:clad)
      }
    } else {
      // Narrow, hooked leading edges distinguish the lighter frigate.
      shell(2.09,[[-3.12,.074,-.119,.118,.17],[-1.608,.267,-.183,.334],[-.571,.247,.077,.513,-.216]],carmine)
      shell(2.052,[[-2.221,.162,-.099,.255,.093],[-1.916,.221,-.083,.318,.064]],bone)
      shell(1.576,[[-.316,.051,.2,.347],[.499,.202,.164,.674],[1.907,.084,.216,1.013,.325]],carmine)
      shell(1.727,[[.842,.15,.284,.798],[1.831,.094,.849,1.047,.186]],gunmetal)
      plate([[1.741,-1.069],[2.209,-1.467],[2.793,-1.551],[2.196,.371],[1.846,.764]],.187,.351,carmine)
      plate([[2.057,-1.124],[2.617,-1.411],[2.162,-.522]],.226,.106,bone)
      for(let j=0;j<4;j++){
        box(2.348-j*.083,.213,-.89+j*.213,.214,.094,.095,j===1?red:iron)
        box(.749,.616,1.141+j*.188,.246,.109,.124,j===2?bone:gunmetal)
      }
      box(1.844,.917,1.586,.194,.069,.139,red)
      b.tube(s*.467,.054,-3.445,-2.161,.043,.122,steel,8)
      b.tube(s*.467,.054,-3.474,-3.368,.042,.047,red,8)
    }
  }
  arenaDetails(b,heavy,strips,rcsLayout(heavy?'heavy':'scout'))
  propulsion(b,heavy?'heavy':'scout')
  return b.finish()
}
const models={}
const standard=defaultLoadout()
// Keep the large voxel texture for the active series hull only. Reading a
// catalogue drawing must never upload a mesh or evict the pilot's model.
let seriesModel
function frame(fit){
  const b=new Yard()
  buildFrame(b,shipSpec(fit))
  propulsion(b,'player',fit.engine,fit)
  return b
}
export function planPositions(fit){
  return shipSpec(fit).project?frame(fit).pos:hullGeometry('player',fit).attributes.position.array
}
// One shared entry per model and detail level. Active entries are pinned by
// the scene, so a close-up cannot evict a neighbour's textures mid-frame.
const patrolCache=new Map(),patrolGeometry=new WeakMap()
const geometryBytes=geo=>Object.values(geo.attributes).reduce((n,a)=>n+a.array.byteLength,0)
const byteLimit=76*1024*1024
let used=0
function reserveModel(id,fine){
  const key=id+(fine?'/near':'/mid')
  let entry=patrolCache.get(key)
  if(entry)patrolCache.delete(key)
  else{
    const b=new Yard()
    projectHull(b,patrolProjects[id],fine)
    entry=b.finish(fine?512:192)
    patrolGeometry.set(entry.geo,entry)
    entry.bytes=entry.depth.image.data.byteLength+geometryBytes(entry.geo)
    entry.pins=0
    used+=entry.bytes
  }
  patrolCache.set(key,entry)
  trimModels(entry)
  return entry
}
function trimModels(keep){
  if(used<=byteLimit)return
  for(const [key,e] of patrolCache){
    if(e===keep||e.pins)continue
    patrolCache.delete(key)
    patrolGeometry.delete(e.geo)
    e.geo.dispose()
    e.depth.dispose()
    e.grid?.dispose()
    used-=e.bytes
    if(used<=byteLimit)break
  }
}
export function releasePatrol(model){
  if(model?.pins)model.pins--
  trimModels()
}
// Only build the cut mesh on the first loss. It shares the source hull's
// cache budget and lifetime but never changes the intact ship.
const wrecks=new WeakMap()
export function wreckGeometry(geo,scale){
  if(scale<.75)return geo
  let variants=wrecks.get(geo)
  if(!variants){
    variants=new Map()
    wrecks.set(geo,variants)
    geo.addEventListener('dispose',()=>{for(const wreck of variants.values())wreck.dispose()})
  }
  if(!variants.has(scale)){
    const wreck=splitHull(geo,scale)
    variants.set(scale,wreck)
    const entry=patrolGeometry.get(geo)
    if(entry){
      const bytes=geometryBytes(wreck)
      entry.bytes+=bytes
      used+=bytes
      trimModels(entry)
    }
  }
  return variants.get(scale)
}
// Debris can outlive the pooled ship. Capture the original entry, never
// the reassigned mesh. A release is harmless for legacy geometry and replays.
export function reserveWreck(mesh){
  let entry=patrolGeometry.get(mesh?.geometry??mesh)
  if(entry)entry.pins++
  return ()=>{
    if(!entry)return
    releasePatrol(entry)
    entry=null
  }
}
export function patrolMemory(){
  return {used,byteLimit,models:patrolCache.size,active:[...patrolCache.values()].filter(e=>e.pins).length}
}
export function warmProject(body,fine){
  const key=body.projectId+(fine?'/near':'/mid')
  if(patrolCache.has(key))return false
  reserveModel(body.projectId,fine)
  return true
}
function hullModel(kind,fit=standard){
  if(kind!=='player'){
    if(fit.projectId)return reserveModel(fit.projectId,fit.fine??true)
    const key=fit.classId?'patrol/'+fit.classId:kind
    return models[key]??=hostile(kind==='heavy',fit.classId)
  }
  const spec=shipSpec(fit)
  if(spec.key==='frigate')return models[fit.engine.kind]??=frigate(fit.engine)
  const key=spec.key+'/'+fit.engine.kind
  if(spec.project){
    if(seriesModel?.key!==key){
      seriesModel?.geo.dispose()
      seriesModel?.depth.dispose()
      seriesModel?.grid?.dispose()
      seriesModel={key,...frame(fit).finish()}
    }
    return seriesModel
  }
  return models[key]??=frame(fit).finish()
}
// Geometry and shadow maps are immutable across the pool, while individual
// turrets and damage uniforms must remain local to one ship.
export function patrolHull(kind,classId,asMesh=false,projectId,fine=true,trace=true){
  const model=hullModel(kind,{classId,projectId,fine})
  if(!model.grid&&(!projectId||fine&&trace)){
    model.grid=bakeSurface(model.geo,classId??kind,!!projectId)
    if(projectId){
      const size=model.grid.image.data.byteLength
      model.bytes+=size
      used+=size
      trimModels(model)
    }
  }
  return asMesh?makeMesh(model):model
}
export function patrolPart(key,build,item){
  if(!models[key]){
    const b=new Yard()
    build(b,item)
    models[key]=b.finish()
  }
  return makeMesh(models[key])
}

export function hullGeometry(kind,fit){return hullModel(kind,fit).geo}

export function fittingsPositions(fit){
  const b=new Yard()
  addFittings(b,fit)
  return b.pos
}

function attachment(build,item){
  const b=new Yard()
  build(b,item)
  const mesh=makeMesh(b.finish())
  mesh.userData.replaceable=true
  return mesh
}
export function ship(kind,fit=standard) {
  const model=hullModel(kind,fit)
  model.grid??=bakeSurface(model.geo,kind)
  const mesh=makeMesh(model)
  const data=mesh.userData={...model,kind,mounts:[]}
  if(kind==='player'){
    data.ship=shipSpec(fit).key
    applyPaint(mesh,shipSpec(fit),fit)
    mesh.material.uniforms.pilotHull.value=true
    data.fittings=attachment(addFittings,fit)
    mesh.add(data.fittings)
    if(fit.drill){
      data.drill=attachment(addDrillHead,fit.drill)
      data.drill.position.set(0,1.75,-2.8)
      mesh.add(data.drill)
    }
    mesh.material.uniforms.exhaustTint.value.setHex(fit.engine.color)
  }
  for(const [i,point] of mountLayout(kind,fit).entries()){
    const item=kind==='player'?fit.turrets[i]:undefined
    const profile=turretProfile(kind,item)
    const gun=item?attachment(addTurret,item):makeMesh(models.hostile??=hostileTurret())
    const barrel=item?attachment(addBarrels,item):makeMesh(models.bores??=hostileBarrels())
    gun.userData={...gun.userData,profile,barrel}
    gun.add(barrel)
    gun.position.fromArray(point)
    poseMount(gun,i===2?Math.PI:0)
    mesh.add(gun)
    data.mounts.push(gun)
  }
  syncMounts(mesh)
  if(kind==='player'){
    const plane=mesh.material.uniforms.warpPlane
    mesh.traverse(o=>{if(o.material?.uniforms?.warpPlane)o.material.uniforms.warpPlane=plane})
  }
  return mesh
}
export function poseMount(mount,yaw,elevation=0,kick=0){
  const {profile,barrel}=mount.userData
  mount.rotation.y=yaw
  barrel.rotation.x=elevation
  barrel.position.set(0,profile.trunnion,0)
  barrel.translateZ(profile.recoil*kick)
}
export function syncMounts(mesh){
  const u=mesh.material.uniforms
  u.pivotCount.value=mesh.userData.mounts.length
  mesh.userData.mounts.forEach(({position:p,rotation:r,visible,userData},i)=>{
    const {profile,barrel}=userData
    if(!profile.barrels.length){
      u.pivots.value[i].set(p.x,-100,p.z,0)
      u.bore.value[i].set(0,0,0,0)
      return
    }
    u.pivots.value[i].set(p.x,visible?p.y+profile.trunnion:-100,p.z,r.y)
    const first=profile.barrels[0],pitch=barrel.rotation.x
    const stroke=barrel.position.z/Math.cos(pitch)
    u.bore.value[i].set(pitch,profile.muzzle-stroke,Math.abs(first.x),first.width*.8)
  })
}

// A single draw per hull even when individual nozzles detach. The damage
// array belongs to the ship instance, never to the shared geometry.
export function syncDamage(mesh,body){
  const u=mesh.material.uniforms,damage=u.damaged.value
  const {engines,mounts,kind}=mesh.userData
  const wear=part=>part?.max?1-part.hp/part.max:0
  const emp=body?.disabled>0
  u.disabled.value=Number(emp)
  for(const [i,m] of mounts.entries()){
    const level=wear(body?.turrets[i])
    m.visible=level<1
    for(const piece of [m,m.userData.barrel]){
      piece.material.uniforms.damaged.value[0]=level
      piece.material.uniforms.disabled.value=Number(emp)
    }
  }
  for(const [i,e] of engines.entries()){
    damage[i+1]=wear(body?.engines[i])
    u.nozzles.value[i].w=(damage[i+1]>=1||emp)?0:e.r
  }
  for(let i=0;i<(kind==='player'?6:4);i++)damage[1+engines.length+i]=wear(body?.rcs[i])
  syncMounts(mesh)
}
function makeMesh(model){
  const material=new T.ShaderMaterial({
    uniforms:{warpPlane:{value:new T.Vector3()},coverage:{value:1},hit:{value:0},scarCount:{value:0},
      scars:{value:Array.from({length:6},()=>new T.Vector4())},
      scarFaces:{value:Array.from({length:6},()=>new T.Vector4())},
      scarAxes:{value:Array.from({length:6},()=>new T.Vector4())},
      drive:{value:new T.Vector2()},engineCount:{value:model.engines.length},
      damaged:{value:new Float32Array(15)},disabled:{value:0},exhaustTint:{value:new T.Color(0xff1333)},
      inspection:{value:new T.Vector4(0,0,0,0)},valveLight:{value:new T.Vector4(0,0,0,0)},hotSocket:{value:new T.Vector4(0,0,0,0)},
      nozzles:{value:Array.from({length:8},(_,i)=>{
        const e=model.engines[i]
        return e?new T.Vector4(e.x,e.y,e.z,e.r):new T.Vector4()
      })},
      pilotHull:{value:false},chapterHull:{value:false},bore:{value:Array.from({length:9},()=>new T.Vector4())},
      pivots:{value:Array.from({length:9},()=>new T.Vector4())},pivotCount:{value:0},
      depth:{value:model.depth},metal:{value:surfaceMap()},...illumination,...rayState,hullStep:{value:model.grid?.userData.step??.056},hullGrid:{value:model.grid??null},scanHull:{value:!!model.grid}}, vertexShader, fragmentShader, side:T.DoubleSide
  })
  const mesh=new T.Mesh(model.geo,material)
  mesh.userData=model
  return mesh
}
