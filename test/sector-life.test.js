import test from 'node:test'
import assert from 'node:assert/strict'
import {sector,snapshot,campaignFixture} from '../scripts/campaign-fixture.mjs'
import {validProfile} from '../src/profile.js'
import {enterSystem,travelSnapshot} from '../src/star-routes.js'
import {GATE} from '../src/sector.js'
import {initLife,stepLife,answerCall,callCheck,drift,measure,phenomenon} from '../src/sector-life.js'
import {initIndustry,stepIndustry} from '../src/industry.js'
import {mountPins,setPin} from '../src/markers.js'
import {Group} from 'three'
import {CivilianScene} from '../src/civilian-scene.js'

function game(data){
  const g=sector(data)
  initIndustry(g.campaign);enterSystem(g);mountPins(g);initLife(g)
  return g
}
test('31.1 | credit a decision once, clamp reputation, keep tiers across reload',()=>{
  const g=game(),l=g.campaign.life
  assert.equal(g.reputation('B3',20,'SOS1','Тест'),true)
  assert.equal(g.reputation('B3',20,'SOS1','Тест'),false)
  assert.equal(l.discounts.B3,1)
  g.reputation('B3',99,'SOS2','Тест')
  assert.equal(l.reputation.B3,100)
  assert.equal(game(snapshot(g)).campaign.life.discounts.B3,2)
  g.reputation('B3',-200,'SOS3','Тест')
  assert.equal(l.discounts.B3,0)
  assert.equal(l.reputation.B3,-100)
})
test('31.2 | defer during boss, no spawn in view, deterministic SOS after three misses',()=>{
  const g=game(),l=g.campaign.life
  g.time=l.next=180;l.misses=3
  g.signals.active={phase:2}
  callCheck(g)
  assert.ok(!g.call)
  g.signals.active=null;g.inView=()=>true
  callCheck(g)
  assert.equal(l.roll,0)
  assert.equal(l.next,210)
  g.time=210;g.inView=()=>false
  const replay=game(snapshot(g))
  callCheck(g);callCheck(replay)
  assert.deepEqual(replay.call,g.call)
  assert.ok(g.call)
  const kind=g.call.kind
  assert.ok(answerCall(g,'accept'))
  assert.equal(g.call.status,'enroute')
  answerCall(g,'pass')
  g.time=l.next;l.misses=3
  callCheck(g)
  assert.notEqual(g.call.kind,kind)
  snapshot(g)
})
test('31.3 | convoy moves cargo on active time, single receipts across two market cycles',()=>{
  const g=game(),c=g.campaign,l=c.life
  for(let n=0;n<6100;n++){
    g.time+=.1
    stepLife(g,.1,{})
    stepIndustry(g,.1)
  }
  assert.ok(l.flights.every(o=>o.trip>0))
  assert.ok(c.industry.delivered.some(id=>id.includes('-dock-')))
  assert.equal(new Set(c.industry.delivered).size,c.industry.delivered.length)
  assert.equal(c.industry.period,2)
  snapshot(g)
})
test('37 · remote rescue and a Y5 load survive reload, stopped ships keep their running lights',()=>{
  let g=game()
  const view=new CivilianScene(new Group())
  const tick=()=>{
    g.time+=.1
    stepLife(g,.1,{})
    stepIndustry(g,.1)
  }
  const tug=g.campaign.life.flights[3]
  tug.wait=0
  tug.rescue={x:tug.x+1,z:tug.z}
  tick()
  assert.equal(tug.status,'По вызову')
  for(let i=0;i<5&&tug.rescue;i++)tick()
  assert.ok(!tug.rescue)
  assert.equal(tug.to,'B2')
  for(let i=0;i<4000&&!g.campaign.life.flights[1].load;i++)tick()
  const worker=g.campaign.life.flights[1]
  assert.equal(worker.load,4)
  const trip=worker.trip
  g=game(snapshot(g))
  const loaded=g.campaign.life.flights[1]
  assert.equal(loaded.trip,trip)
  assert.equal(loaded.load,4)
  view.update(g)
  assert.equal(view.craft.get('lid').count,4)
  g.lane={from:{x:loaded.x-4,z:loaded.z},to:{x:loaded.x+4,z:loaded.z},radius:3}
  tick()
  assert.equal(loaded.status,'Уступает створ')
  view.resetBatches()
  view.convoy(loaded,g.time,1)
  assert.equal(view.craft.get('plume').count,0)
  assert.equal(view.craft.get('miner').count,1)
  g.lane=null
  loaded.delay=.3
  tick()
  assert.equal(loaded.status,'Укрытие · задержка')
  const before=g.campaign.life.scheelite??0
  for(let i=0;i<4000&&loaded.load;i++)tick()
  assert.equal(loaded.trip,trip)
  assert.equal(loaded.load,0)
  assert.equal(g.campaign.life.scheelite,before+4)
  view.update(g)
  assert.equal(view.craft.get('lid').count,0)
  g=game(snapshot(g));tick()
  assert.equal(g.campaign.life.scheelite,before+4)
})
test('31.4 | gravity, flow reversal, radio silence across reload and single survey receipt',()=>{
  const g=game(),z=g.anomalies[0],p=g.player
  Object.assign(p,{x:z.x+8,z:z.z,vx:0,vz:0})
  drift([z],p,0,1)
  assert.equal(p.vx,-.15)
  const flow=phenomenon('A2',3,z.x,z.z)
  drift([flow],p,7,1);assert.equal(p.vx,0)
  drift([flow],p,8,1);assert.equal(p.vx,-.15)
  for(const sign of [-1,1,-1]){p.x=z.x+sign*18;measure(g,z)}
  assert.equal(z.samples.length,2)
  assert.equal(g.campaign.life.reputation.B1,6)
  const em=phenomenon('A3',1,p.x,p.z,'atlas',200)
  g.campaign.life.zones.push(em);g.anomalies.push(em)
  g.time=11
  stepLife(g,.01,{})
  assert.equal(g.blind,false)
  const copy=game(snapshot(g))
  copy.time=12;stepLife(copy,.01,{})
  assert.equal(copy.blind,true)
  copy.time=15;stepLife(copy,.01,{})
  assert.equal(copy.blind,false)
})
test('32.4 | locked gate and invalid direct route leave active world untouched',()=>{
  const g=game(),old=snapshot(g)
  assert.throws(()=>travelSnapshot(g,'solveig'))
  assert.throws(()=>travelSnapshot(g,'__proto__'))
  assert.deepEqual(old,snapshot(g))
})
for(const variant of [0,1,2])test('32.4 | ending '+variant+' · Atlas → Solveig → Atlas → Cinnabar → Atlas, reloading at every gate',()=>{
  let g=game(campaignFixture({variant})),c=g.campaign
  const wallet=c.credits,cargo=structuredClone(c.cargo),end=c.quests.cases.Q024.choices.ending
  setPin(g,{kind:'note',name:'Дом',x:45,z:25})
  for(const dest of ['solveig','atlas','cinnabar','atlas']){
    Object.assign(g.player,{x:GATE.x-18,z:GATE.z,vx:0,vz:0})
    const before=snapshot(g),next=travelSnapshot(g,dest)
    assert.deepEqual(before,JSON.parse(JSON.stringify(g.campaign)))
    assert.ok(validProfile(next))
    g=game(JSON.parse(JSON.stringify(next)));c=g.campaign
    assert.equal(c.system,dest)
    assert.equal(c.credits,wallet)
    assert.deepEqual(c.cargo,cargo)
    assert.equal(c.quests.cases.Q024.choices.ending,end)
    if(dest!=='atlas'){
      assert.equal(g.groups.length,0)
      assert.equal(g.pins.length,0)
      setPin(g,{kind:'note',name:dest,x:45,z:25})
      assert.throws(()=>travelSnapshot(g,dest==='solveig'?'cinnabar':'solveig'))
    }else{
      assert.equal(g.pins[0].name,'Дом')
      assert.ok(g.groups.length>=10)
    }
    snapshot(g)
  }
})
