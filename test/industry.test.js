import {ownerPilot} from '../scripts/fleet-fixture.mjs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createCampaign,getLoadout,transact,validInventory} from '../src/inventory.js'
import {cargoUsed,mineral,scrap} from '../src/cargo.js'
import {Profiles,validProfile} from '../src/profile.js'
import {validMining,Mining} from '../src/mining.js'
import {SectorBattle} from '../src/simulation.js'
import {FLEET,berth,couplerDistance} from '../src/fleet.js'
import {BY_ID,portBeacon} from '../src/sector.js'
import {approach,dockService,Manoeuvre,launchIndustry} from '../src/docking.js'
import {advanceMarket,addStock,PORTS,marketPrice,quoteLot,executeQuote,materials,takeMaterials,storeGoods,
  purchaseGoods,sellGoods,bookBuyer,settleBook,freeSpace,freight} from '../src/trade.js'
import {initIndustry,stepIndustry,validIndustry,acquireKit,refine,collectRefined,unpack,droneEquipment,research} from '../src/industry.js'
import {financeSummary} from '../src/finance.js'
import {FIRMS,buyFirm,manage,sellFirm,canFreight,startFreight,pickupFreight,deliverFreight,loadPersonal} from '../src/enterprise.js'
import {insure,activePolicy,towTime,beginRecovery,validRecovery,completeRecovery} from '../src/economy.js'
import {commandDrone} from '../src/collector.js'
import {rareStep} from '../src/prospecting.js'

const duty=(c,seconds)=>{const docked=c.docked;c.docked=false;stepIndustry({campaign:c},seconds);c.docked=docked}
const buy=(c,k,n)=>executeQuote(c,quoteLot(c,c.port,k,n))
const sell=(c,x,n=x.quantity)=>executeQuote(c,quoteLot(c,c.port,x.kind,n,'sell'),x.id)
const pilot=(port='B3',credits=600)=>{
  const c={...createCampaign(),port,credits,docked:true,seed:6402}
  initIndustry(c)
  return c
}
function world(c){
  const g=new SectorBattle(()=>{},getLoadout(c),c)
  g.mining=new Mining(g)
  if(c.docked)Object.assign(g.player,berth(c))
  g.snapshot()
  return g
}
function imported(g){
  const data=new Map(),store={setItem:(k,v)=>data.set(k,v),getItem:k=>data.get(k)}
  g.snapshot()
  const profiles=new Profiles(store)
  assert.ok(profiles.save(g.campaign),profiles.message)
  return world(new Profiles(store).resume())
}
test('22 / 29 · 600 CR round trip, live invoice and replay protection',()=>{
  const c=pilot(),g=world(c)
  const quote=quoteLot(c,'B3','glass',8)
  const x=executeQuote(c,quote)
  assert.equal(c.credits,264)
  assert.ok(!executeQuote(c,quote))
  assert.ok(bookBuyer(c,x.id,quoteLot(c,'B1','glass',8,'sell')))
  assert.equal(c.credits,252)
  assert.ok(!sell(c,x,1))
  assert.equal(materials(c,'glass'),0)
  assert.ok(validProfile(c))
  launchIndustry(g)
  duty(c,75)
  c.port='B1'
  dockService(g)
  assert.ok(settleBook(c,x.id))
  assert.ok(!settleBook(c,x.id))
  assert.equal(c.credits,708)
  assert.equal(marketPrice(c,'B1','glass').sell,55)
  const y=buy(c,'optics',8)
  assert.equal(c.credits,100)
  launchIndustry(g)
  duty(c,75)
  c.port='B3';dockService(g)
  assert.ok(sell(c,y))
  assert.equal(c.credits,852)
  assert.equal(cargoUsed(c),0)
  const f=financeSummary(c)
  assert.equal(f.profit,252)
  assert.equal(f.stats[0].n,2)
  assert.equal(f.stats[0].median,126)
  assert.equal(f.rows.length,5)
  assert.ok(validProfile(c))
})
test('22 · new pilot at 300, freight at zero, parcel and event volume, isolated campaign',()=>{
  const c=pilot('B3',300)
  assert.ok(!buy(c,'glass',8))
  const x=buy(c,'glass',7)
  assert.equal(c.credits,6)
  c.port='B1'
  assert.ok(sell(c,x))
  assert.equal(c.credits,405)
  const a=pilot('B1',0)
  assert.ok(freight(a))
  const id=a.industry.order
  assert.ok(!takeMaterials(a,{sensors:4}))
  assert.equal(cargoUsed(a),4)
  assert.ok(!freight(a,'other'))
  assert.ok(freight(a,id))
  assert.equal(a.credits,0)
  assert.ok(freight(a))
  a.port='B2'
  assert.ok(!freight(a,id))
  assert.ok(freight(a,a.industry.order))
  assert.equal(a.credits,80)
  a.extras={reserved:2};a.life={event:{boxes:2}}
  assert.equal(freeSpace(a),20)
  assert.equal(c.credits,405)
})
test('29 · 12 containers settle in batches, booking until 600, event cap and guarded stock',()=>{
  const c=pilot('B3',1200)
  const x=buy(c,'glass',12)
  const q=quoteLot(c,'B1','glass',12,'sell')
  assert.equal(q.total,676)
  assert.deepEqual(q.lines,[{count:8,price:57},{count:4,price:55}])
  assert.ok(bookBuyer(c,x.id,q))
  assert.equal(addStock(c,'B1','glass',80,'manifest-a'),68)
  assert.equal(addStock(c,'B1','glass',12,'manifest-a'),0)
  duty(c,599)
  const copy=imported(world(c)).campaign
  stepIndustry({campaign:copy},60)
  assert.ok(copy.cargo[0].book)
  duty(copy,1)
  assert.equal(copy.cargo[0].book,undefined)
  assert.equal(copy.cargo[0].quantity,12)
  assert.ok(!settleBook(copy,x.id))
  assert.equal(copy.credits,c.credits)
  duty(copy,300)
  assert.equal(marketPrice(copy,'B1','glass',40).sell,52)
  assert.ok(validProfile(copy))
  c.port='B1'
  assert.ok(settleBook(c,x.id))
  assert.equal(c.industry.stock.B1.glass,76)
})
test('29 · partial sale realises cost, locked lots cannot be diverted, maximum discounts do not mint credits',()=>{
  const c=pilot()
  const x=buy(c,'glass',6)
  c.port='B1'
  assert.ok(sell(c,x,4))
  const f=financeSummary(c)
  assert.deepEqual([f.delta,f.profit,f.cost],[-24,60,84])
  c.port='B2'
  assert.ok(!transact(c,{action:'transfer',selections:[{id:x.id,quantity:2}]}))
  assert.ok(storeGoods(c,x.id))
  assert.equal(materials(c,'glass'),0)
  assert.equal(materials(c,'glass',true),2)
  assert.ok(storeGoods(c,x.id,true))
  x.pinned=true
  assert.equal(takeMaterials(c,{glass:2}),null)
  for(const n of [1,8,16]){
    const d=pilot('B3',5000)
    d.personnel={skills:['trade1','trade2']}
    d.life={discounts:{B3:2}}
    const lot=buy(d,'glass',n)
    assert.ok(sell(d,lot))
    assert.ok(d.credits<=5000)
    assert.equal(d.industry.stock.B3.glass,80)
  }
})
test('23 · ownership purchase, paused clock, 299/300 boundary, dividends, liquidation and half-hour audit',()=>{
  const c=pilot('B2',800)
  assert.ok(buyFirm(c,'cells'))
  assert.equal(buyFirm(c,'cells'),false)
  assert.equal(c.credits,200)
  duty(c,299)
  stepIndustry({campaign:c},61)
  const g=imported(world(c)),d=g.campaign
  assert.equal(d.industry.time,299)
  duty(d,1)
  assert.equal(d.industry.firms.cells.cash,25)
  assert.ok(sellFirm(d,'cells'))
  assert.equal(d.credits,645)
  duty(d,600)
  assert.equal(d.credits,645)
  duty(c,1501)
  assert.equal(c.industry.firms.cells.cash,150)
  assert.ok(manage(c,'cells','collect'))
  assert.ok(!manage(c,'cells','collect'))
  assert.equal(c.credits,350)
  assert.equal(financeSummary(c).company,150)
  assert.ok(manage(c,'cells','upgrade','control'))
  assert.ok(manage(c,'cells','reserve',50))
  assert.ok(manage(c,'cells','deposit',30))
  assert.ok(manage(c,'cells','mode','dividend'))
  duty(c,300)
  assert.equal(c.industry.firms.cells.cash,50)
  assert.equal(c.credits,125)
})
test('23 · all twelve businesses exist and execute their baseline contracts',()=>{
  assert.equal(Object.keys(FIRMS).length,12)
  for(const spec of Object.values(FIRMS)){
    const c=pilot('B2',16000)
    c.industry.visited[spec.port]=true
    c.industry.stock.B1.glass=10
    assert.ok(buyFirm(c,spec.id))
    duty(c,300)
    assert.equal(c.industry.firms[spec.id].cash,spec.capital+spec.gross-spec.expense,spec.id)
    assert.ok(validIndustry(c))
  }
})
function lineOwner(mode){
  const c=pilot('B3',8000)
  c.industry.visited.Y5=true
  assert.ok(buyFirm(c,'mine'))
  assert.ok(buyFirm(c,'mill'))
  if(mode==='network'){
    assert.ok(manage(c,'mill','upgrade','control'))
    assert.ok(manage(c,'mill','upgrade','network'))
  }
  assert.ok(manage(c,'mill','supply',mode))
  duty(c,300)
  return c
}
test('23 / 28 · mine → mill, supplier, fleet or personal transport, one output and one external settlement',()=>{
  for(const [mode,result] of [['network',180],['fleet',188],['personal',200]]){
    let c=lineOwner(mode)
    if(mode==='fleet'){
      assert.ok(canFreight(c))
      const id=startFreight(c)
      assert.ok(!canFreight(c))
      duty(c,60)
      assert.ok(pickupFreight(c,id))
      duty(c,180)
      assert.ok(deliverFreight(c,id))
      assert.ok(!deliverFreight(c,id))
      duty(c,60)
    }
    if(mode==='network'){
      assert.ok(c.industry.firms.mill.shipment)
      assert.ok(!sellFirm(c,'mill'))
      c=imported(world(c)).campaign
      duty(c,300)
    }
    if(mode==='personal'){
      c.docked=false
      assert.ok(loadPersonal({campaign:c,atMine:true}))
      c.docked=true
      assert.equal(cargoUsed(c),4)
      assert.equal(materials(c,'ore'),0)
      assert.ok(deliverFreight(c,c.cargo[0].id))
      assert.equal(cargoUsed(c),0)
      duty(c,300)
    }
    assert.equal(financeSummary(c).company,result)
    assert.equal(c.industry.stock.B4.alloy,37)
    assert.ok(validIndustry(c))
  }
})
test('29 · four docks, five hulls, limits of coupling range and speed, approach and exit axis',()=>{
  for(const id of PORTS)for(const ship of Object.keys(FLEET)){
    const c=ship==='dreadnought'?ownerPilot():pilot('B2',100000)
    initIndustry(c)
    if(ship!=='frigate'){
      if(!c.parked[ship])assert.ok(transact(c,{action:'buyHull',kind:ship}))
      assert.ok(transact(c,{action:'board',kind:ship,moves:[{slot:'engine',id:c.installed.engine}]}))
    }
    assert.equal(c.ship,ship)
    c.docked=false
    const g=world(c),p=g.player,q=portBeacon(id),view={bearing:0,inclination:35,range:24}
    Object.assign(p,{x:q.x-10-couplerDistance(p),z:q.z,angle:Math.PI/2,vx:2,vz:0})
    assert.ok(approach(g)?.allowed,id+' '+ship)
    p.vx=2.05
    assert.ok(!approach(g)?.allowed)
    p.vx=2;p.x-=.05
    assert.ok(!approach(g)?.allowed)
    p.x+=.05
    const m=new Manoeuvre(g,'in',view)
    m.step(g,m.duration,view)
    assert.equal(c.port,id)
    c.docked=true
    dockService(g)
    assert.ok(validProfile(imported(g).campaign))
    c.docked=false
    const out=new Manoeuvre(g,'out',view)
    out.step(g,out.duration,view)
    assert.ok(!approach(g)?.allowed,id+' '+ship)
  }
})
test('30 · personal refining before owning a mill, 59 s reload, fulfilment, ingredients and unpacking',()=>{
  let c=pilot('B3',1600)
  c.cargo.push(mineral('mine-a','scheelite',5,'Y5'))
  assert.ok(refine(c,'alloy'))
  assert.ok(!refine(c,'alloy'))
  assert.equal(c.cargo[0].quantity,1)
  const id=c.industry.job.id
  duty(c,59)
  c=imported(world(c)).campaign
  assert.ok(!collectRefined(c,id))
  duty(c,1)
  c.port='B4'
  assert.ok(!collectRefined(c,id))
  c.port='B3'
  c.cargo.push(mineral('mine-b','scheelite',19,'Y5'))
  assert.equal(freeSpace(c),4)
  assert.ok(!collectRefined(c,id))
  c.cargo.pop()
  assert.ok(collectRefined(c,id))
  assert.ok(!collectRefined(c,id))
  const branch=structuredClone(c)
  branch.port='B4'
  assert.ok(sell(branch,branch.cargo.at(-1)))
  assert.equal(financeSummary(branch).profit,245)
  c.cargo.push(mineral('mine-c','tantalite',1,'Y4'),mineral('mine-d','sperrylite',1,'Y3'))
  for(const [kind,n] of [['exchanger',30],['sink',90]]){
    assert.ok(refine(c,kind));duty(c,n)
    assert.ok(collectRefined(c,c.industry.job.id))
  }
  c.port='B2'
  const sink=c.cargo.at(-1).id
  assert.ok(unpack(c,sink))
  assert.ok(!unpack(c,sink))
  assert.equal(c.items.at(-1).kind,'sink')
  assert.ok(validInventory(c))
  assert.ok(validProfile(world(c).campaign))
  c.port='B4'
  assert.ok(acquireKit(c))
  assert.ok(!acquireKit(c))
  duty(c,600)
  assert.ok(acquireKit(c))
})
test('30 · guaranteed temporary seam is distinct from Y5-1, expires unscanned, reloads after inspection',()=>{
  const c=pilot(),g=world(c)
  c.docked=false
  const s=c.industry.survey
  for(let j=0;j<4&&!s.rare;j++)stepIndustry(g,600)
  assert.ok(s.rare)
  assert.equal(c.veins[s.rare.id],undefined)
  assert.equal(c.veins['Y5-1'].sections,3)
  assert.ok(validProfile(c))
  const fresh=structuredClone(c),other=world(fresh)
  stepIndustry(other,900)
  assert.equal(fresh.industry.survey.rare,null)
  const r=g.mining.rocks.get(s.rare.id)
  stepIndustry(g,899)
  Object.assign(g.player,{x:r.x+7,z:r.z})
  g.mining.inspect(r)
  stepIndustry(g,400)
  const v=s.rare
  assert.ok(v.scanned)
  v.precise=.8
  g.mining.extract(r,v)
  v.progress=.5;v.precise=.45
  const after=imported(g)
  assert.equal(after.campaign.industry.survey.rare.progress,.5)
  after.mining.extract(r,after.campaign.industry.survey.rare)
  assert.equal(after.campaign.industry.survey.rare,null)
  assert.equal(after.campaign.loot.length,2)
  assert.ok(validMining(after.campaign))
})
test('30 · shared tractor lock, full hold, nearest fitting item, cancellation and restore',()=>{
  const c=pilot('B2',2000),g=world(c)
  assert.ok(droneEquipment(c,'buy'))
  assert.ok(!droneEquipment(c,'buy'))
  c.docked=false
  const p=g.player,m=g.mining
  c.cargo.push(mineral('dense','scheelite',23,'Y5'))
  for(const s of c.scrap){s.x=170;s.z=180}
  const tank=c.scrap.find(x=>x.item.kind==='tank'),cable=c.scrap.find(x=>x.item.kind==='cable')
  Object.assign(tank,{x:p.x+5,z:p.z,seen:true})
  Object.assign(cable,{x:p.x+7,z:p.z,seen:true})
  assert.ok(commandDrone(g))
  m.step(1/120,{})
  assert.equal(m.lock.drop.id,cable.id)
  assert.equal(m.free,0)
  for(let n=0;n<1200&&m.lock?.stage!==3;n++){g.time+=1/120;m.step(1/120,{})}
  assert.equal(m.lock.stage,3)
  const restored=imported(g)
  assert.equal(restored.mining.reserved,0)
  assert.equal(restored.campaign.cargo.length,1)
  assert.ok(!restored.campaign.scrap[cable.slot].taken)
  m.step(1/120,{})
  assert.equal(cargoUsed(c),24)
  assert.equal(c.scrap[cable.slot].renewAt,g.time+1800)
  assert.equal(c.transfer.action,'pickup')
  assert.equal(c.transfer.id,1)
  assert.ok(validMining(c))
})
test('30 · tow policies include premium, retain cargo timing, expire at boundary and close once',()=>{
  for(const [key,amount,time] of [['standard',796,15],['shared',809,23],['priority',762,12]]){
    const c=pilot('B2',837)
    if(key!=='standard'){
      assert.ok(insure(c,key))
      assert.ok(!insure(c,key))
    }
    c.docked=false
    const rec=beginRecovery(c)
    assert.ok(validRecovery(c))
    assert.equal(rec,beginRecovery(c))
    assert.equal(towTime(15,key,false),time)
    assert.ok(towTime(15,key,true)>=15)
    assert.equal(completeRecovery(c),rec.penalty)
    assert.equal(completeRecovery(c),0)
    assert.equal(c.credits,amount)
    assert.equal(activePolicy(c),null)
  }
  const c=pilot('B2',837)
  insure(c,'shared')
  duty(c,1800)
  assert.equal(activePolicy(c),null)
  assert.equal(beginRecovery(c).penalty,40)
})

test('22 / 24 · exported booking, stale window, invalid routes, receipts and duplicate batches',async()=>{
  const {exportSnapshot,importSnapshot}=await import('../src/save-vault.js')
  const c=pilot(),g=world(c),i=c.industry
  const x=buy(c,'glass',8)
  assert.ok(bookBuyer(c,x.id,quoteLot(c,'B1','glass',8,'sell')))
  i.routes.push({name:'Купол',port:'B3',to:'B1',amount:8,kind:'glass',backKind:'optics',via:'B2',min:44,max:42})
  i.route='Купол'
  g.snapshot()
  const raw=exportSnapshot({name:'Литейная',data:c,sequence:1,date:new Date().toISOString()})
  const after=importSnapshot(raw).data
  assert.equal(after.credits,252)
  assert.deepEqual(after.industry.routes,i.routes)
  const data=new Map(),store={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}
  const a=new Profiles(store),b=new Profiles(store)
  assert.ok(a.save(after))
  assert.ok(!b.save(c))
  for(const corrupt of [
    d=>d.industry.routes[0].to='G1',d=>d.industry.routes[0].game={},
    d=>d.industry.store.push(d.cargo[0]),d=>d.industry.serial--,
    d=>d.cargo[0].book.lines[0].price++,d=>d.finance.rows[0].amount++
  ]){
    const d=structuredClone(after)
    corrupt(d)
    assert.ok(!validProfile(d))
  }
})

test('23 · re-supply after blockade, owner reserve and unconsumed greenhouse stock',()=>{
  const c=lineOwner('network'),i=c.industry,m=i.firms.mill
  c.docked=false
  const patrol={state:'chase',members:[BY_ID.Y5]}
  stepIndustry({campaign:c,groups:[patrol]},180)
  assert.equal(m.shipment.arrival,540)
  const reload=imported(world(c)).campaign
  duty(reload,60)
  assert.equal(reload.industry.firms.mill.stock.length,1)
  duty(reload,60)
  assert.equal(financeSummary(reload).company,180)
  const d=pilot('B1',6000)
  d.industry.stock.B1.glass=10
  assert.ok(buyFirm(d,'garden'))
  assert.ok(manage(d,'garden','upgrade','control'))
  assert.ok(manage(d,'garden','minimum',300))
  duty(d,300)
  assert.equal(d.industry.stock.B1.glass,6)
  assert.equal(d.industry.firms.garden.status,'Ставка ниже порога')
})

test('29 · partial unload respects bookings and one delivery cannot be credited twice',()=>{
  const c=pilot()
  const x=buy(c,'glass',8)
  assert.ok(bookBuyer(c,x.id,quoteLot(c,'B1','glass',8,'sell')))
  c.life={deliveries:[{id:'C1-1',port:'B1',kind:'glass',amount:6,period:1}]}
  addStock(c,'B1','glass',70)
  duty(c,300)
  assert.equal(c.industry.stock.B1.glass,68)
  assert.equal(c.life.deliveries[0].amount,4)
  assert.equal(c.life.deliveries[0].period,2)
  duty(c,300)
  assert.equal(c.life.deliveries.length,0)
  assert.equal(c.industry.stock.B1.glass,68)
  assert.equal(addStock(c,'B1','glass',6,'C1-1-dock-6'),0)
  assert.ok(validIndustry(c))
})

test('30 · B1 survey at two Y3 edges, filter toggle and slow survey bonuses',async()=>{
  const {scanRadius}=await import('../src/prospecting.js')
  const c=pilot('B1'),g=world(c),y=BY_ID.Y3
  assert.ok(research(c))
  c.docked=false
  for(const side of [-1,1]){
    Object.assign(g.player,{x:y.x+side*y.ux*y.r,z:y.z+side*y.uz*y.r})
    stepIndustry(g,.25)
  }
  c.docked=true
  assert.ok(research(c))
  assert.equal(c.industry.survey.enabled,true)
  assert.ok(research(c))
  assert.equal(c.industry.survey.enabled,false)
  assert.equal(scanRadius(g),31)
  c.personnel={skills:['survey1','survey2']}
  Object.assign(g.player,{vx:2,vz:0})
  assert.equal(scanRadius(g),35)
  g.player.vx=2.01
  assert.equal(scanRadius(g),33)
})

test('30 · loaded tow has no priority shortcut and includes remote rescue ports',async()=>{
  const {towEstimate}=await import('../src/economy.js')
  const c=pilot('B2')
  c.quests={reserved:1}
  for(const [base,seconds] of [['P3',23.13],['Y5',34.23],['R6',16.60]]){
    const standard=towEstimate(c,BY_ID[base],null,'standard')
    assert.ok(standard>seconds)
    assert.equal(towEstimate(c,BY_ID[base],null,'priority'),standard)
    assert.equal(towEstimate(c,BY_ID[base],null,'shared'),standard+8)
  }
  for(const [system,port] of [['solveig','SB1'],['cinnabar','KB1']]){
    const d={...c,system,docked:false}
    const r=beginRecovery(d,BY_ID.G1)
    assert.equal(r.port,port)
    assert.equal(r.volume,1)
    assert.ok(validRecovery(d))
    assert.equal(beginRecovery(d),r)
  }
})
