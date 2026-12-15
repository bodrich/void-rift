import test from 'node:test'
import assert from 'node:assert/strict'
import {Battle,integrate,turn} from '../src/battle.js'
import {fullFit,testPrimary} from './loadout.js'
import {PRIMARY} from '../src/arsenal.js'
import {install,resolveLoadout,tune} from '../src/equipment.js'
import {intercept,fromLocal,surface} from '../src/flight.js'
import {targetVisibility} from '../src/flight-camera.js'
import {chapterShip,CHAPTERS} from '../src/chapters.js'
import {batteries} from '../src/patrol-combat.js'
import {partAt} from '../src/systems.js'

const dt=1/120
function run(game,seconds,input={}){
  for(let i=0;i<Math.round(seconds/dt);i++)game.step(dt,{ax:0,az:-30,...input})
}
function range(gun='gatling',positions=[],fit=fullFit()){
  const events=[]
  const game=new Battle((type,data)=>events.push({type,data}),true,resolveLoadout(fit))
  const p=game.player
  testPrimary(p,gun)
  Object.assign(p,{x:0,z:0,angle:Math.PI})
  for(const t of p.turrets)t.angle=p.angle+t.yaw
  if(positions.length)game.nextWave()
  game.enemies.length=positions.length
  // Disable AI during controlled firing trials. Each target has a large
  // health reserve so the entire volley can be observed.
  for(const [i,[x,z]] of positions.entries()){
    Object.assign(game.enemies[i],{x,z,vx:0,vz:0,angle:0,disabled:100,shield:0,hp:1000})
  }
  const eventsOf=type=>events.filter(e=>e.type===type).map(e=>e.data)
  return {game,p,gun:p.primary,targets:game.enemies,eventsOf}
}

test('legacy simulation triggers respect the weight class of each attack',()=>{
  for(const kind of Object.keys(PRIMARY)){
    const {game,gun:item,eventsOf}=range(kind,[[0,-10]])
    run(game,.6,{heavy:!item.heavy,light:item.heavy})
    assert.equal(eventsOf('muzzle').length,0,item.kind)
    run(game,item.kind==='swarm'?2.1:.55,{heavy:item.heavy,light:!item.heavy})
    assert.equal(eventsOf('muzzle')[0]?.kind,item.kind)
  }
})

test('short bursts leave Gatling barrels usable, sustained fire trips the thermal limit',()=>{
  const {game,gun,eventsOf}=range()
  run(game,.6,{light:true})
  assert.ok(gun.heat>0&&!gun.overheated&&eventsOf('muzzle').length>8)
  run(game,2,{light:true})
  assert.ok(gun.overheated)
  const count=eventsOf('muzzle').length
  run(game,.3,{light:true})
  assert.equal(eventsOf('muzzle').length,count)
  run(game,2)
  assert.equal(gun.heat,0)
  assert.ok(!gun.overheated)
})

test('flak fans out, expiring well before a distant target',()=>{
  const {game,eventsOf}=range('flak',[[0,-18]])
  run(game,dt,{light:true})
  const fan=game.shots.map(s=>s.vx)
  assert.ok(fan.length>=9&&Math.min(...fan)<-6&&Math.max(...fan)>6)
  run(game,.45)
  assert.equal(game.shots.length,0)
  assert.equal(eventsOf('impact').length,0)
})

test('rail charge resolves along the final nose heading and rocks stop penetration',()=>{
  const {game,targets:[a,b]}=range('rail',[[0,-9],[0,-15]])
  run(game,dt,{heavy:true})
  run(game,.4)
  assert.equal(a.hp,1000)
  run(game,.05)
  assert.ok(a.hp<850&&a.hp===b.hp)
  assert.equal(game.beams.length,1)
  const blocked=range('rail',[[-5,-12],[-5,-23]])
  blocked.p.x=-5
  run(blocked.game,.6,{heavy:true})
  assert.ok(blocked.targets[0].hp<850)
  assert.equal(blocked.targets[1].hp,1000)
})

test('a grenade damages a cluster, plasma trades muzzle velocity for a stronger hit',()=>{
  for(const kind of ['grenade','plasma']){
    const {game,eventsOf,targets:[a,b]}=range(kind,[[0,-10],[3,-10]])
    run(game,dt,{heavy:true})
    assert.ok(Math.abs(game.shots[0].vz)<20)
    run(game,.8)
    assert.ok(a.hp<(kind==='plasma'?850:930)&&b.hp<1000)
    assert.equal(eventsOf('impact').filter(hit=>hit.direct).length,1)
  }
})

test('sweeping the cursor across the bow cannot steer fixed guns or already launched shots',()=>{
  for(const kind of ['gatling','pulse','grenade','plasma','emp','salvo','rail','beam','cutter']){
    const {game,p,eventsOf}=range(kind)
    Object.assign(p,{angle:2.4,vx:4,vz:1})
    const check=angle=>assert.ok(Math.abs(turn(p.angle,angle))<1e-9,kind)
    for(let i=0;i<60;i++){
      game.step(dt,{primary:true,ax:i%2?20:-20,az:-15})
      for(const s of game.shots)check(Math.atan2(s.vx,s.vz))
      for(const b of game.beams)check(Math.atan2(b.endX-b.x,b.endZ-b.z))
    }
    assert.ok(eventsOf('muzzle').length,kind)
  }
})

test('a fixed gun hits the plate in its path even when the cursor is on a nearby module',()=>{
  const {game,targets:[e]}=range('pulse',[[0,-14]])
  const jet=e.rcs[0]
  run(game,.22,{primary:true,target:e,local:{...jet,part:jet}})
  assert.ok(e.hp<1000)
  assert.equal(jet.hp,jet.max)
})

test('a stabilizer shrinks impact scatter without changing the firing line',t=>{
  t.mock.method(Math,'random',()=>.25)
  function hit(factor){
    const {game,gun,eventsOf}=range('gatling',[[0,-10]])
    gun.spreadFactor=factor
    run(game,dt,{primary:true,ax:17})
    const [s]=game.shots
    assert.ok(Math.abs(s.vx)<1e-9)
    run(game,.3)
    return Math.abs(eventsOf('impact')[0].mark.x)
  }
  const standard=hit(1)
  assert.ok(standard>0)
  assert.ok(Math.abs(hit(.8)-.8*standard)<1e-7)
})

test('pulse laser preferentially drains shields',()=>{
  const {game,targets:[e]}=range('pulse',[[10,0]])
  run(game,dt,{light:true,ax:10,az:0})
  const [s]=game.shots
  assert.ok(Math.hypot(s.vx,s.vz)>60)
  e.shield=100
  game.damage(e,s)
  assert.ok(100-e.shield>s.damage)
  assert.equal(e.hp,1000)
})

test('beam intensity follows the same target and exhausts a finite capacitor',()=>{
  const {game,gun,targets:[e]}=range('beam',[[0,-15]])
  run(game,.5,{light:true})
  const initial=1000-e.hp,before=e.hp
  run(game,.5,{light:true})
  assert.ok(before-e.hp>initial)
  e.x=6
  run(game,dt,{light:true})
  assert.equal(gun.focus,0)
  run(game,2.4,{light:true})
  assert.ok(gun.energy<.2&&!game.beams.length)
  run(game,3)
  assert.equal(gun.energy,1)
})

test('cutter only reaches a point-blank target and stops on release',()=>{
  const {game,targets:[e]}=range('cutter',[[0,-14]])
  run(game,.4,{light:true})
  assert.equal(e.hp,1000)
  e.z=-7
  run(game,.4,{light:true})
  assert.ok(e.hp<950)
  run(game,dt)
  assert.equal(game.beams.length,0)
})

test('EMP burns the field, reduces momentum and blocks firing until recovery',()=>{
  const {game,targets:[e]}=range('emp',[[0,-12]])
  Object.assign(e,{shield:200,vz:2,disabled:0,gun:.4})
  run(game,.3,{heavy:true})
  assert.equal(e.shield,0)
  assert.ok(e.hp>=995&&e.vz<1&&e.disabled>2)
  run(game,2)
  assert.ok(!game.shots.some(s=>!s.friend))
  run(game,1.2)
  assert.equal(e.disabled,0)
  assert.ok(game.shots.some(s=>!s.friend))
})

test('unguided rockets form a forward salvo, homing rockets require a continuous lock',()=>{
  const salvo=range('salvo')
  run(salvo.game,dt,{heavy:true})
  run(salvo.game,.4)
  assert.equal(salvo.game.shots.length,6)
  assert.ok(salvo.game.shots.every(s=>!s.angle&&Math.abs(s.vx)<.01&&s.vz<-30))
  const {game,gun,targets:[e],eventsOf}=range('swarm',[[0,-14]])
  run(game,1.5,{heavy:true})
  assert.ok(gun.lock>.7&&gun.lock<1)
  e.x=9
  run(game,dt,{heavy:true})
  assert.equal(gun.lock,0)
  e.x=0
  run(game,1.9,{heavy:true})
  assert.equal(eventsOf('muzzle').length,0)
  run(game,.12,{heavy:true})
  assert.equal(game.shots.length,8)
  e.x=1
  run(game,.75)
  assert.ok(eventsOf('impact').length>=5)
})

function missileRange(positions,rocks=[]){
  const fit=fullFit()
  fit.installed.port=fit.installed.starboard=null
  const trial=range('gatling',positions,fit)
  trial.game.obstacles=()=>rocks
  return trial
}

test('missile tracking fades at all four screen edges and behind the camera',()=>{
  const view={w:1600,h:900,project:(x,z)=>({x,y:z})}
  const visible=(x,z)=>targetVisibility(view,{x,z})
  assert.equal(visible(800,450),1)
  assert.equal(visible(128,72),1)
  assert.ok(Math.abs(visible(96,450)-.5)<1e-8)
  for(const [x,y] of [[62,450],[1540,450],[800,35],[800,865],[1650,450]]){
    assert.equal(visible(x,y),0)
  }
  view.project=()=>({x:800,y:450,behind:true})
  assert.equal(visible(0,0),0)
})

test('blind launches still turn toward a ship abeam but only occasionally hit it',t=>{
  let roll=.5
  t.mock.method(Math,'random',()=>roll)
  const {game,targets:[e]}=missileRange([[32,0]])
  game.targetVisibility=()=>0
  run(game,dt,{fire:true})
  const [launch]=game.shots
  assert.equal(launch.guidance.target,e)
  let hits=0
  // Sample the whole distribution with identical launch geometry.
  for(let i=0;i<20;i++){
    roll=(i+.5)/20
    const shot={...launch,guidance:{...launch.guidance}}
    const hp=e.hp
    for(let j=0;j<120;j++)game.projectile(shot,dt)
    assert.ok(shot.vx>20&&shot.vz<0)
    while(shot.life>0)game.projectile(shot,dt)
    if(e.hp<hp)hits++
  }
  assert.ok(hits>0&&hits<=5,`${hits}/20 hits`)
})

test('a turret aimed straight at an offscreen ship keeps its shot on course',t=>{
  t.mock.method(Math,'random',()=>.99)
  const {game,targets:[e]}=missileRange([[0,24]])
  game.targetVisibility=()=>0
  run(game,dt,{fire:true,az:24})
  const [s]=game.shots,angle=s.angle
  run(game,1.5)
  assert.ok(Math.abs(turn(angle,s.angle))<1e-8)
  assert.ok(e.hp<1000)
})

test('missiles lose final correction when the target leaves view and recover it on return',t=>{
  t.mock.method(Math,'random',()=>.8)
  for(const returns of [false,true]){
    const {game,targets:[e]}=missileRange([[30,0]])
    game.targetVisibility=target=>{
      assert.equal(target,e)
      return game.time<.5||returns&&game.time>1.1?1:0
    }
    run(game,dt,{fire:true,target:e})
    run(game,2)
    assert.equal(e.hp<1000,returns)
  }
})

test('an aft missile leaves along the bore and makes a wide turn to follow the picked ship',()=>{
  const {game,p,targets:[e,near],eventsOf}=missileRange([[0,-14],[9,0]])
  run(game,.1,{fire:true,az:-14})
  const [s]=game.shots
  assert.equal(p.turrets[2].blockReason,'arc')
  assert.ok(s.vz>0&&Math.abs(s.vx)<1)
  assert.equal(s.guidance.target,e)
  assert.equal(s.local,undefined)
  // Move the target across the bow and point the reticle at the other ship.
  Object.assign(e,{angle:Math.PI/2,vx:3})
  run(game,1,{ax:9,az:0})
  assert.ok(Math.abs(s.x)>8&&s.vz<0)
  run(game,1.5,{ax:9,az:0})
  assert.ok(e.x>3&&e.hp<1000)
  assert.equal(near.hp,1000)
  assert.equal(eventsOf('impact')[0].target,e)
})

test('an empty reticle locks the nearest living ship only at launch',()=>{
  const {game,targets:[dead,far,near]}=missileRange([[5,0],[16,0],[0,-14]])
  dead.hp=0
  run(game,dt,{fire:true})
  const [s]=game.shots
  assert.equal(s.guidance.target,near)
  near.hp=0
  run(game,.8,{ax:16,az:0})
  assert.ok(s.vz>0&&Math.abs(s.vx)<1)
  assert.equal(far.hp,1000)
})

test('an asteroid off the sight line stops a missile mid-turn',()=>{
  const rock={kind:'rock',x:-7,z:10,r:1.5}
  const {game,targets:[e],eventsOf}=missileRange([[0,-14]],[rock])
  run(game,dt,{fire:true,az:-14})
  run(game,2.5)
  assert.equal(game.shots.length,0)
  const blasts=eventsOf('blast')
  assert.equal(blasts.length,1)
  assert.equal(blasts[0].surface,'rock')
  assert.equal(blasts[0].rock,rock)
  assert.equal(e.hp,1000)
})

test('only the guided turret on a raider fires at a pilot behind its stops',()=>{
  const game=new Battle(undefined,true)
  game.targetVisibility=()=>assert.fail('hostile guidance must ignore the pilot camera')
  game.obstacles=()=>[]
  game.blocked=()=>false
  const e=chapterShip(CHAPTERS[0].fleet.e,7),p=game.player
  Object.assign(p,{x:0,z:-14,angle:0})
  e.turrets[1].cooldown=0
  batteries(game,e,dt,surface(p,e))
  assert.deepEqual(game.shots.map(s=>s.kind),['missile'])
  assert.ok(game.shots[0].vz>0)
  run(game,2.5)
  assert.ok(p.hp<p.max)
})

test('turret trigger includes aft but never the fixed gun, RMB is inert',()=>{
  const fit=fullFit(['bullet-2'])
  install(fit,'port','bullet-2')
  tune(fit,'bullet-2','damageLevel',3)
  tune(fit,'bullet-2','rateLevel',3)
  const {game,p}=range('gatling',[],fit)
  p.vx=3
  run(game,dt,{alt:true,az:30})
  assert.equal(game.shots.length,0)
  run(game,dt,{fire:true,az:30})
  assert.equal(game.shots.some(s=>s.kind==='gatling'),false)
  const rocket=game.shots.find(s=>s.kind==='missile')
  assert.ok(rocket.kind==='missile'&&rocket.vx>2.8&&rocket.vx<3.2)
  const speed=Math.hypot(rocket.vx,rocket.vz)
  run(game,.5,{fire:true})
  assert.ok(Math.hypot(rocket.vx,rocket.vz)>speed+6)
  const bullets=game.shots.filter(s=>s.kind==='bullet')
  assert.ok(bullets.length>=4&&bullets[0].damage>4)
  assert.equal(game.shots.find(s=>s.kind==='pulse').color,p.loadout.turrets[1].color)
})

test('shield blocks subsystem targeting, an exposed mount is disabled exactly once',()=>{
  const {game,targets:[e],eventsOf}=range('gatling',[[0,-12]])
  const [part]=e.turrets
  const input={target:e,local:part,fire:true}
  e.shield=27
  run(game,.36,input)
  assert.equal(part.hp,part.max)
  assert.ok(eventsOf('impact').every(hit=>hit.shot.scatter))
  run(game,1.1,input)
  assert.equal(part.hp,0)
  assert.equal(eventsOf('module').filter(hit=>hit.part===part).length,1)
  assert.ok(e.burns.some(mark=>Math.hypot(part.x-mark.x,part.z-mark.z)<=.16))
  e.disabled=0;e.gun=0
  run(game,.7)
  assert.ok(!game.shots.some(s=>!s.friend))
})

test('outboard thrusters can be struck even by a tangent that misses the hull',()=>{
  const game=new Battle()
  game.nextWave()
  for(const body of [game.player,...game.enemies]){
    for(const part of body.parts){
      assert.equal(partAt(body,part),part)
      const point=fromLocal(body,part)
      const start={x:point.x-6,z:point.z}
      const d=intercept(start,1,0,body)
      assert.ok(d<6)
      assert.equal(intercept(start,1,0,body,0,6),d)
    }
  }
  const e=game.enemies.find(ship=>ship.kind==='heavy')
  Object.assign(e,{angle:Math.PI,x:0,z:0,shield:0})
  const [jet]=e.rcs,point=fromLocal(e,jet)
  const shot={x:point.x,z:point.z-1,vx:0,vz:12,age:0,life:1,r:.05,
    target:e,local:jet,damage:jet.max,friend:true,kind:'bullet'}
  game.projectile(shot,.1)
  assert.equal(jet.hp,0)
})

test('disabled drives and steering jets impair motion, delayed repair restores them',()=>{
  const {game,p}=range()
  const intact=range().p
  const hit=part=>game.damage(p,{...fromLocal(p,part),damage:part.max,target:p,local:part})
  p.shield=0
  hit(p.engines[0]);hit(p.rcs[1])
  for(const body of [p,intact])integrate(body,.15,1,1,0,false,false)
  assert.ok(p.omega<intact.omega&&Math.abs(p.vz)<Math.abs(intact.vz))
  const hp=p.hp
  run(game,7)
  assert.equal(p.hp,hp)
  assert.equal(p.engines[0].hp,0)
  run(game,2)
  assert.ok(p.hp>hp&&p.engines[0].hp>0&&p.rcs[1].hp>0)
})

test('Nanoswarm starts earlier on the hull and parts, counting from the latest hit',()=>{
  const fit=fullFit()
  assert.ok(tune(fit,'nano','delayLevel',100))
  const {game,p}=range('gatling',[],fit)
  const part=p.engines[0]
  p.shield=0
  const hit=()=>game.damage(p,{...fromLocal(p,part),damage:5,target:p,local:part})
  hit()
  run(game,2)
  hit()
  const hp=p.hp,engine=part.hp
  run(game,2.3)
  assert.equal(p.hp,hp)
  assert.equal(part.hp,engine)
  run(game,.1)
  assert.ok(p.hp>hp&&part.hp>engine)
  assert.equal(p.shield,0)
})

test('Contour and Aegis upgrades affect flight and recharge only after the same delay',()=>{
  const fit=fullFit(),base=range()
  assert.ok(tune(fit,'quad','moduleLevel',3))
  assert.ok(tune(fit,'aegis','moduleLevel',3))
  assert.ok(tune(fit,'aegis','regenLevel',2))
  const upgraded=range('gatling',[],fit)
  assert.equal(upgraded.p.shield,186)
  assert.equal(base.p.shield,150)
  for(const {game,p} of [upgraded,base]){
    assert.equal(p.engines.length,4)
    game.damage(p,{x:0,z:0,damage:p.shield})
    run(game,.2,{throttle:1,steer:1})
  }
  assert.ok(upgraded.p.omega>base.p.omega&&Math.abs(upgraded.p.vz)>Math.abs(base.p.vz))
  for(const {game,p} of [upgraded,base]){
    run(game,5.7)
    assert.equal(p.shield,0)
    run(game,.2)
    assert.ok(p.shield>0)
    const afterDelay=p.shield
    run(game,1)
    assert.ok(Math.abs(p.shield-afterDelay-(p===base.p?9:9.9))<1e-6)
    run(game,22)
    assert.equal(p.shield,p.shieldMax)
  }
})

test('a destroyed port jet penalizes starboard acceleration and leaves port acceleration intact',()=>{
  const inert=range().p
  const damaged=range().p
  const opposite=range().p
  damaged.rcs[0].hp=opposite.rcs[0].hp=0
  integrate(inert,.1,0,0,1,false,false)
  integrate(damaged,.1,0,0,1,false,false)
  integrate(opposite,.1,0,0,-1,false,false)
  assert.ok(Math.abs(damaged.vx-inert.vx*.5)<1e-6)
  assert.ok(Math.abs(opposite.vx+inert.vx)<1e-6)
})

test('a raycast on a thruster feed overrides overlapping planar subsystem volumes',()=>{
  const {game,targets:[e]}=range('gatling',[[0,-11]])
  const part=e.rcs[1],engine=e.engines[1]
  const local={x:part.x+.53,y:part.y,z:part.z+.23,part}
  assert.equal(partAt(e,local),part)
  run(game,.59,{target:e,local,fire:true})
  assert.equal(part.hp,0)
  assert.equal(engine.hp,engine.max)
})

test('44/47 · rail contacts are ordered before a final stone, and a safe envelope is silent',()=>{
  for(const safe of [true,false]){
    const {game,eventsOf}=range('rail',[[0,-14],[0,-9]])
    const rock={id:'bar',kind:'rock',x:0,z:-20,r:1,safe}
    game.obstacles=()=>[rock]
    run(game,.46,{primary:true})
    const [b]=game.beams
    assert.equal(b.surface,safe?'barrier':'rock')
    assert.deepEqual(eventsOf('impact').map(e=>e.target.z),[-9,-14])
    assert.equal(eventsOf('spark').length,Number(!safe))
    if(!safe){
      const [last]=eventsOf('spark')
      assert.equal(last.rockId,rock.id)
      assert.ok(last.eventId>eventsOf('impact').at(-1).eventId)
    }
    assert.equal(game.traces.misses.length,0)
  }
})

test('44/47 · held beam heats a stone at one moving point, preserving the last segment for 80 ms',()=>{
  const {game,p,eventsOf}=range('beam')
  const rock={kind:'rock',id:'test',x:0,z:-13,r:1}
  game.obstacles=()=>[rock]
  run(game,.26,{primary:true})
  const [first]=game.beams
  p.angle+=.024
  run(game,.22,{primary:true})
  assert.notEqual(first.endX,game.beams[0].endX)
  assert.equal(eventsOf('spark').length,1)
  assert.equal(game.traces.beams.size,1)
  assert.equal(game.beams[0].surface,'rock')
  const x=game.beams[0].endX
  run(game,dt)
  const [ghost]=game.traces.beams.values()
  assert.equal(game.beams.length,0)
  assert.equal(ghost.endX,x)
  assert.equal(ghost.released,game.time)
  run(game,9*dt)
  assert.equal(game.traces.beams.size,1)
  run(game,dt)
  assert.equal(game.traces.beams.size,0)
})

test('45 · a flak fan has one muzzle flash and eleven separate projectiles',()=>{
  const {game,eventsOf}=range('flak')
  run(game,dt,{primary:true})
  assert.equal(game.shots.length,11)
  assert.equal(eventsOf('muzzle').length,1)
})
