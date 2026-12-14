import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {patrolProjects} from '../src/patrol-profiles.js'
import {hullGeometry} from '../src/hulls.js'
import {frames} from '../src/patrol.js'
import {fracture} from '../src/fracture.js'
import {Ordnance} from '../src/ordnance.js'
import {Battle} from '../src/battle.js'
import {resolve} from '../src/flight.js'
import {PassingLight} from '../src/passing-light.js'

test('45.2 | vents follow connected armour on all forty frames',()=>{
  assert.equal(Object.keys(patrolProjects).length,40)
  for(const {classId,id} of Object.values(patrolProjects)){
    const {kind,scale}=frames[classId]
    const geo=hullGeometry(kind,{classId,projectId:id})
    const {wave,size,vents}=fracture(geo,new T.Vector3(0,.4,-4),scale)
    assert.ok(vents.length>1,id)
    for(const [i,{local,delay}] of vents.entries()){
      assert.ok(Number.isFinite(local.y),id)
      if(i)assert.ok(delay>=vents[i-1].delay)
      const pixel=x=>Math.floor((x/16+.5)*size)
      const index=pixel(local.x)+pixel(local.z)*size
      assert.ok(wave[index]<255)
    }
    for(let k=0;k<wave.length;k++){
      if(wave[k]===255||!wave[k])continue
      assert.ok([-1,1,-size,size].some(d=>wave[k+d]===wave[k]-1))
    }
  }
})

test('45.2 | broken fixtures are absent from the wreck and a blast has only one primary peak',()=>{
  const fx=new Ordnance(new T.Texture())
  const [e]=new Battle().enemies
  e.hp=e.engines[1].hp=0
  fx.impacts.strike=()=>{}
  fx.emit('impact',{target:e,shot:{kind:'plasma'}})
  assert.equal(fx.explode(e),true)
  const [wreck]=fx.wreckage.children
  assert.equal(wreck.material.uniforms.missing.value[2],1)
  assert.equal(wreck.material.uniforms.missing.value[1],0)
  assert.ok(fx.blasts.children.every(b=>b.userData.age<0))
  fx.wreckage.update(6.61)
  assert.equal(wreck.visible,false)
  const texture=wreck.material.uniforms.front.value
  for(let i=0;i<12;i++){
    fx.wreckage.destroy(e)
    assert.equal(fx.wreckage.children.length,1)
    assert.equal(wreck.material.uniforms.front.value,texture)
    fx.wreckage.reset()
  }
  fx.clear()
})
test('45.2 | sliding gives a tangent while a head-on collision gives one impulse',()=>{
  const ship={x:0,z:0,angle:0,vx:0,vz:6,mass:2,inertia:1,omega:0,sections:[[0,1]]}
  const rock={kind:'rock',r:1,x:1.97,z:0}
  let scrape
  assert.equal(resolve({...ship},rock,p=>scrape=p),undefined)
  assert.equal(scrape.vz,6)
  assert.ok(!scrape.vx)
  assert.ok(resolve({...ship,vx:5},rock,()=>assert.fail()))
})

test('45.1 | reflection hysteresis, occlusion, free slot and pixel budget',()=>{
  const lamp=new PassingLight(),rays={passAxis:{value:new T.Vector4()},passHull:{value:new T.Vector3()},
    tracing:{value:true},localLights:{value:[new T.Vector4(0,0,0,0)]},lightTint:{value:[new T.Color()]}}
  const mesh=(x,z)=>{
    const m=new T.Object3D()
    m.position.set(x,0,z)
    const jet=new T.Object3D()
    jet.material={uniforms:{radius:{value:.7}}}
    m.userData.jets=[jet];m.material={uniforms:{drive:{value:new T.Vector2(1,0)}}}
    return m
  }
  const body=x=>({x,z:0,angle:0,hp:1,sections:[[0,1]],extent:1})
  const a=body(-2),b=body(2),game={time:0,resultTime:0,obstacles:()=>[],player:body(0)}
  const view={hero:mesh(0,0),camera:{position:new T.Vector3(0,4,8)},traffic:{visibleShips:new Map()},
    enemies:new Map([[a,mesh(-2,0)],[b,mesh(2,0)]])}
  const slot=rays.localLights.value[0]
  const step=(power=0)=>{game.time+=.06;slot.w=power;lamp.update(view,game,rays)}
  const gain=view.enemies.get(b).material.uniforms.drive.value
  step();step();step()
  assert.equal(lamp.source,a)
  gain.x=1.19
  step();assert.equal(lamp.source,a)
  gain.x=1.35
  step();assert.ok(lamp.level<1&&lamp.level>0)
  for(let i=0;i<5;i++)step()
  assert.equal(lamp.source,b)
  game.blocked=()=>true
  step();assert.equal(slot.w,0)
  game.blocked=()=>false
  for(const e of [a,b])view.traffic.visibleShips.set(e,{pixels:12})
  step();step();assert.equal(slot.w,0)
  view.traffic.visibleShips.get(a).pixels=32
  step();step();assert.ok(slot.w>0)
  step(.89);assert.equal(slot.w,.89);assert.equal(rays.passAxis.value.w,0)
})
