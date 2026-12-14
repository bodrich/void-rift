import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {SectorBattle,validateWorld} from '../src/simulation.js'
import {getLoadout} from '../src/inventory.js'
import {claimReward} from '../src/economy.js'
import {distance,turn,heading,zones,fromLocal} from '../src/flight.js'
import {patrolPose} from '../src/patrol.js'
import {batteries} from '../src/patrol-combat.js'
import {flyFormation} from '../src/patrol-spacing.js'
import {Obstacles,STATIONS} from '../src/sector.js'
import {patrolWarning,signalLeaders} from '../src/patrol-alert.js'
import {patrolGame,run} from '../scripts/patrol-sweep.mjs'
import {channel} from '../scripts/patrol-channel.js'

const dt=1/120
const step=(b,n)=>{for(let i=0;i<n;i++)b.step(dt)}
const strike=(b,e,shot={},direct=true)=>b.damage(e,{kind:'rail',damage:3,x:e.x,z:e.z,vx:0,vz:-47,...shot},direct)
const move=(b,g,x,z)=>{
  Object.assign(b.player,{x:g.x+x,z:g.z+z,vx:0,vz:0})
  b.populate()
}
function reload(b){
  b.snapshot()
  const copy=JSON.parse(JSON.stringify(b.campaign))
  assert.ok(validateWorld(copy.world))
  return new SectorBattle(()=>{},getLoadout(copy),copy)
}
function state(game,id='R2'){
  const g=game.groupsById[id]
  const members=g.members.map(e=>[e.id,e.x,e.z,e.angle,e.vx,e.vz,e.hp,e.shield,e.gun,...e.ports.map(p=>p.cooldown)]).sort()
  return JSON.parse(JSON.stringify([g.state,g.lastKnown,g.farTime,g.reaction,g.tactics,members]))
}

test('41 · hidden shot gives the same trace on both courses, no pilot memory or fire',()=>{
  function flight(sign){
    const b=patrolGame(5),g=b.groupsById.R2
    move(b,g,0,43)
    b.player.vx=sign*1.5
    const cover={id:'test-occluder',kind:'rock',x:g.x,z:g.z+30,r:8}
    b.terrain=new Obstacles([cover])
    let fired=0,rewards=0
    b.emit=(kind,actor)=>{
      if(kind==='hostile')fired++
      if(kind==='defeat'&&claimReward(b.campaign,kind,actor))rewards++
    }
    const e=g.members[1]
    strike(b,e,{damage:999})
    strike(b,e,{damage:999})
    assert.equal(b.kills,1)
    assert.equal(rewards,1)
    const copy=reload(b)
    assert.equal(copy.campaign.credits,b.campaign.credits)
    assert.deepEqual(Object.keys(copy.campaign.rewards.patrols.R2.paid),[e.id])
    assert.equal(claimReward(copy.campaign,'defeat',e),null)
    assert.equal(g.tactics.trace.id,e.id)
    assert.equal(Math.abs(g.tactics.trace.angle),0)
    step(b,40)
    assert.equal(g.lastKnown,null)
    assert.equal(g.state,'contact')
    assert.ok(g.tactics.scout)
    const before=structuredClone(g.tactics.trace),{reaction,farTime}=g
    strike(b,g.members[2],{vx:4})
    assert.deepEqual(g.tactics.trace,before)
    assert.equal(g.reaction,reaction)
    assert.equal(g.farTime,farTime)
    step(b,32)
    strike(b,g.members[2],{kind:'swarm'})
    assert.equal(g.tactics.trace.angle,undefined)
    step(b,100)
    assert.equal(g.state,'contact')
    assert.equal(g.lastKnown,null)
    assert.equal(g.watch.call,undefined)
    assert.equal(fired,0)
    const result=state(b)
    step(b,190)
    assert.equal(g.state,'return')
    return result
  }
  assert.deepEqual(flight(-1),flight(1))
})

test('41 · indirect or directionless damage records only a point, misses and station protection are silent',()=>{
  for(const [shot,direct] of [[{kind:'missile'},true],[{vx:undefined,vz:undefined},true],[{},false]]){
    const b=patrolGame(5),g=b.groupsById.R2
    move(b,g,0,52)
    b.projectile({kind:'pulse',life:.1,vx:0,vz:20,x:g.x,z:g.z+40,r:.05,damage:1,friend:true},.1)
    assert.equal(g.state,'patrol')
    strike(b,g.members[0],shot,direct)
    assert.equal(g.state,'return')
    assert.equal(g.tactics.trace.angle,undefined)
    assert.equal(g.lastKnown,null)
    move(b,STATIONS[1],0,0)
    step(b,2)
    assert.ok(b.safe)
    assert.equal(g.state,'return')
    assert.ok(!g.members.some(e=>e.warning))
  }
})

test('41 · a hidden follow-up cannot restart pursuit or move the field search',()=>{
  const b=patrolGame(5),g=b.groupsById.Y6
  const e=g.members[0]
  move(b,e,(g.x-e.x)*9/distance(e,g),(g.z-e.z)*9/distance(e,g))
  b.blocked=()=>false
  b.patrol(dt)
  assert.equal(g.state,'contact')
  const last=structuredClone(g.lastKnown)
  b.blocked=()=>true
  for(let i=0;i<360;i++)b.patrol(dt)
  assert.equal(g.state,'search')
  const remaining=g.reaction
  b.player.x+=2
  strike(b,e)
  assert.equal(g.state,'search')
  assert.equal(g.reaction,remaining)
  assert.deepEqual(g.lastKnown,last)
  b.blocked=()=>false
  b.patrol(dt)
  assert.equal(g.state,'contact')
  assert.notDeepEqual(g.lastKnown,last)
})

test('41 · border burst never re-arms the first arc or resets combat timers',()=>{
  const b=patrolGame(5),g=b.groupsById.R2
  move(b,g,0,24)
  step(b,52)
  const {reaction}=g,e=g.members[5],gun=e.gun
  move(b,g,0,53)
  strike(b,e)
  assert.equal(g.state,'return')
  assert.equal(g.reaction,reaction)
  assert.equal(e.gun,gun)
  const deadline=g.tactics.evadeUntil
  assert.equal(deadline,b.time+3)
  assert.equal(g.tactics.slots.filter(s=>s.inner).length,g.members.length)
  step(b,80)
  const copy=reload(b)
  for(const game of [b,copy]){
    const watch=game.groupsById.R2
    for(let j=0;j<5;j++){
      strike(game,watch.members[5],{vx:15-j})
      assert.equal(watch.tactics.evadeUntil,deadline)
      assert.equal(watch.reaction,reaction)
      step(game,84)
      assert.equal(watch.state,'return')
    }
    move(game,watch,0,24)
    step(game,1)
    assert.equal(watch.state,'contact')
    assert.ok(Math.abs(watch.reaction-reaction+dt)<1e-6)
    assert.ok(watch.members[5].gun<gun)
  }
  assert.deepEqual(state(b),state(copy))
})

test('41 · an emitted beam keeps its bearing when the pilot disappears, including after reload',()=>{
  const b=patrolGame(1),g=b.groupsById.R10
  const cruiser=g.members.find(e=>e.classId==='cruiser')
  const port=cruiser.ports[0]
  port.kind='beam'
  Object.assign(cruiser,{x:g.x,z:g.z,angle:0,vx:0,vz:0})
  const muzzle=fromLocal(cruiser,port)
  const target={x:muzzle.x,z:muzzle.z+10}
  Object.assign(b.player,target)
  assert.ok(batteries(b,cruiser,dt,target))
  assert.equal(port.course,0)
  const copy=reload(b)
  for(const game of [b,copy]){
    const ship=game.groupsById.R10.members.find(e=>e.id===cruiser.id)
    // The scenario gives either random cruiser loadout the same test beam.
    ship.ports[0].kind='beam'
    assert.equal(ship.ports[0].course,0)
    game.player.x+=4
    game.terrain=new Obstacles([{kind:'rock',id:'screen',r:1,x:muzzle.x,z:muzzle.z+6}])
    batteries(game,ship,dt,null)
    const beam=game.beams.at(-1)
    assert.equal(beam.endX,muzzle.x)
    assert.ok(beam.endZ<muzzle.z+6)
    for(let k=0;k<90;k++)batteries(game,ship,dt,null)
    assert.equal(ship.ports[0].duration,0)
    assert.equal(ship.ports[0].course,undefined)
  }
})

test('41–42 · current and previous hulls pursue and clear R2 for all 960 steps',()=>{
  for(const original of [true,false]){
    const r=run({original})
    assert.equal(r.tracked,846)
    assert.equal(r.time,8)
    assert.equal(r.end,'')
    assert.equal(r.before.frames,0)
    assert.equal(r.after.frames,0)
    assert.ok(r.before.minGap>0)
    assert.ok(r.passes.length>=2&&r.firstAttack>1&&r.firstHit>1)
    assert.notEqual(r.exit,null)
  }
})

test('41 · two standard rail emissions 4.35 s apart reward tracking the damaged frigate',()=>{
  for(const mode of ['straight','turn']){
    const r=run({mode,steps:576})
    const [first,second]=r.events.filter(e=>e.kind==='rail')
    assert.ok(Math.abs(first.d-35)<1e-8&&Math.abs(second.t-first.t-4.35)<1e-8)
    assert.ok(Math.hypot(first.x-second.x,first.z-second.z)>.5)
    assert.ok(r.seen&&r.leader)
    assert.equal(r.events.filter(e=>e.id===r.target).length,mode==='straight'?1:2)
    if(mode==='straight')assert.equal(first.angle,second.angle)
    else assert.notEqual(first.angle,second.angle)
  }
})

test('42 · activation, locked intercept, passage order and movement survive restore and reversed iteration',()=>{
  const b=patrolGame(5),g=b.groupsById.R2
  move(b,g,0,24)
  for(let i=0;i<500&&!g.tactics.slots.some(s=>s.job==='lead'&&s.lock);i++)b.step(dt)
  assert.ok(g.tactics.slots.some(s=>s.job==='lead'&&s.lock))
  const copy=reload(b),restored=copy.groupsById.R2
  assert.deepEqual(state(b),state(copy))
  assert.deepEqual(g.members.map(e=>e.warning),restored.members.map(e=>e.warning))
  restored.members.reverse()
  for(let i=0;i<550;i++){
    b.step(dt);copy.step(dt)
    if(i%110===0)assert.deepEqual(state(b),state(copy))
  }
  assert.deepEqual(state(b),state(copy))
  const raw=JSON.parse(JSON.stringify(b.snapshot()))
  for(const corrupt of [
    t=>t.group='R9',t=>t.generation++,t=>t.slots[0].index=99,t=>t.slots[0].hold=-.1,
    t=>t.slots[0].lock={x:0,z:1,until:Infinity},t=>t.visual.vx=NaN,t=>t.lane={id:'R2-2-1'},
    t=>t.lastHit=4,t=>t.slots[0].side='-1',t=>t.slots[0].avoid=true
  ]){
    const data=structuredClone(raw)
    corrupt(data.groups[1].tactics)
    assert.equal(validateWorld(data),false)
  }
  delete raw.groups[1].tactics
  assert.ok(validateWorld(raw))
  const old=new SectorBattle(()=>{},getLoadout(b.campaign),{...b.campaign,world:raw})
  assert.equal(old.groupsById.R2.tactics,undefined)
  step(old,2)
})

test('46 · a pre-catalogue small watch cannot be relabelled with new hulls',()=>{
  const record=JSON.parse(JSON.stringify(patrolGame(5).snapshot()))
  const g=record.groups.find(o=>o.id==='R6')
  g.members.length=g.roster.length=g.watch.tickets.length=g.projects.length=2
  delete g.route.slots
  delete g.tactics
  assert.equal(validateWorld(record),false)
  delete g.catalogVersion
  delete g.projects
  assert.ok(validateWorld(record))
})

test('42 · a hull rejoins its moving place without a position, heading or velocity jump',()=>{
  const b=patrolGame(5),g=b.groupsById.R2
  move(b,g,0,24)
  step(b,140)
  move(b,g,0,53)
  let last
  for(let i=0;i<2400&&g.state!=='patrol';i++){
    last=g.members.map(e=>[e.x,e.z,e.angle,e.vx,e.vz])
    b.step(dt)
  }
  assert.equal(g.state,'patrol')
  for(const [i,e] of g.members.entries()){
    const q=patrolPose(g,e.index,b.time)
    assert.ok(distance(e,q)<.095&&Math.abs(turn(e.angle,q.angle))<Math.PI/60)
    assert.ok(Math.hypot(e.vx-q.vx,e.vz-q.vz)<.15)
    assert.ok(Math.hypot(e.x-last[i][0],e.z-last[i][1])<.1)
  }
})

test('42 · a helper meets a hull with no thrust, independent of traversal order',()=>{
  function passage(reverse){
    const game=patrolGame(5),{R4:g,P4:h}=game.groupsById
    game.obstacles=()=>[]
    const a=g.members.find(e=>e.classId==='scout'),b=h.members.find(e=>e.classId==='scout')
    Object.assign(a,{x:0,z:0,vx:0,vz:5,omega:0,angle:0})
    Object.assign(b,{x:0,z:12,vx:0,vz:0,omega:0,angle:Math.PI})
    for(const part of b.engines)part.hp=0
    a.ticket.aid={to:h.id,generation:h.generation,until:60,x:0,z:20}
    const sa={},sb={}
    let waited=false,clearance=Infinity
    for(let i=0;i<420;i++){
      game.time+=dt
      const plans=[{e:a,g,s:sa,mode:'seek',speed:7,point:a.ticket.aid,priority:4,side:1},
        {e:b,g:h,s:sb,mode:'drift',speed:0,point:b,priority:9,side:-1}]
      flyFormation(game,reverse?plans.reverse():plans,dt)
      waited||=sa.wait>0
      const other=zones(b)
      for(const p of zones(a))for(const q of other)clearance=Math.min(clearance,distance(p,q)-p.r-q.r)
    }
    assert.ok(waited&&clearance>0)
    assert.equal(a.group,g.id)
    assert.equal(b.z,12)
    return [a.x,a.z,a.vx,a.vz,sa,clearance]
  }
  assert.deepEqual(passage(false),passage(true))
})

test('42 · narrow channel ownership and clearance survive reload and reversed traversal',()=>{
  const fresh=channel(patrolGame(5))
  assert.ok(fresh.transit.some(s=>s.gate?.slot===0))
  assert.ok(fresh.transit.some(s=>s.gate?.slot>0))
  assert.ok(fresh.closest>0)
  assert.deepEqual(fresh.entries.map(o=>o.id),['R2-1-2','R2-1-3'])
  assert.ok(fresh.entries[1].tick-fresh.entries[0].tick>30)
  assert.deepEqual(channel(patrolGame(5),{reverse:true,reloadAt:220}),fresh)
})

test('41 · the visible leader has a camera-relative warning and a static low-motion seam',()=>{
  const game=patrolGame(5),g=game.groupsById.R2
  move(game,g,0,24)
  step(game,22)
  const leader=g.members.find(e=>e.warning)
  assert.ok(leader)
  const left=heading(game.player,leader)+Math.PI/2
  assert.match(patrolWarning(game,g,left),/слева/)
  assert.match(patrolWarning(game,g,left+Math.PI),/справа/)
  const view={scene:new Scene(),reducedMotion:true}
  const pilots=new Map([[leader,{pose:leader}]])
  signalLeaders(view,game,pilots)
  const [mesh]=view.signalSeams
  assert.ok(mesh.visible&&mesh.material.depthTest)
  assert.equal(mesh.material.uniforms.phase.value,-1)
  view.reducedMotion=false
  signalLeaders(view,game,pilots)
  assert.ok(mesh.material.uniforms.phase.value>0)
  game.blocked=()=>true
  assert.equal(patrolWarning(game,g,left),'')
  signalLeaders(view,game,pilots)
  assert.equal(mesh.visible,false)
})
