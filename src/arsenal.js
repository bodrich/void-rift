import {shipSpec} from './fleet.js'
import {impulse} from './perk-effects.js'
import {track,ready,muzzle,discharge} from './traverse.js'
import {RADIUS,clamp,covers,distance,fromLocal,heading,intercept,toLocal,turn} from './flight.js'

// Hostile fire can cross the entire arena, even when the shooter is retreating.
export const HOSTILE_RANGE=2*RADIUS
export function hostileLife({vx,vz,flightSpeed}){
  return HOSTILE_RANGE/(flightSpeed??Math.hypot(vx,vz))
}

// Damage is nominal hull damage. Shield multipliers convert the corresponding
// fraction of the shot into field depletion before any armour takes damage.
export const PRIMARY={
  gatling:{cycle:.052,damage:3.65,speed:28,r:.08,life:1.15,recoil:.021,shieldFactor:.56,color:0xffba62},
  flak:{cycle:.78,damage:8,speed:26,r:.105,life:.31,recoil:.31,shieldFactor:.66,color:0xffa53e},
  rail:{cycle:3.9,damage:188,range:47,r:.07,recoil:.92,shieldFactor:.68,color:0xc5eaff},
  grenade:{cycle:1.85,damage:87,speed:14,r:.27,life:2.6,recoil:.55,blast:4.4,shieldFactor:.74,color:0xff8a37},
  pulse:{cycle:.163,damage:8.5,speed:67,r:.12,life:.48,recoil:.042,shieldFactor:2.15,color:0x55faff},
  beam:{cycle:.083,damage:39,range:26,r:.08,recoil:.09,shieldFactor:1.8,color:0x61eaff},
  plasma:{cycle:3.6,damage:162,speed:17,r:.39,life:2.1,recoil:.71,blast:3.9,shieldFactor:1.4,color:0xff8431},
  emp:{cycle:5.4,damage:4,speed:47,r:.25,life:.84,recoil:.32,color:0xa783ff},
  salvo:{cycle:4.4,damage:33,speed:33,r:.18,life:1.24,recoil:.135,blast:2.6,color:0xff9c48},
  swarm:{cycle:3.2,damage:22,speed:12,r:.14,life:3.1,recoil:.052,blast:1.35,color:0x72ecff},
  cutter:{cycle:.083,damage:174,range:4.7,r:.3,recoil:.13,shieldFactor:1.26,color:0xff722f}
}
export function primaryState(gun,perks){
  const state={...gun,...PRIMARY[gun.kind],cooldown:0,heat:0,overheated:false,
    energy:1,charge:0,lock:0,burst:0,next:0,focus:0,duration:0,pressed:false}
  if(!state.empty){
    state.damage*=gun.damageFactor??1
    state.tickLength=state.cycle
    state.cycle/=gun.rateFactor??1
    if(state.range)state.range*=gun.rangeFactor??1
    state.course=true
    if(perks?.has('heavy')){
      state.widthFactor=1.4
      state.r*=state.widthFactor
    }
    if(perks?.has('focus'))state.focusRange=Math.min(22,state.range??state.speed*state.life)
    if(perks?.has('multi'))state.echoes=[]
    state.lanes=perks?.has('twin')?[-1,1]:[0]
  }
  return state
}
const TURRET={
  laser:{kind:'pulse',r:.106,recoil:.035,life:1.38,shieldFactor:1.6},
  bullet:{kind:'bullet',r:.094,recoil:.029,life:1.48,shieldFactor:.6,color:0xffb253},
  missile:{kind:'missile',r:.166,recoil:.16,life:3.6,blast:1.9,color:0xff9060}
}
const offset=(origin,a,d)=>({x:origin.x+Math.sin(a)*d,z:origin.z+Math.cos(a)*d})
const random=()=>Math.random()*2-1

// When the trigger stays down, carry the fraction of the final simulation
// step into the next cycle. Waiting for aim or releasing the trigger never
// banks time for later shots. Public cooldown values stay nonnegative.
function advanceCycle(system,dt){
  const remaining=system.cooldown>0?system.cooldown-dt:0
  system.cooldown=remaining>1e-8?remaining:0
  return Math.max(0,system.cycle+Math.min(0,remaining))
}

export function aimAt(game,input){
  const p=game.player
  const aim={x:p.x+(input.ax||0),z:p.z+(input.az??-12)}
  const target=input.target?.hp>0?input.target:game.enemies.find(e=>e.hp>0&&covers(e,aim,.66))
  if(!target)return aim
  if(target===input.target&&!input.local&&!covers(target,aim,.66))return {target,x:target.x,z:target.z}
  const local=target===input.target&&input.local?input.local:toLocal(target,aim)
  return {...fromLocal(target,local),target,local}
}

function nearestEnemy(game){
  let closest,range=Infinity
  for(const e of game.enemies){
    if(e.hp<=0)continue
    const d=distance(game.player,e)
    if(d<range){closest=e;range=d}
  }
  return closest
}

function recoil(p,a,amount){
  p.vx-=Math.sin(a)*amount
  p.vz-=Math.cos(a)*amount
}

function launch(game,p,origin,angle,spec,aim,flash=true){
  const {kind,speed,damage,r,life,color,blast,shieldFactor}=spec
  const guided=kind==='missile'||kind==='swarm'
  // Player rounds keep the world-space bore direction, even while strafing.
  // Guided motors and hostile lead calculations still use launch momentum.
  const inherit=guided||p!==game.player
  const shot={...origin,kind,damage,r,color,blast,shieldFactor,
    hullBonus:spec.hullBonus,shieldBonus:spec.shieldBonus,age:0,friend:p===game.player,
    vx:Math.sin(angle)*speed+(inherit?p.vx:0),vz:Math.cos(angle)*speed+(inherit?p.vz:0),
    shooter:p.id??p.kind,time:game.time}
  shot.life=shot.friend?life*(spec.rangeFactor??1):hostileLife(shot)
  // Only an aligned shot may use the picked panel. A lock acquired while
  // slewing belongs to guidance alone, never to impact or part selection.
  if(aim?.target){
    if(guided)shot.guidance={target:aim.target,local:aim.local&&{...aim.local}}
    if(!origin.tracking){shot.target=aim.target;shot.local=aim.local}
  }else if(kind==='missile'&&shot.friend){
    const target=nearestEnemy(game)
    if(target)shot.guidance={target}
  }
  // A stabilizer tightens the impact pattern on the plate. It never
  // rotates the velocity away from the barrel.
  if(kind==='gatling')shot.impactSpread=.04+.12*spec.heat
  if(!guided&&spec.spreadFactor!==undefined)shot.spreadFactor=spec.spreadFactor
  if(guided)shot.angle=angle
  if(spec.course){
    shot.course=true
    shot.focusRange=spec.focusRange
    shot.widthFactor=spec.widthFactor
  }
  recoil(p,angle,spec.recoil)
  game.shots.push(shot)
  if(flash)game.emit('muzzle',shot)
}

const missileRadius=7,missileTurn=3,missileAcceleration=21,missileLead=.5

// A weak lock can only resolve an area around the ship. Keep the same
// uncertainty for the whole flight, including brief trips back into view.
function trackingMargin(shot,target,visibility){
  if(!shot.friend||!visibility)return 0
  const loss=1-visibility(target)
  if(!loss)return 0
  const lock=shot.guidance??shot
  lock.slack??=(4*(target.r+shot.r)+missileLead*Math.hypot(target.vx,target.vz))*Math.sqrt(Math.random())
  return lock.slack*loss
}

// Turn the flight path including the ship's launch momentum. Hold speed
// through a wide bend and resume accelerating on the way out.
function steerMissile(shot,target,goal,dt,margin){
  const speed=Math.hypot(shot.vx,shot.vz)
  const course=speed?Math.atan2(shot.vx,shot.vz):shot.angle
  const lead=Math.min(missileLead,distance(shot,goal)/Math.max(20,speed))
  const aim={x:goal.x+target.vx*lead,z:goal.z+target.vz*lead}
  let delta=turn(course,heading(shot,aim))
  if(margin){
    // Turn just enough to reach the edge of that area. An accurate
    // launch already crossing it keeps its course.
    const range=distance(shot,aim)
    const tolerance=range>margin?Math.asin(margin/range):Math.PI
    delta-=clamp(delta,-tolerance,tolerance)
  }
  const limit=Math.min(missileTurn,speed/missileRadius)*dt
  const angle=course+clamp(delta,-limit,limit)
  const turning=Math.abs(delta)>.4&&speed>=missileTurn*missileRadius
  const next=turning?speed:speed+missileAcceleration*dt
  // While strafing, ease the nose from the bore to the world-space course.
  shot.angle+=clamp(turn(shot.angle,angle),-missileTurn*dt,missileTurn*dt)
  shot.vx=Math.sin(angle)*next
  shot.vz=Math.cos(angle)*next
}

// Turret missiles leave the tube straight. Micro-rockets keep their own
// thrust steering and lock rules. Both coast once the motor burns out.
export function guide(shot,dt,targetVisibility){
  const fast=shot.kind==='swarm',{target,local}=shot.guidance??shot
  const burn=Math.min(dt,(fast?1.65:2.2)-shot.age)
  if(burn<=0)return
  if(target?.hp>0&&(fast||shot.age>=.1)){
    const goal=local?fromLocal(target,local):target
    if(!fast)return steerMissile(shot,target,goal,burn,trackingMargin(shot,target,targetVisibility))
    const t=clamp(distance(shot,goal)/36,.1,.75)
    const desired=heading(shot,{x:goal.x+(target.vx-shot.vx)*t*.86,z:goal.z+(target.vz-shot.vz)*t*.86})
    const limit=burn*6.4
    shot.angle+=clamp(turn(shot.angle,desired),-limit,limit)
  }
  const acceleration=fast?34:missileAcceleration
  shot.vx+=Math.sin(shot.angle)*acceleration*burn
  shot.vz+=Math.cos(shot.angle)*acceleration*burn
}

function launchTurret(game,body,t,spread,spec,aim){
  // The legacy arena's burst fans in world space, with the same initial
  // slope on every shot. Pilot missile dispersion is checked in deck space.
  const pilot=body===game.player
  const origin=muzzle(body,t,pilot?spread:0)
  origin.tracking=t.tracking
  origin.vy=origin.slope*spec.speed
  origin.departure=origin.height
  launch(game,body,origin,origin.angle+(pilot?0:spread),spec,aim)
  discharge(t)
}

export function hostileFire(game,e,dt,goal){
  const heavy=e.kind==='heavy'
  const shot=heavy?{kind:'heavy',speed:13.1,damage:12,r:.24}:{kind:'hostile',speed:14,damage:6,r:.145}
  const spread=heavy?0:((e.burst||3)-2)*.05
  for(const t of e.turrets)track(e,t,dt,goal,heavy?1.36:2.3)
  let fired=false
  for(const t of e.turrets){
    if(!ready(e,t,spread)||e.gun)continue
    launchTurret(game,e,t,spread,{...shot,recoil:.035})
    fired=true
  }
  if(!fired)return
  if(heavy)e.gun=3.6
  else{
    e.burst=(e.burst||3)-1
    e.gun=e.burst?.28:3.25
  }
  game.emit('hostile',e)
}

export function turrets(game,dt,input,aim){
  const p=game.player
  for(const t of p.turrets){
    const item=p.loadout.turrets[t.index]
    if(item.empty)continue
    let point=aim
    if(aim.target){
      const range=distance(fromLocal(p,t),aim)-t.rig.muzzle*p.scale
      const missile=item.kind==='missile'
      const time=Math.max(0,range)/(missile?23:item.speed)
      point={x:aim.x+(aim.target.vx-(missile?p.vx:0))*time,z:aim.z+(aim.target.vz-(missile?p.vz:0))*time}
    }
    track(p,t,dt,point,2.88*(item.turnFactor??1))
  }
  // All poses must be current before checking the neighbouring turrets.
  let fired
  for(const t of p.turrets){
    const item=p.loadout.turrets[t.index]
    if(item.empty)continue
    const nextCycle=advanceCycle(t,dt)
    const held=input.fire
    if(item.heatPerShot&&(t.overheated||!held)){
      t.heat=Math.max(0,(t.heat||0)-dt/item.cooling)
      if(t.heat<1e-8){t.heat=0;t.overheated=false}
    }
    const requested=held&&!t.cooldown&&!t.overheated
    const wide=p.loadout.perks?.has('belt')
    const spread=requested?(wide?random()*.032:item.kind==='missile'?random()*.0025*(item.spreadFactor??1):0):0
    if(!ready(p,t,spread,!!held)||!requested)continue
    const spec={...item,...TURRET[item.kind]}
    if(p.rushTime>0)spec.damage*=1.2
    launchTurret(game,p,t,spread,spec,aim)
    t.cooldown=nextCycle
    if(item.heatPerShot){
      t.heat=Math.min(1,(t.heat||0)+item.heatPerShot)
      t.overheated=t.heat>=1-1e-8
    }
    fired??=item.kind
  }
  if(fired)game.emit('gun',{x:p.x,z:p.z,kind:fired})
}

// The last surface belongs to the closest obstacle the ray actually reached.
// A penetrating rail visits ships in distance order before this endpoint.
export function rayLimit(game,origin,angle,range,radius){
  const dx=Math.sin(angle),dz=Math.cos(angle)
  let blocker
  for(const rock of game.obstacles(origin,offset(origin,angle,range),radius,true)){
    const d=intercept(origin,dx,dz,rock,radius,range)
    if(d<Infinity){range=d;blocker=rock}
  }
  return {range,blocker}
}
export function rayContact(game,b,blocker,ship){
  b.surface=ship?'ship':blocker?.safe?'barrier':blocker?'rock':'free'
  if(ship)b.target=ship
  if(b.surface!=='rock')return
  b.rock=blocker
  b.rockId=blocker.id??blocker.x+'/'+blocker.z
  const last=game.traces?.beams.get(b.source)
  if(b.kind!=='rail'&&last?.rockId===b.rockId&&last.released===undefined)return
  game.emit('spark',{...b,x:b.endX,height:b.endHeight,z:b.endZ,eventId:++game.impactId})
}
function trace(game,g,origin,angle,dt,lane,tick,factor,echo){
  const rail=g.kind==='rail'
  const dx=Math.sin(angle),dz=Math.cos(angle)
  let {range,blocker}=rayLimit(game,origin,angle,g.range,g.r)
  const hits=[]
  for(const e of game.targets??game.enemies){
    if(e.hp<=0)continue
    const d=intercept(origin,dx,dz,e,g.r,range)
    if(d<range)hits.push({e,d})
  }
  hits.sort((a,b)=>a.d-b.d)
  const first=hits[0]
  const focus=lane===1?(g.parallel??={focus:0}):g
  if(!rail){
    if(first)range=first.d
    if(!echo){
      if(first&&first.e===focus.focusTarget)focus.focus=Math.min(1,focus.focus+dt/1.6)
      else focus.focus=0
      focus.focusTarget=first?.e
    }
  }
  const intensity=echo?echo.focus:focus.focus
  const power=g.kind==='beam'?.35+.65*intensity:1
  const source='pilot/'+game.player.primaries.indexOf(g)+(lane===1?'/pair':'')+(echo?'/echo':'')
  const beam={...origin,kind:g.kind,power,color:echo?0xffb14b:g.color,age:echo?0:g.duration,friend:true,
    source,time:game.time,course:true,widthFactor:g.widthFactor,
    endX:origin.x+dx*range,endZ:origin.z+dz*range,endHeight:origin.height,vx:dx*47,vz:dz*47}
  game.beams.push(beam)
  if(!g.duration&&!echo&&lane!==1)game.emit('muzzle',beam)
  if(!rail)rayContact(game,beam,blocker,first?.e)
  if(!tick)return
  const damage=rail?g.damage:g.damage*g.tickLength*(g.kind==='beam'?1+1.8*intensity:1)
  for(const {e,d} of hits){
    const bonus=g.focusRange?1+.35*Math.min(1,d/g.focusRange):1
    game.damage(e,{...beam,...offset(origin,angle,d),damage:damage*factor*bonus,shieldFactor:g.shieldFactor,
      shieldBonus:g.shieldBonus,hullBonus:g.hullBonus})
    if(!rail)break
  }
  if(rail)rayContact(game,beam,blocker,false)
  if(!echo&&!rail&&lane!==1)game.emit('gun',beam)
  if(!echo&&g.echoes)g.echoes.push({at:game.time+.18,angle,lane,factor:factor*.5,focus:intensity,ray:true})
}

function lockMissiles(game,g,dt,aim,origin){
  const p=game.player
  const inCone=e=>e.hp>0&&distance(origin,e)<36&&Math.abs(turn(p.angle,heading(origin,e)))<.31
  const target=aim.target&&inCone(aim.target)?aim.target:
    g.lockTarget&&inCone(g.lockTarget)?g.lockTarget:game.enemies.find(inCone)
  if(g.lockTarget!==target)g.lock=0
  g.lockTarget=target
  if(target)g.lock+=dt/2
  return g.lock>=1-1e-8
}

// A volley is one trigger event, even for a cluster of pellets, a missile
// salvo or a paired beam. Echoes replay its geometry without a second cost.
function startVolley(game,g,origin,angle){
  const {perks,power}=game.player.loadout
  g.volleyFactor=1
  if(!perks)return
  if(perks.has('fan')&&game.time>=(g.fanReady??0)){
    for(const side of [-1,1])impulse(game,origin,angle+side*22*Math.PI/180,12*power,0x67fcff)
    g.fanReady=game.time+.8
  }
  if(perks.has('wings')){
    g.volleys=(g.volleys??0)+1
    if(g.volleys%5===0){
      g.volleyFactor=1.6
      for(const side of [-1,1]){
        const wing=impulse(game,origin,angle+side*.58,18*power,0xffeb94)
        wing.bend=-side*1.65
        wing.r=.28
      }
    }
  }
}

function parallel(origin,angle,lane){
  if(!lane)return origin
  return {...origin,x:origin.x+.29*lane*Math.cos(angle),z:origin.z-.29*lane*Math.sin(angle)}
}

function round(game,g,origin,angle,aim=null,flash=true,recoilFactor=1){
  for(const lane of g.lanes){
    const factor=g.volleyFactor*(lane ? .65 : 1)
    const spec={...g,damage:g.damage*factor,recoil:g.recoil*recoilFactor/g.lanes.length}
    const show=flash&&lane!==1
    launch(game,game.player,parallel(origin,angle,lane),angle,spec,aim,show)
    if(g.echoes)g.echoes.push({at:game.time+.18,angle,lane,factor:factor*.5,aim,show})
  }
}

function rays(game,g,origin,angle,dt,nextCycle){
  const rail=g.kind==='rail',tick=rail||!g.cooldown
  if(tick)startVolley(game,g,origin,angle)
  for(const lane of g.lanes){
    trace(game,g,parallel(origin,angle,lane),angle,dt,lane,tick,g.volleyFactor*(lane ? .65 : 1))
  }
  recoil(game.player,angle,g.recoil*(rail?1:dt))
  if(!rail){
    g.duration+=dt
    if(tick)g.cooldown=nextCycle
  }
}

function repeatShots(game,g,origin){
  while(g.echoes?.length&&g.echoes[0].at<=game.time+1e-8){
    const shot=g.echoes.shift()
    const {angle,lane,factor}=shot
    const pos=parallel(origin,angle,lane)
    if(shot.ray)trace(game,g,pos,angle,0,lane,true,factor,shot)
    else launch(game,game.player,pos,angle,{...g,damage:g.damage*factor,recoil:0,color:0xffb14b},shot.aim,shot.show)
  }
}

export function primary(game,dt,input,aim){
  const p=game.player
  const hardpoints=shipSpec(p).guns
  for(const [index,g] of p.primaries.entries())firePrimary(game,dt,input,aim,g,hardpoints[index])
}
function firePrimary(game,dt,input,aim,g,x){
  const p=game.player
  if(g.empty)return
  // The keyboard has a single trigger. The legacy fields are accepted by
  // the headless 0.6 training simulations, never bound to keys by the UI.
  const pressed=!!(input.primary??(g.heavy?input.heavy:input.light))
  const rising=pressed&&!g.pressed
  g.pressed=pressed
  if(!pressed&&!g.legacyCharge)g.charge=0
  const firing=pressed&&!g.overheated
  const nextCycle=advanceCycle(g,dt)
  const origin={...fromLocal(p,{x,z:-7.32}),height:.39*p.scale}
  // Fixed mounts share the hull heading. Only the swarm uses the cursor to lock.
  const angle=p.angle
  repeatShots(game,g,origin)
  if(g.kind==='beam'||g.kind==='cutter'){
    if(firing){
      rays(game,g,origin,angle,dt,nextCycle)
      g.energy=Math.max(0,g.energy-dt/((g.kind==='beam'?3.2:2.34)*(g.energyFactor??1)))
      if(!g.energy)g.overheated=true
    }else{
      g.energy=Math.min(1,g.energy+.44*dt)
      if(g.energy>.38)g.overheated=false
      g.duration=g.focus=0
      g.focusTarget=g.parallel=null
    }
    return
  }
  if(g.kind==='gatling'&&!firing){
    g.heat=Math.max(0,g.heat-.53*dt/(g.coolingFactor??1))
    if(g.heat<.22)g.overheated=false
  }
  if(g.burst){
    g.next-=dt
    if(g.next>0)return
    g.burst--
    g.next=.062
    round(game,g,origin,angle)
    return
  }
  if(!pressed){g.lock=0;g.lockTarget=null}
  if(g.cooldown||(!firing&&!g.charge))return
  if(g.heavy&&!rising&&!g.charge&&g.kind!=='swarm')return
  if(g.kind==='rail'){
    if(!g.charge){
      g.legacyCharge=input.primary===undefined
      game.emit('charge',p)
    }
    g.charge+=dt/.45
    if(g.charge<1-1e-8)return
    g.charge=0
  }
  if(g.kind==='swarm'&&!lockMissiles(game,g,dt,aim,origin))return
  if(g.kind!=='rail')startVolley(game,g,origin,angle)
  const spreadFactor=g.spreadFactor??1
  switch(g.kind){
    case 'rail':
      rays(game,g,origin,angle,dt,nextCycle)
      break
    case 'swarm':
      for(let i=0;i<8;i++){
        round(game,g,origin,angle+(i-3.5)*.105*spreadFactor,{
          target:g.lockTarget,local:g.lockTarget===aim.target?aim.local:undefined})
      }
      g.lock=0
      g.lockTarget=null
      break
    case 'salvo':
      g.burst=5
      g.next=.062
      round(game,g,origin,angle)
      break
    case 'flak':
      for(let i=-5;i<=5;i++){
        const spread=(i*.069+random()*.018)*spreadFactor
        round(game,g,origin,angle+spread,null,i===0,1/11)
      }
      break
    case 'gatling':
      g.heat=Math.min(1,g.heat+.024*(g.heatFactor??1))
      if(g.heat===1)g.overheated=true
      round(game,g,origin,angle)
      break
    default:round(game,g,origin,angle)
  }
  g.cooldown=nextCycle
  game.emit(g.heavy?'plasma':'gun',{...origin,kind:g.kind})
}
