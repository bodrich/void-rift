import * as T from 'three'

// All pieces in a batch share one geometry and clock. A ring limits both
// storage and draw cost during sustained fire, including delayed emissions.
export class ImpactParticles extends T.Mesh{
  first=0
  until=0
  dirty=false
  constructor(base,capacity,material){
    const g=new T.InstancedBufferGeometry()
    g.setIndex(base.index)
    g.setAttribute('position',base.attributes.position)
    for(const name of ['origin','speed','shape']){
      g.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage))
    }
    g.instanceCount=0
    super(g,new T.ShaderMaterial({...material,uniforms:{clock:{value:0},...material.uniforms}}))
    this.frustumCulled=this.visible=false
  }
  emit(start,point,velocity,life,x,y,z,w){
    const {origin,speed,shape}=this.geometry.attributes,i=this.first
    origin.setXYZW(i,point.x,point.y,point.z,start)
    speed.setXYZW(i,velocity.x,velocity.y,velocity.z,life)
    shape.setXYZW(i,x,y,z,w)
    this.geometry.instanceCount=Math.max(i+1,this.geometry.instanceCount)
    this.first=(i+1)%origin.count
    this.until=Math.max(this.until,start+life)
    this.dirty=true
  }
  reset(){
    this.geometry.instanceCount=this.first=this.until=0
    this.dirty=this.visible=false
  }
  advance(t){
    if(t>this.until)this.reset()
    this.visible=this.geometry.instanceCount>0
    this.material.uniforms.clock.value=t
    if(this.dirty){
      for(const key of ['origin','speed','shape'])this.geometry.attributes[key].needsUpdate=true
      this.dirty=false
    }
  }
}
