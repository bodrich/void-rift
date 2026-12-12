import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Battle} from '../src/battle.js'
import {Ordnance} from '../src/ordnance.js'
import {ripple,shield,toWorld,attitude} from '../src/shield.js'
import {scarLocation,plate} from '../src/impacts.js'

const shot=v=>({x:v.x+.66,z:v.z+.62,vx:-12,vz:-39,height:.47,
  kind:'pulse',friend:true,age:.18,damage:7})

test('a banked shield receives a pulse on the near side of its ellipsoid',()=>{
  const [v]=new Battle().enemies
  v.bank=.29
  const s=shot(v),p=ripple(v,2,false,s)
  const r=p.clone().divide(new T.Vector3(3.6,2.4,4.36))
  assert.ok(Math.abs(r.length()-1)<1e-6)
  const world=toWorld(v,p)
  assert.ok(Math.abs(world.y-s.height)<1e-6)
  assert.ok(world.z>s.z)
  const field=shield(false),obj=new T.Object3D()
  obj.quaternion.copy(attitude(v))
  field.userData.update(obj,v,2.1)
  assert.equal(field.visible,true)
  ripple(v,2.18,true,s)
  field.userData.update(obj,v,2.25)
  const u=field.material.uniforms
  assert.equal(u.rupture.value,1)
  assert.equal(u.fronts.value[1].w,1)
  field.userData.update(obj,v,2.9)
  assert.equal(field.visible,false)
})

test('plating, trailing light, freeze and reset use simulation time',()=>{
  const fx=new Ordnance(new T.Texture())
  const g=new Battle((kind,hit)=>fx.emit(kind,hit))
  const [v]=g.enemies
  v.shield=0
  const s=shot(v)
  g.damage(v,s)
  g.time=.036
  fx.update(g)
  const loc=scarLocation(v.burns[0])
  assert.ok(loc.isVector3)
  const tail=fx.tracers[0],pos=tail.position.clone()
  assert.ok(pos.distanceTo(toWorld(v,loc))<1e-6)
  const t=tail.material.uniforms.fade.value
  fx.update(g)
  assert.equal(tail.material.uniforms.fade.value,t)
  assert.deepEqual(tail.position,pos)
  v.angle+=.36
  v.x+=.22
  g.time=.079
  fx.update(g)
  assert.ok(tail.position.distanceTo(toWorld(v,loc))<1e-6)
  assert.ok(tail.position.distanceTo(pos)>.05)
  assert.ok(tail.material.uniforms.fade.value>t)
  g.time=.14
  fx.update(g)
  assert.equal(tail.visible,false)
  assert.ok(fx.impacts.flakes.visible)
  fx.clear()
  assert.equal(fx.impacts.active.length,0)
  assert.equal(fx.impacts.flakes.geometry.instanceCount,0)
  assert.equal(fx.visible,false)
})

test('a broadside reaches the side, the top centre and the opposite shoulder of both hulls',()=>{
  for(const kind of ['scout','heavy']){
    const g=new Battle()
    if(kind==='heavy'){g.enemies.length=0;g.nextWave()}
    const [v]=g.enemies
    v.angle=Math.PI
    const s={x:v.x+1.6,z:v.z+.1,height:.51,vx:-43,vz:0,spread:.36}
    const [side,center,far]=['side','deck','far'].map(lane=>plate(v,{...s,lane}))
    assert.ok(side.x>1.1&&side.y>=0)
    assert.ok(Math.abs(center.x)<.34&&center.y>.47)
    assert.ok(far.x<-.9&&far.y>.1)
    for(let i=0;i<16;i++){
      v.angle=i*Math.PI/8
      v.bank=Math.cos(i)*.29
      for(const lane of ['side','deck','far']){
        const hit=plate(v,{...s,lane})
        assert.ok(Number.isFinite(hit.length())&&hit.y>=0)
      }
    }
  }
})
