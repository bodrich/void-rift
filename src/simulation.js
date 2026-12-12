import {Battle,hull,pilotHull} from './battle.js'
import {distance,heading,clamp,turn,intercept,integrate} from './flight.js'
import {POINTS,STATIONS,BOUNDS,START,DOCK,Obstacles,createRocks,encounterRandom} from './sector.js'

const homes=POINTS.filter(p=>p.type==='patrol')
const sites=POINTS.filter(p=>p.type==='ruin')
const safeZone=p=>STATIONS.find(s=>distance(p,s)<=s.safe)??null
const patrolSpeed=.26

// The orbit is a function of the sector clock. Sampling it less often in
// the distance never changes the phase observed on arrival.
function orbit(g,i,time){
  const angle=time*patrolSpeed+i*2*Math.PI/g.total+g.axis
  const a=Math.sin(angle),b=Math.cos(angle),s=Math.sin(g.axis),c=Math.cos(g.axis)
  const vx=(-8.8*a*c-6*b*s)*patrolSpeed,vz=(-8.8*a*s+6*b*c)*patrolSpeed
  return {x:g.x+8.8*b*c-6*a*s,z:g.z+8.8*b*s+6*a*c,vx,vz,angle:Math.atan2(vx,vz)}
}
function recruit(g,time){
  g.total=g.scouts+g.heavies
  g.generation=(g.generation||0)+1
  g.near=false
  g.state='patrol'
  g.respawnAt=g.reaction=g.farTime=g.next=0
  g.members=Array.from({length:g.total},(_,index)=>{
    const kind=index<g.scouts?'scout':'heavy',shield=kind==='heavy'?65:20
    const pose=orbit(g,index,time)
    return Object.assign(hull(kind,pose.x,pose.z,pose.angle),pose,{
      id:g.id+'-'+g.generation+'-'+(index+1),index,group:g.id,generation:g.generation,
      bounds:BOUNDS,total:g.total,spin:index%2?-1:1,phase:index*2.17,burst:0,
      shieldMax:shield,shield,gun:.65+index*.38
    })
  })
}

function steerHome(e,goal,dt){
  // Rendezvous with the moving orbit instead of snapping to a waypoint.
  const x=goal.x-e.x,z=goal.z-e.z
  const d=Math.hypot(x,z),rate=Math.min(1.7,5.3/Math.max(.01,d))
  const vx=goal.vx+x*rate,vz=goal.vz+z*rate
  const gain=1-Math.exp(-5*dt)
  e.vx+=(vx-e.vx)*gain
  e.vz+=(vz-e.vz)*gain
  e.angle+=clamp(turn(e.angle,Math.atan2(e.vx,e.vz)),-dt*1.6,dt*1.6)
  e.x+=e.vx*dt;e.z+=e.vz*dt
  e.omega*=1-gain;e.bank*=1-gain
  e.thrust=.38
  return d<.075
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
    Array.isArray(p.parts)&&p.parts.length<=17&&p.parts.every(part=>part&&
      ['engine','turret','rcs'].includes(part.type)&&integer(part.index)&&part.index<8&&nonnegative(part.hp))&&
    new Set(p.parts.map(part=>part.type+part.index)).size===p.parts.length&&
    Array.isArray(p.turrets)&&p.turrets.length===count&&p.turrets.every(t=>
      t&&Number.isFinite(t.yaw)&&unit(t.heat)&&flag(t.overheated)&&nonnegative(t.cooldown))
}
function validGroup(g,home){
  const total=home.scouts+home.heavies
  return g?.id===home.id&&['patrol','contact','chase','return','cleared'].includes(g.state)&&
    integer(g.generation)&&g.generation>0&&[g.respawnAt,g.reaction,g.farTime].every(nonnegative)&&
    Array.isArray(g.members)&&g.members.length<=total&&
    (g.state==='cleared')===(g.members.length===0)&&(g.respawnAt>0)===(g.members.length===0)&&
    g.members.every(m=>m&&integer(m.index)&&m.index<total&&m.hp>0&&nonnegative(m.gun)&&integer(m.burst)&&
      validShip(m,m.index<home.scouts?148:360,m.index<home.scouts?1:2))&&
    new Set(g.members.map(m=>m.index)).size===g.members.length
}

export function validateWorld(world){
  if(!world||!nonnegative(world.time)||!integer(world.kills)||!nonnegative(world.resultTime)||
    !['','lost'].includes(world.end))return false
  const {player:p,groups,points}=world
  return validShip(p,180,3)&&(p.hp===0)===(world.end==='lost')&&nonnegative(p.boost)&&
    !!p.primary&&unit(p.primary.energy)&&unit(p.primary.heat)&&nonnegative(p.primary.cooldown)&&flag(p.primary.overheated)&&
    Array.isArray(points)&&points.length===sites.length&&sites.every(({id},i)=>{
      const row=points[i]
      return row?.id===id&&[row.seen,row.visited,row.opened].every(flag)&&(!row.opened||row.visited)&&(!row.visited||row.seen)
    })&&Array.isArray(groups)&&groups.length===homes.length&&homes.every((home,i)=>validGroup(groups[i],home))
}

export class SectorBattle extends Battle{
  sector=true
  points=POINTS.map(p=>({...p,seen:false,visited:false,opened:false}))
  groups=this.points.filter(p=>p.type==='patrol')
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
    Object.assign(p,{bounds:BOUNDS,x:START.x,z:START.z,angle:heading(START,DOCK)})
    for(const t of p.turrets)t.angle=p.angle+t.yaw
    if(w){
      if(!validateWorld(w))throw new Error('Некорректное состояние сектора')
      this.time=w.time;this.end=w.end;this.resultTime=w.resultTime;this.kills=w.kills
      restore(p,w.player,motion)
      p.boost=Math.min(p.boostMax,w.player.boost)
      Object.assign(p.primary,subset(w.player.primary,[...gunFields,'overheated']))
      this.ruins.forEach((point,i)=>Object.assign(point,subset(w.points[i],['seen','visited','opened'])))
    }
    this.groups.forEach((g,i)=>{
      const saved=w?.groups[i]
      if(saved)g.generation=saved.generation-1
      recruit(g,this.time)
      if(!saved)return
      Object.assign(g,subset(saved,['state','respawnAt','reaction','farTime']))
      g.members=saved.members.map(row=>{
        const member=g.members[row.index]
        restore(member,row,enemyFields)
        return member
      })
    })
    this.targets=this.groups.flatMap(g=>g.members)
    this.safe=safeZone(p)
    this.populate()
  }

  snapshot(){
    const p=this.player
    return this.campaign.world={
      time:this.time,kills:this.kills,end:this.end,resultTime:this.resultTime,
      player:{...record(p,motion),boost:p.boost,primary:subset(p.primary,[...gunFields,'overheated'])},
      groups:this.groups.map(g=>({...subset(g,['id','generation','state','respawnAt','reaction','farTime']),
        members:g.members.map(e=>record(e,enemyFields))})),
      points:this.ruins.map(o=>subset(o,['id','seen','visited','opened']))
    }
  }

  refit(loadout){
    const {x,z,angle}=this.player
    this.player=pilotHull(loadout,x,z,angle)
    this.player.bounds=BOUNDS
    this.end=''
    this.resultTime=0
    this.shots.length=this.beams.length=0
    this.safe=safeZone(this.player)
    this.inhibited.clear()
    this.populate()
  }

  obstacles(a,b=a,r=0,combat=false){return this.terrain.query(a,b,r,combat)}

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
    if(!this.safe&&!this.inhibited.size)return input
    const next={...input}
    if(this.safe){
      const gun=this.player.primary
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

  populate(){
    this.enemies=[]
    for(const g of this.groups){
      const d=distance(this.player,g)
      if(g.state==='cleared'){
        if(this.time<g.respawnAt||d<=100||this.inView?.(g))continue
        recruit(g,this.time)
        this.targets.push(...g.members)
        this.emit('patrol',g)
      }
      g.near=d<(g.near?66:60)||g.state!=='patrol'
      if(g.state==='patrol'&&(g.near||this.time>=g.next||this.shots.length&&d<300)){
        for(const e of g.members){
          Object.assign(e,orbit(g,e.index,this.time))
          for(const t of e.turrets)t.angle=e.angle+t.yaw
        }
        g.next=this.time+(d>200?3:d>100?.5:.1)
      }
      if(g.near)this.enemies.push(...g.members)
    }
  }

  engage(g){
    if(this.safe||g.state==='chase'||g.state==='contact'||g.state==='cleared')return
    g.state='contact'
    g.reaction=.95
    g.farTime=0
    for(const e of g.members)e.gun=.65+e.index*.38
    this.emit('contact',g)
  }

  patrol(dt){
    for(const g of this.groups){
      if(!g.near||!g.members.length)continue
      const p=this.player
      if(g.state==='patrol'&&g.members.some(e=>distance(p,e)<=26))this.engage(g)
      if(g.state==='chase'||g.state==='contact'){
        g.farTime=g.members.every(e=>distance(p,e)>37.5)?g.farTime+dt:0
        if(this.safe||distance(p,g)>45||g.members.some(e=>distance(e,g)>45)||g.farTime>=3){
          g.state='return'
        }else if(g.state==='contact'){
          g.reaction=Math.max(0,g.reaction-dt)
          if(!g.reaction)g.state='chase'
        }
      }
      if(g.state==='return'){
        let ready=true
        for(const e of g.members){
          if(e.disabled||!steerHome(e,orbit(g,e.index,this.time),dt))ready=false
        }
        if(ready)g.state='patrol'
      }
    }
  }

  attack(e,dt){
    const g=this.groupsById[e.group]
    if(g.state==='chase'||e.disabled)return super.attack(e,dt)
    e.flash=Math.max(0,e.flash-dt)
    if(g.state==='contact'){
      const delta=turn(e.angle,heading(e,this.player))
      integrate(e,dt,0,clamp(delta*1.3-e.omega*.24,-1,1),0,false,false)
    }
    for(const t of e.turrets)t.angle=e.angle+t.yaw
  }
  groupsById=Object.fromEntries(this.groups.map(g=>[g.id,g]))

  damage(e,shot,direct=true){
    if(e.hp<=0||safeZone(e))return
    super.damage(e,shot,direct)
    if(e===this.player)return
    const g=this.groupsById[e.group]
    if(e.hp<=0){
      g.members=g.members.filter(v=>v!==e)
      this.targets=this.targets.filter(v=>v!==e)
      e.last=!g.members.length
      if(e.last){
        g.state='cleared'
        const random=encounterRandom(this.campaign.seed,g.id+'-'+g.generation+'-respawn')
        g.respawnAt=this.time+900+Math.floor(random()*601)
      }
      this.emit('defeat',e)
    }
    this.engage(g)
  }

  explore(dt,held){
    const p=this.player,start=held&&!this.held
    this.held=held
    this.prompt=''
    this.archive=null
    const site=this.ruins.find(o=>distance(o,p)<=22.5)
    if(!site){this.progress=0;return}
    if(!site.seen){
      site.seen=true
      this.emit('signal',site)
    }
    const cache=site.cache
    if(distance(p,cache)<=4&&!this.blocked(p,cache)){
      this.archive=site
      this.prompt=site.opened?'Архив прочитан':cache.seconds?'G · Удерживайте для чтения':'G · Прочитать архив'
      if(!site.opened&&held&&(start||this.progress)){
        this.progress=cache.seconds?this.progress+dt/cache.seconds:1
        if(this.progress>=1-1e-8){
          site.opened=site.visited=true
          this.progress=0
          this.prompt='Архив прочитан'
          this.emit('archive',site)
        }
        return
      }
    }else if(distance(p,site)<=9&&!this.blocked(p,site)){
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
    this.populate()
    this.patrol(dt)
    super.step(dt,input)
    if(!this.end)this.explore(dt,!!input.interact)
  }
}
