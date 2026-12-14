import {importSnapshot,exportSnapshot} from '../src/save-vault.js'
import {tractorLock,tractorPath,receiver} from '../src/salvage.js'
import {portAxis,portBeacon} from '../src/sector.js'
import {resolve,zones} from '../src/flight.js'
import {couplerDistance} from '../src/fleet.js'
import {ownerPilot,oldFleet} from '../scripts/fleet-fixture.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {FLEET,berth,coupler,shipSpec} from '../src/fleet.js'
import {createCampaign,getLoadout,transact,validInventory,warehouse,parkedOn,trophy} from '../src/inventory.js'
import {mineral,cargoUsed,scrap} from '../src/cargo.js'
import {Battle,pilotHull} from '../src/battle.js'
import {integrate,distance,surface,turn,heading} from '../src/flight.js'
import {hullGeometry,ship} from '../src/hulls.js'
import {SectorBattle} from '../src/simulation.js'
import {BY_ID,BOUNDS,DOCK,GATE} from '../src/sector.js'
import {validProfile} from '../src/profile.js'
import {beginRecovery,completeRecovery} from '../src/economy.js'
import {Mining} from '../src/mining.js'
import {Manoeuvre,approach} from '../src/docking.js'
import {DEFAULT_VIEW} from '../src/flight-camera.js'

const dt=1/120
const newPilot=()=>({...createCampaign(),seed:432,docked:true,credits:60000})
function apply(c,action,data={}){
  assert.ok(transact(c,{action,...data}),action)
  assert.ok(validInventory(c),action)
}
function buy(c,kind){
  apply(c,'buy',{kind})
  return c.items.at(-1).id
}
function rig(key,complete=true){
  const c=key==='dreadnought'?ownerPilot():newPilot()
  if(key!=='frigate'){
    if(!c.parked[key])apply(c,'buyHull',{kind:key})
    const moves=FLEET[key].slots.filter(s=>c.installed[s.key]).map(s=>({id:c.installed[s.key],slot:s.key}))
    apply(c,'board',{kind:key,moves})
  }
  assert.equal(c.ship,key)
  for(const s of FLEET[key].slots){
    if(!complete||c.installed[s.key])continue
    const id=buy(c,s.type==='gun'?'pulse':'laser')
    apply(c,'equip',{id,slot:s.key})
  }
  return c
}
function arena(c){
  const game=new SectorBattle(()=>{},getLoadout(c),c)
  game.mining=new Mining(game)
  return game
}
function save(g){
  g.snapshot()
  const c=JSON.parse(JSON.stringify(g.campaign))
  assert.ok(validProfile(c),'profile '+c.ship)
  return c
}
function manoeuvre(g,mode){
  const view={...DEFAULT_VIEW}
  const m=new Manoeuvre(g,mode,view)
  while(!m.step(g,dt,view))if(mode!=='rescue')g.step(dt,{docking:true})
}
function ticks(whileActive,step){
  let n=0
  while(whileActive()&&n++<2500)step()
  return n
}

test('B2 buys a bare hull once. Moves, partial unloading and the final boarding are atomic',()=>{
  const c=newPilot()
  const {engine,gun,port}=c.installed
  const credit=c.credits
  c.docked=false
  const buy={action:'buyHull',kind:'scout'}
  assert.equal(transact(c,buy),false)
  c.docked=true
  assert.equal(transact(c,buy),true)
  assert.equal(transact(c,buy),false)
  assert.equal(c.ship,'frigate')
  assert.equal(c.credits,credit-FLEET.scout.price)
  assert.deepEqual(new Set(Object.values(c.parked.scout.installed)),new Set([null]))
  c.cargo.push(mineral('flight-ore','scheelite',8,'Y5'),scrap('sheet-1','panel',2,'P3'))
  const before=structuredClone(c)
  const board={action:'board',kind:'scout',moves:[{id:engine,slot:'engine'},{id:gun,slot:'gun'}]}
  assert.equal(transact(c,board),false)
  board.selections=[{id:'sheet-1',quantity:2}]
  assert.equal(transact(c,{...board,moves:[...board.moves,{id:port,slot:'gun2'}]}),false)
  assert.deepEqual(c,before)
  assert.equal(transact(c,board),true)
  assert.equal(transact(c,board),false)
  assert.equal(c.ship,'scout')
  assert.equal(cargoUsed(c),8)
  assert.equal(c.minerals[0].volume,4)
  assert.equal(parkedOn(c,port),'frigate')
  assert.equal(warehouse(c).length,0)
  assert.equal(c.installed.engine,engine)
  assert.equal(c.parked.frigate.installed.engine,null)
  assert.equal(transact(c,{action:'equip',slot:'aft',id:port}),false)
  const invalid=structuredClone(c)
  invalid.parked.frigate.installed.engine=engine
  assert.equal(validInventory(invalid),false)
  apply(c,'board',{kind:'frigate',moves:board.moves})
  assert.equal(c.installed.engine,engine)
  assert.equal(c.installed.gun,gun)
  assert.equal(c.items.length,7)
  assert.equal(c.credits,credit-FLEET.scout.price)
})

test('classless drill profiles retain the same four physical items when the drill is replaced',()=>{
  const c=newPilot(),before={...c.installed}
  const drill=buy(c,'drill')
  apply(c,'equip',{slot:'aft',id:drill})
  const g=arena(c)
  Object.assign(g.player,berth(c))
  g.snapshot()
  delete c.ship;delete c.parked;delete c.world.player.ship
  assert.ok(validProfile(c))
  assert.equal(arena(c).player.ship,'frigate')
  apply(c,'buyHull',{kind:'scout'})
  apply(c,'board',{kind:'scout',moves:[{id:before.engine,slot:'engine'}]})
  g.refit(getLoadout(c))
  const clone=save(g)
  apply(clone,'board',{kind:'frigate',moves:[{id:before.engine,slot:'engine'}]})
  assert.equal(getLoadout(clone).drill.id,drill)
  apply(clone,'restore')
  assert.deepEqual(clone.installed,before)
  assert.deepEqual(warehouse(clone).map(i=>i.id),[drill])
})

test('relative hull lengths, collision widths, attachment coordinates, yaw and Q → E agree',()=>{
  let previous=0
  for(const spec of Object.values(FLEET)){
    const c=rig(spec.key),fit=getLoadout(c)
    const p=pilotHull(fit,0,0,0)
    const mesh=ship('player',fit)
    const geometry=hullGeometry('player',fit)
    geometry.computeBoundingBox()
    const {min,max}=geometry.boundingBox
    assert.ok(Math.abs((max.z-min.z)*p.scale*20-spec.length)<1e-4)
    if(spec.key==='dreadnought')assert.ok((max.x-min.x)*p.scale*20<600)
    assert.equal(p.max,spec.hp)
    assert.equal(mesh.userData.mounts.length,spec.mounts.length)
    for(const t of p.turrets){
      assert.deepEqual(mesh.userData.mounts[t.index].position.toArray(),[t.x,t.y,t.z])
      assert.ok(t.minYaw<t.maxYaw)
    }
    for(const sign of [-1,1]){
      p.angle=p.omega=0
      const steps=ticks(()=>Math.abs(p.angle)<Math.PI,()=>integrate(p,dt,0,sign,0,false,false))
      assert.ok(Math.abs(steps*dt-spec.turn)<.01,spec.key)
      if(spec.key==='frigate')assert.equal(steps,380)
      assert.equal(ticks(()=>p.omega,()=>integrate(p,dt,0,0,0,false,false)),52)
    }
    p.angle=0
    ticks(()=>p.vx<1.5,()=>integrate(p,dt,0,0,-1,false,false))
    p.vx=1.5
    const steps=ticks(()=>p.vx> -1.5,()=>integrate(p,dt,0,0,1,false,false))
    assert.ok(steps>previous&&steps<400)
    previous=steps
    c.cargo=[mineral('full','scheelite',spec.capacity,'Y5')]
    assert.ok(validInventory(c))
    c.cargo.push(mineral('extra','scheelite',1,'Y5'))
    assert.equal(validInventory(c),false)
  }
})

test('scout has two independent size-S guns and cannot fire a turret before or after loading',()=>{
  const c=rig('scout')
  for(const kind of ['beam','rail','drill','laser']){
    const id=buy(c,kind)
    for(const slot of ['gun','gun2','aft'])assert.equal(transact(c,{action:'equip',id,slot}),false)
  }
  c.docked=false
  const g=arena(c)
  g.step(.6,{fire:true,alt:true})
  assert.equal(g.shots.length,0)
  g.step(dt,{primary:true})
  assert.equal(g.shots.length,2)
  assert.notEqual(g.shots[0].x,g.shots[1].x)
  g.step(2.3,{primary:true})
  const [a,b]=g.player.primaries
  assert.ok(a.overheated&&!b.overheated)
  const after=arena(save(g))
  assert.deepEqual(after.player.primaries.map(t=>t.cooldown),[a.cooldown,b.cooldown])
  after.step(.1,{fire:true,alt:true})
  assert.equal(after.shots.length,0)
  for(const slot of ['gun','gun2']){
    apply(c,'remove',{slot})
    const demo=new Battle(()=>{},true,getLoadout(c))
    demo.step(dt,{primary:true,fire:true,alt:true})
    assert.equal(demo.shots.length,slot==='gun'?1:0)
  }
})

test('corvette drills at the rim of Y5 then restores both gun IDs and the three turrets',t=>{
  const c=rig('corvette')
  const original={...c.installed}
  assert.equal(transact(c,{action:'equip',slot:'gun2',id:buy(c,'rail')}),false)
  apply(c,'equip',{slot:'gun2',id:buy(c,'beam')})
  apply(c,'equip',{slot:'port',id:buy(c,'drill')})
  c.cargo.push(mineral('test-ore','scheelite',32,'Y5'))
  const g=launch(c)
  fly(g,BY_ID.Y5.approach)
  face(g,Math.atan2(-BY_ID.Y5.ux,-BY_ID.Y5.uz))
  for(let i=0;i<620;i++){
    const input={rockId:'Y5-1',alt:i<8,fire:i>=8}
    g.step(dt,input);g.mining.step(dt,input)
  }
  assert.equal(c.veins['Y5-1'].sections,2)
  assert.equal(g.player.primaries.length,2)
  g.step(2,{throttle:-1})
  assert.ok(distance(g.player,BY_ID.Y5.approach)>4)
  g.step(1,{brake:true})
  c.cargo.push(trophy('gun','laser',1,1,'Y5'))
  assert.equal(cargoUsed(c),36)
  const copy=dock(g)
  t.diagnostic('B2 → Y5 → B2 '+g.time.toFixed(2)+' s')
  apply(copy,'restore')
  assert.deepEqual(copy.installed,{...original,gun2:c.installed.gun2})
})

test('capital batteries have isolated aft control, no delayed shot and no drill hardpoint',()=>{
  for(const key of ['cruiser','dreadnought']){
    const c=rig(key)
    const drill=buy(c,'drill')
    assert.equal(transact(c,{action:'equip',id:drill,slot:'port'}),false)
    const events=[],g=new Battle((name,shot)=>{if(name==='muzzle')events.push(shot)},true,getLoadout(c))
    const p=g.player
    Object.assign(p,{x:0,z:0,angle:0})
    g.step(dt,{fire:true,ax:49,az:0})
    // 48 · the two open mounts fire immediately. Number 3 is masked by
    // its neighbour on this step and must not queue a shot for later.
    assert.deepEqual(events.map(b=>[b.mount,b.tracking]),[[0,true],[2,true]])
    assert.equal(p.turrets[3].blockReason,'turret')
    events.length=0
    for(let i=0;i<160;i++)g.step(dt,{ax:49,az:0})
    assert.ok(!p.turrets[3].blocked&&!p.turrets[3].tracking)
    assert.equal(events.length,0)
    for(let i=0;i<180;i++)g.step(dt,{alt:true,ax:0,az:-52})
    assert.ok(events.length&&events.every(shot=>shot.mount===2))
    events.length=0
    p.turrets[0].hp=0
    for(let i=0;i<240;i++)g.step(dt,{fire:true,ax:49,az:0})
    assert.ok(events.some(shot=>shot.mount===3)&&events.every(shot=>shot.mount!==0))
  }
})

test('all classes leave B2, clear G1 in both directions, reload, return and dock by the coupler',()=>{
  for(const {key} of Object.values(FLEET)){
    const c=rig(key),g=arena(c),p=g.player
    Object.assign(p,berth(c),{angle:Math.PI/2})
    assert.ok(distance(coupler(p),DOCK)<1e-7)
    assert.ok(approach(g).allowed)
    c.docked=false
    manoeuvre(g,'out')
    assert.ok(!approach(g)&&p.angle===-Math.PI/2)
    for(const side of [1,-1]){
      Object.assign(p,{x:GATE.x,z:GATE.z-side*40,angle:side===1?0:Math.PI,vx:0,vz:0,omega:0})
      g.step(6.6,{throttle:1})
      const loaded=arena(save(g))
      assert.equal(loaded.player.ship,key)
      assert.equal(loaded.player.scale,p.scale)
      assert.deepEqual(coupler(p),coupler(loaded.player))
      loaded.step(6.4,{throttle:1})
      assert.ok((loaded.player.z-GATE.z)*side>36,key)
    }
    Object.assign(p,berth(c),{angle:Math.PI/2,vx:1,vz:0})
    p.x-=9
    assert.ok(approach(g).allowed)
    manoeuvre(g,'in')
    c.docked=true
    assert.equal(save(g).ship,key)
  }
})

test('dreadnought stern cannot cross G1 sideways or leave the map, recovery preserves its full loadout',()=>{
  const c=rig('dreadnought')
  c.docked=false
  c.cargo.push(mineral('batch','scheelite',96,'Y5'))
  const g=arena(c),p=g.player
  Object.assign(p,{x:GATE.x,z:GATE.z-20,vx:0,vz:3,angle:Math.PI/2})
  for(let i=0;i<720;i++){
    g.step(dt,{strafe:1})
    for(const rock of g.terrain.solid.slice(-2))assert.ok(surface(p,rock).distance>=rock.r-1e-5)
  }
  assert.ok(p.z<GATE.z-8)
  Object.assign(p,{x:BOUNDS.x-1,z:0,angle:Math.PI/2})
  integrate(p,dt,1,0,0,false,false)
  assert.ok(coupler(p).x<=BOUNDS.x)
  for(const side of [-1,1]){
    Object.assign(p,{x:BY_ID.B2.x-46,z:BY_ID.B2.z,angle:side*Math.PI/2})
    assert.equal(g.restrict({primary:true}).primary,false)
    assert.equal(g.safe.id,'B2')
  }
  const fit=getLoadout(c)
  g.damage(p,{x:p.x,z:p.z,damage:99999})
  assert.ok(p.hp>0)
  Object.assign(p,{x:100,z:0,vx:0,vz:0})
  g.damage(p,{x:p.x,z:p.z,damage:99999})
  g.step(dt)
  beginRecovery(c)
  const after=arena(save(g))
  manoeuvre(after,'rescue')
  completeRecovery(after.campaign)
  after.refit(fit)
  after.campaign.docked=true
  const resumed=save(after)
  assert.equal(shipSpec(resumed).key,'dreadnought')
  assert.equal(cargoUsed(resumed),96)
  assert.deepEqual(getLoadout(resumed),fit)
})

// A replay pilot uses only flight controls between course changes. Cut
// angular thrust just before the final heading to let the stabiliser finish.
function face(g,angle){
  const p=g.player
  for(let i=0;i<2200;i++){
    const delta=turn(p.angle,angle)
    if(Math.abs(delta)<.001&&!p.omega)return
    const coast=p.omega*Math.abs(p.omega)/(2*2.52*p.yawRate)
    const steer=Math.abs(delta-coast)<.0007?0:Math.sign(delta-coast)
    g.step(dt,{steer,brake:true})
  }
  assert.fail('Unable to align '+p.ship)
}
function fly(g,goal){
  const p=g.player
  face(g,heading(p,goal))
  let stopping=false
  const limit=(distance(p,goal)/(7.55*p.loadout.engine.speed)+10)/dt
  for(let i=0;i<limit;i++){
    const speed=Math.hypot(p.vx,p.vz)
    const d=distance(p,goal)
    if(stopping&&!speed){
      assert.ok(d<1,'Missed '+p.ship+' by '+d)
      return
    }
    if(d<speed**2/(2*8.3*p.acceleration)+.1)stopping=true
    g.step(dt,{throttle:1,brake:stopping})
    assert.ok(!g.end)
  }
  assert.fail('Unable to reach goal for '+p.ship+' '+p.x+' '+p.z)
}
function clearPatrol(g,id){
  for(const e of g.groupsById[id].members){
    g.damage(e,{x:e.x,z:e.z,damage:1e4})
    assert.ok(g.mining.reward('defeat',e))
  }
}
function launch(c){
  const g=arena(c)
  Object.assign(g.player,berth(c),{angle:Math.PI/2})
  c.docked=false
  manoeuvre(g,'out')
  return g
}
function dock(g){
  const p=g.player
  fly(g,berth(p))
  face(g,Math.PI/2)
  assert.ok(approach(g)?.allowed)
  manoeuvre(g,'in')
  g.campaign.docked=true
  return save(g)
}

test('scout makes a continuous B2 → P3 → B2 pass. A foreign pair of trophies fills its 8-unit hold',t=>{
  const c=rig('scout'),g=launch(c)
  clearPatrol(g,'P3')
  fly(g,BY_ID.P3.cache)
  g.step(dt,{interact:true})
  assert.ok(g.archive?.visited,g.prompt)
  g.archive.opened=true
  assert.ok(g.mining.reward('archive',g.archive))
  for(const kind of ['quad','beam','scheelite']){
    const item=kind==='scheelite'?mineral('excess',kind,1,'Y5'):trophy(kind,kind,1,1,'P3')
    const drop=g.mining.spawn(item,{x:g.player.x+3,z:g.player.z},0)
    for(let i=0;i<240;i++){
      g.step(dt)
      g.mining.step(dt,{capture:true,lootId:drop.id})
    }
    g.mining.step(dt)
    assert.equal(c.loot.includes(drop),kind==='scheelite')
  }
  assert.equal(cargoUsed(c),8)
  assert.ok(validInventory(c))
  const copy=dock(g)
  assert.equal(cargoUsed(copy),8)
  const resumed=arena(copy)
  apply(copy,'board',{kind:'frigate'})
  resumed.refit(getLoadout(copy))
  assert.equal(save(resumed).ship,'frigate')
  assert.ok(resumed.groupsById.P3.respawnAt>resumed.time)
  const site=resumed.ruins.find(r=>r.id==='P3')
  assert.ok(site.opened)
  assert.equal(resumed.mining.reward('archive',site),null)
  t.diagnostic('B2 → P3 → B2 '+g.time.toFixed(2)+' s')
})

test('starter flies S1 → B2 then leaves for R6 and returns to B2 to install a drill for Y5',t=>{
  const c={...createCampaign(),seed:432,docked:false},g=arena(c)
  assert.equal(c.credits,300)
  assert.equal(dock(g).items.length,7)
  t.diagnostic('S1 → B2 '+g.time.toFixed(2)+' s')
  c.docked=false
  manoeuvre(g,'out')
  fly(g,{x:BY_ID.R6.x,z:BY_ID.R6.z-22})
  assert.ok(g.groupsById.R6.detected)
  assert.equal(dock(g).items.length,7)
  t.diagnostic('B2 → R6 → B2 total '+g.time.toFixed(2)+' s')
  const drill=buy(c,'drill')
  apply(c,'equip',{slot:'port',id:drill})
  g.refit(getLoadout(c))
  c.docked=false
  manoeuvre(g,'out')
  fly(g,BY_ID.Y5.approach)
  const copy=dock(g)
  assert.equal(getLoadout(copy).drill.id,drill)
  apply(copy,'restore')
  assert.equal(getLoadout(copy).turrets.length,3)
  t.diagnostic('B2 → Y5 → B2 total '+g.time.toFixed(2)+' s')
})

test('dreadnought reaches the R8 perimeter from its outer pier through G1 and returns intact',t=>{
  const c=rig('dreadnought'),g=launch(c)
  const north={x:GATE.x,z:GATE.z-65},south={x:GATE.x,z:GATE.z+65}
  fly(g,north)
  clearPatrol(g,'R8')
  fly(g,south)
  fly(g,BY_ID.R8)
  assert.ok(distance(g.player,BY_ID.R8)<8)
  fly(g,south)
  fly(g,north)
  assert.equal(dock(g).ship,'dreadnought')
  t.diagnostic('B2 → G1 → R8 → G1 → B2 '+g.time.toFixed(2)+' s')
})

test('cruiser traverses R8 with each side exposed, dreadnought engages a full R10 patrol',t=>{
  for(const [key,id,seed,separation] of [['cruiser','R8',432,28],['dreadnought','R10',1,35]]){
    for(const sign of [1,-1]){
      const c={...rig(key),seed,docked:false},g=arena(c),p=g.player
      const group=g.groupsById[id],fired=new Set()
      assert.equal(group.members.length,id==='R8'?15:12)
      Object.assign(p,{x:group.x-separation,z:group.z-sign*15,angle:sign===1?0:Math.PI,vz:sign*6})
      g.emit=(name,shot)=>{
        if(name==='muzzle'&&shot.friend&&shot.mount!==undefined)fired.add(shot.mount)
      }
      for(let i=0;i<600;i++){
        const enemy=group.members.reduce((a,b)=>distance(a,p)<distance(b,p)?a:b)
        g.step(dt,{throttle:1,fire:true,target:enemy,local:{x:0,z:0}})
      }
      assert.ok(!g.end)
      assert.ok(group.detected)
      assert.ok((p.z-group.z)*sign>4)
      const guns=p.turrets.filter(o=>o.x*sign<0)
      t.diagnostic(key+' '+sign+' fired '+[...fired].join(','))
      assert.ok(guns.every(o=>fired.has(o.index)))
    }
  }
})

test('36 · six flight models request, abort, dock and clear the stern at all eight piers',()=>{
  const named=importSnapshot(oldFleet.exports.named).data
  const list=[rig('frigate'),rig('corvette'),importSnapshot(oldFleet.exports.owner).data,
    importSnapshot(oldFleet.exports.B2).data,structuredClone(named)]
  apply(named,'board',{kind:'cruiser-line-ray'})
  list.push(named)
  const view={...DEFAULT_VIEW}
  for(const port of ['B1','B2','B3','B4','SB1','SB2','KB1','KB2']){
    const {system}=importSnapshot(oldFleet.exports[port]).data
    const axis=portAxis(port),angle=Math.atan2(axis.x,axis.z)
    for(const c of list){
      const p=pilotHull(getLoadout(c),0,0,angle),g={player:p,campaign:{port,system}}
      const dock=berth(p,port),label=p.ship+' at '+port
      const request=(metres,speed)=>{
        Object.assign(p,{x:dock.x-axis.x*metres/20,z:dock.z-axis.z*metres/20,
          angle,vx:axis.x*speed/20,vz:axis.z*speed/20})
        return approach(g)
      }
      assert.match(request(201,40).text,/200 м/,label)
      assert.match(request(200,41).text,/40 м\/с/,label)
      assert.ok(request(200,40).allowed,label)
      const abort=new Manoeuvre(g,'in',view)
      abort.step(g,.1,view)
      g.lane=null
      assert.ok(request(200,40).allowed,label)
      const enter=new Manoeuvre(g,'in',view)
      assert.equal(enter.port,port)
      assert.ok(enter.step(g,enter.duration,view))
      assert.ok(distance(coupler(p),portBeacon(port))<1e-6,label)
      assert.equal(Math.hypot(p.vx,p.vz),0)
      const depart=new Manoeuvre(g,'out',view)
      assert.ok(depart.step(g,depart.duration,view))
      assert.ok(!approach(g),label)
      assert.ok(distance(p,portBeacon(port))>=10.79+couplerDistance(p),label)
    }
  }
})

test('36 · reload each former cruiser pier, leave, return and import twice without changing inventory',()=>{
  for(const port of ['B1','B2','B3','B4','SB1','SB2','KB1','KB2']){
    const row=importSnapshot(oldFleet.exports[port]),c=row.data,g=arena(c),p=g.player
    const original=structuredClone(c)
    assert.ok(distance(coupler(p),portBeacon(port))<1e-6)
    const view={...DEFAULT_VIEW}
    c.docked=false
    const depart=new Manoeuvre(g,'out',view)
    depart.step(g,depart.duration,view)
    assert.ok(!approach(g))
    // Align on a free final approach without moving any station.
    const axis=portAxis(port),q=berth(c)
    Object.assign(p,{x:q.x-axis.x*4,z:q.z-axis.z*4,angle:Math.atan2(axis.x,axis.z)})
    assert.ok(approach(g).allowed,port)
    const enter=new Manoeuvre(g,'in',view)
    enter.step(g,enter.duration,view)
    c.docked=true
    row.data=save(g)
    const last=importSnapshot(exportSnapshot(importSnapshot(exportSnapshot(row))))
    for(const key of ['ship','installed','parked','items','cargo','credits','crew','paint','port','system','camera']){
      assert.deepEqual(last.data[key],original[key],port+' '+key)
    }
  }
})

test('36 · old named ships retain fittings on both sides of a B2 transfer',()=>{
  for(const key of ['owner','named','flight']){
    const c=importSnapshot(oldFleet.exports[key]).data
    const g=arena(c)
    if(key==='flight'){
      assert.equal(g.player.hp,c.world.player.hp)
      assert.equal(g.player.engines[0].hp,g.player.engines[0].max-10)
      assert.equal(g.player.x,BY_ID.Y4.x-6.25)
      assert.equal(g.player.z,BY_ID.Y4.z+9)
      Object.assign(g.player,berth(c),{angle:Math.PI/2,vx:0,vz:0})
      g.player.x-=4
      assert.ok(approach(g).allowed)
      const view={...DEFAULT_VIEW},entry=new Manoeuvre(g,'in',view)
      entry.step(g,entry.duration,view)
      c.docked=true
    }
    const first=c.ship,second=Object.keys(c.parked).find(k=>k!=='frigate')
    const items=structuredClone(c.items),a=structuredClone(c.installed),b=structuredClone(c.parked[second].installed)
    for(const target of [second,first]){
      apply(c,'board',{kind:target})
      g.refit(getLoadout(c))
      assert.deepEqual(c.installed,target===first?a:b)
      assert.deepEqual(c.items,items)
      assert.equal(g.player.ship,target)
      assert.ok(distance(coupler(g.player),portBeacon('B2'))<1e-7)
      assert.equal(save(g).ship,target)
    }
  }
})

test('36 · painted cruiser contacts its new edge, retrieves from both ends and survives a tow',()=>{
  const c=importSnapshot(oldFleet.exports.B2).data,g=arena(c),p=g.player
  assert.ok(Math.abs(p.scale-.7575)<1e-8&&Math.abs(couplerDistance(p)-5.234325)<1e-8)
  assert.equal(p.extent,5.4)
  Object.assign(p,{x:0,z:0,angle:0,vx:4,vz:0,omega:0})
  const edge=zones(p)[2],r=.48
  assert.equal(resolve(p,{kind:'rock',x:4,z:edge.z,r}),undefined)
  assert.equal(p.vx,4)
  assert.ok(resolve(p,{kind:'rock',x:edge.r+r-.01,z:edge.z,r}))
  assert.ok(p.vx<4&&Number.isFinite(p.omega)&&p.omega!==0)
  for(const z of [-8,8]){
    const lock=tractorLock(p,{x:p.x,z})
    assert.ok(tractorPath(p,lock,.56).y<-.9)
    assert.ok(tractorPath(p,lock,1).distanceTo(receiver(p,lock))<1e-8)
  }
  const view={...DEFAULT_VIEW},tow=new Manoeuvre(g,'rescue',view)
  tow.step(g,tow.duration*.5,view)
  assert.equal(g.towHeight,42)
  tow.step(g,tow.duration*.5,view)
  assert.ok(distance(coupler(p),portBeacon('B2'))<1e-6)
  assert.equal(p.extent,5.4)
})
