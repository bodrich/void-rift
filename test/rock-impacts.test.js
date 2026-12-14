import {test} from 'node:test'
import assert from 'node:assert/strict'
import {BoxGeometry,Mesh,Vector3} from 'three'
import {Battle} from '../src/battle.js'
import {Ordnance} from '../src/ordnance.js'

function fixture(){
  const fx=new Ordnance(),model=new Mesh(new BoxGeometry(2,2,1.6))
  const rock={x:0,z:0,r:1,kind:'rock',id:'a'}
  const hit={kind:'bullet',x:0,z:1,height:.1,vx:0,vz:-32,time:1,eventId:17,
    friend:true,surface:'rock',rock,rockId:rock.id}
  fx.rockFor=()=>model
  const rocks=fx.impacts.rocks
  const draw=(time,beams=[])=>fx.update({time,beams,shots:[],resultTime:0})
  return {fx,model,hit,rocks,draw}
}

test('a burst ejects more stone on the second hit without restarting the flash',()=>{
  const {fx,rocks,hit,draw}=fixture()
  const battle=new Battle((name,data)=>fx.emit(name,data),true)
  battle.obstacles=()=>[hit.rock]
  const fire=time=>{
    battle.time=time
    const shot={kind:'gatling',x:0,z:1.25,height:.1,vx:0,vz:-28,r:.08,life:1,friend:true}
    battle.projectile(shot,.02)
    assert.equal(shot.life,0)
    draw(time)
  }
  fire(1)
  const first=rocks.chips.geometry.instanceCount
  assert.ok(first>0)
  fire(1.052)
  assert.ok(rocks.chips.geometry.instanceCount>first)
  assert.equal(rocks.uniforms.pitCount.value,1)
  assert.equal(rocks.marks[0].start,1)
  assert.equal(rocks.marks[0].refreshed,1.052)
  assert.equal(fx.flares.visible,false)
  const {speed,origin}=rocks.chips.geometry.attributes
  for(let i=0;i<rocks.chips.geometry.instanceCount;i++){
    assert.ok(speed.getZ(i)>0)
    assert.ok(Math.abs(origin.getZ(i)-.8)<1e-6)
  }
})

test('the cooling dent rotates with its facet, detached rubble stays in world space',()=>{
  const {fx,rocks,model,hit,draw}=fixture()
  fx.emit('spark',hit)
  draw(1.02)
  const {pits,wear,pitCount}=rocks.uniforms
  const hot=wear.value[0].y
  const origins=rocks.chips.geometry.attributes.origin.array.slice()
  model.rotation.y=Math.PI/2
  draw(1.32)
  const p=pits.value[0]
  assert.ok(Math.abs(p.x-.8)<1e-6&&Math.abs(p.z)<1e-6)
  assert.ok(wear.value[0].y<hot)
  assert.deepEqual(rocks.chips.geometry.attributes.origin.array,origins)
  draw(2.3)
  assert.equal(pitCount.value,1)
  assert.equal(rocks.chips.visible,false)
  assert.equal(rocks.dust.visible,false)
  draw(5)
  assert.equal(pitCount.value,0)
  assert.equal(rocks.marks.length,0)
})

test('beam endpoint follows the mesh while the simulation keeps its planar range',()=>{
  const {fx,rocks,hit,draw}=fixture()
  const event={...hit,kind:'beam',source:'left',color:0x61eaff}
  fx.emit('spark',event)
  const beam={...event,z:5,endX:.4,endZ:1,endHeight:.1,power:1,age:.1}
  draw(1.02,[beam])
  const count=rocks.chips.geometry.instanceCount
  draw(1.2,[beam])
  const end=fx.streams.children[0].material.uniforms.endpoint.value
  assert.ok(end.distanceTo(new Vector3(.4,.1,.8))<1e-6)
  assert.equal(beam.endZ,1)
  assert.equal(event.x,0)
  assert.ok(rocks.chips.geometry.instanceCount>count)
  assert.equal(rocks.marks.length,1)
  const after=rocks.chips.geometry.instanceCount
  draw(1.2,[beam])
  draw(1.4)
  assert.equal(rocks.chips.geometry.instanceCount,after)
  assert.equal(rocks.marks[0].held,false)
})

test('plasma leaves a larger hotter scar and vents along the actual surface normal',()=>{
  const {fx,hit,rocks,draw}=fixture()
  fx.emit('spark',hit)
  draw(1.05)
  const {pits,wear}=rocks.uniforms
  const radius=pits.value[0].w,heat=wear.value[0].y
  fx.emit('blast',{...hit,kind:'plasma',time:1.2,blast:3.9})
  draw(1.25)
  assert.ok(pits.value[0].w>radius&&wear.value[0].y>heat)
  const jet=fx.blasts.children[0]
  assert.ok(Math.abs(jet.position.z-.8)<1e-6)
  assert.equal(jet.material.uniforms.axis.value.z,1)
  assert.equal(fx.flares.visible,false)
  fx.emit('blast',{x:0,z:4,blast:3.9,time:1.26})
  draw(1.27)
  assert.equal(fx.blasts.children.length,2)
  assert.equal(fx.flares.visible,true)
})

test('motion preference reduces the burst, and a busy scene stays bounded and clears',()=>{
  const {fx,hit,rocks,draw}=fixture()
  fx.emit('spark',hit)
  const count=rocks.chips.geometry.instanceCount
  fx.clear()
  fx.reducedMotion=true
  fx.emit('spark',hit)
  assert.ok(rocks.chips.geometry.instanceCount>0&&rocks.chips.geometry.instanceCount<count)
  for(let i=0;i<240;i++)fx.emit('spark',{...hit,eventId:i,rockId:i})
  draw(1.02)
  assert.equal(rocks.marks.length,rocks.uniforms.pits.value.length)
  for(const mesh of [rocks.chips,rocks.dust]){
    assert.equal(mesh.geometry.instanceCount,mesh.geometry.attributes.origin.count)
  }
  fx.clear()
  assert.equal(rocks.marks.length,0)
  assert.equal(rocks.uniforms.pitCount.value,0)
  assert.equal(rocks.dust.visible||rocks.chips.visible,false)
  assert.equal(rocks.children.length,2)
})
