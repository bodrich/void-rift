import * as T from 'three'
import {hullGeometry} from './hulls.js'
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
export function plate(v,shot,direct=true){
  const q=new T.Vector3(shot.x-v.x,shot.height??.41,shot.z-v.z)
    .applyQuaternion(attitude(v).invert()).divideScalar(v.scale)
  const vertices=hullGeometry(v.kind).attributes.position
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
    if(d<min){min=d;best.copy(sample)}
  }
  return best
}

const random=Math.random
const ice=[.035,.67,1.9],violet=[.67,.19,1.8],amber=[1.9,.47,.041],hot=[1.68,.95,.31]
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
      transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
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
          p+=origin.xyz+speed.xyz*(1.-exp(-dt*1.18))*.847;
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
          vec3 key=mix(metal*(.96-edge*.47),pane,glass);
          gl_FragColor=vec4(key*(1.-t)*(.78+.22*cos(seed*72.+t*27.)),1.);
        }`
    }))
    this.renderOrder=4
    this.frustumCulled=this.visible=false
  }
  addChip(start,point,velocity,glass,size,life){
    const {origin,speed,shape}=this.geometry.attributes,i=this.first
    origin.setXYZW(i,point.x,point.y,point.z,start)
    speed.setXYZW(i,velocity.x,velocity.y,velocity.z,life)
    shape.setXYZW(i,Number(glass),random(),size,random()*6.28)
    this.geometry.instanceCount=Math.max(i+1,this.geometry.instanceCount)
    this.first=(i+1)%count
    this.until=Math.max(this.until,start+life)
    this.dirty=true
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

// Several dozen sparks share one instanced draw with muzzle flashes and debris.
// A narrow fan tracks the incoming pulse, a grazing fan skips across the hull.
function eject(flares,flakes,time,point,heading,hit,power){
  const {target:v,broken,absorbed}=hit
  const glass=absorbed>0,plasma=hit.shot.kind==='plasma'
  const energy=plasma?1.48:broken?1.25:1
  const size=energy*Math.sqrt(power)*.89
  const p={x:point.x,height:point.y,z:point.z}
  const hue=glass?ice:amber
  flares.put(4,time,p,hue,.215*energy,size)
  if(!glass)flares.put(4,time,p,ice,.093,size*.57)
  const count=Math.ceil((glass?27:62)*energy*power)
  const side=random()>.5?1:-1
  for(let i=0;i<count;i++){
    const jet=i%4===0,fast=jet||i%11===1
    const phi=heading+(jet?side*1.38:0)+(random()-.5)*(jet?.49:3.24)
    const lift=jet?.51+random()*.35:.07+(random()-.31)*1.89
    const speed=(fast?11+random()*17:1.87+random()*10)*energy
    const velocity=new T.Vector3(Math.sin(phi),lift,Math.cos(phi)).normalize().multiplyScalar(speed)
    velocity.x+=v.vx*.81;velocity.z+=v.vz*.81
    const color=glass?(random()<.62?ice:violet):(random()<.31?hot:amber)
    const duration=fast?.135+random()*.22:.19+random()*.59
    flares.put(3,time+random()*(fast?.022:.081),p,color,duration,velocity.x,velocity.y,velocity.z)
    if(i%5===0&&!glass){
      flakes.addChip(time+random()*.047,point,velocity.multiplyScalar(.48),false,(.037+random()*.102)*energy,.54+random()*.48)
    }
  }
  if(!broken)return
  // Start detached cells along the outside of the bubble, not at its centre.
  const axis=new T.Vector3(point.x-v.x,point.y,point.z-v.z).normalize()
  for(let i=0;i<46;i++){
    const dir=new T.Vector3().randomDirection().addScaledVector(axis,.44).normalize()
    const position=dir.clone().multiplyScalar(3.77*v.scale)
    position.y*=.71;position.x+=v.x;position.z+=v.z
    const velocity=dir.clone().multiplyScalar(1.9+random()*7.6)
    velocity.x+=v.vx;velocity.z+=v.vz
    const delay=(1-dir.dot(axis))*.078+random()*.052
    flakes.addChip(time+delay,position,velocity,true,v.scale*(.086+random()*.31),.34+random()*.49)
  }
}

export class Impacts {
  flakes=new Flakes()
  active=[]
  clear(){
    this.active.length=0
    this.flakes.until=0
    this.flakes.advance(1)
  }
  strike(hit,flares,blasts){
    const {shot,target:v,absorbed,broken,mark,time,direct}=hit
    const glass=absorbed>0
    const shield=glass&&ripple(v,time,broken,shot)
    // A precise hit was already raycast against the moving 3D silhouette,
    // including protruding barrels. Preserve its local point and dispersion.
    const metal=mark&&(Number.isFinite(mark.y)?new T.Vector3().copy(mark):plate(v,shot,direct))
    if(mark)surfaces.set(mark,metal)
    const local=broken&&metal?metal:shield||metal
    if(!local)return
    const point=toWorld(v,local)
    // Treat near-simultaneous barrels as one large impact with two tails.
    const pair=this.active.find(b=>b.target===v&&time-b.start<.059)
    const paired=pair&&pair.point.distanceToSquared(point)<1.8
    const power=!direct?.52:paired&&!broken?.31:pair?.66:1
    const heading=direct?Math.atan2(-shot.vx,-shot.vz):Math.atan2(shot.x-v.x,shot.z-v.z)
    eject(flares,this.flakes,time,point,heading,hit,power)
    if(metal&&!paired&&v.hp>0){
      const p=toWorld(v,metal)
      const yaw=heading+(random()-.5)*1.54
      const jet=new T.Vector3(Math.sin(yaw),shot.lane==='side'?.46:1.24,Math.cos(yaw)).normalize()
      const size=(shot.kind==='plasma'?2.47:1.31+random()*.42)*Math.sqrt(power)
      blasts.ignite({x:p.x,height:p.y,z:p.z,jet,vx:v.vx*2.85+jet.x*4.91,
        vy:jet.y*1.51,vz:v.vz*2.85+jet.z*4.91},size,.46+random()*.13,.012)
    }
    const tail=direct&&!['rail','beam','cutter'].includes(shot.kind)?{...shot,contact:new T.Vector3(shot.x,shot.height,shot.z)}:null
    this.active.push({start:time,local,point,target:v,tail,power,glass,broken,
      top:metal&&direct&&shot.lane!=='side'&&!!shot.lane})
  }
  advance(t,lamps,tails){
    this.flakes.advance(t)
    let lights=0
    for(let i=this.active.length-1;i>=0;i--){
      const b=this.active[i],age=Math.max(0,t-b.start)
      if(age>.24){this.active.splice(i,1);continue}
      const p=b.point=toWorld(b.target,b.local)
      if(age<.134&&b.tail){
        const s=b.tail
        s.x=p.x;s.height=p.y;s.z=p.z
        s.fade=age/.134
        s.lift=b.top?.64:0
        tails.push(s)
      }
      if(lights>=3)continue
      const watts=(b.broken?3.6:2.1)*b.power*Math.exp(-age*15.)
      lamps[lights++].set(p.x,p.y+.32,p.z,b.glass?Math.min(1,watts*.46):1.+watts)
    }
    return lights
  }
}
