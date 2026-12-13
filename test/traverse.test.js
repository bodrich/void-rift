import test from 'node:test'
import assert from 'node:assert/strict'
import {Battle} from '../src/battle.js'
import {turrets,hostileFire} from '../src/arsenal.js'
import {fromLocal} from '../src/flight.js'
import {defaultLoadout} from '../src/equipment.js'
import {muzzle} from '../src/traverse.js'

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
  for(let i=0;i<240;i++)turrets(g,dt,{alt:true},point(g.player,180))
  assert.equal(g.shots.length,2)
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
