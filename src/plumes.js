import * as T from 'three'
import {noiseVolume} from './noise.js'

// A sample records the outlet's pose, velocity and gas pressure at release.
// Keeping this history through boost and coasting lets a turn shed its old wake.
const lifetime=.9, count=56, step=lifetime/(count-2)
const vertexShader=`
  attribute vec3 drift;
  attribute float emission;
  varying vec2 q;
  varying float force;
  uniform float lag;
  void main(){
    float age=max(0.,uv.y-lag);
    q=vec2(uv.x,age);
    force=emission;
    // The hot core keeps its ejection velocity. As it expands, the dimmer
    // wake becomes entrained in the path left by the ship.
    float travel=.2*(1.-exp(-4.5*age));
    gl_Position=projectionMatrix*viewMatrix*vec4(position+drift*travel,1.);
  }`

const fragmentShader=`
  varying vec2 q;
  varying float force;
  uniform float clock,phase,surge;
  uniform vec3 tint;
  uniform highp sampler3D field;
  void main(){
    float age=q.y;
    float flow=age*2.84-clock*3.68;
    vec3 uvw=vec3(q.x*.129,flow*.18,phase);
    float n=texture(field,uvw).r-.5;
    float m=texture(field,uvw*vec3(3.8,2.86,1.7)+n*.066).r-.5;
    float curl=sin(flow*4.38+phase)*.17+n*.64;
    float x=q.x+curl*age+m*.13;
    // A short pressure front travels down the wake on ignition. It is
    // attached to the emitted row and fades with it even after a cut.
    float front=(age-surge)*17.;
    float wave=exp(-front*front);
    float width=.136+.32*age+.084*force+.095*wave;
    float d=x/width;
    float density=max(0.,.58+n*1.32+m*.63);
    float mist=exp(-d*d*.86)*density;
    float roll=abs(d)-1.36-n*.75;
    float shell=exp(-roll*roll*8.)*max(0.,n+m*.68+.22);
    float wisp=exp(-abs(d+m*.7+curl*.78)*5.)*(.27+m*.64);
    float veil=exp(-x*x*4.)*max(0.,.09+n*.32);
    vec3 edge=tint*tint*1.11+tint*.07;
    vec3 cool=mix(tint,edge,smoothstep(.12,.58,age));
    vec3 hot=mix(tint,vec3(1.),.46);
    vec3 light=cool*(mist*.68+veil)+edge*shell*(.65+wave)+hot*(wisp+wave*mist*.87);
    float decay=pow(max(0.,1.-age),2.32)*smoothstep(.025,.173,age);
    gl_FragColor=vec4(light,force*decay*(1.-smoothstep(.72,1.,abs(q.x))));
  }`

export class Plumes extends T.Group {
  strips=[]
  axis=new T.Vector3()
  pos=new T.Vector3()
  constructor(mounts) {
    super()
    for(const mount of mounts){
      const g=new T.BufferGeometry()
      const buffer=size=>new T.BufferAttribute(new Float32Array(count*2*size),size).setUsage(T.DynamicDrawUsage)
      const attr=buffer(3), drift=buffer(3), power=buffer(1)
      g.setAttribute('emission',power)
      g.setAttribute('drift',drift)
      const uv=[],indices=[]
      for(let i=0;i<count;i++){
        uv.push(-1,i/(count-2),1,i/(count-2))
        const k=i*2
        if(i)indices.push(k-2,k-1,k,k-1,k,k+1)
      }
      g.setIndex(indices)
      g.setAttribute('position',attr)
      g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
      const m=new T.Mesh(g,new T.ShaderMaterial({
        transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,blending:T.AdditiveBlending,
        uniforms:{lag:{value:0},clock:{value:0},surge:{value:-1},field:{value:noiseVolume()},
          phase:{value:mount.x},tint:{value:new T.Color(mount.color)}},
        vertexShader,fragmentShader
      }))
      m.userData.replaceable=true
      m.frustumCulled=false
      this.add(m)
      this.strips.push({attr,drift,power,mount,m,until:-1})
    }
    this.clear()
  }
  clear(){
    this.last=this.ignition=-1
    this.visible=this.boost=false
  }
  update(mesh,p,t,reducedMotion=false){
    if(!mesh.visible)return this.clear()
    const speed=Math.hypot(p.vx,p.vz)
    const throttle=T.MathUtils.clamp(p.emission??p.thrust??1,0,1)
    const dt=t-this.last
    const reset=this.last<0||dt<0||dt>lifetime||
      Math.hypot(p.x-this.x,p.z-this.z)>.6+dt*Math.max(20,speed*1.5)
    if(reset){
      this.sample=t
      this.ignition=-1
    }else if(!dt)return
    else if(p.overdrive&&!this.boost&&!reducedMotion)this.ignition=t
    this.boost=p.overdrive
    const ticks=Math.floor((t-this.sample)/step+1e-7)
    this.sample+=ticks*step
    this.last=t
    this.x=p.x;this.z=p.z
    mesh.updateMatrixWorld()
    const boost=T.MathUtils.smoothstep(p.flame??0,1.35,2.1)
    const axis=this.axis.set(0,0,1).transformDirection(mesh.matrixWorld)
      .multiplyScalar(9.5+speed*.32+5.4*boost)
    const pos=this.pos
    this.visible=false
    for(const [i,strip] of this.strips.entries()){
      const {mount,attr,drift,power,m}=strip
      const {x,y,z,r}=mount
      const active=!p.disabled&&!(p.engines?.[i]?.hp<=0)
      const strength=active?Math.min(1,Math.max(0,speed-1.29)*.099)*throttle:0
      if(reset)strip.until=-1
      if(strength>0)strip.until=t+lifetime
      m.visible=t<strip.until
      this.visible||=m.visible
      // Feather the last hot gas once, without adding any fresh emission.
      if(!strength&&power.getX(0)>0){
        for(let row=1;row<9;row++){
          const k=row*2
          power.array[k]=power.array[k+1]=power.array[k]*T.MathUtils.smoothstep(row,0,9)
        }
      }
      // Row zero follows the live nozzle. The others lie on a fixed clock,
      // interpolating both edges in world space over skipped ticks.
      if(ticks){
        attr.array.copyWithin((ticks+1)*6,6)
        drift.array.copyWithin((ticks+1)*6,6)
        power.array.copyWithin((ticks+1)*2,2)
      }
      for(let j=0;j<2;j++){
        pos.set(x+(j-.5)*r*3.84,y,z+.054*r).applyMatrix4(mesh.matrixWorld)
        // Include the tangential velocity of a turning stern. The first
        // section of the trail must leave along the bell even in a skid.
        const vx=axis.x+p.vx+(p.omega??0)*(pos.z-p.z)
        const vz=axis.z+p.vz-(p.omega??0)*(pos.x-p.x)
        for(let k=1;k<=ticks;k++){
          const f=T.MathUtils.clamp((t-this.sample+(k-1)*step)/dt,0,1)
          const index=2*k+j
          attr.setXYZ(index,T.MathUtils.lerp(pos.x,attr.getX(j),f),
            T.MathUtils.lerp(pos.y,attr.getY(j),f),T.MathUtils.lerp(pos.z,attr.getZ(j),f))
          drift.setXYZ(index,T.MathUtils.lerp(vx,drift.getX(j),f),
            T.MathUtils.lerp(axis.y,drift.getY(j),f),T.MathUtils.lerp(vz,drift.getZ(j),f))
          power.setX(index,strength?T.MathUtils.lerp(strength,power.getX(j),f):0)
        }
        attr.setXYZ(j,pos.x,pos.y,pos.z)
        drift.setXYZ(j,vx,axis.y,vz)
        power.setX(j,strength)
      }
      if(reset){
        // No manufactured exhaust behind a respawn or warp jump.
        for(let j=1;j<count;j++){
          attr.array.copyWithin(j*6,0,6)
          drift.array.copyWithin(j*6,0,6)
        }
        power.array.fill(0,2)
      }
      const u=m.material.uniforms
      u.lag.value=(step-(t-this.sample))/lifetime
      u.clock.value=reducedMotion?0:t
      u.surge.value=reducedMotion||this.ignition<0?-1:(t-this.ignition)/lifetime
      attr.needsUpdate=drift.needsUpdate=power.needsUpdate=true
    }
  }
}
