import * as T from 'three'
import {hullGeometry} from './hulls.js'
import {Scoring,impactAxes,noiseFor,stoneSurface} from './surface.js'
import {attitude,ripple,toWorld} from './shield.js'

// The simulation tests a handful of 2D volumes. Only on confirmed hits do we
// need the nearest actual surface. A local-space point follows the same plate
// through yaw, pitch and roll. Keep render-only coordinates out of the sim.
const surfaces=new WeakMap()
export const scarLocation=mark=>surfaces.get(mark)??mark
// Cast vertically onto the upper armour. Move inwards if the chosen line
// passes through a gap between the outriggers. Never attach to the underside.
function deck(v,shot,vertices){
  const dir=new T.Vector3(shot.vx,0,shot.vz).applyQuaternion(attitude(v).invert())
  dir.y=0
  dir.normalize()
  const offset=shot.lane==='far'?(v.kind==='heavy'?2.08:1.72):.16
  const x=dir.x*offset+dir.z*(shot.spread??0)*.71
  const z=dir.z*offset-dir.x*(shot.spread??0)*.71
  const ray=new T.Ray(new T.Vector3(),new T.Vector3(0,-1,0))
  const face=new T.Triangle(),sample=new T.Vector3()
  for(const k of [1,.79,.55,.25,0]){
    ray.origin.set(x*k,5,z*k)
    let y=-Infinity
    for(let i=0;i<vertices.count;i+=3){
      face.setFromAttributeAndIndices(vertices,i,i+1,i+2)
      if(ray.intersectTriangle(face.a,face.b,face.c,false,sample))y=Math.max(y,sample.y)
    }
    if(y>=0)return new T.Vector3(ray.origin.x,y,ray.origin.z)
  }
}
export function plate(v,shot,direct=true,normal){
  const q=new T.Vector3(shot.x-v.x,shot.height??.41,shot.z-v.z)
    .applyQuaternion(attitude(v).invert()).divideScalar(v.scale)
  const vertices=hullGeometry(v.kind,v.loadout??{classId:v.classId,projectId:v.projectId}).attributes.position
  if(direct&&(shot.lane==='deck'||shot.lane==='far')){
    const top=deck(v,shot,vertices)
    if(top)return top
  }
  const face=new T.Triangle(),sample=new T.Vector3(),best=new T.Vector3()
  let min=Infinity
  for(let i=0;i<vertices.count;i+=3){
    face.setFromAttributeAndIndices(vertices,i,i+1,i+2)
    face.closestPointToPoint(q,sample)
    if(sample.y<0)continue
    const d=sample.distanceToSquared(q)
    if(d<min){min=d;best.copy(sample);if(normal)face.getNormal(normal)}
  }
  return best
}

const ice=[.035,.67,1.9],violet=[.67,.19,1.8],copper=[1.63,.46,.08]
const tint=b=>b.color?new T.Color(b.color).toArray():b.friend?ice:[1.34,.051,.098]
const continuous=b=>b.kind==='beam'||b.kind==='cutter'
const explosive=b=>!!b.blast||b.kind==='plasma'
const flash=(active,age)=>active?1-T.MathUtils.smoothstep(age,.011,.045):0
const count=320
// Spinning pieces of the shield lattice and incandescent flakes of plating.
// Orientation is three-dimensional, so the fragments wink out edge on.
class Flakes extends T.Mesh{
  first=0
  until=0
  dirty=false
  constructor(){
    const base=new T.CircleGeometry(1,6),g=new T.InstancedBufferGeometry()
    g.setIndex(base.index)
    g.setAttribute('position',base.attributes.position)
    for(const name of ['origin','speed','shape']){
      g.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(count*4),4).setUsage(T.DynamicDrawUsage))
    }
    g.instanceCount=0
    super(g,new T.ShaderMaterial({
      transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
      uniforms:{clock:{value:0}},
      vertexShader:`
        attribute vec4 origin,speed,shape;
        uniform float clock;
        varying vec2 cell;
        varying float phase,glass,seed;
        mat2 rot(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
        void main(){
          float dt=clock-origin.w;
          phase=dt/speed.w;
          if(phase<0.||phase>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
          cell=position.xy;
          glass=shape.x;
          seed=shape.y;
          vec3 p=position;
          if(glass>.5){
            p.x*=.36+seed*.64;
            if(seed<.71&&cell.y<0.)p.xy*=.24;
            if(seed<.49&&cell.x<0.)p.xy*=.18;
          }else{
            p.x*=.29+seed*.41;
            p.y+=p.x*.79;
          }
          p*=shape.z*(1.-smoothstep(.42,1.,phase));
          p.xy=rot(shape.w+dt*7.)*p.xy;
          p.yz=rot(seed*5.+dt*13.)*p.yz;
          p.xz=rot(shape.w+dt*9.)*p.xz;
          p+=origin.xyz+speed.xyz*dt;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }`,
      fragmentShader:`
        varying vec2 cell;
        varying float phase,glass,seed;
        void main(){
          vec2 p=abs(cell);
          float d=max(p.y,dot(p,vec2(.866025,.5)));
          float edge=smoothstep(.746,.852,d);
          float reflection=exp(-abs(cell.x+cell.y*.53+sin(phase*14.+seed*19.))*6.);
          float facet=step(cell.x*.58,cell.y)*.16;
          float t=phase;
          vec3 tile=mix(vec3(.063,.42,1.82),vec3(1.39,.087,.41),seed);
          vec3 metal=mix(vec3(2.1,1.13,.43),vec3(1.5,.086,.004),smoothstep(.0,.67,t));
          vec3 pane=tile*(.19+facet+edge*.62)+vec3(.49,.78,1.14)*reflection;
          if(glass>1.5){
            vec3 graphite=vec3(.034,.039,.052)*(.41+facet*4.);
            vec3 rim=vec3(1.36,.98,.62)*reflection*(.27+edge*.73);
            gl_FragColor=vec4(graphite+rim*(1.-t),1.-smoothstep(.69,1.,t));
            return;
          }
          vec3 key=mix(metal*(.25+edge*.92),pane,glass);
          gl_FragColor=vec4(key*(1.-t)*(.78+.22*cos(seed*72.+t*27.)),1.);
        }`
    }))
    this.renderOrder=4
    this.frustumCulled=this.visible=false
  }
  addChip(start,point,velocity,glass,size,life,random=Math.random){
    const {origin,speed,shape}=this.geometry.attributes,i=this.first
    origin.setXYZW(i,point.x,point.y,point.z,start)
    speed.setXYZW(i,velocity.x,velocity.y,velocity.z,life)
    shape.setXYZW(i,Number(glass),random(),size,random()*6.28)
    this.geometry.instanceCount=Math.max(i+1,this.geometry.instanceCount)
    this.first=(i+1)%count
    this.until=Math.max(this.until,start+life)
    this.dirty=true
  }
  disturb(time,point,normal){
    const {origin,speed,shape}=this.geometry.attributes
    const delta=new T.Vector3(),v=new T.Vector3()
    for(let i=0;i<this.geometry.instanceCount;i++){
      if(shape.getX(i)!==3)continue
      const age=time-origin.getW(i)
      if(age<0||age>=speed.getW(i))continue
      v.fromBufferAttribute(speed,i)
      delta.fromBufferAttribute(origin,i).addScaledVector(v,age).sub(point)
      const distance=delta.length()
      if(distance>=.48)continue
      const kick=normal.clone().multiplyScalar(1.7*(1-distance/.48))
      // Change velocity without teleporting the fragment at the impulse.
      speed.setXYZ(i,v.x+kick.x,v.y+kick.y,v.z+kick.z)
      origin.setXYZ(i,origin.getX(i)-kick.x*age,origin.getY(i)-kick.y*age,origin.getZ(i)-kick.z*age)
      this.dirty=true
    }
  }
  advance(t){
    if(t>this.until)this.geometry.instanceCount=this.first=0
    this.visible=this.geometry.instanceCount>0
    this.material.uniforms.clock.value=t
    if(this.dirty){
      for(const key of ['origin','speed','shape'])this.geometry.attributes[key].needsUpdate=true
      this.dirty=false
    }
  }
}

// A head-on strike splits into two unequal fans. At grazing incidence their
// tangential momentum dominates. The normal component is always outward.
export function ejecta(axes,normal,speed,random){
  const {axis,side,grazing}=axes
  const group=random()<.69?1:-1
  return normal.clone().multiplyScalar(.93-.78*grazing+random()*.2)
    .addScaledVector(axis,grazing*1.32+(.42+random()*.31)*group*(1-grazing))
    .addScaledVector(side,(random()-.5)*.48).normalize()
    .multiplyScalar(speed*(.69+.48*grazing))
}
function fragments(flares,flakes,b,at,detail,seed,reduced){
  const {point,normal,axes,paired,stone}=b
  const random=noiseFor(stone?b.rockId:b.target.id??b.target.kind,seed)
  const inherit=new T.Vector3(b.target?.vx||0,0,b.target?.vz||0)
  const move=speed=>ejecta(axes,normal,speed,random).add(inherit)
  const spot={x:point.x,height:point.y,z:point.z}
  const short=stone&&!b.mesh
  if(stone)flakes.disturb(at,point,normal)
  const count=paired||reduced||detail<.45?1:2
  for(let i=0;i<count;i++){
    const v=move((i?7:12)+random()*4)
    flares.put(7,at+.035+i*.01,spot,copper,short?.093:.21-.068*i+random()*.012,v.x,v.y,v.z)
  }
  if(paired||short)return
  const n=1+Math.round(detail*(1+random()*2))
  for(let i=0;i<n;i++){
    const size=(stone?.098:.039)*(1+random()*1.2)*(.69+.31*detail)
    flakes.addChip(at+.021+.013*i,point,move(2.7+random()*3),stone?2:0,size,.34+random()*.09,random)
  }
  if(!stone||!detail)return
  for(let i=0;i<Math.ceil(11*detail);i++){
    flakes.addChip(at+.015+random()*.012,point,move(.94+random()*2),3,.02+random()*.027,.092+random()*.055,random)
  }
  if(!reduced){
    const v=move(.96)
    flares.put(8,at+.015,spot,[.24*detail,.21*detail,.17*detail],.455,v.x,v.y,v.z)
  }
}

function locateStone(b,radial){
  const location=stoneSurface(b.shot,b.model,radial)
  Object.assign(b,location)
  b.mesh=location.mesh
  b.axes=impactAxes(b.shot,b.normal)
  // The old arena rotates its asteroids. Keep both tangents in the local
  // frame of the struck facet, leaving all ejected fragments in world space.
  if(b.mesh?.matrixAutoUpdate){
    const basis=new T.Matrix3().setFromMatrix4(b.mesh.matrixWorld)
    b.localNormal=b.normal.clone().applyMatrix3(basis.transpose()).normalize()
    b.localAxis=b.axes.axis.clone().applyMatrix3(basis.transpose().invert()).normalize()
  }
}

export class Impacts {
  flakes=new Flakes()
  cuts=new Scoring()
  active=[]
  stones=[]
  clear(){
    this.active.length=this.stones.length=0
    this.cuts.begin()
    this.cuts.finish()
    this.flakes.until=0
    this.flakes.advance(1)
  }
  detail(p){
    if(!this.camera)return 1
    const h=this.viewportHeight??720
    const px=h*this.camera.projectionMatrix.elements[5]*.48/Math.max(.1,p.distanceTo(this.camera.position))
    return T.MathUtils.smoothstep(px,12,32)
  }
  stone(shot,mesh,flares){
    const {time,rockId,eventId,source}=shot
    const held=continuous(shot)
    const b={stone:true,shot,source,rockId,held,start:time,color:tint(shot),model:mesh}
    locateStone(b)
    const {point}=b
    const prior=this.stones.find(b=>b.rockId===rockId&&b.point.distanceToSquared(point)<=.25**2&&time-b.peakAt<.09)
    b.peakAt=prior?.peakAt??time
    b.paired=!!prior
    b.peak=!prior&&!explosive(shot)
    fragments(flares,this.flakes,b,time,this.detail(point),eventId,this.reduced)
    if(prior&&!held){
      prior.refreshed=time
      return
    }
    if(!mesh?.visible&&b.peak)flares.put(1,time,shot,b.color,.045,.38,.22)
    this.stones.push(b)
  }
  strike(hit,flares){
    const {shot,target:v,absorbed,broken,mark,time,direct,eventId}=hit
    const glass=absorbed>0
    const shield=glass&&ripple(v,time,broken,direct&&Math.hypot(shot.vx,shot.vz)>0?{...shot,scatter:null}:shot)
    const n=new T.Vector3(0,1,0)
    const metal=mark&&(Number.isFinite(mark.y)?new T.Vector3().copy(mark):plate(v,shot,direct,n))
    if(mark)surfaces.set(mark,metal)
    const local=shield||metal
    if(!local)return
    if(metal&&n.dot(metal)<0)n.negate()
    if(!n.lengthSq())n.set(0,1,0)
    const point=toWorld(v,local)
    const kind=shot.kind,held=continuous(shot)
    const ongoing=held&&this.active.find(b=>b.target===v&&b.kind===kind&&b.source===shot.source&&time-b.start<.16)
    const near=!broken&&this.active.find(b=>b.target===v&&glass===b.glass&&time-b.peakAt<.09&&
      b.local.distanceToSquared(local)*v.scale*v.scale<=.25**2)
    const paired=!!near||!!ongoing&&!broken
    const peak=!paired&&!explosive(shot)&&direct
    const power=paired?.3:!direct?.39:held?.4+.6*(shot.power??1):1
    const color=glass?ice:tint(shot)
    const spot={x:point.x,height:point.y,z:point.z}
    if(kind==='emp')flares.put(2,time,spot,violet,.31,2.7)
    if(glass&&peak)flares.put(1,time,spot,color,.045,.58,.31)
    const b={start:time,local,point,target:v,power,glass,broken,kind,source:shot.source,
      peak,peakAt:near?.peakAt??time,paired,color,direct,metal,normal:n,
      top:metal&&direct&&shot.lane!=='side'&&!!shot.lane}
    if(metal){
      const normal=n.clone().applyQuaternion(attitude(v))
      const axes=impactAxes(shot,normal)
      const platePoint=toWorld(v,metal)
      const delay=glass?.035:0
      platePoint.x+=v.vx*delay;platePoint.z+=v.vz*delay
      b.axis=axes.axis.clone().applyQuaternion(attitude(v).invert())
      b.grazing=axes.grazing
      fragments(flares,this.flakes,{...b,point:platePoint,normal,axes},time+delay,this.detail(point),eventId,this.reduced)
    }
    if(ongoing){Object.assign(ongoing,b);return}
    if(direct&&!held&&kind!=='rail'){
      b.tail={...shot,age:shot.age??0,contact:new T.Vector3(shot.x,shot.height??.41,shot.z)}
    }
    this.active.push(b)
  }
  advance(t,lamps,tails,shades,beams=[]){
    this.flakes.advance(t)
    this.cuts.begin()
    let lights=0
    const lamp=(p,n,color,power)=>{
      if(lights>=3||power<.007)return
      shades?.[lights].setRGB(...color)
      lamps[lights++].set(p.x+n.x*.29,p.y+n.y*.29,p.z+n.z*.29,power>1?1+power:power)
    }
    for(let i=this.stones.length-1;i>=0;i--){
      const b=this.stones[i],{shot,model:mesh}=b
      if(b.held){
        const current=beams.find(s=>s.source===b.source&&s.rockId===b.rockId)
        if(current){
          b.refreshed=t
          if(current.endX!==shot.x||current.endZ!==shot.z||mesh?.matrixAutoUpdate){
            Object.assign(shot,{x:current.endX,z:current.endZ,height:current.endHeight,vx:current.vx,vz:current.vz})
            locateStone(b)
          }
        }else b.held=false
      }
      const age=Math.max(0,t-(b.refreshed??b.start))
      if(age>=.48){this.stones.splice(i,1);continue}
      if(!mesh?.visible)continue
      if(!b.mesh||mesh.geometry!==b.geometry)locateStone(b,b.mesh?b.radial:null)
      if(!b.mesh)continue
      if(mesh.matrixAutoUpdate){
        mesh.updateWorldMatrix(true,false)
        b.normal.copy(b.localNormal).applyNormalMatrix(new T.Matrix3().getNormalMatrix(mesh.matrixWorld))
        b.axes.axis.copy(b.localAxis).transformDirection(mesh.matrixWorld)
      }
      b.point.copy(b.local).applyMatrix4(mesh.matrixWorld)
      const {point,normal,axes}=b
      // An uninterrupted beam keeps the edge hot without restarting the
      // white flash on each render. The local lamp uses this same envelope.
      const peak=flash(b.peak,t-b.start)
      this.cuts.write(point,normal,axes.axis,.19+.37*axes.grazing,age,peak,false,b.color,b.held?.79:1)
      lamp(point,normal,b.held||peak?b.color:copper,peak*1.24+(b.held?.69:.38*(1-age/.48)**2))
    }
    for(let i=this.active.length-1;i>=0;i--){
      const b=this.active[i],age=Math.max(0,t-b.start)
      if(age>=(b.metal?.48+(b.glass?.035:0):.223)){this.active.splice(i,1);continue}
      const p=b.point=toWorld(b.target,b.local)
      if(age<.134&&b.tail){
        const s=b.tail
        s.x=p.x;s.height=p.y;s.z=p.z
        s.fade=age/.134
        s.lift=b.top?.64:0
        tails.push(s)
      }
      const elapsed=age-(b.glass?.035:0)
      if(b.metal&&elapsed>=0){
        const q=attitude(b.target),n=b.normal.clone().applyQuaternion(q)
        const platePoint=toWorld(b.target,b.metal)
        if(b.direct){
          const axis=b.axis.clone().applyQuaternion(q)
          this.cuts.write(platePoint,n,axis,.14+.27*b.grazing,elapsed,flash(b.peak&&!b.glass,elapsed),true,b.color,b.power)
        }
        lamp(platePoint,n,[1.6,.5,.28],b.power*(b.peak&&!b.glass?1.71:.68)*Math.exp(-elapsed*12))
      }else if(b.glass){
        const n=new T.Vector3(p.x-b.target.x,p.y,p.z-b.target.z).normalize()
        lamp(p,n,ice,b.power*.92*Math.exp(-age*15))
      }
    }
    this.cuts.finish()
    return lights
  }
}
