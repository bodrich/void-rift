import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Raycaster,Vector3} from 'three'
import {PRIMARY,rayContact} from '../src/arsenal.js'
import {Battle,hull} from '../src/battle.js'
import {ship,poseMount} from '../src/hulls.js'
import {scarLocation,updateScars} from '../src/impacts.js'
import {Ordnance} from '../src/ordnance.js'
import {attitude,toWorld} from '../src/shield.js'
import {pickHull} from '../src/targeting.js'

function fixture(kind='heavy'){
  const fx=new Ordnance()
  const game=new Battle((event,data)=>fx.emit(event,data),true)
  const body=hull(kind,0,0,Math.PI),mesh=ship(kind)
  game.enemies=[body]
  mesh.scale.setScalar(body.scale)
  mesh.updateMatrixWorld()
  function pick(point){
    const ray=new Raycaster(point.clone().add(new Vector3(0,5,0)),new Vector3(0,-1,0))
    return pickHull(ray,new Map([[body,mesh]]),game.player).local
  }
  const local=pick(mesh.localToWorld(new Vector3(.25,0,-.86)))
  function hit(kind,extra={}){
    game.damage(body,{kind,...PRIMARY[kind],friend:true,age:.24,x:.1,z:-.4,vx:26,vz:-12,
      target:body,local,spreadFactor:0,...extra})
    return fx.impacts.active.at(-1)
  }
  function draw(time){
    game.time=time
    updateScars(mesh,body.burns,time)
    fx.update(game)
  }
  return {fx,game,body,mesh,pick,hit,draw,u:mesh.material.uniforms}
}

test('a picked sloping plate carries the scar while detached shards keep their launch frame',()=>{
  const {body,fx,hit,draw,u}=fixture()
  body.bank=.32
  body.vx=3
  const b=hit('gatling')
  draw(.025)
  const normal=b.normal.clone().applyQuaternion(attitude(body))
  assert.ok(b.normal.y>0&&Math.abs(b.normal.z)>.01)
  assert.ok(Math.abs(b.axis.dot(b.normal))<1e-6)
  const {origin,speed}=fx.impacts.flakes.geometry.attributes
  const launched=origin.array.slice()
  for(let i=0;i<fx.impacts.flakes.geometry.instanceCount;i++){
    const v=new Vector3().fromBufferAttribute(speed,i)
    v.x-=body.vx
    assert.ok(v.dot(normal)>0)
  }
  assert.equal(u.scarCount.value,1)
  const stored=u.scars.value[0].clone(),heat=u.scarFaces.value[0].w
  assert.ok(fx.impacts.flashes.visible)
  body.x+=1
  body.angle+=.34
  draw(.055)
  assert.ok(fx.tails.length===1&&b.point.distanceTo(toWorld(body,scarLocation(body.burns[0])))<1e-6)
  assert.deepEqual(origin.array,launched)
  assert.deepEqual(u.scars.value[0],stored)
  assert.ok(u.scarFaces.value[0].w<heat)
  draw(.14)
  assert.ok(!fx.impacts.flashes.visible&&!fx.tails.length)
  draw(2)
  assert.ok(!fx.impacts.flakes.visible&&u.scarFaces.value[0].w<.001)
  assert.equal(u.scarCount.value,1)
})

test('a picked moving part keeps the scorch in its own material and rotates it with the flash',()=>{
  const {mesh,pick,hit,draw,u}=fixture('scout')
  const [mount]=mesh.userData.mounts,barrel=mount.userData.barrel
  poseMount(mount,.52,.24,.73)
  const local=pick(barrel.localToWorld(new Vector3(.178,0,-1.139)))
  const b=hit('gatling',{local})
  draw(.01)
  assert.equal(u.scarCount.value,0)
  const part=barrel.material.uniforms
  assert.equal(part.scarCount.value,1)
  const start=b.point.clone()
  poseMount(mount,.82,.33,0)
  draw(.043)
  const anchor=new Vector3().copy(part.scars.value[0])
  assert.ok(b.point.distanceTo(start)>.06)
  assert.ok(b.point.distanceTo(barrel.localToWorld(anchor))<1e-5)
  updateScars(mesh,[],0)
  assert.equal(part.scarCount.value,0)
})

test('repeated rounds share the peak, a rail strike still punches a larger mark',()=>{
  const {fx,hit,game,draw}=fixture()
  const first=hit('gatling')
  const chips=fx.impacts.flakes.geometry.instanceCount
  assert.ok(first.peak&&chips>2)
  game.time=.052
  const second=hit('gatling')
  assert.ok(second.paired&&!second.peak)
  assert.ok(fx.impacts.flakes.geometry.instanceCount<chips*2)
  const rail=hit('rail')
  assert.ok(rail.peak&&rail.radius>2*first.radius)
  fx.clear()
  fx.reducedMotion=true
  hit('gatling')
  assert.ok(fx.impacts.flakes.geometry.instanceCount<chips)
  draw(.061)
  fx.clear()
  assert.equal(fx.impacts.active.length,0)
  assert.ok(!fx.impacts.flashes.visible&&!fx.impacts.flakes.visible)
})

test('a shield-only hit ejects no metal and a breach waits for the shield to clear',()=>{
  const {body,hit,draw,u,fx}=fixture()
  body.shield=22
  hit('pulse')
  draw(.02)
  assert.equal(u.scarCount.value,0)
  assert.equal(fx.impacts.flakes.geometry.instanceCount,0)
  const breach=hit('pulse')
  assert.ok(breach.broken)
  draw(.045)
  assert.equal(u.scarCount.value,0)
  draw(.06)
  assert.equal(u.scarCount.value,1)
  assert.ok(fx.impacts.flakes.visible)
})

test('a plasma projectile produces one oriented jet at the actual surface, including with splash',()=>{
  const {body,game,fx,draw}=fixture()
  game.enemies.push(hull('heavy',3.5,3,Math.PI))
  game.projectile({...PRIMARY.plasma,kind:'plasma',x:0,z:5,height:.45,vx:0,vz:-17,
    friend:true,age:0,life:1},.3)
  draw(.05)
  const direct=fx.impacts.active.find(b=>b.direct)
  assert.equal(fx.impacts.active.length,2)
  assert.equal(fx.blasts.children.length,1)
  const [jet]=fx.blasts.children
  assert.ok(jet.position.distanceTo(direct.point)<1e-6)
  assert.ok(jet.material.uniforms.axis.value.dot(direct.normal.clone().applyQuaternion(attitude(body)))>.999)
  assert.ok(direct.radius>fx.impacts.active.find(b=>!b.direct).radius)
})

test('beam light and endpoint track a banked target without changing the simulation range',()=>{
  const {body,fx,hit,game,draw}=fixture()
  const beam={kind:'beam',source:'pilot/0',x:1,z:6,height:.5,endX:.1,endZ:-.4,endHeight:.5,
    age:.01,power:.7,color:PRIMARY.beam.color}
  rayContact(game,beam,null,body)
  game.beams.push(beam)
  const b=hit('beam',{source:beam.source,power:beam.power})
  body.bank=.27
  draw(.04)
  assert.ok(fx.streams.children[0].material.uniforms.endpoint.value.distanceTo(b.point)<1e-6)
  assert.equal(beam.endHeight,.5)
  assert.equal(beam.endX,.1)
})
