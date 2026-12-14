import * as T from 'three'
import {patrolPose,patrolRules,MAX_PATROL} from './patrol.js'

import {patrolProfile,patrolProfiles,patrolProjects} from './patrol-profiles.js'

const ease=T.MathUtils.smoothstep
const capacity=Object.keys(patrolRules).length*MAX_PATROL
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
  const {length,beam:width}=patrolProfile(body)??{length:7,beam:6}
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

// One instanced batch per silhouette. Keep duties and missing nozzles on
// the instance, so a change of cargo never needs a second geometry.
let distantMaterial
const ranks={brace:1,relay:2,pole:3}
function silhouettes(kind){
  const vertices=[],tones=[],profile=patrolProjects[kind]??patrolProfiles[kind]
  function face(tone,...points){
    for(const [x,z,y=0] of points){
      vertices.push(x,y,z)
      tones.push(tone)
    }
  }
  // Draw each adjacent pair as its own convex strip. A fan from the
  // centre would bridge the open bays in the cruiser and scout.
  function strip(rows,sign,tone){
    if(!rows)return
    let previous
    for(const [z,w,lo,h,x=0] of rows){
      const a=[x*sign-w,z,profile.id?h:h*.55],b=[x*sign+w,z,h]
      const l=[a[0],z,lo],r=[b[0],z,lo]
      if(previous){
        face(tone,previous[0],previous[1],a)
        face(tone,a,previous[1],b)
        if(profile.id&&tone<2){
          face(0,previous[0],a,l,l,previous[2],previous[0])
          face(0,previous[1],b,r,r,previous[3],previous[1])
        }
      }
      previous=[a,b,l,r]
    }
  }
  if(profile.id){
    for(const [i,rows] of profile.strips.entries())strip(rows,1,i?1:0)
    for(const path of profile.seams)strip(path.map(([x,y,z])=>[z,.069,0,y,x]),1,2)
    const [x,y,z]=profile.bridgeSeat
    // Two crossbars, a vertical relay or a command fin above the bridge.
    for(const s of [-1,1])face(7,[x+s*.47,z-.4,y+.54],[x+s*.22,z-.4,y+.54],[x+s*.33,z+.4,y+.6])
    face(8,[x-.28,z-.14,y+.52],[x+.28,z-.14,y+.52],[x,z+.24,y+1.25])
    face(9,[x-.27,z+.46,y+.61],[x+.27,z+.46,y+.61],[x,z-.48,y+1.27])
    face(10,[x-.22,z,y+.73],[x+.22,z,y+.73],[x,z+.44,y+.73])
    if(profile.cargoSeat){
      const [u,v,w]=profile.cargoSeat
      for(const dz of [-.55,0,.55])strip([[w+dz-.2,.42,0,v+.53,u],[w+dz+.2,.42,0,v+.53,u]],1,11)
    }
  }else{
    strip(profile.core,1,0)
    for(const s of [-1,1]){
      strip(profile.wing,s,1)
      strip(profile.bridge,s,0)
      strip(profile.aft,s,0)
    }
  }
  for(const [i,[x,y,z,r]] of profile.drives.entries()){
    const end=z+.068*r
    face(profile.id?3+i:3,[x-r,end,y],[x+r,end,y],[x,end-1.7*r,y+r])
  }
  if(!profile.id){
    const prow=profile.core[0][0]*.78
    face(2,[0,prow,.71],[-.27,.22,.87],[.27,.22,.87])
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geo.setAttribute('tone',new T.Float32BufferAttribute(tones,1))
  const mat=distantMaterial??=new T.ShaderMaterial({
    transparent:true,side:T.DoubleSide,forceSinglePass:true,depthWrite:false,
    vertexShader:`
      attribute float tone;
      varying vec4 paint;
      void main(){
        float role=floor(instanceColor.g*.5),detail=instanceColor.g-2.*role;
        float mask=floor(instanceColor.b*.5),power=instanceColor.b-2.*mask;
        vec3 c=mix(vec3(.18,.047,.07),vec3(.53,.23,.2),min(1.,tone));
        if(tone==2.) c=vec3(1.35,.08,.21);
        float alpha=instanceColor.r;
        if(tone>=3.&&tone<6.){
          c=vec3(1.71,.13,.024);
          alpha*=power*detail*mod(floor(mask/exp2(tone-3.)),2.);
        }
        if(tone>=7.){
          c=tone>9.?vec3(1.82,.61,.12):vec3(1.46,1.42,.9);
          alpha*=tone==6.+role?detail:0.;
        }
        paint=vec4(mix(vec3(.79,.18,.19),c,detail),alpha);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:'varying vec4 paint;void main(){gl_FragColor=paint;}'
  })
  const batch=new T.InstancedMesh(geo,mat,profile.id?Object.keys(patrolRules).length:capacity)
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
    this.batches=Object.fromEntries(Object.keys({...patrolProfiles,...patrolProjects}).map(k=>[k,silhouettes(k)]))
    const geo=new T.BufferGeometry()
    for(const [k,n] of [['position',3],['energy',2]])geo.setAttribute(k,
      new T.BufferAttribute(new Float32Array(capacity*n),n).setUsage(T.DynamicDrawUsage))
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
    for(const b of Object.values(this.batches)){b.count=0;b.visible=false}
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
        const m=this.batches[e.projectId??e.classId],i=m.count++
        const pen=this.pen
        pen.position.set(pose.x,0,pose.z)
        pen.rotation.set(e.pitch,pose.angle+Math.PI,e.bank,'YXZ')
        pen.scale.setScalar(e.scale)
        pen.updateMatrix()
        m.setMatrixAt(i,pen.matrix)
        const role=ranks[e.ticket?.commander]??(e.role==='courier'?4:e.role==='hauler'?5:0)
        const live=e.engines.reduce((bits,o,j)=>bits|(o.hp>0?1<<j:0),0)
        const mask=e.disabled?0:e.projectId?live:Number(!!live)
        m.setColorAt(i,this.ink.setRGB((1-detail.fade)*ease(pixels,1.5,4),
          detail.mid+role*2,mask*2+.66+.34*Math.max(0,Math.min(1,e.thrust))))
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
      if(b.count)b.visible=b.instanceColor.needsUpdate=b.instanceMatrix.needsUpdate=true
    }
    this.lights.geometry.setDrawRange(0,n)
    energy.needsUpdate=position.needsUpdate=true
    return this.visibleShips
  }
}
