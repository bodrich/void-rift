import {ARCHIVES} from './puzzles.js'
import {newSignals,validSignals,tickSignal,hitSignal,withdraw} from './signals.js'
import {shipSpec,berth,HULLS} from './fleet.js'
import {Battle,hull,pilotHull} from './battle.js'
import {distance,heading,clamp,turn,intercept,integrate,surface} from './flight.js'
import {portAxis} from './sector.js'
import {POINTS,STATIONS,BOUNDS,CHART_SCALE,START,DOCK,GATE,Obstacles,createRocks} from './sector.js'
import {jetsAt,covers} from './flight.js'
import {bindWatches,validWatch,createWatch} from './watch.js'
import {cancelOrders,freshContact,tickOrders,orderedFlight,finishMember,requestPassage,settle,outbound} from './patrol-orders.js'

import {patrolZone,generation,patrolPose,validRoster,frames,envelope,validProjects,MAX_PATROL} from './patrol.js'
import {configureRaider,raiderAttack,inspectScrap} from './patrol-combat.js'
import {newTactics,validTactics,confirmContact,shotAlarm,updateWatch,intentions,afterFlight,watchReady} from './patrol-tactics.js'
import {separateCourses,flyFormation} from './patrol-spacing.js'

const homes=POINTS.filter(patrolZone)
const sites=POINTS.filter(p=>p.type==='ruin')
const safeZone=p=>STATIONS.find(s=>distance(p,s)<=s.safe||
  p.kind==='player'&&distance(p,s)<=s.safe+p.extent&&surface(p,s).distance<=s.safe)??null
const patrolSpeed=.26

// The orbit is a function of the sector clock. Sampling it less often in
// the distance never changes the phase observed on arrival.
function orbit(g,i,time){
  if(g.route)return patrolPose(g,i,time)
  const angle=time*patrolSpeed+i*2*Math.PI/g.total+g.axis
  const a=Math.sin(angle),b=Math.cos(angle),s=Math.sin(g.axis),c=Math.cos(g.axis)
  const vx=(-8.8*a*c-6*b*s)*patrolSpeed,vz=(-8.8*a*s+6*b*c)*patrolSpeed
  return {x:g.x+8.8*b*c-6*a*s,z:g.z+8.8*b*s+6*a*c,vx,vz,angle:Math.atan2(vx,vz)}
}
const groupFields=['id','generation','state','respawnAt','reaction','farTime','detected',
  'watch','previousPassage','pastPassages',
  'catalogVersion','pastKills','previousSize','roster','route','lastKnown','truceUntil','decoyUntil','reverse','waiting']
function member(g,index,time){
  const plan=g.roster?.[index]
  const kind=plan?frames[plan.classId].kind:index<g.scouts?'scout':'heavy'
  const shield=kind==='heavy'?65:20
  const pose=orbit(g,index,time)
  const ship=Object.assign(hull(kind,pose.x,pose.z,pose.angle),pose,{
    id:g.id+'-'+g.generation+'-'+(index+1),index,group:g.id,generation:g.generation,
    bounds:BOUNDS,total:g.total,spin:index%2?-1:1,phase:index*2.17,burst:0,
    shieldMax:shield,shield,gun:.65+index*.38,ticket:g.watch?.tickets[index]
  })
  return plan?configureRaider(ship,plan,g.projects?.[index]??null):ship
}
function recruit(game,g){
  const number=g.generation+1
  const next=generation(g,game.campaign.seed,number,game.terrain,g.roster,g.reverse,game.campaign.system??'atlas')
  if(!next){
    g.waiting='Нет свободного маршрута'
    g.next=game.time+25
    return false
  }
  if(game.campaign.world||g.generation){
    // The centre can be behind the camera while a flank is still visible.
    // Reject the whole change of watch, including any partial payment state.
    for(const index of next.roster.keys()){
      const q=patrolPose(g,index,game.time,next.route,next.roster.length)
      q.extent=envelope[next.roster[index].classId]
      if(distance(q,game.player)<=100+game.player.extent||game.inView?.(q)){
        g.next=game.time+1
        return false
      }
    }
  }
  if(g.generation){
    const passed=g.watch?.tickets.findIndex(o=>o.result==='passage')??-1
    g.previousPassage=passed<0?null:g.id+'-'+g.generation+'-'+(passed+1)
    g.pastPassages=(g.pastPassages??0)+Number(passed>=0)
    g.pastKills+=g.total-Number(passed>=0)
    g.previousSize=g.total
  }
  Object.assign(g,next,{generation:number,total:next.roster.length,near:false,state:'patrol',
    respawnAt:0,reaction:0,farTime:0,next:0,detected:false,lastKnown:null,waiting:''})
  g.watch=createWatch(game.campaign,g)
  g.tactics=newTactics(g)
  if(game.campaign.world||number>1)g.tactics.deployedAt=game.time
  g.members=g.roster.map((_,i)=>member(g,i,game.time))
  return true
}
function initGroup(game,g,saved,migrate){
  Object.assign(g,{members:[],total:0,near:false,next:0,generation:0,state:'pending',respawnAt:0,reaction:0,
    farTime:0,pastKills:0,previousSize:0,reverse:false,detected:false,truceUntil:0,decoyUntil:0,waiting:''})
  if(!saved){
    if(migrate)g.waiting='Появится после ухода пилота'
    else recruit(game,g)
    return
  }
  for(const k of groupFields)if(saved[k]!==undefined)g[k]=saved[k]
  if(saved.state==='pending')return
  if(saved.projects)g.projects=saved.projects.slice()
  g.total=g.roster?.length??g.scouts+g.heavies
  if(saved.tactics)g.tactics=structuredClone(saved.tactics)
  else if(g.roster&&g.state==='patrol'&&!g.watch?.tickets.some(t=>t.aid))g.tactics=newTactics(g)
  if(!g.roster){
    g.pastKills=(g.generation-1)*g.total
    g.previousSize=g.generation>1?g.total:0
  }
  // Even a pristine pre-catalogue watch keeps its original hulls, route
  // and complete index space until recruit() creates a new generation.
  const restoreMember=row=>{
    const ship=member(g,row.index,game.time)
    restore(ship,row,enemyFields)
    row.ports?.forEach((port,i)=>Object.assign(ship.ports[i],port))
    // Paused rendering may precede the first post-load simulation tick.
    const slot=g.tactics?.slots.find(s=>s.id===ship.id)
    if(slot?.job==='lead'&&!g.farTime&&!ship.disabled&&g.tactics.visual)
      ship.warning={side:slot.side,start:slot.warned}
    return ship
  }
  g.members=saved.members.map(restoreMember)
  if(saved.outbound)g.outbound=Object.assign(restoreMember(saved.outbound),{neutral:true})
}
function groupRecord(g){
  const save=e=>({...record(e,enemyFields),id:e.id,ports:e.ports?.map(o=>
    subset(o,o.course===undefined?['cooldown','duration']:['cooldown','duration','course']))})
  return {...subset(g,groupFields),projects:g.projects?.slice(),watch:g.watch&&structuredClone(g.watch),
    tactics:g.tactics&&structuredClone(g.tactics),
    members:g.members.map(save),outbound:g.outbound&&save(g.outbound)}
}

function steerHome(e,goal,dt){
  // Rendezvous with the moving orbit instead of snapping to a waypoint.
  const working=e.engines.filter(o=>o.hp>0).length/3
  if(!working){integrate(e,dt,0,0,0,false,false);return false}
  const x=goal.x-e.x,z=goal.z-e.z
  const d=Math.hypot(x,z),rate=Math.min(3,5.3/Math.max(.01,d))
  const vx=goal.vx+x*rate,vz=goal.vz+z*rate
  const gain=1-Math.exp(-(d<1?15:5)*dt*working)
  e.vx+=(vx-e.vx)*gain
  e.vz+=(vz-e.vz)*gain
  const rotation=clamp(turn(e.angle,Math.atan2(e.vx,e.vz)),-dt*1.6,dt*1.6)
  e.angle+=rotation
  jetsAt(e,dt,rotation/(1.6*dt))
  e.x+=e.vx*dt;e.z+=e.vz*dt
  e.omega*=1-gain;e.bank*=1-gain
  e.thrust=.38
  return d<.095
}

const motion=['x','z','vx','vz','angle','omega','bank','pitch','hp','shield','sinceHit','disabled']
const enemyFields=[...motion,'gun','burst','index']
const gunFields=['cooldown','energy','heat']
const subset=(o,keys)=>Object.fromEntries(keys.map(key=>[key,o[key]]))
function record(ship,keys){
  return {...subset(ship,keys),
    parts:ship.parts.map(part=>({type:part.type,index:part.index,hp:part.hp})),
    turrets:ship.turrets.map(t=>({yaw:t.yaw,cooldown:t.cooldown,heat:t.heat||0,overheated:!!t.overheated}))}
}
function restore(ship,data,keys){
  Object.assign(ship,subset(data,keys))
  ship.shield=Math.min(ship.shieldMax,ship.shield)
  for(const part of ship.parts){
    const saved=data.parts.find(p=>p.type===part.type&&p.index===part.index)
    if(saved)part.hp=Math.min(part.max,saved.hp)
  }
  for(const t of ship.turrets){
    const saved=data.turrets[t.index]
    t.cooldown=saved.cooldown
    t.heat=saved.heat
    t.overheated=saved.overheated
    if(!t.empty){
      t.yaw=clamp(saved.yaw,t.minYaw,t.maxYaw)
      t.angle=ship.angle+t.yaw
      t.elevation=t.liftAt(t.yaw)
    }
  }
}
const nonnegative=n=>Number.isFinite(n)&&n>=0
const flag=n=>typeof n==='boolean'
const integer=n=>Number.isSafeInteger(n)&&n>=0
const unit=n=>nonnegative(n)&&n<=1
function validShip(p,max,count){
  return !!p&&motion.every(k=>Number.isFinite(p[k]))&&Math.abs(p.x)<=BOUNDS.x&&Math.abs(p.z)<=BOUNDS.z&&
    Math.hypot(p.vx,p.vz)<100&&Math.abs(p.omega)<100&&p.hp>=0&&p.hp<=max&&p.shield>=0&&p.shield<=1000&&
    nonnegative(p.sinceHit)&&nonnegative(p.disabled)&&
    Array.isArray(p.parts)&&p.parts.length<=23&&p.parts.every(part=>part&&
      ['engine','turret','rcs'].includes(part.type)&&integer(part.index)&&part.index<9&&nonnegative(part.hp))&&
    new Set(p.parts.map(part=>part.type+part.index)).size===p.parts.length&&
    Array.isArray(p.turrets)&&p.turrets.length===count&&p.turrets.every(t=>
      t&&Number.isFinite(t.yaw)&&unit(t.heat)&&flag(t.overheated)&&nonnegative(t.cooldown))
}
function validGroup(g,home){
  if(g?.id!==home.id||!validProjects(g)||!integer(g.generation)||!Array.isArray(g.members)||
    ![g.respawnAt,g.reaction,g.farTime].every(nonnegative))return false
  if(g.state==='pending')return !g.generation&&!g.respawnAt&&!g.members.length&&!g.roster&&!g.pastKills&&g.tactics===undefined
  if(!g.generation||!['patrol','contact','chase','return','search','cleared'].includes(g.state)||
    (g.state==='cleared')!==(g.members.length===0)||(g.respawnAt>0)!==(g.members.length===0)||
    new Set(g.members.map(m=>m?.index)).size!==g.members.length)return false
  const modern=g.roster!==undefined
  if(modern){
    const {route:r}=g
    if(!r||g.projects!==undefined&&r.slots===undefined||!validRoster(home.id,g.roster,r.slots===undefined)||
      r.slots!==undefined&&(!Array.isArray(r.slots)||r.slots.length!==g.roster.length||
        !r.slots.every((a,i)=>nonnegative(a)&&a<2*Math.PI&&(i?a>r.slots[i-1]:a===0)))||
      ![r.phase,r.rate,r.angle,r.a,r.b,r.offset].every(Number.isFinite)||
      !r.rate||Math.abs(r.rate)>2||r.a<1||r.a>40||r.b<1||r.b>40||r.offset<0||r.offset>50||
      ![g.truceUntil,g.decoyUntil].every(nonnegative)||!flag(g.detected)||!flag(g.reverse)||
      !integer(g.pastPassages??0)||(g.pastPassages??0)>g.generation-1||
      !integer(g.pastKills)||g.pastKills+(g.pastPassages??0)<g.generation-1||g.pastKills+(g.pastPassages??0)>(g.generation-1)*MAX_PATROL||
      !integer(g.previousSize)||g.previousSize>MAX_PATROL||g.previousSize>g.pastKills+Number(!!g.previousPassage)||(g.previousSize===0)!==(g.generation===1)||
      (g.lastKnown!=null||g.state==='search')&&![g.lastKnown?.x,g.lastKnown?.z].every(Number.isFinite))return false
  }else if(home.type!=='patrol'||g.route!==undefined)return false
  const total=modern?g.roster.length:home.scouts+home.heavies
  return validWatch(g)&&validTactics(g)&&(g.outbound?[...g.members,g.outbound]:g.members).every(m=>{
    if(!m||!integer(m.index)||m.index>=total||!m.hp||!nonnegative(m.gun)||!integer(m.burst))return false
    if(!modern)return !m.ports&&validShip(m,m.index<home.scouts?148:360,m.index<home.scouts?1:2)
    const row=g.roster[m.index],frame=frames[row.classId]
    const heavy=frame.kind==='heavy'
    return validShip(m,frame.hp,frame.slots)&&m.shield<=frame.shield&&
      m.id===g.id+'-'+g.generation+'-'+(m.index+1)&&Array.isArray(m.ports)&&m.ports.length===row.guns.length&&
      m.ports.every(p=>nonnegative(p?.cooldown)&&unit(p.duration)&&
        (Object.keys(p).length===2||Object.keys(p).length===3&&p.duration>0&&Number.isFinite(p.course)))&&
      m.parts.length===7+row.turrets.filter(Boolean).length&&m.parts.every(part=>{
        if(part.type==='turret')return !!row.turrets[part.index]&&part.hp<=(heavy?48:30)
        const engine=part.type==='engine'
        return part.index<(engine?3:4)&&part.hp<=Math.round((engine?24:14)*(heavy?1.6:1))
      })
  })
}
function validGroups(groups){
  if(!Array.isArray(groups))return false
  const legacy=groups.length===10&&groups.every(g=>g?.roster===undefined&&g?.state!=='pending')
  return (legacy||groups.length===homes.length)&&groups.every((g,i)=>validGroup(g,homes[i]))
}

export function validateWorld(world){
  if(world?.chartScale!==CHART_SCALE||!validSignals(world.signals)||!nonnegative(world.time)||!integer(world.kills)||!nonnegative(world.resultTime)||
    !['','lost'].includes(world.end))return false
  const {player:p,groups,points}=world
  if(!p||p.ship!==undefined&&(typeof p.ship!=='string'||!Object.hasOwn(HULLS,p.ship)))return false
  const spec=shipSpec(p)
  const validGun=g=>!!g&&unit(g.energy)&&unit(g.heat)&&nonnegative(g.cooldown)&&flag(g.overheated)
  return validShip(p,spec.hp,spec.mounts.length)&&(p.hp===0)===(world.end==='lost')&&nonnegative(p.boost)&&
    validGun(p.primary)&&(spec.guns.length===2?validGun(p.secondary):p.secondary===undefined)&&
    Array.isArray(points)&&points.length===sites.length&&sites.every(({id},i)=>{
      const row=points[i]
      return row?.id===id&&[row.seen,row.visited,row.opened].every(flag)&&(!row.opened||row.visited)&&(!row.visited||row.seen)
    })&&validGroups(groups)
}

export class SectorBattle extends Battle{
  steerHome=steerHome
  separateCourses=separateCourses
  sector=true
  points=POINTS.map(p=>({...p,seen:false,visited:false,opened:false}))
  groups=this.points.filter(patrolZone)
  ruins=this.points.filter(p=>p.type==='ruin')
  rocks=createRocks()
  terrain=new Obstacles(this.rocks)
  prompt=''
  progress=0
  inhibited=new Set()
  constructor(emit,loadout,campaign={}){
    super(emit,true,loadout)
    this.free=false
    this.campaign=campaign
    const p=this.player,w=campaign.world
    this.signals=w?.signals?structuredClone(w.signals):newSignals()
    Object.assign(p,{bounds:BOUNDS,x:START.x,z:START.z,angle:heading(START,DOCK)})
    for(const t of p.turrets)t.angle=p.angle+t.yaw
    if(w){
      if(!validateWorld(w)||shipSpec(w.player).key!==p.ship)throw new Error('Некорректное состояние сектора')
      this.time=w.time;this.end=w.end;this.resultTime=w.resultTime;this.kills=w.kills
      restore(p,w.player,motion)
      p.boost=Math.min(p.boostMax,w.player.boost)
      Object.assign(p.primary,subset(w.player.primary,[...gunFields,'overheated']))
      if(p.primaries[1])Object.assign(p.primaries[1],subset(w.player.secondary,[...gunFields,'overheated']))
      this.ruins.forEach((point,i)=>Object.assign(point,subset(w.points[i],['seen','visited','opened'])))
    }
    this.groups.forEach((g,i)=>initGroup(this,g,w?.groups[i],!!w))
    bindWatches(campaign,this.groupsById)
    this.targets=this.groups.flatMap(g=>g.members)
    this.safe=safeZone(p)
    this.populate(true)
  }

  snapshot(){
    const p=this.player
    return this.campaign.world={
      chartScale:CHART_SCALE,time:this.time,kills:this.kills,end:this.end,resultTime:this.resultTime,
      signals:structuredClone(this.signals),
      player:{...record(p,motion),ship:p.ship,boost:p.boost,primary:subset(p.primary,[...gunFields,'overheated']),
        ...(p.primaries[1]?{secondary:subset(p.primaries[1],[...gunFields,'overheated'])}:{})},
      groups:(this.atlasGroups??this.groups).map(groupRecord),
      points:(this.atlasRuins??this.ruins).map(o=>subset(o,['id','seen','visited','opened']))
    }
  }

  refit(loadout){
    const {x,z,angle}=this.player
    this.player=pilotHull(loadout,x,z,angle)
    if(this.campaign.docked){
      const axis=portAxis(this.campaign.port)
      Object.assign(this.player,berth(this.campaign),{angle:Math.atan2(axis.x,axis.z)})
    }
    this.player.bounds=BOUNDS
    this.end=''
    this.resultTime=0
    this.shots.length=this.beams.length=0
    this.traces.clear()
    this.safe=safeZone(this.player)
    this.inhibited.clear()
    this.populate()
  }

  obstacles(a,b=a,r=0,combat=false){
    const objects=this.terrain.query(a,b,r,combat)
    return combat&&this.remote?objects.filter(o=>!o.safe||this.locations.has(o.id)):objects
  }

  blocked(a,b,ignoreId){
    const d=distance(a,b)
    if(!d)return false
    const dx=(b.x-a.x)/d,dz=(b.z-a.z)/d
    return this.obstacles(a,b).some(o=>o.id!==ignoreId&&intercept(a,dx,dz,o,0,d)<Infinity)
  }

  // A trigger held on entry remains inhibited until released, so leaving
  // an envelope never discharges a round, a stored charge or a salvo.
  restrict(input){
    this.safe=safeZone(this.player)
    if(this.remote&&this.safe&&!this.locations.has(this.safe.id))this.safe=null
    if(!this.safe&&!this.inhibited.size)return input
    const next={...input}
    if(this.safe)for(const gun of this.player.primaries){
      gun.charge=gun.burst=gun.lock=0
      gun.lockTarget=null
    }
    for(const key of ['fire','alt','primary','light','heavy']){
      if(!input[key])this.inhibited.delete(key)
      else if(this.safe)this.inhibited.add(key)
      if(this.inhibited.has(key))next[key]=false
    }
    return next
  }

  populate(loading=false){
    this.enemies=[]
    const p=this.player
    for(const g of this.groups){
      const d=distance(p,g)
      if(g.truceUntil<=this.time)g.truceUntil=0
      if(g.decoyUntil<=this.time)g.decoyUntil=0
      if(g.state==='cleared'||g.state==='pending'){
        if(loading||g.outbound||this.time<g.respawnAt||this.time<g.next||d<=100+p.extent||this.inView?.(g)||
          g.truceUntil||g.decoyUntil||this.questActive?.(g.id)||!recruit(this,g))continue
        this.targets.push(...g.members)
        this.emit('patrol',g)
      }
      const reach=g.type==='field'?g.r+29:34
      const local=g.near
      g.near=d<reach+(g.near?50:43)+p.extent||g.state!=='patrol'||g.members.some(e=>e.ticket?.aid)||
        !!g.tactics?.slots.some(s=>s.arrived===false)
      if(g.state==='patrol'&&!loading&&(!g.tactics||!local)&&(g.near||this.time>=g.next||this.shots.length&&d<125)){
        for(const e of g.members){
          if(e.ticket?.aid)continue
          const previous=e.angle
          Object.assign(e,orbit(g,e.index,this.time))
          if(e.role==='collector')inspectScrap(this,e)
          if(g.near)jetsAt(e,this.interval??1/120,clamp(turn(previous,e.angle)/(this.interval??1/120),-1,1))
          for(const t of e.turrets)t.angle=e.angle+t.yaw
        }
        g.next=this.time+(d>200?3:d>100?.5:.1)
      }
      if(g.near){
        for(const e of g.members){
          const gap=distance(p,e)-p.extent-(e.sensorReach??e.extent??3)
          if(gap<=32)g.detected=true
          if(gap<44||g.state!=='patrol'||e.ticket?.aid)this.enemies.push(e)
        }
      }
    }
  }

  patrolEvent(id,type){
    const g=this.groupsById[id]
    if(!g)return
    if(type==='reroute'&&!g.reverse){
      g.reverse=true
      if(g.route){
        const {phase,rate}=g.route
        g.route={...g.route,phase:phase+2*this.time*rate,rate:-rate}
      }
    }
    if(type==='truce')g.truceUntil=this.time+45
    if(type==='decoy')g.decoyUntil=this.time+18
    cancelOrders(g)
    if(g.tactics){
      g.tactics=newTactics(g)
      for(const e of g.members)delete e.warning
    }
    if(g.members.length&&g.state!=='patrol')g.state='return'
  }

  engage(g){
    if(this.safe||g.truceUntil||g.decoyUntil||g.state==='chase'||g.state==='contact'||!g.members.length)return
    if(g.tactics)return confirmContact(this,g)
    freshContact(this,g)
    g.detected=true
    g.state='contact'
    g.reaction=.95
    g.farTime=0
    g.lastKnown={x:this.player.x,z:this.player.z}
    for(const e of g.members)e.gun=.65+e.index*.38
    this.emit('contact',g)
  }

  patrol(dt){
    const p=this.player
    for(const g of this.groups){
      if(!g.near||!g.members.length)continue
      // A pre-tactics engagement finishes with the old steering. Switch only
      // on the next patrol tick, never twice in the frame that rejoined it.
      if(!g.tactics&&g.roster&&g.state==='patrol'&&!g.watch?.tickets.some(t=>t.aid))g.tactics=newTactics(g)
      if(g.tactics){updateWatch(this,g,dt);continue}
      const field=g.type==='field',ruin=g.type==='ruin'
      const radius=field?g.r+38:45
      const leaving=this.safe||g.truceUntil||g.decoyUntil||distance(p,g)>radius+p.extent||
        g.id==='R8'&&distance(p,GATE)<=GATE.r||
        g.members.some(e=>distance(e,g)>radius+(e.extent??0))
      const visible=range=>g.members.some(e=>{
        if(e.ticket?.aid)return false
        if(distance(e,p)>range+p.extent)return false
        const edge=surface(p,e)
        return edge.distance<=range&&!this.blocked(e,edge)
      })
      if(g.state==='patrol'&&!leaving){
        // The larger training patrol covers the shortcut. Keep its outer
        // scouts from pulling a passing miner into a full pursuit.
        if(g.id==='R6'&&surface(p,g).distance>17)continue
        // Y5's northern training vein remains quiet even with a running drill.
        if(g.id==='Y5'&&p.z<=g.z+2)continue
        if(visible(field?15:ruin?10:26))this.engage(g)
        else if(field&&this.mining?.contact?.rock.field===g.id&&
          g.members.some(e=>distance(e,this.mining.contact.rock)<24)){
          const {x,z}=this.mining.contact.rock
          g.state='search';g.reaction=5;g.lastKnown={x,z};g.detected=true
          this.emit('search',g)
        }
      }
      if(g.state==='chase'||g.state==='contact'){
        const sight=visible(37.5)
        if(sight)g.lastKnown={x:p.x,z:p.z}
        g.farTime=sight?0:g.farTime+dt
        if(leaving)g.state='return'
        else if(g.farTime>=3){
          g.state=field?'search':'return'
          g.reaction=4
          if(field)this.emit('search',g)
        }else if(g.state==='contact'){
          g.reaction=Math.max(0,g.reaction-dt)
          if(!g.reaction)g.state='chase'
        }
      }
      tickOrders(this,g,dt)
      if(g.state==='search'){
        if(leaving||(g.reaction=Math.max(0,g.reaction-dt))===0)g.state='return'
        else if(visible(17))this.engage(g)
        else for(const e of g.members){
          if(!e.disabled&&!e.ticket?.aid&&!g.watch?.offer)steerHome(e,{...g.lastKnown,vx:0,vz:0},dt)
        }
      }
      if(g.state==='return'){
        let ready=true
        for(const e of g.members){
          if(e.disabled||e.ticket?.aid||g.watch?.offer||!steerHome(e,orbit(g,e.index,this.time),dt))ready=false
        }
        if(ready)g.state='patrol'
      }
    }
  }

  attackAll(dt){
    const plans=[]
    this.departing=[]
    for(const g of this.groups){
      if(!g.tactics||!g.near&&!g.outbound||!g.members.length&&!g.outbound)continue
      if(g.outbound)this.departing.push(g.outbound)
      intentions(this,g,dt,plans)
    }
    for(const e of this.enemies)if(!this.groupsById[e.group]?.tactics)this.attack(e,dt)
    flyFormation(this,plans,dt)
    for(const p of plans)afterFlight(this,p,dt)
    for(const g of this.groups)if(g.near&&g.tactics)watchReady(this,g)
  }

  attack(e,dt){
    if(e.boss)return
    const g=this.groupsById[e.group]
    if(e.disabled||g.state==='chase'&&!e.classId)return super.attack(e,dt)
    e.flash=Math.max(0,e.flash-dt)
    const ordered=orderedFlight(this,g,e,dt)
    if(!ordered&&g.state==='chase')raiderAttack(this,g,e,dt)
    else if(!ordered&&g.state==='contact'){
      const delta=turn(e.angle,heading(e,this.player))
      integrate(e,dt,0,clamp(delta*1.3-e.omega*.24,-1,1),0,false,false)
    }
    for(const t of e.turrets)t.angle=e.angle+t.yaw
  }

  separate(){
    super.separate()
    // The station field repels raiders after all collision impulses. The
    // pilot and containers remain free to cross it in either direction.
    for(const e of [...this.enemies,...(this.departing??[])])for(const s of STATIONS){
      const d=distance(e,s),limit=s.safe+(e.extent??3.4)
      if(d>=limit)continue
      const x=d?(e.x-s.x)/d:1,z=d?(e.z-s.z)/d:0
      const inward=Math.min(0,e.vx*x+e.vz*z)
      e.x=s.x+x*limit;e.z=s.z+z*limit
      e.vx-=x*inward;e.vz-=z*inward
    }
  }

  groupsById=Object.fromEntries(this.groups.map(g=>[g.id,g]))

  damage(e,shot,direct=true){
    if(e.boss)return hitSignal(this,e,shot,direct)
    if(shot.signal&&shot.damage===0)return
    if(e.hp<=0||e.neutral||safeZone(e)||this.groupsById[e.group]?.truceUntil)return
    const g=this.groupsById[e.group]
    if(g?.roster&&!g.watch)freshContact(this,g)
    super.damage(e,shot,direct)
    if(e===this.player)return
    if(e.hp<=0)finishMember(this,g,e)
    else requestPassage(this,g,e)
    if(!e.ticket?.aid&&shot.damage>0){
      if(g.tactics)shotAlarm(this,g,e,shot,direct)
      else this.engage(g)
    }
    if(e.hp<=0)this.emit('defeat',e)
  }

  explore(dt,held){
    const p=this.player,start=held&&!this.held
    this.held=held
    this.prompt=''
    this.archive=null
    const site=this.ruins.find(o=>distance(o,p)<=22.5+p.extent&&surface(p,o).distance<=22.5)
    if(!site){this.progress=0;return}
    if(!site.seen){
      site.seen=true
      this.emit('signal',site)
    }
    const cache=site.cache
    const face=surface(p,site),reader=surface(p,cache)
    const inspect=!site.visited&&distance(p,site)<distance(p,cache)&&face.distance<=9
    if(!inspect&&reader.distance<=4){
      this.archive=site
      const blocked=this.blocked(reader,cache)?'Нет прямой видимости':
        this.groups.some(g=>g.state==='chase'||g.state==='contact')?'Уйдите от погони':''
      const command=site.opened?'G · Повтор':cache.seconds?'Удерживайте G · 2 с':'G · Подключиться'
      this.prompt=ARCHIVES[site.id].name+' · '+(blocked||command)+(site.opened?'':' · '+ARCHIVES[site.id].goal)
      if(!blocked&&held&&(start||this.progress)){
        this.progress=cache.seconds&&!site.opened?this.progress+dt/cache.seconds:1
        if(this.progress>=1-1e-8){
          site.visited=true
          this.progress=0
          this.emit('puzzle',site)
        }
        return
      }
    }else if(face.distance<=9&&!this.blocked(face,site)){
      this.prompt=site.visited?'G · Повторить подсказку':'G · Осмотреть объект'
      if(start){
        site.visited=true
        this.emit('inspect',site)
      }
    }
    this.progress=0
  }

  step(dt,input={}){
    // Preserve continuous overlap checks even when called by low-frequency
    // replays rather than the fixed-step browser loop.
    if(dt>1/60){
      while(dt>0){
        const interval=Math.min(dt,1/120)
        this.step(interval,input)
        dt-=interval
      }
      return
    }
    if(dt<=0||this.end)return super.step(dt,input)
    this.interval=dt
    this.populate()
    const trigger=!!(input.fire||input.alt||input.primary||input.light||input.heavy)
    const fresh=trigger&&!this.trigger
    this.trigger=trigger
    for(const g of this.groups){
      if(g.outbound)outbound(this,g,dt,input,fresh)
      const offer=g.watch?.offer
      if(fresh&&offer&&(input.target===g.members[0]||covers(g.members[0],{x:this.player.x+input.ax,z:this.player.z+input.az})))
        settle(this,offer.id,'decline')
    }
    this.patrol(dt)
    if(!this.remote)tickSignal(this,dt)
    super.step(dt,input)
    if(this.end&&this.signals.active?.phase)withdraw(this)
    if(!this.end)this.explore(dt,!!input.interact)
  }
}
