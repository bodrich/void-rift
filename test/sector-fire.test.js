import test from 'node:test'
import assert from 'node:assert/strict'
import {Battle} from '../src/battle.js'
import {PRIMARY} from '../src/arsenal.js'
import {CATALOG,defaultLoadout} from '../src/equipment.js'
import {modified} from '../src/modifications.js'
import {Ordnance} from '../src/ordnance.js'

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
