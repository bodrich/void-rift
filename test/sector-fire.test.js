import test from 'node:test'
import assert from 'node:assert/strict'
import {Battle} from '../src/battle.js'
import {PRIMARY} from '../src/arsenal.js'
import {CATALOG,defaultLoadout} from '../src/equipment.js'
import {modified} from '../src/modifications.js'
import {Ordnance} from '../src/ordnance.js'
import {hitSignal} from '../src/signals.js'
import {rayState} from '../src/rays.js'
import {muzzle} from '../src/traverse.js'

const dt=1/120
function fixture(kind,modules=[]){
  const fit=defaultLoadout(),events=[]
  fit.gun=modified(CATALOG.find(g=>g.kind===kind),{id:kind,mk:1},modules.map(kind=>({kind,mk:2})))
  const g=new Battle((type,e)=>{if(type==='muzzle'&&e.friend)events.push(e)},true,fit)
  g.nextWave()
  const enemy=g.enemies[0]
  g.enemies.length=1
  Object.assign(g.player,{x:0,z:0,angle:Math.PI})
  Object.assign(enemy,{x:0,z:-7,vx:0,vz:0,angle:0,disabled:60,hp:10000})
  function run(seconds,primary){
    for(let i=0;i<Math.round(seconds/dt);i++)g.step(dt,{primary,az:-12})
  }
  return {g,enemy,events,run}
}

test('one trigger fires all eleven models, and a press does not repeat a heavy salvo',()=>{
  const kinds=Object.keys(PRIMARY)
  assert.equal(kinds.length,11)
  for(const kind of kinds){
    const {events,run}=fixture(kind)
    const discrete=['grenade','emp','plasma','salvo','rail'].includes(kind)
    run(discrete?6:kind==='swarm'?2.1:.25,true)
    assert.equal(events[0]?.kind,kind)
    if(discrete)assert.equal(events.length,kind==='salvo'?6:1)
  }
})
test('letting go interrupts charging and lock, including a tap completed within one frame',()=>{
  for(const kind of ['rail','swarm']){
    const {events,run,g}=fixture(kind)
    run(.4,true)
    run(.1,false)
    run(dt,true)
    run(.6,false)
    assert.equal(events.length,0)
    assert.equal(g.player.primary.charge+g.player.primary.lock,0)
  }
})
test('modifiers affect damage, cycle, range and thermal properties in the simulation',()=>{
  const {events,run,g}=fixture('gatling',['power','cycle','optics','coolant'])
  run(dt,true)
  const spec=PRIMARY.gatling
  assert.equal(events[0].damage,spec.damage*1.1)
  assert.equal(g.player.primary.cycle,spec.cycle/1.12)
  assert.ok(Math.abs(events[0].life+dt-spec.life*1.15)<1e-8)
  assert.equal(g.player.primary.heat,.024*.85)
  const [victim]=g.enemies
  victim.shield=12
  victim.hp=100
  g.damage(victim,{x:0,z:-7,kind:'pulse',damage:20,shieldBonus:1.2,hullBonus:1.2})
  assert.equal(victim.hp,88)
})
test('surface effects remain finite on each shield, breach and armour event and merge held beams',()=>{
  const fx=new Ordnance()
  for(const kind of Object.keys(PRIMARY)){
    const g=new Battle((name,e)=>{if(name==='impact')fx.emit(name,e)})
    const v=g.enemies[0]
    v.shield=8
    fx.clear()
    for(let i=0;i<4;i++){
      g.time=.085*i
      g.damage(v,{x:v.x,z:v.z+.7,height:.47,vx:1,vz:-20,kind,power:1,damage:6})
      assert.ok(fx.impacts.active.length>0)
      for(const b of fx.impacts.active)assert.ok(Number.isFinite(b.power)&&Number.isFinite(b.point.length()))
    }
    if(kind==='beam'||kind==='cutter')assert.equal(fx.impacts.active.length,1)
    assert.ok(fx.flares.geometry.attributes.travel.array.every(Number.isFinite))
  }
})

test('44 · incoming contacts have one material response and snapshots identify the nearest stone',()=>{
  const events=[],fx=new Ordnance()
  const g=new Battle((name,e)=>{events.push([name,e]);fx.emit(name,e)},true)
  const p=g.player
  Object.assign(p,{x:0,z:0,angle:0})
  const shot={kind:'pulse',x:0,z:6,vx:0,vz:-20,height:.5,r:.12,life:1,damage:4,age:0,friend:false}
  const behind={kind:'rock',id:'behind',x:0,z:-2,r:.5}
  g.obstacles=()=>[behind]
  g.projectile({...shot},.6)
  assert.deepEqual(events.map(([name])=>name),['shield','impact'])
  assert.equal(fx.impacts.active.length,1)
  assert.equal(fx.impacts.stones.length,0)
  events.length=0
  p.shield=0
  g.projectile({...shot},.6)
  assert.deepEqual(events.map(([name])=>name),['damage','impact'])
  const before={...behind,z:4.8,id:'before'}
  events.length=0
  g.obstacles=()=>[behind,before]
  g.projectile({...shot},.6)
  assert.deepEqual(events.map(([name])=>name),['spark'])
  const [,e]=events[0]
  assert.equal(e.surface,'rock')
  assert.equal(e.rockId,'before')
  assert.ok(e.eventId>0&&e.time===0&&e.vz<0)
  events.length=0
  g.projectile({...shot,blast:1.2},.6)
  assert.deepEqual(events.map(([name])=>name),['blast'])
})

test('44 · one explosion owns the flash while both surfaces respond, only direct contact leaves a cut',()=>{
  const fx=new Ordnance(),names=[]
  const g=new Battle((name,e)=>{names.push(name);fx.emit(name,e)})
  const [a,b]=g.enemies
  g.enemies=[a,b]
  for(const [i,e] of g.enemies.entries())Object.assign(e,{x:i*2.71,z:0,shield:0})
  fx.clear();names.length=0
  g.projectile({x:0,z:0,height:.5,vx:3,vz:0,age:0,life:1,r:.25,damage:5,kind:'grenade',blast:4,friend:true},dt)
  assert.deepEqual(names,['blast','impact','impact'])
  assert.ok(fx.impacts.active.every(h=>!h.peak))
  fx.update(g)
  assert.equal(fx.impacts.cuts.geometry.instanceCount,1)
})

test('44 · signal phase feedback survives zero loss and positive loss emits one numeric event',()=>{
  const events=[],g=new Battle((name,e)=>events.push([name,e]),true)
  const s=g.signals={active:{id:2,phase:1,step:0,x:0,z:0,hp:600}}
  const e=g.boss={id:'signal-2-1',hp:600}
  const shot={x:1,z:0,damage:4,kind:'pulse'}
  assert.ok(hitSignal(g,e,shot))
  assert.equal(events.length,1)
  assert.equal(events[0][1].surface,'signal')
  Object.assign(s.active,{phase:2,window:1})
  assert.ok(hitSignal(g,e,shot))
  assert.deepEqual(events.map(([name])=>name),['spark','spark','signalImpact'])
  assert.equal(events.at(-1)[1].loss,4)
  assert.equal(events.at(-1)[1].eventId,events[1][1].eventId)
})

test('45.2 · rotating ports, flashes, edge lights and the first world-space segment agree before recoil',()=>{
  const fx=new Ordnance(),exits=[]
  const g=new Battle((name,b)=>{
    if(name==='muzzle')exits.push({...b})
    fx.emit(name,b)
  },true)
  Object.assign(g.player,{x:0,z:0,angle:Math.PI,bank:.17,pitch:.04,vx:2,vz:0})
  g.step(dt,{fire:true,ax:9,az:-11})
  fx.update(g)
  assert.equal(exits.length,2)
  const {launch,style}=fx.flares.geometry.attributes
  const flashes=[]
  for(let i=0;i<fx.flares.geometry.instanceCount;i++)if(style.getW(i)===1)flashes.push(i)
  assert.equal(flashes.length,2)
  const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6)
  for(const [i,b] of exits.entries()){
    assert.ok(b.tracking)
    const m=fx.tracers[i],start=m.position.clone().sub(m.material.uniforms.velocity.value)
    close(start.x,b.x);close(start.y,b.height);close(start.z,b.z)
    close(launch.getX(flashes[i]),b.x);close(launch.getY(flashes[i]),b.height);close(launch.getZ(flashes[i]),b.z)
    const rim=fx.ports[i]
    close(rim.x+.09*Math.sin(b.angle),b.x)
    close(rim.z+.09*Math.cos(b.angle),b.z)
    assert.ok(rayState.localLights.value.some(l=>l.w>0&&l.x===rim.x&&l.z===rim.z))
  }
  g.step(dt,{ax:-9,az:-11})
  fx.update(g)
  for(const [i,b] of exits.entries()){
    const t=g.player.turrets[b.mount],rim=fx.ports[i],q=muzzle(g.player,t,0,b.port)
    assert.notEqual(b.port,t.port)
    close(rim.x+.09*Math.sin(q.angle),q.x)
    close(rim.z+.09*Math.cos(q.angle),q.z)
    close(launch.getX(flashes[i]),b.x)
  }
  for(let i=1;i<10;i++)g.step(dt,{ax:-9,az:-11})
  fx.update(g)
  assert.equal(fx.ports.length,0)
  for(const [i,b] of exits.entries()){
    close(g.shots[i].vx,b.vx);close(g.shots[i].vz,b.vz)
  }
})
