import {ownerPilot,oldFleet} from '../scripts/fleet-fixture.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {FLEET,HULLS,VARIANTS,berth,shipSpec,forSale} from '../src/fleet.js'
import {HULL_RARITIES} from '../src/hull-catalog.js'
import {createCampaign,transact,findItem,getLoadout,warehouse,validInventory} from '../src/inventory.js'
import {cargoUsed,mineral} from '../src/cargo.js'
import {deckProfile} from '../src/clearance.js'
import {hullGeometry} from '../src/hulls.js'
import {engineLayout} from '../src/systems.js'
import {CATALOG,defaultLoadout} from '../src/equipment.js'
import {integrate} from '../src/flight.js'
import {SectorBattle} from '../src/simulation.js'
import {Mining} from '../src/mining.js'
import {validProfile,Profiles} from '../src/profile.js'
import {offers} from '../src/shop.js'
import {createHash} from 'node:crypto'
import {searchHulls} from '../src/fleet-search.js'

const pilot=()=>({...createCampaign(),docked:true,seed:432,credits:100000})
const apply=(c,action,op={})=>assert.ok(transact(c,{action,...op}),action+' '+JSON.stringify(op))
const buy=(c,kind,mk=1)=>{
  apply(c,'buy',{kind,mk})
  return c.items.at(-1).id
}
const select=(c,kind)=>{
  if(!c.parked[kind])apply(c,'buyHull',{kind})
  const moves=HULLS[kind].slots.filter(s=>c.installed[s.key]).map(s=>({slot:s.key,id:c.installed[s.key]}))
  apply(c,'board',{kind,moves})
  assert.equal(c.ship,kind)
}
const snapshot=c=>{
  const game=new SectorBattle(()=>{},getLoadout(c),c)
  game.mining=new Mining(game)
  Object.assign(game.player,berth(c),{angle:Math.PI/2})
  game.snapshot()
  assert.ok(validProfile(c),c.ship)
  return game
}

test('B2 lists 201 named projects, sells 161, with fixed rarity counts and persistent IDs',()=>{
  const c=pilot()
  c.credits=1e7
  const names=new Set()
  for(const [key,base] of Object.entries(FLEET)){
    const list=VARIANTS[key]
    assert.equal(list.length,key==='frigate'?41:40)
    assert.deepEqual(HULL_RARITIES.map((_,i)=>list.filter(s=>s.rarity===i).length),[14,10,8,key==='frigate'?6:5,3])
    assert.equal(new Set(list.map(s=>s.role)).size,8)
    assert.equal(new Set(list.map(s=>s.yard.id)).size,5)
    assert.equal(new Set(list.map(s=>s.modules.length)).size,4)
    assert.equal(new Set(list.map(s=>s.guns.length)).size,2)
    for(const spec of list){
      names.add(spec.model)
      assert.equal(spec.classId,key)
      assert.equal(spec.scale,base.scale)
      assert.equal(spec.drill,base.drill)
      assert.equal(new Set(spec.slots.map(s=>s.key)).size,spec.slots.length)
      if(key==='scout')assert.equal(spec.mounts.length,0)
      if(spec.drill)assert.equal(spec.mounts.length,3)
      const balance=c.credits
      const purchase={action:'buyHull',kind:spec.key}
      if(key==='dreadnought'){assert.equal(transact(c,purchase),false);continue}
      assert.ok(transact(c,purchase))
      assert.equal(transact(c,purchase),false)
      assert.equal(c.credits,balance-spec.price)
      assert.ok(Object.values(c.parked[spec.key].installed).every(id=>id===null))
    }
  }
  assert.equal(names.size,201)
  assert.equal(c.ship,'frigate')
  assert.equal(Object.keys(c.parked).length,161)
  assert.ok(validInventory(c))
  snapshot(c)
  const storage=new Map()
  const store={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}
  assert.ok(new Profiles(store).save(c))
  assert.deepEqual(new Profiles(store).resume().parked,c.parked)
})

test('Rocinante is searchable across classes and fits every engine inside its circular stern',()=>{
  const c=pilot(),spec=HULLS['frigate-rocinante']
  for(const query of ['Росинант','россинант','Rocinante']){
    assert.deepEqual(searchHulls({c,classId:'scout',query,stock:1}),[spec])
  }
  for(const engine of CATALOG.filter(e=>e.type==='engine')){
    const fit={...defaultLoadout(),ship:spec.key,engine}
    const nozzles=engineLayout('player',engine.nozzles,fit)
    assert.equal(nozzles.length,engine.nozzles)
    const geo=hullGeometry('player',fit)
    geo.computeBoundingBox()
    const {max,min}=geo.boundingBox
    assert.ok(max.x<2.2&&min.x> -2.2)
    assert.ok(Math.abs((max.z-min.z)*.505*20-spec.length)<.001)
    for(const [i,[x,y,z,r]] of nozzles.entries()){
      assert.ok(Math.hypot(x,y)+r*1.22<1.399&&z+r*.068<max.z)
      for(const [u,v] of nozzles.slice(0,i))assert.ok(Math.hypot(x-u,y-v)>2*r*1.22)
    }
  }
})

// Comparing the outline of the actual upper deck catches geometry aliases
// even if names, colours, hit points and the number of mounts are different.
function outline(fit){
  const deck=deckProfile('player',fit)
  const result=[]
  for(let z=-6.875;z<4.75;z+=.0625){
    let x=3.5
    while(x>0&&!deck.height(x,z))x-=.03125
    result.push(x)
  }
  return result.join(',')
}

test('every model flies with all slots fitted, has a distinct outline within its class and produces a valid save',()=>{
  for(const list of Object.values(VARIANTS)){
    const outlines=new Set()
    for(const spec of list){
      const c=spec.classId==='dreadnought'?ownerPilot(true):pilot()
      select(c,spec.key)
      for(const slot of spec.slots){
        if(c.installed[slot.key])continue
        const kind=slot.type==='gun'?'pulse':slot.type==='turret'?'laser':
          {engine:'cruise',shield:'storage',repair:'nanites'}[slot.group]
        apply(c,'equip',{slot:slot.key,id:buy(c,kind)})
      }
      assert.equal(warehouse(c).length,0)
      const g=snapshot(c),p=g.player,fit=p.loadout
      assert.equal(shipSpec(p),spec)
      assert.equal(p.max,spec.hp)
      assert.equal(p.primaries.length,spec.guns.length)
      assert.equal(p.turrets.length,spec.mounts.length)
      assert.ok(p.turrets.every(t=>t.minYaw<t.maxYaw),spec.key)
      assert.equal(fit.engine.speed,1+.04*spec.modules.filter(g=>g==='engine').length)
      const geo=hullGeometry('player',fit)
      geo.computeBoundingBox()
      const {max,min}=geo.boundingBox
      assert.ok(Math.abs((max.z-min.z)*p.scale*20-spec.length)<.001,spec.key)
      assert.ok(max.x<3.58&&min.x> -3.58,spec.key)
      if(spec.scale===10)assert.ok((max.x-min.x)*p.scale*20<600)
      const shape=outline(fit)
      assert.ok(!outlines.has(shape),spec.key)
      outlines.add(shape)
      p.angle=0
      const dt=1/120
      let ticks=0
      while(p.angle<Math.PI&&ticks++<2000)integrate(p,dt,0,1,0,false,false)
      // The baseline is the unmodified Contour Mk I. The active build
      // can have a handling bonus from the yard and the low-speed trait.
      const ramp=1.09/(2*1.94)
      assert.ok(Math.abs(ticks*dt-(ramp+(spec.turn-ramp)/fit.engine.handling))<.01,spec.key)
    }
  }
})

test('hull modules stack with equipment, cannot be duplicated and remain on a parked hull after reload',()=>{
  const c=pilot(),a='frigate-rush-pole',b='frigate-freight-delta'
  select(c,a)
  const {engine,shield}=c.installed
  const slot=shipSpec(c).slots.find(s=>s.key==='mod1')
  const shop=offers(c,slot,null,{type:'all',mk:1,sockets:1,matching:true})
  assert.ok(shop.length>0&&shop.every(item=>item.group==='engine'))
  const socket=buy(c,'throttle',2),first=buy(c,'throttle',1),second=buy(c,'throttle',3)
  apply(c,'insert',{id:engine,module:socket})
  apply(c,'equip',{slot:'mod1',id:first})
  apply(c,'equip',{slot:'mod2',id:second})
  assert.equal(getLoadout(c).engine.thrust,1.45)
  assert.equal(findItem(c,engine).sockets.length,1)
  const before=structuredClone(c)
  for(const op of [{action:'equip',slot:'mod1',id:socket},{action:'equip',slot:'mod3',id:second},
    {action:'insert',id:shield,module:first},{action:'sell',id:first}]){
    assert.equal(transact(c,op),false)
  }
  assert.deepEqual(c,before)
  apply(c,'remove',{slot:'engine'})
  assert.ok(getLoadout(c).engine.empty)
  apply(c,'equip',{id:engine,slot:'engine'})
  assert.equal(getLoadout(c).engine.thrust,1.45)
  apply(c,'buyHull',{kind:b})
  apply(c,'board',{kind:b,moves:[{id:engine,slot:'engine'}]})
  assert.equal(getLoadout(c).engine.thrust,1.15)
  assert.ok(!warehouse(c).some(item=>item.id===first))
  snapshot(c)
  const copy=JSON.parse(JSON.stringify(c))
  assert.ok(validProfile(copy))
  assert.equal(copy.parked[a].installed.mod1,first)
  const g=new SectorBattle(()=>{},getLoadout(copy),copy)
  apply(copy,'borrow',{slot:'mod2',id:first})
  assert.equal(copy.parked[a].installed.mod1,null)
  assert.equal(getLoadout(copy).engine.thrust,1.225)
  apply(copy,'board',{kind:a,moves:[{id:first,slot:'mod1'},{id:engine,slot:'engine'}]})
  g.refit(getLoadout(copy))
  g.snapshot()
  assert.ok(validProfile(copy))
  assert.equal(g.player.loadout.engine.thrust,1.45)
  for(const corrupt of [d=>d.ship='frigate-invalid',d=>d.world.player.ship=b,
    d=>d.installed.mod1=socket,d=>d.parked[b].installed.mod2=first,d=>d.installed.mod4=engine]){
    const invalid=structuredClone(copy)
    corrupt(invalid)
    assert.equal(validProfile(invalid),false)
  }
})

test('switching between two corvettes protects overflow, receipts and the parked drill',()=>{
  const c=pilot(),large='corvette-freight-delta',small='corvette-line-forge'
  const op={action:'buyHull',kind:large}
  assert.ok(!transact({...c,credits:HULLS[large].price-1},op))
  assert.ok(!transact({...c,docked:false},op))
  assert.ok(!transact(c,op,c.receipt.id))
  select(c,large)
  const drill=buy(c,'drill')
  apply(c,'equip',{slot:'port',id:drill})
  apply(c,'buyHull',{kind:small})
  c.cargo=[mineral('hold','scheelite',shipSpec(c).capacity,'Y5')]
  const before=structuredClone(c)
  assert.equal(transact(c,{action:'board',kind:small}),false)
  assert.deepEqual(c,before)
  const quantity=cargoUsed(c)-HULLS[small].capacity
  apply(c,'board',{kind:small,selections:[{id:'hold',quantity}]})
  assert.equal(cargoUsed(c),shipSpec(c).capacity)
  assert.ok(!getLoadout(c).drill)
  apply(c,'board',{kind:large})
  assert.equal(getLoadout(c).drill.id,drill)
  apply(c,'restore')
  assert.equal(getLoadout(c).turrets.filter(t=>!t.empty).length,3)
  assert.ok(validInventory(c))
})

test('36 · all 207 local layouts are unchanged, all 41 cruiser meshes use the new length',()=>{
  assert.deepEqual(Object.keys(HULLS).filter(key=>!Object.hasOwn(oldFleet.layouts,key)),['frigate-rocinante'])
  for(const id of Object.keys(oldFleet.layouts)){
    const {key,scale,length,...design}=HULLS[id]
    assert.equal(createHash('sha256').update(JSON.stringify(design)).digest('hex'),oldFleet.layouts[key],key)
    if(design.classId==='cruiser'){
      assert.equal(scale,1.5)
      assert.ok(Math.abs(length-1.5*FLEET.frigate.length)<1e-8)
    }
  }
  assert.equal(Object.values(VARIANTS).flat().filter(forSale).length,161)
})

test('36 · no credits or receipts move on 82 attempts, even with an open comparison',()=>{
  const c={...pilot(),port:'B2',credits:1e6},expected=c.receipt.id+1
  const heavy=Object.values(HULLS).filter(s=>s.classId==='dreadnought')
  const key=heavy[1].key
  c.yard={favorites:heavy.map(s=>s.key),compare:[key,'frigate'],reference:key,paints:{},templates:[]}
  const before=structuredClone(c)
  assert.equal(heavy.length,41)
  for(const s of heavy){
    const filter={c,classId:'dreadnought',query:s.name,stars:true}
    assert.ok(searchHulls(filter).some(v=>v.key===s.key))
    assert.equal(searchHulls({...filter,stock:1}).length,0)
    assert.equal(searchHulls({...filter,stock:2}).length,0)
    for(let i=0;i<2;i++){
      assert.equal(transact(c,{action:'buyHull',kind:s.key},expected),false)
      assert.deepEqual(c,before)
    }
  }
  assert.ok(transact(c,{action:'buyHull',kind:'cruiser'},expected))
  assert.equal(c.credits,997400)
  assert.deepEqual(Object.keys(c.parked),['cruiser'])
  assert.deepEqual(c.receipt,{action:'buyHull',id:expected,amount:-2600})
})
