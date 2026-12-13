import {test} from 'node:test'
import assert from 'node:assert/strict'
import {SectorBattle,validateWorld} from '../src/simulation.js'
import {BY_ID} from '../src/sector.js'
import {validProfile} from '../src/profile.js'
import {createCampaign,getLoadout} from '../src/inventory.js'
import {Mining} from '../src/mining.js'
import {mineral} from '../src/cargo.js'
import {claimReward,beginRecovery} from '../src/economy.js'
import {settle,tickOrders,freeSpace} from '../src/patrol-orders.js'
import {activeGate,arm,selectSignal,summon,polar,sectorAngle,hitSignal,withdraw,dossiers} from '../src/signals.js'
import {signalThemes} from '../src/score.js'
import {musicState} from '../src/ambience.js'
import {SignalScene} from '../src/signal-scene.js'

function world(seed=3,c={...createCampaign(),seed,docked:false,signalAccess:true}){
  const game=new SectorBattle((name,e)=>{if(name==='defeat')game.mining.reward(name,e)},getLoadout(c),c)
  game.mining=new Mining(game,()=>.99)
  return game
}
function reload(game){
  game.snapshot()
  const c=JSON.parse(JSON.stringify(game.campaign))
  assert.ok(validateWorld(c.world))
  assert.ok(validProfile(c))
  return world(c.seed,c)
}
const position=(e,p)=>Object.assign(e,{x:p.x,z:p.z,vx:0,vz:0})
function lastScout(g){
  const [scout,...escorts]=g.groupsById.R6.members
  for(const e of escorts)g.damage(e,{damage:1000,x:e.x,z:e.z})
  return scout
}
function surrender(g){
  const e=lastScout(g)
  position(g.player,{x:e.x-12,z:e.z})
  g.populate()
  g.damage(e,{damage:e.shield+.84*e.hp,x:e.x,z:e.z})
  assert.equal(g.groupsById.R6.watch.offer.id,e.id)
  return e.id
}
test('passage survives reload, rejects simultaneous replies and disallows both trophy and bonus',()=>{
  for(const choice of ['free','credits','cargo']){
    let g=world()
    const id=surrender(g)
    const before=structuredClone(g.campaign.rewards.patrols.R6.paid)
    g.step(.07)
    const time=g.groupsById.R6.watch.offer.time
    g=reload(g)
    assert.equal(g.groupsById.R6.watch.offer.time,time)
    g.campaign.cargo.push(mineral('space','scheelite',23,'Y5'))
    assert.equal(freeSpace(g),1)
    assert.equal(settle(g,id,'cargo'),false)
    g.campaign.cargo=[]
    assert.equal(settle(g,id,choice),true)
    assert.equal(settle(g,id,'credits'),false)
    const neutral=g.groupsById.R6.outbound
    g.damage(neutral,{damage:999})
    assert.equal(claimReward(g.campaign,'defeat',neutral),null)
    g=reload(g)
    assert.equal(g.kills,11)
    assert.equal(g.campaign.cargo.length,choice==='cargo'?1:0)
    assert.equal(g.campaign.credits,choice==='credits'?1440:1400)
    assert.deepEqual(g.campaign.rewards.patrols.R6,{generation:1,cleared:false,paid:before,passed:id})
    const group=g.groupsById.R6
    position(group.outbound,{x:group.x+53,z:group.z})
    let reaction=0
    g.reputation=(_,delta)=>reaction+=delta
    g.step(.05)
    assert.equal(reaction,choice==='free'?2:0)
    assert.equal(group.outbound,undefined)
    g.time=group.respawnAt+1
    position(g.player,{x:100,z:10})
    g.populate()
    assert.equal(group.generation,2)
    assert.equal(group.pastKills,11)
    reload(g)
  }
})
test('truce, rejection and lethal shots close an unanswered offer once',()=>{
  for(const type of ['decline','expired','truce','death']){
    const g=world(),id=surrender(g),r=g.groupsById.R6
    if(type==='truce')g.patrolEvent('R6','truce')
    if(type==='decline')settle(g,id,'decline')
    if(type==='expired')g.step(6.02)
    if(type==='death')g.damage(r.members[0],{damage:1e4,x:r.x,z:r.z})
    assert.equal(r.watch.offer,undefined)
    assert.equal(settle(g,id,'free'),false)
    assert.equal(g.kills,11+Number(type==='death'))
    reload(g)
  }
})
test('one leader per watch, conserved shield and order receipt across the transfer',()=>{
  let g=world(),r=g.groupsById.R4
  const leader=r.members.find(e=>e.ticket.commander),ally=r.members.find(e=>e!==leader)
  assert.equal(leader.ticket.commander,'brace')
  position(leader,r)
  position(ally,{x:r.x+6,z:r.z})
  ally.shield=0
  const source=leader.shield,gain=Math.min(20,ally.shieldMax)
  r.state='chase';r.detected=true
  tickOrders(g,r,.5)
  assert.equal(r.watch.order.time,1.5)
  g=reload(g)
  r=g.groupsById.R4
  tickOrders(g,r,1.5)
  assert.equal(r.members.find(e=>e.id===leader.id).shield,source-gain)
  assert.equal(r.members.find(e=>e.id===ally.id).shield,gain)
  g=reload(g);r=g.groupsById.R4
  tickOrders(g,r,1)
  assert.equal(r.watch.ordered,true)
  assert.equal(r.watch.order,undefined)
  const before=g.campaign.credits
  g.damage(r.members.find(e=>e.id===leader.id),{damage:999,x:leader.x,z:leader.z})
  assert.equal(g.campaign.credits-before,375)
  reload(g)
})
test('R4 calls one existing P4 member across two reloads, entering cover aborts the call',()=>{
  for(const abort of [false,true]){
    let g=world(5),r=g.groupsById.R4,b=g.groupsById.P4
    position(g.player,{x:(r.x+b.x)/2,z:(r.z+b.z)/2})
    for(const e of r.members.slice(1))g.damage(e,{damage:999,x:e.x,z:e.z})
    position(r.members[0],{x:g.player.x-9,z:g.player.z})
    r.state='chase'
    g.populate()
    tickOrders(g,r,.01)
    assert.ok(r.watch.call)
    const id=r.watch.call.id
    assert.equal(r.watch.call.from,'P4')
    g=reload(g);r=g.groupsById.R4
    if(abort)r.farTime=.01
    tickOrders(g,r,2)
    g=reload(g)
    const helpers=g.targets.filter(e=>e.ticket?.aid)
    assert.equal(helpers.length,abort?0:1)
    if(!abort)assert.equal(helpers[0].id,id)
    assert.equal(g.groupsById.P4.members.length,15)
    assert.equal(g.groupsById.R4.watch.call,undefined)
  }
})
test('all signal phase transitions, payment, replay and music survive reload',()=>{
  let g=world(5)
  const scene=new SignalScene()
  assert.deepEqual(Object.values(signalThemes).map(v=>v.bpm),[108,124,138])
  for(const spec of dossiers){
    const id=spec.id
    assert.ok(selectSignal(g,id))
    let s=g.signals.active
    const near=(angle=0)=>position(g.player,polar(s,angle,s.radius||8))
    near()
    assert.ok(summon(g))
    g.step(6.12)
    const strike=(side=1)=>hitSignal(g,g.boss,{damage:20000,x:s.x+side*2,z:s.z})
    const advance=()=>{
      g=reload(g);s=g.signals.active
      g.step(1.1)
      scene.update(g)
      assert.ok(scene.visible)
      assert.equal(musicState(g,[],true,false).phase,s.phase)
      assert.equal(g.targets.filter(e=>e.boss).length,1)
    }
    assert.equal(musicState(g,[],true,false).signal,id)
    if(!id){
      for(let i=0;i<2;i++){near(sectorAngle(s,activeGate(s)));g.step(.06)}
    }else if(id===1){
      g.step(2.04);assert.ok(strike(arm(s)))
    }else{assert.ok(strike());assert.ok(strike())}
    assert.equal(s.phase,2)
    assert.equal(strike(),false)
    advance()
    if(!id){near(s.angle);g.step(17)}
    if(id===1){near(s.angle);g.step(4.1)}
    if(id===2)for(const i of s.sequence){near(sectorAngle(s,i));g.step(.05)}
    assert.ok(s.window>0,'No damage window for '+spec.name)
    advance()
    assert.ok(strike())
    assert.equal(s.phase,3)
    assert.ok(Math.abs(s.hp-spec.hp*spec.threshold)<.0001)
    advance()
    g.step(1)
    near(s.angle)
    assert.ok(strike(arm(s)))
    assert.equal(g.boss,null)
    assert.deepEqual(g.signals.won,dossiers.slice(0,id+1).map(d=>d.reward))
    g=reload(g)
    assert.ok(selectSignal(g,id))
    assert.ok(g.signals.active.practice)
    withdraw(g,true)
    assert.equal(g.kills,0)
  }
  assert.equal(g.campaign.credits,4300)
  assert.equal(g.campaign.finance.rows.filter(r=>r.ref?.includes('/signal/')).length,3)
})
test('leaving with one percent left forfeits the window, ends the theme and starts a fresh attempt',()=>{
  const g=world()
  assert.ok(selectSignal(g,0))
  let s=g.signals.active
  position(g.player,s)
  summon(g)
  g.step(6.2)
  s.phase=3;s.hp=4
  position(g.player,{x:s.x+67,z:s.z})
  g.step(7.9)
  assert.ok(s.depart>7)
  g.step(.2)
  assert.equal(g.signals.active,null)
  assert.equal(typeof musicState(g,[],true,false),'string')
  assert.equal(g.campaign.credits,300)
  assert.ok(selectSignal(g,0))
  s=g.signals.active
  position(g.player,s)
  assert.ok(summon(g))
  assert.equal(s.phase,1)
  assert.equal(s.attempt,2)
  assert.equal(s.hp,440)
})
test('a decisive hit in the same simulation step as losing the pilot settles one signal before rescue',()=>{
  for(const reverse of [false,true]){
    const g=world()
    assert.ok(selectSignal(g,0))
    const s=g.signals.active
    position(g.player,polar(s,0,10))
    assert.ok(summon(g))
    g.step(6.1)
    Object.assign(s,{phase:3,clock:2.01,hp:1,angle:0})
    const make=(point,friend)=>({x:point.x,z:point.z,vx:0,vz:2,r:.1,age:0,life:1,friend,kind:'pulse',damage:1000})
    const shots=[make(s,true),{...make(g.player,false),signal:true}]
    g.shots=reverse?shots.reverse():shots
    g.emit=(type,p)=>{if(type==='lost')beginRecovery(g.campaign,p)}
    g.step(1/120)
    assert.deepEqual(g.signals.won,[900])
    assert.equal(g.campaign.recovery.wallet,1200)
    assert.equal(g.campaign.recovery.penalty,60)
    const again=reload(g)
    assert.equal(again.signals.active,null)
    assert.equal(again.campaign.credits,1200)
    assert.equal(again.campaign.finance.rows.filter(r=>r.ref?.includes('/signal/')).length,1)
  }
})
test('R7 truce cancels the relay order without restoring the command, and forged offers cannot be loaded',()=>{
  let g=world(),r=g.groupsById.R7
  position(g.player,{x:r.x+15,z:r.z})
  r.state='chase'
  g.populate()
  tickOrders(g,r,.14)
  assert.equal(r.watch.order.type,'relay')
  g=reload(g)
  g.patrolEvent('R7','truce')
  r=g.groupsById.R7
  assert.equal(r.watch.ordered,true)
  assert.equal(r.watch.order,undefined)
  assert.equal(r.state,'return')
  g=world()
  surrender(g)
  const data=g.snapshot()
  data.groups.find(row=>row.id==='R6').watch.offer.service='B999'
  assert.equal(validateWorld(data),false)
})
test('G04 disabled neutrals leave under tow, survive reload and release the next watch',()=>{
  const first=world(),e=lastScout(first)
  position(first.player,{x:e.x-12,z:e.z})
  const hit=(damage,part)=>first.damage(e,{damage,target:e,x:e.x,z:e.z,
    local:part&&{x:part.x,z:part.z,part}})
  hit(e.shield)
  for(const engine of e.engines)hit(engine.hp,engine)
  hit(e.hp-e.max*.2)
  assert.equal(e.hp,e.max*.2)
  assert.ok(settle(first,e.id,'free'))
  first.step(1)
  const g=reload(first),r=g.groupsById.R6
  const rep=[]
  g.reputation=(service,delta)=>rep.push([service,delta])
  assert.ok(r.outbound.ticket.tow)
  assert.ok(r.outbound.engines.every(o=>o.hp===0))
  position(g.player,BY_ID.B3.approach)
  g.inView=()=>true
  g.step(21)
  assert.ok(r.outbound)
  assert.deepEqual(rep,[['B2',2]])
  g.inView=()=>false
  g.step(.01)
  assert.equal(r.outbound,undefined)
  g.time=r.respawnAt+1
  g.populate()
  assert.equal(r.generation,2)
  assert.equal(g.kills,11)
  reload(g)
})
