import test from 'node:test'
import assert from 'node:assert/strict'
import {campaignFixture,sector,pier,meet,completeStep,snapshot,tick} from '../scripts/campaign-fixture.mjs'
import {QUESTS} from '../src/quest-catalog.js'
import {accept,initQuests,validQuests,current,submit} from '../src/quests.js'
import {signalPoint,localOffers} from '../src/quest-signals.js'
import {POINTS,BY_ID} from '../src/sector.js'
import {createCampaign,getLoadout,transact,validInventory} from '../src/inventory.js'
import {HULLS,FLEET,VARIANTS,emptyHull} from '../src/fleet.js'
import {searchHulls,volumeFor} from '../src/fleet-search.js'
import {trait} from '../src/fleet-effects.js'
import {career,hire,assign,assemble,decodePlan,selectSkills,advanceFleet,remaining,dispatch,recall,delayFlight} from '../src/fleet-career.js'
import {normalizeYard,palette,samples,validYard} from '../src/fleet-paint.js'
import {validCampaignExtras} from '../src/campaign-extras.js'
import {cargoUsed,mineral,scrap} from '../src/cargo.js'
import {initIndustry,validIndustry} from '../src/industry.js'
import {lot,marketPrice,quoteLot,executeQuote,bookBuyer} from '../src/trade.js'
import {buyFirm,obligations} from '../src/enterprise.js'
import {gateAction,gateStep,gateTarget} from '../src/quest-gate.js'
import {sign,board,cancelJob,submitJob,jobTarget} from '../src/quest-contracts.js'
import {travelSnapshot,enterSystem} from '../src/star-routes.js'
import {localTrade,localQuote,stepFrontier,frontierTarget,startMission,finishMission} from '../src/frontier.js'
import {validProfile} from '../src/profile.js'
import {exportSnapshot,importSnapshot} from '../src/save-vault.js'

const restored=c=>importSnapshot(exportSnapshot({name:'Проверка',data:c,date:new Date().toISOString(),sequence:1})).data
const C=(credits=300)=>({...createCampaign(),docked:true,port:'B2',credits})
const buy=(c,kind,mk=1)=>{
  assert.ok(transact(c,{action:'buy',kind,mk}))
  return c.items.at(-1).id
}
function boardHull(c,key){
  assert.ok(transact(c,{action:'buyHull',kind:key}))
  assert.ok(transact(c,{action:'board',kind:key,moves:['engine','shield','repair'].map(slot=>({slot,id:c.installed[slot]}))}))
}
test('20 · 49 sources, local permission, old channels, old seal, three valid finales',()=>{
  const counts={}
  for(const q of QUESTS.slice(24))counts[q.source]=(counts[q.source]??0)+1
  assert.equal(Object.keys(counts).length,32)
  for(const p of POINTS)assert.ok([1,2].includes(counts[p.id]))
  const g=sector()
  pier(g)
  assert.deepEqual(localOffers(g).map(q=>q.id),['Q033','Q035'])
  g.campaign.docked=false
  Object.assign(g.player,signalPoint('Y5'));tick(g,.3)
  pier(g)
  assert.ok(!accept(g,'Q037'))
  meet(g,'Q037')
  assert.equal(current(g).step.place,'B2')
  const old=sector()
  pier(old)
  const b=old.campaign.quests
  delete b.version
  b.cases.Q038={status:'active',step:0,proofs:[],choices:{}}
  b.tracked='Q038'
  old.campaign.docked=false
  for(let i=0;i<5;i++)completeStep(old)
  const saved=snapshot(old),seal=saved.quests.packages[0]
  assert.equal(seal.volume,2)
  const resumed=sector(restored(saved))
  assert.ok(resumed.campaign.quests.cases.Q038.legacy)
  assert.deepEqual(resumed.campaign.quests.packages[0],seal)
  completeStep(resumed);completeStep(resumed)
  assert.equal(snapshot(resumed).quests.cases.Q038.receipt.amount,200)
  assert.ok(!accept(resumed,'Q038'))
  const forged=snapshot(resumed)
  forged.quests.cases.Q038.source='Y2'
  assert.ok(!validQuests(forged))
})
test('27 · catalogue, search, mixed conditions, voluntary paint and proportional perks',()=>{
  const c=C(10000),y=normalizeYard(c)
  const filter={c,classId:'frigate',role:'Перевозка'}
  assert.equal(searchHulls(filter).length,5)
  assert.equal(searchHulls({...filter,query:'ДЕЛЬТА',limitClass:true}).length,1)
  assert.equal(searchHulls({...filter,query:'ДЕЛЬТА'}).length,5)
  assert.equal(searchHulls({...filter,query:'«дельта   вью»'})[0].model,'Вьюга')
  y.compare=['frigate','frigate','missing','scout'];y.reference='lost'
  y.paints.frigate={...palette(samples.Тень),emblem:52}
  assert.ok(validYard(c))
  assert.deepEqual(y.compare,['frigate','scout'])
  assert.equal(y.reference,'frigate')
  assert.equal(y.paints.frigate.emblem,0)
  assert.equal(y.paints.frigate.primary,3)
  assert.ok(Object.values(FLEET).every(v=>!trait(v)))
  for(const v of Object.values(VARIANTS).flat())assert.ok(trait(v).label.includes(v.yard.name))
  boardHull(c,'frigate-freight-delta')
  c.cargo.push(scrap('ore','cable',18,'Y8'))
  assert.equal(getLoadout(c).engine.brake,1)
  c.quests={reserved:1}
  assert.equal(getLoadout(c).engine.brake,1.12)
  assert.equal(volumeFor({c,volume:'glass'}),27)
  const d=C(10000)
  boardHull(d,'frigate-rush-pole')
  assert.ok(transact(d,{action:'insert',id:d.installed.engine,module:buy(d,'reservoir',2)}))
  assert.ok(Math.abs(getLoadout(d).engine.boost-4.48)<1e-6)
  assert.equal(getLoadout(d).engine.recovery,.53*1.02)
})
test('28 · one hire, one cabin, one pilot, valid skill roots and no double income on reload',()=>{
  const c=C()
  assert.ok(hire(c,'irma'));assert.ok(!hire(c,'irma'))
  assert.equal(c.credits,120)
  assert.ok(assign(c,'irma','frigate'))
  assert.ok(hire(c,'rina'));assert.ok(!assign(c,'rina','frigate'))
  assert.ok(validCampaignExtras(c))
  const data=campaignFixture({all:false})
  data.docked=true;data.port='B2'
  assert.equal(career(data).awards.length,8)
  assert.ok(!selectSkills(data,['trade2']))
  const trust=marketPrice(data,'B2','parts',40).discount
  assert.ok(selectSkills(data,['trade1','trade2','flight1']))
  const price=marketPrice(data,'B2','parts',40)
  assert.equal(price.discount,trust+2)
  assert.equal(price.buy,Math.ceil(80*(103-trust)/100))
  assert.equal(price.sell,76)
  assert.equal(getLoadout(data).engine.brake,1.05)
  assert.ok(transact(data,{action:'buyHull',kind:'scout'}))
  data.parked.scout.installed.engine=buy(data,'quad')
  assert.ok(hire(data,'rina'));assert.ok(assign(data,'rina','scout'))
  const start=data.credits
  assert.ok(dispatch(data,'scout','mail'))
  assert.ok(!assign(data,'rina','frigate'))
  assert.ok(!transact(data,{action:'borrow',slot:'engine',id:data.parked.scout.installed.engine}))
  assert.ok(!transact(data,{action:'board',kind:'scout'}))
  data.docked=false
  advanceFleet(data,299)
  const again=restored(data)
  assert.equal(remaining(again.personnel.trips[0]),1)
  assert.equal(again.credits,start-12)
  advanceFleet(again,1);advanceFleet(again,300)
  assert.equal(again.credits,start+28)
  assert.equal(again.personnel.completed.length,1)
  again.docked=true
  assert.ok(dispatch(again,'scout','mail'))
  assert.ok(recall(again,again.personnel.trips[0].id))
  advanceFleet(again,300)
  assert.equal(again.credits,start+16)
  assert.ok(assign(again,'rina','frigate'))
})
test('28 · delayed company shipment reserves one batch through 360 seconds',()=>{
  const c=C(20000),i=initIndustry(c)
  i.visited.Y5=true;i.visited.B3=true
  assert.ok(buyFirm(c,'mine'));assert.ok(buyFirm(c,'mill'))
  const {mine,mill}=i.firms
  mine.stock.push({id:'batch-1',quantity:4})
  assert.ok(transact(c,{action:'buyHull',kind:'scout'}))
  c.parked.scout.installed.engine=buy(c,'quad')
  hire(c,'rina');assign(c,'rina','scout')
  assert.ok(dispatch(c,'scout','company'))
  for(const tamper of [
    x=>{x.personnel.trips[0].loaded=true},
    x=>{x.personnel.trips[0].delivered=true},
    x=>{x.personnel.trips=[];x.personnel.serial=0},
    x=>{delete x.personnel},
    x=>{x.industry.firms.mill.shipment.stage='В пути'},
    x=>{x.industry.firms.mill.shipment.raw.id='wrong-batch'}
  ]){
    const copy=structuredClone(c)
    tamper(copy)
    assert.ok(!validCampaignExtras(copy))
  }
  assert.ok(validCampaignExtras(c))
  const trip=c.personnel.trips[0]
  c.life={flights:[{delay:60}]}
  advanceFleet(c,1)
  assert.equal(trip.delay,60)
  assert.ok(!delayFlight(c,trip.id,60))
  assert.equal(mill.cash,48)
  advanceFleet(c,298)
  assert.ok(trip.loaded&&obligations(c,'mill'))
  assert.ok(validCampaignExtras(c))
  advanceFleet(c,1)
  assert.ok(trip.delivered&&obligations(c,'mill'))
  assert.equal(mill.stock[0].id,'batch-1')
  advanceFleet(c,60)
  assert.equal(c.personnel.trips.length,0)
  assert.ok(validCampaignExtras(c))
})
test('G06 · a signed rate survives changing markets but rejects impossible multi-tier prices',()=>{
  const c=C(2000)
  c.port='B3'
  const i=initIndustry(c)
  const {id}=executeQuote(c,quoteLot(c,'B3','glass',17))
  assert.ok(bookBuyer(c,id,quoteLot(c,'B1','glass',17,'sell')))
  i.stock.B1.glass=48
  assert.ok(validIndustry(c))
  for(const edit of [
    b=>{b.lines[0].price=1900},
    b=>{b.lines[1].price=b.lines[0].price},
    b=>{b.lines[0].count=7;b.lines[2].count=2},
    b=>{b.until=599}
  ]){
    const copy=structuredClone(c),b=copy.cargo[0].book
    edit(b)
    b.total=b.lines.reduce((n,l)=>n+l.price*l.count,0)
    assert.ok(!validIndustry(copy))
  }
})
test('28 · archived research creates each prototype once and rejects repeated trophies',()=>{
  const c=campaignFixture()
  c.docked=true;c.port='B1'
  for(const id of ['imprint','isthmus']){
    assert.ok(decodePlan(c,id))
    assert.ok(!decodePlan(c,id))
  }
  c.port='B2'
  c.industry.store.push(lot(c,'alloy',19,100),lot(c,'exchanger',3,0),lot(c,'kit',3,1350))
  c.minerals.push(mineral('ta','tantalite',2,'Y5'),mineral('at','atlas',2,'Y7'))
  assert.ok(!transact(c,{action:'buyHull',kind:'prototype-imprint'}))
  assert.ok(assemble(c,'imprint'))
  assert.ok(!assemble(c,'imprint'))
  assert.ok(!assemble(c,'isthmus',['one','one']))
  assert.ok(assemble(c,'isthmus'))
  assert.equal(c.industry.store.length,1);assert.equal(c.industry.store[0].quantity,4)
  for(const key of ['prototype-imprint','prototype-isthmus'])assert.ok(HULLS[key].drill&&!c.parked[key].installed.engine)
  c.docked=false
  assert.ok(validProfile(c))
})
test('32 · no-cost gate for every ending, immutable seals and one return from each remote system',()=>{
  for(const variant of [0,1,2]){
    const c=campaignFixture({variant,gate:false,all:false})
    c.credits=0
    let g=sector(c)
    for(let i=0;i<14;i++){
      const target=gateTarget(g),{pos,o,step}=target
      g.campaign.docked=o.type==='station'
      if(g.campaign.docked)g.campaign.port=o.id
      Object.assign(g.player,{x:pos.x,z:pos.z,vx:0,vz:0})
      if(i===4)gateStep(g,2,{capture:true})
      else{
        if(i===12)assert.ok(gateAction(g,i,'a'))
        assert.equal(gateAction(g,i,i===5?'cool':i===13?'solveig':step[4]),'')
      }
      if(i===8){
        assert.equal(cargoUsed(g.campaign),1)
        g=sector(restored(snapshot(g)))
        assert.equal(g.campaign.extras.gate.seals[0].id,'G1-B1-01')
      }
    }
    assert.equal(g.campaign.credits,0)
    for(const address of ['solveig','atlas','cinnabar','atlas']){
      const {pos}=gateTarget(g)
      Object.assign(g.player,pos)
      snapshot(g)
      const next=restored(travelSnapshot(g,address))
      g=sector(next)
      enterSystem(g)
      assert.equal(next.system,address)
      assert.equal(next.credits,0)
    }
  }
})
test('32 · partial ore, cancellation escrow, station seal and survey-only fallback',()=>{
  const g=sector(campaignFixture()),c=g.campaign
  c.docked=true;c.port='B2'
  const drill=buy(c,'drill')
  assert.ok(transact(c,{action:'equip',slot:'port',id:drill}))
  g.refit(getLoadout(c))
  const order=board(g,c.port).find(t=>t.kind==='mine')
  assert.ok(sign(g,order.id))
  c.cargo.push(mineral('ore-a','scheelite',2,'Y1'))
  c.port='B3'
  const before=c.credits
  assert.equal(submitJob(g,order.id,0),'')
  assert.equal(c.credits,before)
  assert.ok(validCampaignExtras(c))
  assert.ok(cancelJob(c))
  assert.equal(c.cargo.find(v=>v.id==='ore-a').quantity,2)
  c.port='B2'
  assert.ok(sign(g,order.id))
  c.port='B3'
  assert.ok(submitJob(g,order.id,0),'previous ore is not fresh ore')
  c.cargo.push(mineral('ore-c','scheelite',2,'Y1'))
  assert.equal(submitJob(g,order.id,0),'')
  c.cargo.push(mineral('ore-b','scheelite',2,'Y1'))
  assert.equal(submitJob(g,order.id,1),'')
  assert.equal(c.credits,before+240)
  assert.ok(submitJob(g,order.id,1))
  c.port='B4'
  const cargo=board(g,c.port).find(t=>t.kind==='cargo')
  assert.ok(sign(g,cargo.id))
  assert.equal(c.extras.reserved,4)
  c.docked=false
  assert.ok(!cancelJob(c))
  c.docked=true
  assert.ok(cancelJob(c))
  c.credits=0
  c.port='B2'
  const survey=board(g,c.port)[0]
  assert.ok(sign(g,survey.id))
  c.docked=false
  for(let i=0;i<2;i++){
    const dest=jobTarget(g)
    Object.assign(g.player,{x:dest.x,z:dest.z})
    tick(g,3)
  }
  assert.equal(submitJob(g,survey.id,2),'')
  assert.equal(c.credits,120)
  assert.ok(validCampaignExtras(c))
})
test('32 · field routes and trade execute in each local market only once',()=>{
  for(const system of ['solveig','cinnabar']){
    const g=sector(campaignFixture()),c=g.campaign,ice=system==='solveig'
    c.system=system;enterSystem(g)
    c.docked=true;c.port=ice?'SB1':'KB1'
    assert.ok(startMission(g,1))
    c.docked=false
    Object.assign(g.player,gateTarget(g).pos)
    assert.ok(gateAction(g,14,'jump'))
    assert.equal(gateAction(g,14,'handoff'),'')
    assert.equal(c.frontier[system].mission,null)
    c.docked=true
    assert.ok(startMission(g,1))
    c.docked=false
    const m=c.frontier[system].mission
    while(frontierTarget(g).type!=='station'){
      const {x,z}=frontierTarget(g)
      Object.assign(g.player,{x,z})
      Object.assign(m.actor,{x,z})
      stepFrontier(g,2)
    }
    c.docked=true;c.port=ice?'SB2':'KB2'
    assert.ok(finishMission(g));assert.ok(!finishMission(g))
    if(ice){
      const q=localQuote(c,c.port,'glass',1,'buy')
      assert.equal(q.value,42)
      assert.ok(localTrade(c,q))
      assert.ok(!localTrade(c,q))
    }
    assert.ok(validCampaignExtras(c))
  }
})
