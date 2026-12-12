import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Battle} from '../src/battle.js'
import {defaultLoadout,CATALOG} from '../src/equipment.js'
import {ship,syncDamage} from '../src/hulls.js'
import {partAt,systems} from '../src/systems.js'
import {Ordnance} from '../src/ordnance.js'
import {pickHull} from '../src/targeting.js'
import {ripple,shield} from '../src/shield.js'
import {scarLocation} from '../src/impacts.js'

test('drive nozzles, individual lamps and detachable parts share the fitted coordinates',()=>{
  for(const engine of CATALOG.filter(i=>i.type==='engine')){
    const fit=defaultLoadout()
    fit.engine={...engine,level:3}
    const body=new Battle(()=>{},true,fit).player
    const mesh=ship('player',fit)
    const {nozzles,damaged}=mesh.material.uniforms
    assert.equal(body.engines.length,engine.nozzles)
    assert.equal(mesh.userData.pieces.length,engine.nozzles+body.rcs.length)
    for(const e of body.engines)assert.deepEqual(nozzles.value[e.index].toArray(),[e.x,e.y,e.z,e.r])
    body.engines.at(-1).hp=0
    body.rcs.at(-1).hp=0
    body.turrets[1].hp=0
    syncDamage(mesh,body)
    assert.equal(nozzles.value[engine.nozzles-1].w,0)
    assert.ok(nozzles.value[0].w>0)
    assert.equal(damaged.value[engine.nozzles+body.rcs.length],1)
    assert.equal(mesh.userData.mounts[1].visible,false)
    syncDamage(mesh)
    assert.ok(nozzles.value[engine.nozzles-1].w>0)
    assert.equal(mesh.userData.mounts[1].visible,true)
  }
})

test('turret family, firing rate and damage each change visible hardware',()=>{
  const layout=(kind,damageLevel=1,rateLevel=1)=>{
    const fit=defaultLoadout()
    Object.assign(fit.turrets[0],{kind,damageLevel,rateLevel})
    const mount=ship('player',fit).userData.mounts[0]
    return mount.geometry.attributes.position.count+mount.userData.barrel.geometry.attributes.position.count
  }
  const count=new Set()
  for(const kind of ['laser','bullet','missile']){
    const base=layout(kind)
    assert.ok(layout(kind,2,1)>base)
    assert.ok(layout(kind,1,2)>base)
    assert.ok(layout(kind,2,3)>layout(kind,2,2))
    count.add(base)
  }
  assert.equal(count.size,3)
})

test('raycast follows the tilted turret, exact impact, ejected part and empty socket',()=>{
  const effects=new Ordnance(new T.Texture())
  const game=new Battle((name,event)=>effects.emit(name,event))
  const enemy=game.enemies[0],mesh=ship(enemy.kind),turret=enemy.turrets[0]
  const targets=new Map([[enemy,mesh]])
  effects.shipFor=body=>targets.get(body)
  enemy.shield=0
  enemy.bank=.24
  mesh.position.set(enemy.x,0,enemy.z)
  mesh.scale.setScalar(enemy.scale)
  mesh.rotation.set(enemy.pitch,enemy.angle+Math.PI,enemy.bank,'YXZ')
  mesh.updateMatrixWorld(true)
  const start=mesh.localToWorld(new T.Vector3(turret.x,5,turret.z))
  const down=new T.Vector3(0,-1,0).applyQuaternion(mesh.quaternion)
  const ray=new T.Raycaster(start,down)
  const hit=pickHull(ray,targets,game.player)
  assert.equal(hit.target,enemy)
  assert.equal(partAt(enemy,hit.local),turret)
  game.damage(enemy,{...hit,x:enemy.x,z:enemy.z,vx:19,vz:4,height:.42,damage:32,kind:'bullet',age:.19})
  const mark=scarLocation(enemy.burns.at(-1))
  assert.ok(mark.distanceTo(hit.local)<=.111)
  assert.equal(turret.hp,0)
  syncDamage(mesh,enemy)
  assert.equal(mesh.userData.mounts[0].visible,false)
  assert.notEqual(pickHull(ray,targets,game.player)?.local.part,turret)
  const [part]=effects.breakaway.children
  assert.ok(part)
  const pos=part.position.clone()
  effects.breakaway.update(.5)
  assert.ok(part.position.distanceTo(pos)>0)
  effects.clear()
  assert.equal(effects.breakaway.children.length,0)
})

test('all four lateral nozzles are exposed on both enemy silhouettes',()=>{
  for(const kind of ['scout','heavy']){
    const body={kind,hp:120,angle:Math.PI,...systems(kind,1,Math.PI)}
    const mesh=ship(kind)
    mesh.updateMatrixWorld(true)
    for(const part of body.rcs){
      const x=5*Math.sign(part.x)
      const ray=new T.Raycaster(new T.Vector3(x,part.y,part.z),new T.Vector3(-Math.sign(x),0,0))
      const hit=pickHull(ray,new Map([[body,mesh]]),{x:0,z:0})
      assert.equal(hit.local.part,part)
    }
  }
})

test('all three shield tints are finite, distinct and preserve scattered contacts',()=>{
  const field=shield(true),mesh=new T.Object3D()
  const body=new Battle().player
  const colors=new Set()
  for(const shield of CATALOG.filter(i=>i.type==='shield')){
    body.loadout.shield={...shield,level:3}
    const local=ripple(body,1,false,{scatter:{x:1,y:0,z:0}})
    assert.ok(local.x>3&&local.y===0&&local.z===0)
    field.userData.update(mesh,body,1.1)
    const rgb=field.material.uniforms.tint.value.toArray()
    assert.ok(rgb.every(Number.isFinite))
    assert.deepEqual(rgb,new T.Color(shield.color).toArray())
    colors.add(rgb.join('/'))
  }
  assert.equal(colors.size,3)
})

test('tracers and beams retain finite linear HDR colours, rack orientation and flight history',()=>{
  const fx=new Ordnance(new T.Texture())
  const mk=(kind,color=0xff9d32)=>({kind,color,x:1,z:2,vx:8,vz:5,height:.45,age:.12,friend:true})
  const shots=['flak','gatling','grenade','salvo','swarm','missile','bullet','plasma','emp'].map(k=>mk(k))
  for(const item of CATALOG.filter(i=>i.kind==='laser'))shots.push(mk('pulse',item.color))
  const beams=['beam','cutter','rail'].map(k=>({...mk(k),power:.51,endX:12,endZ:-3,endHeight:.41}))
  const sim={shots,beams,time:.12,resultTime:0}
  fx.update(sim)
  const laser=new Set()
  for(const m of [...fx.tracers,...fx.streams.children]){
    const u=m.material.uniforms
    const rgba=u.tint.value.toArray()
    assert.ok(rgba.every(Number.isFinite)&&Math.max(...rgba)>0)
    if(u.velocity)assert.ok(u.velocity.value.toArray().every(Number.isFinite))
  }
  for(const tracer of fx.tracers.slice(-3))laser.add(tracer.material.uniforms.tint.value.toArray().join('/'))
  assert.equal(laser.size,3)
  const i=shots.findIndex(b=>b.kind==='swarm')
  Object.assign(shots[i],{age:.22,x:2,z:5,angle:1.4})
  sim.time=.22
  fx.update(sim)
  const rocket=fx.tracers[i]
  assert.equal(rocket.children[2].rotation.y,1.4)
  const path=rocket.material.uniforms.path.value
  assert.deepEqual(path[0].toArray(),[2,.45,5])
  assert.deepEqual(path[1].toArray(),[1,.45,2])
  fx.update(sim)
  assert.deepEqual(path[1].toArray(),[1,.45,2])
  fx.clear()
  assert.ok(fx.streams.children.every(m=>!m.visible))
})
