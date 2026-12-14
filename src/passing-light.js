import {Vector3,Vector4,MathUtils} from 'three'
import {driveOrigin} from './drive.js'
import {surface} from './flight.js'

// A single spare lamp may illuminate the nearest facing side of a second
// hull. Losing a line of sight cuts it immediately, unlike a change of rank.
export class PassingLight{
  origin=new Vector4()
  axis=new Vector3()
  clear(){
    this.last=undefined
    this.source=null
    this.level=0
  }
  constructor(){this.clear()}
  update(view,game,rays){
    const {passAxis,passHull,localLights,lightTint}=rays
    const t=game.time+game.resultTime,dt=Math.max(0,t-(this.last??t))
    this.last=t
    passAxis.value.w=0
    const lamps=localLights.value,slot=lamps.length-1
    if(lamps[slot].w||!rays.tracing.value||!view.enemies.size){
      this.level=0;this.source=null
      return
    }
    const {camera,traffic}=view
    let best,current
    for(const [body,mesh] of view.enemies){
      if(!mesh.visible||body.hp<=0||body.disabled)continue
      const pixels=traffic.visibleShips.get(body)?.pixels??32
      const detail=MathUtils.smoothstep(pixels,12,32)
      if(!detail)continue
      const point=driveOrigin(mesh,this.origin,this.axis)
      if(!point.w)continue
      const axis=this.axis
      // Work in XZ for the deck clearance, in 3D for the light cone.
      let hull,score=0,near
      const consider=(other,target)=>{
        if(other===body||other.hp<=0||!target.visible)return
        const dx=target.position.x-point.x,dz=target.position.z-point.z
        if(dx*dx+dz*dz>(5+other.extent)**2)return
        const q=surface(other,point)
        if(q.distance>5)return
        const facing=(dx*axis.x+dz*axis.z)/Math.max(.01,Math.hypot(dx,dz))
        const weight=detail*point.w*(.46+.54*Math.max(0,facing))/(1+q.distance*q.distance)
        if(weight>score){score=weight;hull=target;near=q}
      }
      consider(game.player,view.hero)
      for(const [e,m] of view.enemies)consider(e,m)
      if(!score||body!==this.source&&score<=(best?.score??0))continue
      if(game.blocked?.(point,near)||occluded(game,camera.position,point))continue
      const candidate={body,score,hull,point:point.clone(),axis:axis.clone()}
      if(body===this.source)current=candidate
      if(score>(best?.score??0))best=candidate
    }
    if(!best){this.source=null;this.level=0;return}
    const change=current&&best.score>current.score*1.2
    if(current&&(!change||this.level>0))best=current
    this.level=MathUtils.clamp((current?this.level:0)+(change?-1:1)*dt/.12,0,1)
    this.source=best.body
    const q=best.point,a=best.axis
    passAxis.value.set(a.x,a.y,a.z,1)
    passHull.value.copy(best.hull.position)
    lamps[slot].set(q.x,q.y,q.z,Math.min(.99,q.w*.73)*this.level)
    lightTint.value[slot].setRGB(1,.061,.18)
  }
}

function occluded(game,eye,q){
  const dx=q.x-eye.x,dy=q.y-eye.y,dz=q.z-eye.z
  const dd=dx*dx+dy*dy+dz*dz
  for(const o of game.obstacles(eye,q)){
    const x=o.x-eye.x,y=-eye.y,z=o.z-eye.z
    const u=(x*dx+y*dy+z*dz)/dd
    if(u>0&&u<1&&x*x+y*y+z*z-u*u*dd<o.r*o.r)return true
  }
  return false
}
