import * as T from 'three'
import {patrolPose} from './patrol.js'

// Full local length/beam and conservative sphere around the pilot point.
// Keep the latter asymmetric enough to include a long bow and cargo pods.
const hullSize={scout:[6.2,6.1],frigate:[7.9,5.6],corvette:[7.2,6.2],cruiser:[10.2,6.2]}
const outlines={
  scout:[[0,-.85],[.35,-1],[.29,-.36],[1,-.27],[.69,.53],[.27,.35],[0,.79]],
  frigate:[[0,-1],[.31,-.47],[.84,-.56],[1,.04],[.48,.39],[.29,.66],[0,.73]],
  corvette:[[0,-.58],[.59,-1],[.82,-.67],[1,.11],[.89,.71],[.38,.63],[0,.75]],
  cruiser:[[0,-1],[.27,-.85],[.53,-.68],[.89,-.45],[1,.13],[.8,.47],[.39,.27],[0,.45]]
}
const ease=T.MathUtils.smoothstep
const sphere=new T.Sphere(),projection=new T.Matrix4()
export function cameraFrustum(camera,target=new T.Frustum()){
  return target.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
}
export function inFrame(frustum,p){
  sphere.center.set(p.x,p.y||0,p.z)
  sphere.radius=(p.extent??p.r??2)*1.19+.65
  return frustum.intersectsSphere(sphere)
}
const direction=new T.Vector3()
export function screenSpan(camera,height,body,pose=body){
  const [length,width]=hullSize[body.classId]??[7,6]
  const s=Math.sin(pose.angle),c=Math.cos(pose.angle)
  const projected=(dx,dz)=>{
    direction.set(pose.x+dx,0,pose.z+dz).project(camera)
    const x=direction.x,y=direction.y
    direction.set(pose.x-dx,0,pose.z-dz).project(camera)
    return height*.5*Math.hypot((x-direction.x)*camera.aspect,y-direction.y)
  }
  return Math.max(projected(s*body.scale*length*.5,c*body.scale*length*.5),
    projected(c*body.scale*width*.5,-s*body.scale*width*.5))
}
export function detailLevel(pixels,retained){
  const fade=ease(pixels,34,47)
  return {full:pixels>(retained?30:34),fade,pixels,mid:ease(pixels,6,13),light:ease(pixels,.18,1.9)}
}

// One instanced batch per silhouette. Colours in the three channels of
// instanceColor encode transition, deck detail and actual drive activity.
function silhouettes(kind){
  const vertices=[],tones=[],outline=outlines[kind],long=kind==='cruiser'?7.1:kind==='frigate'?5.1:3.8
  function face(tone,...points){
    for(const [x,z,y=0] of points){
      vertices.push(x*3,y,z*long)
      tones.push(tone)
    }
  }
  for(const s of [-1,1]){
    for(let i=1;i<outline.length;i++){
      const a=outline[i-1],b=outline[i]
      face(i%2,[0,0,.88],[s*a[0],a[1]],[s*b[0],b[1]])
    }
    face(2,[0,-.62,.69],[s*.26,.13,.85],[0,.42,.66])
    const stern=outline.at(-1)[1]-.11
    face(3,[.31*s,stern,.39],[0,stern,.32],[.18*s,stern+.44,.03])
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geo.setAttribute('tone',new T.Float32BufferAttribute(tones,1))
  const mat=new T.ShaderMaterial({
    transparent:true,side:T.DoubleSide,forceSinglePass:true,depthWrite:false,
    vertexShader:`
      attribute float tone;
      varying vec4 paint;
      void main(){
        vec3 c=mix(vec3(.18,.047,.07),vec3(.53,.23,.2),tone);
        if(tone==2.) c=vec3(1.35,.08,.21);
        float alpha=instanceColor.r;
        if(tone==3.){c=vec3(1.71,.13,.024);alpha*=instanceColor.b*instanceColor.g;}
        paint=vec4(mix(vec3(.79,.18,.19),c,instanceColor.g),alpha);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:'varying vec4 paint;void main(){gl_FragColor=paint;}'
  })
  const batch=new T.InstancedMesh(geo,mat,160)
  batch.frustumCulled=false
  batch.setColorAt(0,new T.Color())
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
  batch.instanceColor.setUsage(T.DynamicDrawUsage)
  return batch
}
export class Traffic extends T.Group{
  planes=new T.Frustum()
  visibleShips=new Map()
  fading=new WeakSet()
  pen=new T.Object3D()
  ink=new T.Color()
  constructor(){
    super()
    this.batches=Object.fromEntries(Object.keys(hullSize).map(k=>[k,silhouettes(k)]))
    const geo=new T.BufferGeometry()
    for(const [k,n] of [['position',3],['energy',2]])geo.setAttribute(k,
      new T.BufferAttribute(new Float32Array(160*n),n).setUsage(T.DynamicDrawUsage))
    this.lights=new T.Points(geo,new T.ShaderMaterial({
      transparent:true,blending:T.AdditiveBlending,depthWrite:false,
      vertexShader:`
        attribute vec2 energy; varying float power;
        void main(){
          power=energy.x;
          gl_PointSize=energy.y;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        varying float power;
        void main(){
          vec2 q=gl_PointCoord-.5;
          float d=dot(q,q);
          gl_FragColor=vec4(1.,.21,.13,power*(exp(-d*68.)+.41*exp(-d*18.)));
        }`
    }))
    this.lights.frustumCulled=false
    this.add(...Object.values(this.batches),this.lights)
    this.clearTraffic()
  }
  clearTraffic(){
    this.visible=false
    this.visibleShips.clear()
    for(const b of Object.values(this.batches))b.count=0
  }
  update(view,game){
    this.clearTraffic()
    const atlas=game.sector&&(!game.campaign.system||game.campaign.system==='atlas')
    this.visible=!!atlas
    cameraFrustum(view.camera,this.planes)
    const {position,energy}=this.lights.geometry.attributes
    let n=0
    const visit=(e,g)=>{
      if(!e.hp||e.boss)return
      // Remote orbit is sampled at render time, independent of the AI tick.
      const pose=g?.state==='patrol'&&!g.near&&g.route&&!e.ticket?.aid&&!e.neutral?
        patrolPose(g,e.index,game.time):e
      if(atlas&&!inFrame(this.planes,{x:pose.x,z:pose.z,extent:e.extent}))return
      const pixels=screenSpan(view.camera,view.h,e,pose)
      const detail=detailLevel(pixels,this.fading.has(e))
      if(!atlas||!e.classId)Object.assign(detail,{full:true,fade:1})
      if(detail.full)this.fading.add(e)
      else this.fading.delete(e)
      this.visibleShips.set(e,{...detail,pose})
      if(detail.fade>=1||!detail.light)return
      if(pixels>1.5){
        const m=this.batches[e.classId],i=m.count++
        const pen=this.pen
        pen.position.set(pose.x,0,pose.z)
        pen.rotation.set(e.pitch,pose.angle+Math.PI,e.bank,'YXZ')
        pen.scale.setScalar(e.scale)
        pen.updateMatrix()
        m.setMatrixAt(i,pen.matrix)
        m.setColorAt(i,this.ink.setRGB((1-detail.fade)*ease(pixels,1.5,4),detail.mid,
          e.disabled||!e.engines.some(o=>o.hp>0)?0:.66+.34*Math.max(0,e.thrust)))
      }
      if(!e.disabled){
        position.setXYZ(n,pose.x,e.scale*.8,pose.z)
        energy.setXY(n++,detail.light*(1-detail.fade)*(e.neutral?.25:1)*(1.43+.17*Math.cos(game.time*4+e.index)),Math.min(10,4+pixels*.3))
      }
    }
    if(atlas){
      for(const g of game.groups){
        for(const e of g.members)visit(e,g)
        if(g.outbound)visit(g.outbound,g)
      }
    }else for(const e of game.enemies)visit(e)
    for(const b of Object.values(this.batches)){
      if(b.count)b.instanceColor.needsUpdate=b.instanceMatrix.needsUpdate=true
    }
    this.lights.geometry.setDrawRange(0,n)
    energy.needsUpdate=position.needsUpdate=true
    return this.visibleShips
  }
}
