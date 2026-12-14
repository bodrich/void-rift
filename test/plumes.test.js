import test from 'node:test'
import assert from 'node:assert/strict'
import {Group} from 'three'
import {Plumes} from '../src/plumes.js'

function setup(){
  const mesh=new Group()
  const trails=new Plumes([-1,1].map(x=>({x,y:0,z:2,r:.5,color:0x68dfff})))
  const p={x:0,z:0,vx:0,vz:-10,omega:0,flame:1.15,emission:.42,engines:[{hp:1},{hp:1}]}
  function step(t,yaw=0,quiet=false){
    p.z=p.vz*t
    mesh.position.set(p.x,0,p.z)
    mesh.rotation.y=yaw
    trails.update(mesh,p,t,quiet)
  }
  return {p,step,trails}
}

test('wake samples are stable across frame rates and keep their ejection direction on boost',()=>{
  const {p,step,trails}=setup()
  const other=setup()
  for(let i=0;i<=24;i++)step(i/24)
  for(let i=0;i<=144;i++)other.step(i/144)
  const {attr,drift}=trails.strips[0]
  const compare=other.trails.strips[0]
  for(const [i,z] of attr.array.entries())assert.ok(Math.abs(z-compare.attr.array[i])<1e-5)
  const oldRow=24
  const oldPosition=attr.getZ(oldRow),oldSpeed=drift.getZ(oldRow)
  p.overdrive=true
  p.flame=2.1
  p.emission=1
  step(1.1,.14)
  assert.equal(attr.getZ(oldRow+12),oldPosition)
  assert.equal(drift.getZ(oldRow+12),oldSpeed)
  assert.equal(drift.getX(oldRow+12),0)
  assert.ok(drift.getX(0)>0)
  assert.equal(trails.children[0].material.uniforms.surge.value,0)
  step(1.2,.25,true)
  const uniforms=trails.children[0].material.uniforms
  assert.equal(uniforms.clock.value,0)
  assert.ok(uniforms.surge.value<0)
})

test('a failed nozzle sheds its wake independently, a warp jump clears old samples',()=>{
  const {p,step,trails}=setup()
  const [left,right]=trails.strips
  for(let i=0;i<=60;i++)step(i/60)
  p.engines[0].hp=0
  step(61/60)
  assert.equal(left.power.getX(0),0)
  assert.ok(left.power.getX(6)<left.power.getX(24))
  assert.ok(right.power.getX(0)>0)
  for(let i=62;i<=120;i++)step(i/60)
  assert.equal(trails.children[0].visible,false)
  assert.equal(trails.children[1].visible,true)
  p.x=40
  step(2.02)
  assert.ok(right.power.array.subarray(2).every(value=>value===0))
  assert.ok(right.attr.getX(2)>39)
  p.disabled=1
  step(2.04)
  assert.equal(right.power.getX(0),0)
  step(3.1)
  assert.equal(trails.visible,false)
})
