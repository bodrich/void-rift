import {frames,patrolPose} from './patrol.js'
import {track,ready,muzzle,discharge} from './traverse.js'
import {deckProfile,turretProfile} from './clearance.js'
import {HOSTILE_RANGE,hostileLife,PRIMARY,rayLimit,rayContact} from './arsenal.js'
import {distance,fromLocal,heading,turn,intercept,integrate,clamp,surface} from './flight.js'

import {patrolProfile,patrolProfiles} from './patrol-profiles.js'
const forward=[[-1.49,1.08,-.94],[1.49,1.08,-.94],[0,1.36,1.71]]
const towers=[[-1.37,1.08,-2.14],[1.37,1.08,-2.14],[0,1.38,1.71],[-2.15,1.26,.21],[2.15,1.26,.21]]
const bows={scout:[.47,.06,-3.48],frigate:[0,.18,-5.18],corvette:[1.83,0,-4.04],cruiser:[0,.16,-7.16]}
const arc=[[-56,132],[-132,56],[88,272],[23,164],[-164,-23]]
const elevate=()=>.046
export function configureRaider(body,blueprint,projectId=blueprint.projectId){
  const {classId,role,guns}=blueprint,{scale:baseScale,shield,hp,cost}=frames[classId]
  const scale=blueprint.scale??baseScale
  const profile=patrolProfile({classId,projectId})
  const mass=cost**2*.6+1,sections=profile.contact.map(q=>q.map(n=>n*scale))
  const extent=Math.max(...sections.map(([d,r,x=0])=>Math.hypot(d,x)+r))
  const [offset,y,z]=bows[classId]
  const ports=guns.map((kind,i)=>{
    const point=profile.bows?.[i]??[i?offset:-offset,y,z]
    return {kind,x:point[0],y:point[1],z:point[2],cooldown:i*.24,duration:0}
  })
  if(projectId){
    for(const [i,[x,y,z,r]] of profile.drives.entries())Object.assign(body.engines[i],{x,y,z,r,radius:r*1.21})
    for(const [i,[x,y,z,r]] of profile.rcs.entries())Object.assign(body.rcs[i],{x,y,z,r,radius:r*1.23,dx:Math.sign(x),dz:0})
  }
  const deck=blueprint.turrets.length&&deckProfile(body.kind,{classId,projectId})
  const turrets=blueprint.turrets.map((model,index)=>{
    const [x,y,z]=(profile.mounts??(classId==='cruiser'?towers:forward))[index]
    const rig=turretProfile('player',{kind:model||'empty'})
    const [minYaw,maxYaw]=arc[index].map(a=>a*Math.PI/180)
    const yaw=clamp(index===2?Math.PI:0,minYaw,maxYaw)
    const hp=model?(cost>2?48:30):0
    return {x,y,z,index,model,rig,hp,max:hp,r:.42,radius:.64,empty:!model,type:'turret',
      yaw,home:yaw,minYaw,maxYaw,angle:body.angle+yaw,axis:y+rig.trunnion,
      elevation:elevate(),liftAt:elevate,deck,port:0,kick:0,cooldown:index*.37}
  })
  return Object.assign(body,{classId,projectId,role,guns,ports,spin:body.spin??1,sections,scale,mass,hp,max:hp,shield,shieldMax:shield,
    // Keep sensor activation tied to the longitudinal hull, independent of
    // the greater swept radius needed to collide with an outboard wing.
    sensorReach:-patrolProfiles[classId].nose*scale,
    extent,r:Math.max(...sections.map(([,r,x=0])=>Math.abs(x)+r)),inertia:mass*extent*extent*.34,
    yawRate:frames[classId].turn/(body.kind==='scout'?1.71:.74),
    turrets,parts:[...turrets.filter(t=>!t.empty),...body.engines,...body.rcs]})
}

// NPCs use the same projectile, impulse and interception paths as the pilot.
// Slower firing intervals give a lone mining ship time to break contact.
const guns={
  gatling:{cycle:.36,speed:26,damage:3.3,color:0xffac64},
  pulse:{cycle:.92,speed:38,damage:4.7,color:0xff3e82},
  flak:{cycle:1.7,speed:24,damage:2,color:0xff9f58},
  plasma:{cycle:4,speed:17,damage:28,color:0xff6327},
  beam:{cycle:3.1,damage:17,color:0xff285c},
  cutter:{cycle:1.72,damage:32,color:0xff7841},
  bullet:{cycle:.86,speed:24,damage:3.4,color:0xffad5a,r:.094,shieldFactor:.6},
  laser:{cycle:1.24,speed:38,damage:5.1,color:0xff316b,r:.11,shieldFactor:1.5},
  // Missiles accelerate, so estimate flight time and lead above launch speed.
  missile:{cycle:4,speed:8,flightSpeed:22,damage:13,color:0xff8836,r:.17,blast:1.9}
}
function fire(game,e,origin,angle,model){
  const spec={...PRIMARY[model],...guns[model]}
  const height=origin.height,slope=origin.slope??0
  const count=model==='flak'?5:1
  for(let j=0;j<count;j++){
    const a=angle+(j-(count-1)/2)*.078
    const shot={...origin,...spec,kind:model==='laser'?'pulse':model,angle:a,friend:false,age:0,
      vx:Math.sin(a)*spec.speed+e.vx,vz:Math.cos(a)*spec.speed+e.vz,vy:slope*spec.speed,
      departure:height,slope,target:model==='missile'?game.player:undefined,shooter:e.id,time:game.time}
    shot.life=hostileLife(shot)
    game.shots.push(shot)
    if(j===(count-1)/2)game.emit('muzzle',shot)
  }
}
function ray(game,gun,origin,angle,dt,e){
  const type=gun.kind,spec=guns[type]
  const dx=Math.sin(angle),dz=Math.cos(angle),{r,shieldFactor}=PRIMARY[type]
  const limit=rayLimit(game,origin,angle,HOSTILE_RANGE,r)
  const hit=intercept(origin,dx,dz,game.player,r,limit.range)
  const d=Math.min(limit.range,hit)
  const shot={...origin,kind:type,friend:false,color:spec.color,age:gun.duration,power:.73,
    source:e.id+'/'+e.ports.indexOf(gun),shooter:e.id,time:game.time,
    endX:origin.x+d*dx,endZ:origin.z+d*dz,endHeight:.5,vx:dx*30,vz:dz*30}
  game.beams.push(shot)
  if(!gun.duration)game.emit('muzzle',shot)
  rayContact(game,shot,limit.blocker,hit<Infinity?game.player:null)
  // Apply nine pulses per sweep. Damage and audio cues stay independent
  // of the simulation frequency, even across a mid-beam save.
  const pulse=.08
  const tick=Math.floor((gun.duration+dt)/pulse)-Math.floor(gun.duration/pulse)
  if(hit<Infinity&&tick)game.damage(game.player,{...shot,x:shot.endX,z:shot.endZ,damage:pulse*spec.damage,shieldFactor})
  gun.duration+=dt
  if(gun.duration>=.72){gun.duration=0;gun.cooldown=spec.cycle}
}
function lead(e,p,aim,time){
  return {x:aim.x+(p.vx-e.vx)*time,z:aim.z+(p.vz-e.vz)*time}
}
export function batteries(game,e,dt,target){
  const p=game.player
  let fired=false
  for(const gun of e.ports){
    if(gun.cooldown>0)continue
    const origin={...fromLocal(e,gun),height:gun.y*e.scale}
    // Once emitted, a sweep keeps its world heading even if the target
    // vanishes behind a rock. It still clips against real obstacles.
    if(gun.duration){
      ray(game,gun,origin,gun.course??e.angle,dt,e)
      if(!gun.duration)delete gun.course
      continue
    }
    if(!target)continue
    const spec=guns[gun.kind],d=distance(origin,target)
    const aim=spec.speed?lead(e,p,target,d/spec.speed*.82):target
    const delta=turn(e.angle,heading(origin,aim))
    if(Math.abs(delta)>.19||game.blocked(origin,target))continue
    const angle=e.angle+clamp(delta,-.123,.123)
    fired=true
    if(!spec.speed){gun.course=angle;ray(game,gun,origin,angle,dt,e)}
    else{fire(game,e,origin,angle,gun.kind);gun.cooldown=spec.cycle}
  }
  if(!target)return false
  for(const t of e.turrets){
    if(!t.hp)continue
    const spec=guns[t.model],speed=spec.flightSpeed??spec.speed
    const goal=lead(e,p,target,distance(fromLocal(e,t),target)/speed*.75)
    track(e,t,dt,goal,e.kind==='heavy'?1.36:2.3)
  }
  for(const t of e.turrets){
    if(!t.hp||t.cooldown||!ready(e,t,0,t.model==='missile'))continue
    const m=muzzle(e,t)
    if(game.blocked(m,target))continue
    fire(game,e,m,m.angle,t.model)
    discharge(t)
    t.cooldown=guns[t.model].cycle
    fired=true
  }
  if(fired)game.emit('hostile',e)
  return fired
}

export function reloadRaider(e,dt){
  e.gun=Math.max(0,e.gun-dt)
  for(const gun of e.ports)gun.cooldown=Math.max(0,gun.cooldown-dt)
  for(const gun of e.turrets)gun.cooldown=Math.max(0,gun.cooldown-dt)
}

function evade(game,e,bearing){
  // Detect before the nose reaches the boulder, including when turning.
  for(const o of game.obstacles(e,e,e.extent+6)){
    const gap=distance(e,o)-o.r-e.extent
    if(gap<4&&Math.cos(heading(e,o)-bearing)>.35)return heading(e,o)+e.spin*1.89
  }
  return bearing
}
export function raiderAttack(game,g,e,dt){
  const p=game.player,aim=surface(p,e)
  reloadRaider(e,dt)
  const d=aim.distance-e.extent*.66,course=heading(e,aim),spec=frames[e.classId]
  const flank=e.role==='flank'||e.classId==='cruiser'
  const leader=g.id==='R7'?g.members.find(o=>o.role==='hauler')??g.members[0]:g.members[0]
  const escort=e.role==='escort'&&leader!==e
  const retreat=e.role==='courier'&&g.members.length===1
  const standOff=e.guns.includes('cutter')?1.8:flank?14:7
  const strafe=e.spin*clamp((standOff+4-d)*.23,0,1)
  let bearing=course,power=clamp((d-standOff)*.14,-.27,1)
  if(retreat){
    bearing=distance(e,g)>28?heading(e,g):course+Math.PI;power=.97
  }else if(e.role==='hauler'){
    bearing=heading(e,patrolPose(g,e.index,game.time+3));power=.43
  }else if(escort&&distance(e,leader)>15){
    bearing=heading(e,leader);power=.92
  }else if(e.role==='guard'&&distance(e,g)>g.r+15){
    bearing=heading(e,g);power=.6
  }else if(flank&&d<standOff+5){
    bearing+=e.spin*1.2;power=.5
  }else if(e.role==='recon'&&d<3&&!e.guns.includes('cutter')){
    bearing+=e.spin*2.35;power=.97
  }else if(e.role==='interceptor'){
    bearing=heading(e,lead(e,p,aim,.6))
  }
  bearing=evade(game,e,bearing)
  const delta=turn(e.angle,bearing),limit=spec.speed/(e.kind==='heavy'?4.25:6.3)
  integrate(e,dt,power*limit*Math.max(.1,Math.cos(delta)),clamp(delta*1.65-e.omega*.39,-1,1),
    strafe*(flank?.37:.68),false,false)
  if(!e.gun&&!retreat&&!game.safe)batteries(game,e,dt,aim)
}

// Let a collector turn to inspect an abandoned container as it passes.
// Keeping its centre on the swept path protects both the other hulls and
// the pilot's tractor path. A marked or reserved drop is never a target.
export function inspectScrap(game,e){
  const c=game.campaign
  let closest,d=13
  for(const list of [c.scrap,c.loot])for(const drop of list??[]){
    if(drop.taken||drop.inTransit||drop.marked||drop.quest||drop.item?.type!=='scrap'||
      drop.id===c.target||drop.id===game.target?.id)continue
    const gap=distance(e,drop)
    if(gap<d){closest=drop;d=gap}
  }
  if(closest)e.angle+=clamp(turn(e.angle,heading(e,closest)),-1.32,1.32)*Math.sin(Math.PI*d/13)**2
}
