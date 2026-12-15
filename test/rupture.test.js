import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {Battle,hull} from '../src/battle.js'
import {Ordnance} from '../src/ordnance.js'
import {toWorld} from '../src/shield.js'

function flares(fx,type){
  const {instanceCount,attributes:{style}}=fx.flares.geometry
  return Array.from({length:instanceCount},(_,i)=>i).filter(i=>style.getW(i)===type)
}

test('a moving wreck, its core and its shock front share the damage tick across pause and loss',()=>{
  const fx=new Ordnance(),game=new Battle(undefined,true)
  const ship=Object.assign(game.player,{vx:13,vz:-7,pitch:.17,bank:-.32})
  game.time=3
  fx.update(game)
  // Several simulation ticks can pass before the next render.
  game.time+=.05
  fx.explode(ship,game.time)
  const wreck=fx.wreckage.children[0]
  const {reactor,age}=wreck.material.uniforms
  const delay=reactor.value.w
  const local=new Vector3().copy(reactor.value)
  const main=fx.blasts.children.find(b=>b.userData.main)
  const [front]=flares(fx,8)
  const {launch,travel}=fx.flares.geometry.attributes
  assert.ok(delay>0&&delay<.5)
  assert.equal(flares(fx,4).length,0)
  assert.ok(Math.abs(launch.getW(front)-game.time-delay)<1e-6)
  fx.update(game)
  assert.ok(Math.abs(age.value)<1e-8)
  assert.equal(wreck.position.x,ship.x)
  game.resultTime=delay-.01
  fx.update(game)
  assert.equal(main.visible,false)
  game.resultTime=delay+.12
  fx.update(game)
  assert.ok(main.visible)
  const velocity=new Vector3(ship.vx,0,ship.vz)
  const expected=toWorld(ship,local).addScaledVector(velocity,game.resultTime)
  const ring=new Vector3().fromBufferAttribute(launch,front)
  ring.x+=travel.getY(front)*.12
  ring.z+=travel.getZ(front)*.12
  assert.ok(ring.distanceTo(expected)<1e-5)
  assert.ok(main.position.distanceTo(expected)<1e-5)
  fx.update(game)
  assert.ok(main.position.distanceTo(expected)<1e-5)
  assert.ok(Math.abs(age.value-game.resultTime)<1e-8)
  game.resultTime=7
  fx.update(game)
  assert.ok(!main.visible&&!wreck.visible&&!fx.flares.visible&&!fx.cinders.visible)
})

test('a distant explosive kill keeps the delayed reactor without duplicating the contact burst',()=>{
  const fx=new Ordnance(),target=hull('heavy',0,0,0)
  fx.camera=new PerspectiveCamera(44,1,.1,1000)
  fx.camera.position.y=500
  const game=new Battle((name,data)=>{
    if(name==='explosion')assert.equal(fx.explode(data,game.time),true)
    else fx.emit(name,data)
  },true)
  game.damage(target,{kind:'plasma',blast:2,damage:5000,x:0,z:0,vx:1,vz:18})
  fx.update(game)
  const active=fx.blasts.children.filter(b=>b.userData.active)
  assert.equal(active.length,2)
  assert.ok(active.some(b=>!b.userData.main&&b.visible))
  assert.ok(active.some(b=>b.userData.main&&!b.visible))
  assert.equal(fx.cinders.geometry.instanceCount,0)
  game.time=.4
  fx.update(game)
  assert.ok(active.find(b=>b.userData.main).visible)
})

test('hot wakes follow real fragments and clear before a reduced-motion replay',()=>{
  const fx=new Ordnance(),ship=hull('scout',3,-5,.8)
  fx.explode(ship)
  const {attributes,instanceCount}=fx.cinders.geometry
  const metal=fx.impacts.flakes.geometry
  assert.ok(instanceCount>0)
  assert.equal(instanceCount,metal.instanceCount)
  for(let i=0;i<instanceCount;i++){
    const {origin,speed}=attributes
    const a=new Vector3().fromBufferAttribute(speed,i)
    assert.deepEqual(a,new Vector3().fromBufferAttribute(metal.attributes.speed,i))
    assert.equal(origin.getW(i),metal.attributes.origin.getW(i))
    assert.ok(speed.getW(i)<metal.attributes.speed.getW(i))
  }
  fx.clear()
  fx.reducedMotion=true
  fx.explode(ship)
  fx.update({time:.34,resultTime:0,shots:[]})
  assert.equal(flares(fx,8).length,0)
  assert.equal(fx.cinders.geometry.instanceCount,0)
  assert.ok(fx.blasts.children.some(b=>b.visible&&b.userData.main))
})
