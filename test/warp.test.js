import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Color,Texture,Vector3,Vector4} from 'three'
import {ChapterBattle,CHAPTERS,ROOMS,newRun,offer,choose,settle} from '../src/chapters.js'
import {restoreProfile} from '../src/profile.js'
import {APERTURE,departureGate,OPEN_TIME,ENTRY_TIME,EXIT_TIME,SEAL_TIME} from '../src/warp.js'
import {WarpView} from '../src/warp-view.js'
import {RADIUS,distance,heading,turn} from '../src/flight.js'

const dt=1/120
function afterWave(){
  const profile=restoreProfile()
  profile.run=newRun(0,217)
  const b=new ChapterBattle(profile)
  for(const e of b.enemies)b.damage(e,{kind:'pulse',friend:true,x:e.x,z:e.z,damage:5000})
  b.step(dt)
  settle(profile,b)
  assert.ok(choose(profile.run,offer(profile.run)[0]))
  assert.equal(restoreProfile(JSON.parse(JSON.stringify(profile))).run,null)
  return profile
}

test('a gate within the current run waits for the pilot, even with a held trigger, then crosses once',()=>{
  const profile=afterWave(),events=[]
  const b=new ChapterBattle(profile,name=>events.push(name))
  const g=b.gate,p=b.player,before=structuredClone(profile.run)
  assert.equal(b.room,1)
  assert.equal(b.enemies.length,0)
  for(let i=0;i<1200;i++)b.step(dt,{primary:true,fire:true})
  assert.equal(g.phase,'approach')
  assert.equal(b.shots.length,0)
  assert.deepEqual(profile.run,before)
  for(let i=0;i<360&&g.phase==='approach';i++)b.step(dt,{throttle:1})
  assert.equal(g.phase,'entry')
  assert.ok(distance(p,g)<=APERTURE)
  assert.deepEqual(profile.run,before)
  assert.equal(restoreProfile(profile).run,null)
  b.step(ENTRY_TIME*.5)
  assert.ok(Math.abs(turn(p.angle,g.angle))<1e-6)
  assert.ok(g.offset>0)
  b.step(ENTRY_TIME*.5)
  assert.equal(g.phase,'crossed')
  assert.ok(g.offset< -p.extent)
  assert.equal(profile.run.gate,undefined)
  assert.equal(settle(profile,b),0)
  assert.equal(events.filter(n=>n==='warp').length,1)
  assert.equal(new ChapterBattle(profile).room,2)
})

test('opening and approaching a gate keep the flight camera until entry begins',()=>{
  const mesh=new WarpView(new Texture())
  const p={x:0,z:0,angle:Math.PI/2},g=departureGate(p,[])
  const center=new Vector3(1,0,-.5),before=center.clone()
  for(const time of [0,OPEN_TIME/2,OPEN_TIME,10]){
    g.time=time
    assert.equal(mesh.frame(g,p,center),null)
    assert.deepEqual(center,before)
  }
  Object.assign(g,{phase:'entry',time:0})
  p.x=g.x-APERTURE
  assert.equal(mesh.frame(g,p,center),null)
  assert.deepEqual(center,before)
  g.time=ENTRY_TIME/2
  assert.ok(mesh.frame(g,p,center).scale<1)
})

test('the opening is vertical and clips along the flight axis from either side',()=>{
  const mesh=new WarpView(new Texture())
  const plane=new Vector3(),view={hero:{material:{uniforms:{warpPlane:{value:plane}}}}}
  const lights={localLights:{value:[new Vector4()]},lightTint:{value:[new Color()]}}
  for(const angle of [0,1.1,Math.PI/2,-2.31])for(const phase of ['entry','exit']){
    const g={angle,phase,x:6,z:-3,time:.43}
    mesh.update({gate:g,time:2},view,lights)
    const normal=new Vector3(0,1,0).applyQuaternion(mesh.quaternion)
    assert.ok(Math.abs(normal.y)<1e-8)
    assert.equal(mesh.position.y,0)
    assert.ok(Math.abs(plane.dot(new Vector3(g.x,g.z,1)))<1e-8)
    const along=normal.x*Math.sin(angle)+normal.z*Math.cos(angle)
    assert.ok(Math.abs(along-(phase==='entry'?-1:1))<1e-8)
  }
  mesh.update({},view,lights)
  assert.equal(mesh.visible,false)
  assert.equal(plane.length(),0)
})

test('all destinations let the stern clear before sealing and hold enemy fire until control returns',()=>{
  const profile=restoreProfile()
  for(const chapter of CHAPTERS.keys())for(let room=2;room<=ROOMS;room++){
    profile.run={...newRun(chapter,192),room}
    const events=[],b=new ChapterBattle(profile,name=>events.push(name),true)
    const g=b.gate,p=b.player,ready=b.enemies.map(e=>e.gun)
    assert.ok(g.offset< -p.extent)
    for(let i=1;i*dt<EXIT_TIME;i++){
      b.step(dt,{boost:true,primary:true,fire:true,steer:-1})
      if(g.time>=SEAL_TIME)assert.ok(g.offset>p.extent)
      assert.equal(p.pitch,0)
      assert.equal(b.shots.length,0)
    }
    assert.deepEqual(b.enemies.map(e=>e.gun),ready)
    assert.equal(events.filter(n=>n==='seal').length,1)
    b.step(dt)
    assert.equal(b.gate,null)
    assert.ok(distance(p,{x:0,z:4})<1e-6)
    assert.ok(p.vx*Math.sin(p.angle)+p.vz*Math.cos(p.angle)>0)
    b.step(dt,{boost:true})
    assert.equal(p.overdrive,true)
  }
})

test('gate search leaves a clear path at the arena edge and beside asteroids',()=>{
  const b=new ChapterBattle(afterWave())
  for(const p of [{x:0,z:-RADIUS,angle:Math.PI},{x:0,z:RADIUS,angle:0},{x:5,z:-9,angle:Math.PI/2}]){
    const g=departureGate(p,b.rocks)
    assert.ok(Math.hypot(g.x,g.z)<RADIUS-APERTURE)
    assert.ok(b.rocks.every(r=>distance(g,r)>r.r+APERTURE))
    assert.ok(!b.blocked(p,g))
    assert.ok(distance(p,g)>APERTURE*1.8)
    assert.equal(g.angle,heading(p,g))
  }
})
