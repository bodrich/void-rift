import {solveArchive} from '../scripts/archive-fixture.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {createCampaign,getLoadout,transact} from '../src/inventory.js'
import {Mining,validMining} from '../src/mining.js'
import {SectorBattle} from '../src/simulation.js'
import {BY_ID,DOCK} from '../src/sector.js'
import {PREVIOUS,Profiles,SAVE_KEY,validProfile} from '../src/profile.js'
import {oldFleet} from '../scripts/fleet-fixture.mjs'
import {advanceFleet,busy} from '../src/fleet-career.js'
import {importSnapshot} from '../src/save-vault.js'

function game(c={...createCampaign(),docked:false,seed:42}){
  const g=new SectorBattle((event,o)=>{
    if(event==='archive'||event==='defeat')g.mining.reward(event,o)
  },getLoadout(c),c)
  g.mining=new Mining(g,()=>0)
  g.snapshot()
  return g
}
function store(){
  const map=new Map()
  return {getItem:key=>map.get(key),setItem:(key,item)=>map.set(key,item)}
}
function reject(c,changes,validate=validProfile){
  assert.ok(validate(c))
  for(const change of changes){
    const corrupt=structuredClone(c)
    change(corrupt)
    assert.equal(validate(corrupt),false,change.toString())
  }
}

test('scans agree with field timestamps and vein flags, including barren and renewed rocks',()=>{
  const g=game(),c=g.campaign,m=g.mining
  g.time=3
  Object.assign(g.player,BY_ID.Y5.approach)
  m.inspect(m.rocks.get('Y5-1'))
  m.inspect(m.rocks.get('Y5-7'))
  g.snapshot()
  reject(c,[
    a=>a.scanned='yes',a=>a.scanned=[],a=>a.surveyTime=5,a=>a.surveyTime=null,
    a=>a.scanned['Y5-7']='yes',a=>a.scanned['Y5-99']=true,a=>a.scanned['Y5-1-extra']=true,
    a=>a.surveyTime.B2=2,a=>a.surveyTime.Y5=-1,a=>a.surveyTime.Y5=4,a=>a.surveyTime.Y5=2,
    a=>delete a.scanned['Y5-1'],a=>a.veins['Y5-1'].scanned=false,a=>delete a.veins,
    a=>a.veins['Y5-1'].sections=0,a=>a.overheated='false'
  ],validMining)
  const vein=c.veins['Y5-1']
  Object.assign(vein,{sections:0,renewAt:1203})
  g.time=1204
  Object.assign(g.player,DOCK)
  m.drift(.01)
  g.snapshot()
  assert.equal(vein.cycle,2)
  assert.equal(vein.scanned,false)
  assert.equal(vein.scannedAt,3)
  assert.ok(validProfile(c))
})

test('archive payouts, drop results and patrol generations agree with the sector after respawn',()=>{
  const g=game(),c=g.campaign,patrol=g.groupsById.R6
  const defeat=()=>g.damage(patrol.members[0],{x:0,z:0,damage:1000})
  Object.assign(g.player,BY_ID.P3.cache)
  g.explore(.1,true)
  solveArchive(g,g.archive)
  defeat()
  g.snapshot()
  reject(c,[
    a=>a.rewards=null,a=>a.rewards.patrols=[],a=>a.rewards.archives.P3=-10,
    a=>a.rewards.archives.P2=320,a=>a.world.points[2].opened=false,
    a=>a.rewards.patrols.R4=a.rewards.patrols.R6,a=>a.rewards.patrols.R6.generation++,
    a=>a.rewards.patrols.R6.paid='invalid',a=>a.rewards.patrols.R6.cleared=true,
    a=>a.rewards.patrols.R6.paid={'R6-1-2':null},a=>a.rewards.patrols.R6.paid={'R6-1-1':'loot-other'},
    a=>a.rewards.patrols.R6.paid['R6-1-1']=null,a=>a.loot[0].item.source='R6-1-2',
    a=>delete a.rewards.patrols.R6,a=>a.world.kills++
  ],validMining)
  while(patrol.members.length)defeat()
  g.time=patrol.respawnAt+1
  g.populate()
  g.mining.drift(.01)
  g.snapshot()
  assert.equal(patrol.generation,2)
  assert.equal(c.rewards.patrols.R6.generation,1)
  assert.ok(validProfile(c))
  defeat()
  g.snapshot()
  assert.equal(c.rewards.patrols.R6.generation,2)
  assert.ok(validProfile(c))
})

test('detached sections and transfer receipts cannot diverge from saved ore',()=>{
  const g=game(),c=g.campaign,m=g.mining,rock=m.rocks.get('Y5-1')
  Object.assign(g.player,BY_ID.Y5.approach)
  m.extract(rock,c.veins[rock.id])
  m.extract(rock,c.veins[rock.id])
  g.snapshot()
  reject(c,[
    a=>a.loot[0].veinId='Y5-2',a=>a.veins['Y5-1'].sections++,
    a=>a.loot[0].inTransit='yes',a=>a.loot.forEach(d=>d.inTransit=true),
    a=>a.transfer.id=0,a=>a.transfer.action='sale',a=>delete a.transfer.itemId
  ])
})

test('a corrupt current profile rolls back and can advance without damaging the backup',()=>{
  const g=game(),c=g.campaign,disk=store(),p=new Profiles(disk)
  reject(c,[
    a=>a.world.player.parts.pop(),a=>a.world.player.parts[0].hp=999,
    a=>a.docked=true,a=>a.target=['B2'],a=>a.recovery=0,a=>a.deaths='2',
    a=>a.receipt.action='invalid',a=>a.receipt.amount=-1
  ])
  assert.ok(p.save(c))
  const original=disk.getItem(SAVE_KEY)
  assert.ok(p.save(c))
  c.scanned='broken'
  disk.setItem(SAVE_KEY,JSON.stringify({sequence:2,version:1,data:c}))
  const recovered=new Profiles(disk)
  assert.match(recovered.message,/резерв/)
  const next=game(recovered.resume())
  Object.assign(next.player,BY_ID.Y5.approach)
  next.mining.inspect(next.mining.rocks.get('Y5-2'))
  next.snapshot()
  assert.ok(recovered.save(next.campaign))
  assert.equal(disk.getItem(PREVIOUS),original)
  assert.equal(new Profiles(disk).resume().scanned['Y5-2'],true)
  next.campaign.cycle=next.campaign
  assert.equal(recovered.save(next.campaign),false)
  assert.ok(recovered.save(recovered.resume()))
})

test('the newest valid sequence remains recoverable when the primary copy regresses',()=>{
  const disk=store(),c=game().campaign
  const backup=JSON.stringify({version:1,sequence:4,data:c})
  disk.setItem(PREVIOUS,backup)
  disk.setItem(SAVE_KEY,JSON.stringify({version:1,sequence:2,data:{...c,credits:5}}))
  const p=new Profiles(disk)
  assert.equal(p.resume().credits,c.credits)
  assert.ok(p.save(p.resume()))
  assert.equal(p.sequence,5)
  assert.equal(disk.getItem(PREVIOUS),backup)
  disk.setItem(SAVE_KEY,JSON.stringify({version:[999]}))
  assert.equal(new Profiles(disk).sequence,4)
})

test('a pre-mining berth migrates once, preserving paid equipment, credits and legacy keys',()=>{
  const disk=store(),c={...createCampaign(),docked:true,seed:1}
  assert.ok(transact(c,{action:'buy',kind:'power'}))
  assert.ok(transact(c,{action:'remove',slot:'engine'}))
  const g=new SectorBattle(()=>{},getLoadout(c),c)
  Object.assign(g.player,DOCK)
  g.snapshot()
  delete c.cargo
  delete c.minerals
  delete c.previousTurrets
  disk.setItem(SAVE_KEY,JSON.stringify({version:1,data:c,sequence:3}))
  disk.setItem('void-rift-equipment-v1','demo')
  disk.setItem('void-rift-settings-v1','prefs')
  const p=new Profiles(disk)
  const migrated=game(p.resume()).campaign
  assert.ok(p.save(migrated))
  const next=new Profiles(disk).resume()
  assert.equal(next.credits,150)
  assert.deepEqual(next.items,JSON.parse(JSON.stringify(c.items)))
  assert.deepEqual(next.installed,c.installed)
  assert.deepEqual(next.cargo,[])
  assert.equal(disk.getItem('void-rift-equipment-v1'),'demo')
  assert.equal(disk.getItem('void-rift-settings-v1'),'prefs')
  const future=JSON.stringify({version:2,sequence:8})
  disk.setItem(PREVIOUS,future)
  assert.equal(p.save(next),false)
  assert.equal(disk.getItem(PREVIOUS),future)
})

test('36 · recover the old B2 berth once with or without port and preserve historical purchase',()=>{
  for(const missing of [true,false]){
    const disk=store(),record=JSON.parse(oldFleet.legacy)
    if(missing)delete record.data.port
    const original=JSON.stringify(record)
    disk.setItem(PREVIOUS,original);disk.setItem(SAVE_KEY,'{')
    const p=new Profiles(disk)
    const c=p.resume()
    assert.equal(c.world.player.x,DOCK.x-5.234325)
    assert.equal(c.world.player.z,DOCK.z)
    assert.deepEqual(c.finance,record.data.finance)
    assert.ok(p.save(c))
    assert.equal(disk.getItem(PREVIOUS),original)
    assert.deepEqual(new Profiles(disk).resume(),c)
  }
  const c=importSnapshot(oldFleet.exports.bare).data
  assert.deepEqual(c.receipt,{id:1,action:'buyHull',amount:-5800})
  assert.ok(!transact(c,{action:'buyHull',kind:'dreadnought'},1))
  assert.ok(transact(c,{action:'board',kind:'dreadnought'},2))
  assert.equal(c.ship,'dreadnought')
})

test('36 · crew and mail survive import, a busy dreadnought boards after exactly one payout',()=>{
  const c=importSnapshot(oldFleet.exports.trip).data
  const order={action:'board',kind:'dreadnought'},credits=c.credits
  assert.equal(busy(c,order.kind).pilot,'rina')
  assert.ok(!transact(c,order))
  advanceFleet(c,299)
  assert.ok(!transact(c,order))
  advanceFleet(c,1)
  advanceFleet(c,300)
  assert.equal(c.credits,credits+40)
  assert.equal(c.personnel.completed.length,1)
  assert.ok(validProfile(c))
  assert.ok(transact(c,order))
  assert.equal(c.ship,'dreadnought')
})
