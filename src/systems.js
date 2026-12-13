import {capitalFrame} from './hull-catalog.js'
import {shipSpec,FLEET} from './fleet.js'
// Ship-local coordinates, shared with the geometry builders. +X is starboard,
// -Z points to the bow. A layout entry contains [x, y, z, nozzle radius].
export const MOUNTS={
  player:FLEET.frigate.mounts,
  heavy:[[-1.56,.99,-.74],[1.56,.99,-.74]],
  scout:[[0,.83,-.76]]
}

export const mountLayout=(kind,loadout)=>kind==='player'?shipSpec(loadout).mounts:MOUNTS[kind]
export function engineLayout(kind,nozzles=4,fit){
  if(kind==='scout')return [[0,0,2.66,.765],[-1.295,0,1.841,.312],[1.295,0,1.841,.312]]
  if(kind==='heavy')return [[0,0,2.66,.765],[-1.82,0,3.062,.53],[1.82,0,3.062,.53]]
  if(nozzles===0)return []
  const spec=shipSpec(fit)
  if(spec.ringDrive){
    // Keep each replaceable nozzle inside the common bell, including its collar.
    const [orbit,r]={2:[.7,.548],4:[.8,.44],8:[1.02,.296]}[nozzles]
    return Array.from({length:nozzles},(_,i)=>{
      const a=(2*i+1)*Math.PI/nozzles
      return [orbit*Math.sin(a),orbit*Math.cos(a),5.56,r]
    })
  }
  const narrow=capitalFrame(spec)
  return [-1,1].flatMap(s=>{
    if(narrow&&nozzles===2)return [[s*1.71,0,5.74,.846]]
    if(narrow&&nozzles===8)return [[s*.37,0,5.43,.27],[s*1.07,0,5.44,.27],
      [s*1.77,0,5.71,.288],[s*2.47,0,5.71,.288]]
    if(nozzles===2)return [[s*2.087,0,5.74,.846]]
    if(nozzles===8)return [[s*.47,0,5.43,.299],[s*1.17,0,5.44,.299],
      [s*1.914,0,5.71,.322],[s*2.68,0,5.71,.322]]
    return [[s*.719,-.066,5.27,.571],[s*2.087,.019,5.585,.687]]
  })
}

export function rcsLayout(kind,fit){
  const spec=shipSpec(fit)
  return [-1,1].flatMap(s=>{
    if(kind==='heavy')return [[s*2.99,.1,-2.39,.21],[s*3.11,.46,1.97,.234]]
    if(kind==='scout')return [[s*2.74,.14,-1.88,.2],[s*2.39,.43,1.88,.211]]
    const ports=spec.ports??(capitalFrame(spec)?[[2.82,.15,-3.49,.18],[spec.classId==='cruiser'?2.937:2.9148,.49,3.26,.21]]:
      spec.classId==='scout'?[[1.88,.16,-3.49,.18],[3.24,.46,1.76,.21]]:
      [[2.04,.14,-3.49,.18],[spec.classId==='frigate'?3.494:3.34,.17,3.26,.21]])
    const bow=spec.guns.length===2?1.64:.96
    return [...ports.map(([x,...rest])=>[s*x,...rest]),[s*bow,.52,-6.91,.17]]
  })
}

export const rcsAxis=({x,z})=>z< -6?{dx:0,dz:-1}:{dx:Math.sign(x),dz:0}

export function systems(kind,scale,angle,loadout){
  const armour=kind==='heavy'?1.6:kind==='player'?1.35:1
  function part(type,index,[x,y,z,r=.42],base,radius){
    const hp=Math.round(base*armour)
    return {type,index,x,y,z,r,radius,hp,max:hp}
  }
  const turrets=mountLayout(kind,loadout).map((position,i)=>{
    const [x,y,z]=position,yaw=i===2?Math.PI:0
    const empty=!!loadout?.turrets[i].empty
    return {...part('turret',i,position,empty?0:30,.65),
      empty,yaw,elevation:0,angle:angle+yaw,kick:0,
      cooldown:0,cycle:loadout?.turrets[i].interval??0}
  })
  const engines=engineLayout(kind,loadout?.engine.nozzles,loadout).map((pos,i)=>
    part('engine',i,pos,24,Math.max(.52,pos[3]*1.65)))
  const rcs=rcsLayout(kind,loadout).map((pos,i)=>{
    const jet=part('rcs',i,pos,14,.47)
    return Object.assign(jet,rcsAxis(jet),{power:0})
  })
  return {turrets,engines,rcs,parts:[...turrets.filter(t=>!t.empty),...engines,...rcs],disabled:0}
}

// Use the same projected footprints for the reticle and damage. Test the
// rotating barrel as well as the pivot. Nearby nozzles can overlap on screen.
export function partAt(body,local){
  if(!local)return
  // A raycast on real geometry wins over the planar fallback. In particular
  // the small outboard thruster pipes run above an adjacent engine pod.
  if(local.part)return local.part.hp>0&&body.parts.includes(local.part)?local.part:undefined
  let result,best=1
  for(const part of body.parts){
    if(part.hp<=0)continue
    const dx=local.x-part.x,dz=local.z-part.z
    let score=Math.hypot(dx,dz)/part.radius
    if(part.type==='turret'){
      const yaw=part.angle-body.angle
      const along=-Math.sin(yaw)*dx-Math.cos(yaw)*dz
      const across=Math.cos(yaw)*dx-Math.sin(yaw)*dz
      if(along>0&&along<1.36)score=Math.min(score,Math.abs(across)/.38)
    }
    if(score<best){best=score;result=part}
  }
  return result
}

export function restore(p,dt){
  const {repair,shield}=p.loadout
  p.sinceHit+=dt
  if(p.sinceHit>=shield.delay)p.shield=Math.min(shield.capacity,p.shield+shield.regen*dt)
  if(repair&&!repair.empty&&p.sinceHit>=repair.delay){
    const interval=dt*(p.hp<p.max*.3?(repair.emergency??1):1)
    p.hp=Math.min(p.max,p.hp+repair.regen*interval)
    const service=(repair.service??repair.regen)*interval
    for(const part of p.parts)part.hp=Math.min(part.max,part.hp+service)
  }
}
