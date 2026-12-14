import test from 'node:test'
import assert from 'node:assert/strict'
import {Battle} from '../src/battle.js'
import {SectorBattle} from '../src/simulation.js'
import {BY_ID,START} from '../src/sector.js'
import {turrets,hostileFire} from '../src/arsenal.js'
import {fromLocal} from '../src/flight.js'
import {defaultLoadout} from '../src/equipment.js'
import {muzzle,ready} from '../src/traverse.js'

const rad=Math.PI/180,dt=1/120
const point=(p,a,r=14)=>({x:p.x+Math.sin(p.angle+a*rad)*r,z:p.z+Math.cos(p.angle+a*rad)*r})
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' vs '+b)
function slew(g,a,steps=180){
  for(let i=0;i<steps;i++)turrets(g,dt,{},point(g.player,a))
}
function fire(g,a,input={fire:true}){
  g.shots=[]
  turrets(g,dt,input,point(g.player,a))
  return g.shots.map(s=>s.mount)
}

test('spawn poses and independent fire sectors include both broadsides',()=>{
  for(const [bearing,firing] of [[0,[0,1]],[90,[0,2]],[-90,[1,2]],[180,[2]]]){
    const g=new Battle(undefined,true),p=g.player
    assert.deepEqual(p.turrets.map(t=>t.yaw),[0,0,Math.PI])
    slew(g,bearing)
    assert.deepEqual(fire(g,bearing),firing)
  }
})

test('moving turrets launch along each bore and sweeping to the other side leaves shots on course',()=>{
  const fit=defaultLoadout()
  fit.turrets[1].kind='bullet'
  const g=new Battle(undefined,true,fit),p=g.player
  Object.assign(p,{vx:4,vz:1,bank:.18,pitch:.04})
  slew(g,15)
  const bores=p.turrets.map(t=>muzzle(p,t))
  assert.deepEqual(fire(g,15),[0,1])
  slew(g,-45)
  for(const shot of g.shots){
    const bore=bores[shot.mount]
    assert.ok(Math.abs(muzzle(p,p.turrets[shot.mount]).angle-bore.angle)>.5)
    g.projectile(shot,.1)
    close(shot.x,bore.x+Math.sin(bore.angle)*shot.travel)
    close(shot.z,bore.z+Math.cos(bore.angle)*shot.travel)
  }
})

test('the aft mount parks steadily near the bow and traverses via the stern to switch sides',()=>{
  const g=new Battle(undefined,true),p=g.player,aft=p.turrets[2]
  slew(g,30)
  close(aft.yaw,aft.minYaw)
  for(let i=0;i<100;i++){
    slew(g,i%2?4:-4,1)
    close(aft.yaw,aft.minYaw)
  }
  let throughStern=false
  for(let i=0;i<230;i++){
    const old=aft.yaw
    p.angle+=.026
    slew(g,-25,1)
    assert.ok(aft.yaw>=old&&aft.yaw-old<=2.88*dt+1e-8)
    close(aft.angle,p.angle+aft.yaw)
    if(Math.abs(aft.yaw-Math.PI)<.025)throughStern=true
  }
  assert.ok(throughStern)
  close(aft.yaw,aft.maxYaw)
  assert.equal(aft.blockReason,'arc')
})

test('all turret types keep a continuous safe elevation while traversing at mixed frame rates',()=>{
  const fit=defaultLoadout()
  fit.turrets[1].kind='bullet'
  fit.shield.level=3
  for(const t of fit.turrets)t.damageLevel=t.rateLevel=3
  const g=new Battle(undefined,true,fit),p=g.player
  const raised=new Set()
  for(let i=0;i<1100;i++){
    const step=[1/240,1/30,1/60,dt,.001][i%5]
    const before=p.turrets.map(t=>t.elevation)
    turrets(g,step,{},point(p,Math.floor(i/110)%2?-63:63))
    for(const t of p.turrets){
      assert.ok(t.yaw>=t.minYaw&&t.yaw<=t.maxYaw)
      assert.ok(t.elevation>=t.liftAt(t.yaw))
      assert.ok(Math.abs(before[t.index]-t.elevation)<=2.45*step+1e-8)
      if(t.elevation>rad*3)raised.add(t.index)
    }
  }
  assert.equal(raised.size,3)
})

test('crossed sights over the generator stop both forward barrels short of contact',()=>{
  const g=new Battle(undefined,true),p=g.player
  for(let i=0;i<160;i++){
    turrets(g,dt,{fire:true},fromLocal(p,{x:0,z:-2.22}))
    const [left,right]=p.turrets
    assert.ok(left.yaw<=0&&right.yaw>=0)
    // Compare the innermost edges of the laser jackets, including elevation.
    const reach=t=>Math.sin(Math.abs(t.yaw))*Math.hypot(1.339,.145)+Math.cos(t.yaw)*.35
    assert.ok(reach(left)+reach(right)<right.x-left.x)
  }
  assert.equal(g.shots.length,0)
  slew(g,0)
  assert.deepEqual(fire(g,0),[0,1])
})

test('a neighbouring mount masks just one line until destroyed, then masks it again on repair',()=>{
  const g=new Battle(undefined,true),p=g.player,[port,starboard]=p.turrets
  slew(g,68)
  assert.equal(starboard.blockReason,'turret')
  assert.deepEqual(fire(g,68),[0])
  p.shield=0
  g.damage(p,{target:p,local:port,...fromLocal(p,port),damage:port.max})
  slew(g,68,4)
  assert.equal(port.hp,0)
  assert.equal(starboard.blocked,false)
  assert.equal(g.shots.length,1) // releasing the trigger cancels masked fire
  const aim=point(p,68)
  for(let i=0;i<1040;i++)g.step(dt,{ax:aim.x-p.x,az:aim.z-p.z})
  assert.ok(port.hp>0)
  assert.equal(starboard.blockReason,'turret')
  assert.equal(g.shots.length,0)
})

test('a blocked click is never queued for a later slew and held fire resumes when clear',()=>{
  const g=new Battle(undefined,true)
  slew(g,0)
  assert.deepEqual(fire(g,0,{alt:true}),[])
  slew(g,180)
  assert.equal(g.shots.length,0)
  assert.deepEqual(fire(g,180,{alt:true}),[2])
  slew(g,0,250)
  const steps=[]
  for(let i=1;i<=240;i++){
    const n=g.shots.length
    turrets(g,dt,{alt:true,fire:true},point(g.player,180))
    if(n!==g.shots.length)steps.push([i,g.shots.at(-1).tracking])
  }
  assert.deepEqual(steps,[[1,true],[175,false]])
  assert.equal(g.shots.length,3)
  assert.ok(g.shots.every(b=>b.mount===2))
})

test('the active port clears a low obstruction, but cannot elevate through a bridge',()=>{
  const g=new Battle(undefined,true),p=g.player,[port]=p.turrets
  slew(g,0)
  let bridge=true
  port.deck={height:(x,z)=>z< -4?1.58:0,bridge:()=>bridge}
  assert.deepEqual(fire(g,0),[1])
  assert.equal(port.blockReason,'hull')
  bridge=false
  slew(g,0,30)
  assert.ok(port.elevation>.04&&!port.blocked)
  const launch=muzzle(p,port)
  assert.ok(fire(g,0).includes(0))
  const shot=g.shots.find(s=>s.mount===0)
  close(shot.x,launch.x);close(shot.z,launch.z);close(shot.height,launch.height)
  assert.ok(shot.vy>0)
  g.projectile(shot,dt)
  close(shot.height,launch.height+shot.travel*launch.slope)
})

test('NPC mounts respect their own stops and keep hull-local angles while EMP disables tracking',()=>{
  const g=new Battle()
  g.nextWave()
  for(const e of g.enemies){
    e.gun=0
    hostileFire(g,e,dt,point(e,180))
    assert.ok(e.turrets.every(t=>t.blockReason==='arc'))
    e.disabled=1;e.omega=.7
    const before=e.turrets.map(t=>t.yaw)
    g.attack(e,dt)
    for(const t of e.turrets){
      close(t.yaw,before[t.index])
      close(t.angle,e.angle+t.yaw)
    }
  }
  assert.equal(g.shots.length,0)
})

test('48 · a 40° snap keeps the original cycle and snapshots each open bore before recoil',()=>{
  for(const a of [0,40,-40]){
    const steps=[[],[],[]]
    let step
    const g=new Battle((name,shot)=>{
      if(name!=='muzzle')return
      const p=g.player,t=p.turrets[shot.mount],port=muzzle(p,t)
      steps[t.index].push(step)
      assert.ok(!t.blocked)
      assert.equal(t.port,shot.port)
      assert.equal(t.tracking,shot.tracking)
      if(step===1)assert.equal(shot.tracking,a!==0)
      for(const key of ['x','z','height','angle','slope'])close(shot[key],port[key])
      close(Math.atan2(shot.vx,shot.vz),port.angle)
      close(shot.vy,Math.hypot(shot.vx,shot.vz)*port.slope)
    },true)
    const p=g.player
    Object.assign(p,{bank:.137,pitch:.031,vx:3.1,vz:-2})
    slew(g,0)
    for(step=1;step<=60;step++)turrets(g,dt,{fire:true},point(p,a))
    assert.deepEqual(steps,[[1,29,57],[1,29,57],[]])
    assert.equal(p.turrets[2].blockReason,'arc')
  }
})

test('48 · crossing sights permit the open sweep, never the masked step or the hard stop',()=>{
  const g=new Battle(undefined,true),p=g.player
  const counts=[0,0]
  let masked=0
  for(let i=0;i<155;i++){
    const n=g.shots.length
    turrets(g,dt,{fire:true},fromLocal(p,{x:0,z:-2.6}))
    for(const t of p.turrets.slice(0,2)){
      const fired=g.shots.slice(n).some(s=>s.mount===t.index)
      if(t.blocked){
        assert.equal(fired,false)
        masked++
      }
      if(fired)counts[t.index]++
    }
  }
  assert.ok(masked>180)
  assert.deepEqual(counts,[2,2])
  assert.ok(p.turrets.slice(0,2).every(t=>t.blockReason==='turret'))
})

test('48 · overheated mounts hold on a snap, legacy enemies still require alignment',()=>{
  const g=new Battle(undefined,true),p=g.player,t=p.turrets[0]
  Object.assign(p.loadout.turrets[0],{heatPerShot:.5,cooling:1})
  t.heat=1;t.overheated=true
  slew(g,0,6)
  assert.deepEqual(fire(g,40),[1])
  assert.ok(!ready(p,t)&&t.tracking&&!t.blocked)
  assert.equal(t.port,0)
  assert.equal(t.cooldown,0)
  t.heat=dt
  assert.deepEqual(fire(g,-40),[0])
  close(t.heat,.5)
  const old=new Battle()
  const [e]=old.enemies
  e.gun=0
  Object.assign(old.player,{x:e.x,z:e.z+7})
  hostileFire(old,e,dt,point(e,40))
  assert.ok(e.turrets[0].tracking)
  assert.equal(old.shots.length,0)
})

test('48 · the engine under the cursor cannot redirect a slewing shot that strikes the bow',()=>{
  const g=new Battle(),p=g.player,[v]=g.enemies
  Object.assign(p,{angle:Math.PI,x:0,z:0})
  Object.assign(v,{x:-.8,z:-8,vx:0,vz:0,angle:0,shield:0})
  g.enemies=[v]
  g.obstacles=()=>[]
  slew(g,0)
  const engine=v.engines[0]
  const local={...engine,part:engine}
  turrets(g,dt,{fire:true},{...fromLocal(v,local),target:v,local})
  const shot=g.shots.find(s=>s.tracking)
  assert.ok(shot&&!shot.local&&!shot.target)
  g.projectile(shot,.5)
  assert.ok(v.hp<v.max)
  assert.equal(engine.hp,engine.max)
  assert.ok(v.burns.at(-1).z<0)
})

test('48 · a banked arena scout keeps its burst spread in the world plane',()=>{
  const g=new Battle()
  const e=g.enemies.find(o=>o.kind==='scout')
  Object.assign(e,{x:0,z:0,angle:0,bank:.23,pitch:.04,vx:1.2,vz:-.9,gun:0,burst:3})
  Object.assign(g.player,point(e,0,10))
  let bore
  g.emit=(kind,shot)=>{if(kind==='muzzle')bore=muzzle(e,e.turrets[shot.mount])}
  for(let i=0;i<120&&!g.shots.length;i++)hostileFire(g,e,dt,g.player)
  assert.ok(bore)
  const [shot]=g.shots
  close(shot.vx,1.2+Math.sin(bore.angle+.05)*14)
  close(shot.vz,-.9+Math.cos(bore.angle+.05)*14)
  close(shot.vy,bore.slope*14)
})

test('48 · neither forward nor aft fire can be carried through the station boundary during a slew',()=>{
  const g=new SectorBattle(),p=g.player
  const turn=(degrees,triggers)=>{
    const {x,z}=point(p,degrees)
    g.pilot(dt,{...triggers,ax:x-p.x,az:z-p.z})
  }
  const held={fire:true,alt:true}
  Object.assign(p,{x:BY_ID.B2.x,z:BY_ID.B2.z,angle:0})
  turn(40,held)
  assert.equal(g.safe.id,'B2')
  Object.assign(p,{x:START.x,z:START.z})
  for(const a of [0,40,-40,155,45,-50])turn(a,held)
  assert.ok(!g.safe)
  assert.equal(g.shots.length,0)
  turn(0,{alt:true})
  turn(40,held)
  assert.deepEqual(g.shots.map(b=>[b.mount,b.tracking]),[[0,true],[1,true]])
  turn(155,{alt:true})
  assert.equal(g.shots.length,2)
  turn(155,{})
  turn(155,{alt:true})
  assert.equal(g.shots[2].mount,2)
})

test('48 · a missile launched during slew retains its own lock and no damage hint',()=>{
  const g=new Battle(),p=g.player,[v,w]=g.enemies
  Object.assign(p,{vx:3,vz:-2,bank:.13,pitch:.02})
  slew(g,180)
  const local={x:.5,z:0}
  turrets(g,dt,{alt:true},{...point(p,130),target:v,local})
  const [b]=g.shots
  assert.ok(b.tracking&&b.kind==='missile')
  assert.ok(!b.target&&!b.local)
  assert.equal(b.guidance.target,v)
  const speed=p.loadout.turrets[2].speed
  close(b.vx,3+Math.sin(b.angle)*speed)
  close(b.vz,-2+Math.cos(b.angle)*speed)
  local.x=3
  turrets(g,dt,{alt:true},{...point(p,170),target:w,local})
  assert.equal(b.guidance.target,v)
  assert.equal(b.guidance.local.x,.5)
})
