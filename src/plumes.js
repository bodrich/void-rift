import * as T from 'three'
import {noiseVolume} from './noise.js'

// Cruise leaves a wake along the flight path. Under boost the bright stream
// is an extension of the exhaust and follows the nozzle's current axis.
const count=47, step=.75/(count-2)
export class Plumes extends T.Group {
  strips=[]
  last=0
  constructor(mounts) {
    super()
    for(const mount of mounts){
      const g=new T.BufferGeometry()
      const attr=new T.BufferAttribute(new Float32Array(count*6),3).setUsage(T.DynamicDrawUsage)
      const power=new T.BufferAttribute(new Float32Array(count*2),1).setUsage(T.DynamicDrawUsage)
      g.setAttribute('emission',power)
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
        uniforms:{lag:{value:0},clock:{value:0},field:{value:noiseVolume()},phase:{value:mount.x},tint:{value:new T.Color(mount.color)}},
        vertexShader:`
          varying vec2 q;
          attribute float emission;
          varying float force;
          uniform float lag;
          void main(){
            q=vec2(uv.x,max(0.,uv.y-lag));
            force=emission;
            gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
          }`,
        fragmentShader:`
          varying vec2 q;
          varying float force;
          uniform float clock,phase;
          uniform vec3 tint;
          uniform highp sampler3D field;
          void main(){
            float age=q.y;
            float flow=clock*1.86-age*2.74;
            float n=texture(field,vec3(q.x*.096,flow*.178,phase)).x-.5;
            float m=texture(field,vec3(q.x*.39,flow*.66,phase*.61)).x-.5;
            float x=q.x+n*.21*age+.08*age*sin(flow*7.+phase);
            float rim=exp(-x*x*9.);
            float lines=exp(-abs(x+.14*sin(phase+q.y*8.+clock*3.))*61.);
            float light=max(0.,.67+n*.74+.24*m);
            float body=pow(max(0.,1.-age),1.81)*smoothstep(.038,.21,age);
            vec3 col=mix(tint*1.23,tint*.49+vec3(.26,.068,.39),smoothstep(.11,.61,age));
            float edge=1.-smoothstep(.74,.99,abs(q.x));
            gl_FragColor=vec4(col,(rim*light+lines*.47)*body*edge*force);
          }`
      }))
      m.userData.replaceable=true
      m.frustumCulled=false
      this.add(m)
      this.strips.push({attr,power,mount,material:m.material})
    }
    this.clear()
  }
  clear(){
    this.last=this.until=-1
    this.visible=false
  }
  update(mesh,p,t){
    const speed=Math.hypot(p.vx,p.vz)
    const throttle=T.MathUtils.clamp(p.emission??p.thrust??1,0,1)
    const dt=t-this.last
    const reset=this.last<0||dt<0||dt>.75||
      Math.hypot(p.x-this.x,p.z-this.z)>.6+dt*Math.max(20,speed*1.5)
    if(reset){this.sample=t;this.until=-1}
    else if(!dt)return
    const ticks=Math.floor((t-this.sample)/step+1e-7)
    this.sample+=ticks*step
    this.last=t
    this.x=p.x;this.z=p.z
    mesh.updateMatrixWorld()
    const pos=new T.Vector3()
    const axis=p.overdrive?new T.Vector3(0,0,1).transformDirection(mesh.matrixWorld):null
    for(const [i,strip] of this.strips.entries()){
      const {mount,attr,power,material}=strip
      const {x,y,z,r}=mount
      const active=!p.disabled&&!(p.engines?.[i]?.hp<=0)
      const strength=active?Math.max(0,speed-1.29)*.085*throttle:0
      if(strength>0)this.until=t+.75
      // Row zero follows the live nozzle. Rows 1…46 lie on a fixed clock,
      // interpolating both edges in world space over skipped ticks.
      if(ticks){
        if(!axis)attr.array.copyWithin((ticks+1)*6,6)
        power.array.copyWithin((ticks+1)*2,2)
      }
      for(let j=0;j<2;j++){
        pos.set(x+(j-.5)*r*2.46,y,z+.054*r).applyMatrix4(mesh.matrixWorld)
        for(let k=1;k<=ticks;k++){
          const f=T.MathUtils.clamp((t-this.sample+(k-1)*step)/dt,0,1)
          if(!axis)attr.setXYZ(2*k+j,T.MathUtils.lerp(pos.x,attr.getX(j),f),
            T.MathUtils.lerp(pos.y,attr.getY(j),f),T.MathUtils.lerp(pos.z,attr.getZ(j),f))
          power.setX(2*k+j,strength?T.MathUtils.lerp(strength,power.getX(j),f):0)
        }
        attr.setXYZ(j,pos.x,pos.y,pos.z)
        power.setX(j,strength)
        if(axis){
          for(let k=1;k<count;k++){
            const d=speed*(t-this.sample+(k-1)*step)
            attr.setXYZ(2*k+j,pos.x+axis.x*d,pos.y+axis.y*d,pos.z+axis.z*d)
          }
        }
      }
      if(reset){
        if(!axis)for(let j=1;j<count;j++)attr.array.copyWithin(j*6,0,6)
        power.array.fill(strength)
      }
      material.uniforms.lag.value=(step-(t-this.sample))/.75
      material.uniforms.clock.value=t
      attr.needsUpdate=power.needsUpdate=true
    }
    this.visible=t<this.until&&mesh.visible
  }
}
