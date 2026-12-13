import {solveArchive} from '../scripts/archive-fixture.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {SectorBattle} from '../src/simulation.js'
import {Mining,surveyed,validMining,rollTrophy} from '../src/mining.js'
import {beginRecovery,completeRecovery,deathPenalty} from '../src/economy.js'
import {createCampaign,getLoadout,resale,trophy,transact,validInventory} from '../src/inventory.js'
import {cargoUsed,mineral,manifest} from '../src/cargo.js'
import {BY_ID,START,DOCK} from '../src/sector.js'
import {distance,covers} from '../src/flight.js'
import {validProfile} from '../src/profile.js'

const sample={rockId:'Y5-1',fire:true}
const scan={rockId:'Y5-1',alt:true}
const json=data=>JSON.parse(JSON.stringify(data))
const at=(g,p)=>Object.assign(g.player,{x:p.x,z:p.z})
function start(withDrill=true,campaign,rng=()=>.99){
  const c=campaign??{...createCampaign(),docked:false,seed:1}
  if(!campaign&&withDrill){
    assert.ok(transact(c,{action:'buy',kind:'drill'}))
    assert.ok(transact(c,{action:'equip',id:c.items.at(-1).id,slot:'port'}))
  }
  const events=[]
  const g=new SectorBattle((name,obj)=>{
    events.push(name)
    if(name==='defeat'||name==='archive')g.mining.reward(name,obj)
  },getLoadout(c),c)
  g.events=events
  g.mining=new Mining(g,rng)
  if(!campaign)at(g,BY_ID.Y5.approach)
  return g
}

function advance(g,seconds,input={}){
  for(let i=0;i<Math.round(120*seconds);i++){
    g.step(1/120,input)
    g.mining.step(1/120,input)
  }
}

function save(g){
  g.snapshot()
  const copy=json(g.campaign)
  assert.ok(validInventory(copy))
  assert.ok(validMining(copy))
  assert.ok(validProfile(copy))
  return copy
}

test('All 37 deposits have a clear Mk I working position and unobstructed pickup',()=>{
  const g=start()
  const totals={}
  for(const v of g.mining.veins){
    const r=g.mining.rocks.get(v.id),f=BY_ID[v.field]
    totals[v.kind]=(totals[v.kind]??0)+1
    const d=distance(r,f),k=Math.max(0,(d-11)/d)
    const q={x:f.x+(r.x-f.x)*k,z:f.z+(r.z-f.z)*k}
    at(g,q)
    assert.ok(g.rocks.every(o=>distance(o,q)>o.r+3.2),v.id)
    assert.equal(g.mining.obstruction(r),'',v.id)
    const a=Math.atan2(q.x-r.x,q.z-r.z)
    const drop=g.mining.freePoint(r,a,r.r+.48)
    assert.ok(drop&&!g.blocked(q,drop)&&distance(drop,q)<14,v.id)
  }
  assert.deepEqual(totals,{scheelite:14,tantalite:14,sperrylite:7,atlas:2})
})

test('Y5 scan and interrupted extraction persist. A rock gives one item only, until V collects it',()=>{
  let g=start()
  assert.equal(g.campaign.credits,0)
  assert.equal(g.player.loadout.drill.range,12)
  assert.ok(g.player.loadout.turrets.every(t=>t.empty))
  assert.deepEqual(surveyed(g.campaign,'Y5'),[])
  advance(g,.1,scan)
  advance(g,4.5,sample)
  assert.equal(g.campaign.loot.length,0)
  assert.deepEqual(surveyed(g.campaign,'Y5').map(v=>[v.kind,v.sections,v.price]),[['scheelite',3,35]])
  assert.ok(Math.abs(g.campaign.veins['Y5-1'].progress-.9)<1e-7)
  g=start(true,save(g))
  advance(g,.5,sample)
  const c=g.campaign
  assert.equal(c.veins['Y5-1'].sections,2)
  assert.equal(c.loot.length,1)
  const drop=c.loot[0]
  assert.equal(drop.item.quantity,2)
  assert.equal(cargoUsed(c),0)
  assert.equal(g.shots.length,0)
  advance(g,.2,{interact:true})
  assert.equal(cargoUsed(c),0)
  advance(g,3,{capture:true,lootId:drop.id})
  assert.equal(cargoUsed(c),2)
  assert.equal(c.loot.length,0)
  assert.equal(c.cargo[0],drop.item)
  const payment={action:'sellOre',selections:[{id:drop.id,quantity:2}]}
  Object.assign(g.player,DOCK,{vx:0,vz:0})
  c.docked=true
  assert.ok(transact(c,payment))
  assert.equal(transact(c,payment),false)
  assert.equal(c.credits,70)
  save(g)
})

test('70% precise earns a third unit. At 100% heat the second section releases before shutdown',()=>{
  const g=start(),c=g.campaign
  advance(g,3.5,{...sample,precise:true})
  advance(g,6.5,sample)
  assert.deepEqual(c.loot.map(d=>d.item.quantity),[3,2])
  assert.ok(c.overheated)
  assert.deepEqual(g.events.filter(n=>['extract','overheat'].includes(n)),['extract','extract','overheat'])
  advance(g,2.4)
  assert.ok(!c.overheated)
  advance(g,5,sample)
  const v=c.veins['Y5-1']
  assert.equal(v.sections,0)
  assert.equal(c.loot.length,3)
  g.time=v.renewAt+1
  advance(g,.05)
  assert.equal(v.sections,0)
  assert.equal(c.loot.length,0)
  at(g,BY_ID.B2)
  g.mining.visible.add(v.id)
  advance(g,1.1)
  assert.equal(v.sections,0)
  g.mining.visible.clear()
  advance(g,1.1)
  assert.equal(v.cycle,2)
  assert.equal(v.sections,3)
  save(g)
})

test('V locks a single ID, pauses drilling until a new press, and interruption close to the hull is recoverable',()=>{
  const g=start(),m=g.mining,c=g.campaign
  advance(g,5.3,sample)
  const d=c.loot[0],v=c.veins['Y5-1']
  const input={...sample,capture:true,lootId:d.id}
  const before=v.progress
  advance(g,.05,input)
  assert.equal(m.reserved,2)
  const wait=m.lock.seconds*.99-.05
  advance(g,wait,{...input,lootId:'another'})
  assert.ok(m.lock.progress>.98)
  assert.equal(v.progress,before)
  const reload=start(true,save(g))
  assert.equal(reload.mining.reserved,0)
  assert.equal(reload.campaign.cargo.length,0)
  assert.ok(!covers(reload.player,reload.campaign.loot[0]))
  advance(g,.2,sample)
  assert.ok(!covers(g.player,d))
  assert.equal(m.reserved,0)
  assert.equal(v.progress,before)
  advance(g,.1)
  advance(g,.1,sample)
  assert.ok(v.progress>before)
  advance(g,3,input)
  assert.equal(cargoUsed(c),2)
  assert.equal(c.cargo[0].id,d.id)
  assert.equal(m.reserved,0)
  save(g)
})

test('Cargo behind a rock, boost and insufficient capacity each release the reserve without a partial grant',()=>{
  const g=start(),m=g.mining,c=g.campaign
  const rock=m.rocks.get('Y5-1')
  const dx=rock.x-g.player.x,dz=rock.z-g.player.z
  const d=m.spawn(mineral('a','scheelite',2,'Y5'),{x:rock.x+dx*.23,z:rock.z+dz*.23},0)
  const take={lootId:d.id,capture:true}
  advance(g,.2,take)
  assert.equal(m.lock,null)
  assert.match(m.message,/перекрыт/)
  assert.equal(g.events.filter(n=>n==='denied').length,1)
  advance(g,.05)
  Object.assign(d,{x:g.player.x+dx*.45,z:g.player.z+dz*.45})
  advance(g,.3,take)
  assert.equal(m.reserved,2)
  advance(g,.05,{...take,boost:true})
  assert.equal(m.reserved,0)
  advance(g,.05)
  c.cargo.push(mineral('b','scheelite',23,'Y5'))
  advance(g,.3,take)
  assert.equal(cargoUsed(c),23)
  assert.equal(m.reserved,0)
  assert.match(m.message,/нужно ещё 1/)
  assert.equal(c.loot.length,1)
})

test('Expired cargo can finish one ongoing transfer, but is discarded on interruption',()=>{
  for(const complete of [true,false]){
    const g=start(false),m=g.mining,c=g.campaign
    const item=trophy('test','laser',1,3,'R6-1-2')
    const drop=m.spawn(item,{x:g.player.x+4,z:g.player.z},0)
    drop.expires=.08
    const input={capture:true,lootId:drop.id}
    advance(g,.15,input)
    assert.ok(m.lock)
    advance(g,2,complete?input:{})
    assert.equal(c.loot.length,0)
    assert.equal(c.cargo.length,Number(complete))
    save(g)
  }
})

test('Manifest merges ore for display and jettison needs a fresh confirmation receipt',()=>{
  const g=start(false),c=g.campaign
  c.cargo.push(mineral('a','scheelite',10,'Y5'),mineral('b','scheelite',8,'Y3'),trophy('s','flux',1,1,'R6'))
  const rows=manifest(c)
  assert.equal(rows.length,2)
  assert.equal(rows[0].quantity,18)
  assert.equal(cargoUsed(c),22)
  assert.ok(!g.mining.jettison('scheelite',19,0))
  assert.ok(g.mining.jettison('scheelite',3,0))
  assert.ok(!g.mining.jettison('scheelite',3,0))
  assert.equal(cargoUsed(c),19)
  assert.equal(c.loot[0].item.quantity,3)
  const engine=trophy('e','quad',1,2,'R6')
  const d=g.mining.spawn(engine,{x:g.player.x-3,z:g.player.z},0)
  advance(g,2,{capture:true,lootId:d.id})
  assert.equal(cargoUsed(c),24)
  assert.equal(c.loot.length,1)
  assert.equal(c.credits,300)
  save(g)
})

test('R6 split encounter, R10, archive and drops pay once per identity even after save and restore',()=>{
  let g=start(false,{...createCampaign(),docked:false,seed:5},()=>0)
  const kill=(game,e)=>game.damage(e,{x:e.x,z:e.z,damage:1000})
  const enemy=g.groupsById.R6.members[0]
  kill(g,enemy)
  assert.equal(g.campaign.credits,400)
  assert.equal(g.campaign.loot.length,1)
  g=start(false,save(g),()=>.99)
  const c=g.campaign
  assert.equal(g.mining.reward('defeat',enemy),null)
  const last=g.groupsById.R6.members.at(-1)
  for(const e of g.groupsById.R6.members)kill(g,e)
  assert.equal(c.credits,2850)
  assert.equal(g.mining.reward('defeat',last),null)
  assert.equal(c.loot.length,1)
  assert.equal(c.rewards.patrols.R6.paid[last.id],null)
  for(const e of [...g.groupsById.R10.members])kill(g,e)
  assert.equal(c.credits,5525)
  g.patrolEvent('P3','truce')
  at(g,BY_ID.P3.cache)
  advance(g,.1,{interact:true})
  assert.ok(g.events.includes('puzzle'))
  solveArchive(g,g.archive)
  assert.equal(c.credits,5725)
  assert.equal(g.mining.reward('archive',BY_ID.P3),null)
  assert.equal(c.credits,5725)
  const drop=c.loot[0]
  assert.equal(drop.item.source,enemy.id)
  assert.equal(drop.item.type,'turret')
  at(g,drop)
  advance(g,.1)
  assert.equal(cargoUsed(c),0)
  advance(g,2,{capture:true,lootId:drop.id})
  assert.equal(c.cargo[0],drop.item)
  Object.assign(g.player,DOCK,{vx:0,vz:0})
  c.docked=true
  assert.ok(transact(c,{action:'transfer',selections:[{id:drop.id,quantity:1}]}))
  assert.equal(c.items.at(-1),drop.item)
  assert.ok(transact(c,{action:'sell',id:drop.id}))
  assert.equal(c.credits,5725+resale(drop.item))
  save(g)
})

test('Trophy probabilities, category selection, sockets and resale use the shared shop catalogue',()=>{
  const seq=(...values)=>()=>values.shift()
  const scout={id:'R6-1-1',kind:'scout'}
  assert.equal(rollTrophy(scout,()=>.15),null)
  const laser=rollTrophy(scout,seq(.14,.89,.95,0,0))
  assert.equal(laser.sockets.length,3)
  assert.equal(resale(laser),630)
  const heavy={...scout,kind:'heavy'}
  assert.equal(rollTrophy(heavy,()=>.35),null)
  const engine=rollTrophy(heavy,seq(.34,.95,.95,.7,.5))
  assert.equal(engine.mk,3)
  assert.equal(engine.type,'engine')
  assert.equal(engine.volume,5)
  assert.equal(engine.sockets.length,4)
})

test('Death costs 5% once, recovery retains cargo and equipment, invalid drops fail validation',()=>{
  const g=start(false),c=g.campaign
  at(g,START)
  c.credits=837
  c.cargo.push(mineral('a','atlas',3,'Y6'))
  g.damage(g.player,{...START,damage:1000})
  advance(g,.03)
  assert.equal(deathPenalty(c),41)
  assert.equal(beginRecovery(c),beginRecovery(c))
  const restored=start(false,save(g)),r=restored.campaign
  assert.equal(completeRecovery(r),41)
  assert.equal(completeRecovery(r),0)
  assert.equal(r.credits,796)
  assert.equal(cargoUsed(r),3)
  restored.refit(getLoadout(r))
  assert.equal(restored.player.hp,180)
  assert.deepEqual(r.installed,c.installed)
  const copy=save(restored)
  copy.loot.push({item:copy.cargo[0],id:'a',expires:600,x:0,z:0,vx:0,vz:0})
  assert.equal(validMining(copy),false)
  copy.loot[0].item=mineral('x','atlas',3,'Y6')
  copy.loot[0].id='x'
  copy.loot[0].x=Infinity
  assert.equal(validMining(copy),false)
})
