import * as T from 'three'
import {noiseVolume} from './noise.js'

// Each pair of vertices is left at the former nozzle position, so the wake
// curves with the actual path of the drive instead of rotating with the hull.
const count=46
export class Plumes extends T.Group {
  strips=[]
  last=0
  constructor(mounts) {
    super()
    for(const mount of mounts){
      const g=new T.BufferGeometry()
      const attr=new T.BufferAttribute(new Float32Array(count*6),3).setUsage(T.DynamicDrawUsage)
      const uv=[],indices=[]
      for(let i=0;i<count;i++){
        uv.push(-1,i/(count-1),1,i/(count-1))
        const k=i*2
        if(i)indices.push(k-2,k-1,k,k-1,k,k+1)
      }
      g.setIndex(indices)
      g.setAttribute('position',attr)
      g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
      const m=new T.Mesh(g,new T.ShaderMaterial({
        transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,blending:T.AdditiveBlending,
        uniforms:{force:{value:0},clock:{value:0},field:{value:noiseVolume()},phase:{value:mount.x},tint:{value:new T.Color(mount.color)}},
        vertexShader:`
          varying vec2 q;
          void main(){
            q=uv;
            gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
          }`,
        fragmentShader:`
          varying vec2 q;
          uniform float force,clock,phase;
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
      this.strips.push({attr,mount,material:m.material})
    }
    this.clear()
  }
  clear(){
    this.last=-1
    this.visible=false
  }
  update(mesh,p,t){
    const speed=Math.hypot(p.vx,p.vz)
    this.visible=speed>1.29&&mesh.visible
    mesh.updateMatrixWorld()
    const save=t-this.last>.015
    const pos=new T.Vector3()
    for(const [i,strip] of this.strips.entries()){
      const {mount,attr,material}=strip
      const {x,y,z,r}=mount
      if(save)attr.array.copyWithin(6,0,-6)
      for(let j=0;j<2;j++){
        pos.set(x+(j-.5)*r*3.12,y,z+.051).applyMatrix4(mesh.matrixWorld)
        attr.setXYZ(j,pos.x,pos.y,pos.z)
      }
      if(this.last<0) for(let j=1;j<count;j++)attr.array.copyWithin(j*6,0,6)
      material.uniforms.force.value=p.disabled||p.engines?.[i]?.hp<=0?0:Math.max(0,speed-1.29)*.085
      material.uniforms.clock.value=t
      attr.needsUpdate=true
    }
    if(save)this.last=t
  }
}
