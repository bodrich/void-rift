import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Profiles,SAVE_KEY,PREVIOUS,validProfile} from '../src/profile.js'
import {getLoadout,createCampaign,transact} from '../src/inventory.js'
import {SectorBattle} from '../src/simulation.js'
import {Mining} from '../src/mining.js'
import {DOCK,BY_ID,START,BOUNDS,encounterRandom} from '../src/sector.js'
import {beginRecovery,completeRecovery} from '../src/economy.js'
import {approach,Manoeuvre} from '../src/docking.js'
import {boundary,eta,waypoint,risks,title} from '../src/course.js'

function sector(c={...createCampaign(),docked:false,seed:1281,target:'P3'}){
  const game=new SectorBattle(()=>{},getLoadout(c),c)
  game.mining=new Mining(game)
  game.snapshot()
  return game
}
function memory(){
  const data=new Map()
  return {getItem:k=>data.get(k),setItem(k,v){
    if(this.full)throw Error('Storage full')
    data.set(k,v)
  }}
}

test('a fresh chart conceals ruins, distinguishes R6 from the Y5 course and estimates the flight to a berth',()=>{
  const g=sector(),p=g.player
  assert.equal(title(BY_ID.P3),'Неизвестный сигнал')
  assert.equal(title({...BY_ID.P3,visited:true}),BY_ID.P3.name)
  assert.equal(waypoint(BY_ID.B2),DOCK)
  assert.ok(Math.abs(eta(p,BY_ID.B2)-45.6)<.15)
  assert.ok(eta(p,DOCK)<eta(p,BY_ID.B2))
  const short=eta(p,{x:p.x+1,z:p.z})
  assert.ok(short>0&&short<1)
  assert.equal(eta({...p,vx:-4},DOCK),null)
  assert.ok(eta({...p,overdrive:true},DOCK)<eta(p,DOCK))
  assert.deepEqual(risks(DOCK,BY_ID.R6,g.points).map(o=>o.id),['R6'])
  assert.deepEqual(risks(DOCK,waypoint(BY_ID.Y5),g.points),[])
  assert.equal(risks(START,DOCK,g.points).length,0)
  assert.equal(risks(START,waypoint(BY_ID.Y5),g.points).length,0)
  assert.equal(boundary(START),'')
  assert.match(boundary(BOUNDS),/север-запад/)
})
test('docking checks approach, completes continuously and restores a berth without an engine',()=>{
  const g=sector(),c=g.campaign
  const view={bearing:0,range:26,inclination:22}
  assert.equal(approach(g),null)
  Object.assign(g.player,DOCK,{vx:3})
  assert.equal(approach(g).allowed,false)
  Object.assign(g.player,{x:DOCK.x-9,vx:1})
  assert.ok(approach(g).allowed)
  const m=new Manoeuvre(g,'in',view)
  for(let i=0;i<500;i++){
    const x=g.player.x,done=m.step(g,1/120,view)
    assert.ok(Math.abs(g.player.x-x)<.05)
    if(done)break
  }
  assert.equal(g.player.x,DOCK.x)
  c.docked=true
  assert.ok(transact(c,{action:'remove',slot:'engine'}))
  g.refit(getLoadout(c))
  g.snapshot()
  const profiles=new Profiles(memory())
  assert.ok(profiles.save(c))
  const after=sector(profiles.resume())
  assert.ok(after.player.loadout.engine.empty)
  assert.equal(after.player.x,DOCK.x)
  assert.ok(!validProfile({...c,docked:false}))
})
test('profile rolls back corruption and quota failures retain the session and good backup',()=>{
  const c=sector().campaign,store=memory(),profile=new Profiles(store)
  assert.ok(profile.save(c))
  c.credits=500
  assert.ok(profile.save(c))
  store.setItem(SAVE_KEY,'{bad')
  const recovered=new Profiles(store)
  assert.equal(recovered.resume().credits,300)
  assert.match(recovered.message,/резерв/)
  const backup=store.getItem(PREVIOUS)
  store.full=true
  assert.ok(!recovered.save(c))
  assert.equal(recovered.resume().credits,500)
  assert.equal(store.getItem(PREVIOUS),backup)
  store.full=false
  assert.ok(recovered.save(recovered.resume()))
  assert.equal(new Profiles(store).resume().credits,500)
  assert.ok(!validProfile({...c,target:'unknown'}))
  assert.ok(!validProfile({...c,items:[...c.items,c.items[0]]}))
  assert.ok(!validProfile({...c,world:{...c.world,time:-1}}))
  store.setItem(SAVE_KEY,JSON.stringify({version:999}))
  assert.equal(new Profiles(store).save(c),false)
  assert.equal(JSON.parse(store.getItem(SAVE_KEY)).version,999)
})
test('reopening the loss summary keeps the cargo and only charges after towing',()=>{
  const g=sector(),profile=new Profiles(memory())
  g.campaign.credits=837
  g.player.hp=0
  g.step(1/120)
  beginRecovery(g.campaign)
  g.snapshot()
  assert.ok(profile.save(g.campaign))
  const resumed=sector(profile.resume())
  assert.equal(resumed.end,'lost')
  assert.equal(resumed.campaign.credits,837)
  const c=resumed.campaign
  assert.equal(beginRecovery(c).penalty,41)
  assert.equal(completeRecovery(c),41)
  assert.equal(completeRecovery(c),0)
  Object.assign(resumed.player,DOCK)
  c.docked=true
  resumed.refit(getLoadout(c))
  resumed.snapshot()
  assert.ok(profile.save(c))
  assert.equal(profile.resume().credits,796)
  assert.equal(profile.resume().world.end,'')
})

test('berth approach advances patrols, and a loss with cargo cannot shorten the direct trip',()=>{
  const game=sector(),p=game.player,view={bearing:0,inclination:30,range:26}
  Object.assign(p,{x:DOCK.x-8,z:DOCK.z})
  const opening=game.groups[0].members[0].x
  const path=new Manoeuvre(game,'in',view)
  for(let i=0;i<408;i++){
    path.step(game,1/120,view)
    game.step(1/120,{docking:true})
  }
  assert.ok(Math.abs(game.time-3.4)<1e-6)
  assert.notEqual(opening,game.groups[0].members[0].x)
  assert.ok(Math.hypot(p.x-DOCK.x,p.z-DOCK.z)<1e-6)
  Object.assign(p,{x:BY_ID.Y5.x,z:BY_ID.Y5.z})
  const empty=new Manoeuvre(game,'rescue',view)
  game.campaign.cargo.push({volume:1})
  const loaded=new Manoeuvre(game,'rescue',view)
  assert.ok(loaded.duration>empty.duration)
  assert.ok(loaded.duration>=eta(p,DOCK))
})

test('replaying a saved encounter keeps the trophy roll and respawn clock independent',()=>{
  const g=sector(),seed=g.campaign.seed
  const sample=id=>Array.from({length:6},encounterRandom(seed,id))
  const first=sample('R6-1-1')
  assert.notDeepEqual(first,sample('R6-1-2'))
  assert.notDeepEqual(first,sample('R6-2-1'))
  assert.deepEqual(first,sample('R6-1-1'))
  assert.ok(first.every(value=>value>=0&&value<1))
})
