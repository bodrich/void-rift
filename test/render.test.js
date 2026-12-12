import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Resolution} from '../src/resolution.js'
import {ship,syncMounts} from '../src/hulls.js'
import {MOUNTS} from '../src/battle.js'
import {rayState} from '../src/rays.js'
import {Wreckage} from '../src/wreckage.js'
import {Detonations} from '../src/detonation.js'

test('the three hulls have separate 3D grids with opaque and emissive surfaces',()=>{
  const volumes=new Set()
  for(const kind of Object.keys(MOUNTS)){
    const model=ship(kind)
    const u=model.material.uniforms
    const grid=u.hullGrid.value
    assert.ok(grid.isData3DTexture && u.scanHull.value)
    assert.equal(u.tracing,rayState.tracing)
    assert.equal(model.userData.mounts.length,MOUNTS[kind].length)
    volumes.add(grid)
    const {data,width,height,depth}=grid.image
    assert.equal(data.length,4*width*height*depth)
    let plating=0,lights=0
    for(let i=3;i<data.length;i+=4){
      if(data[i]===128)plating++
      if(data[i]===255)lights++
    }
    assert.ok(plating>1000 && lights>10)
    assert.ok(plating+lights<width*height*depth/2)
  }
  assert.equal(volumes.size,3)
})

test('shared grids have independent moving shadows and scorch marks',()=>{
  const a=ship('player'),b=ship('player')
  const ua=a.material.uniforms,ub=b.material.uniforms
  assert.equal(a.userData.engines.length,4)
  assert.equal(ua.hullGrid.value,ub.hullGrid.value)
  assert.equal(ua.pivotCount.value,3)
  const pivot=a.userData.mounts[2]
  pivot.rotation.y=1
  pivot.translateZ(.125)
  syncMounts(a)
  assert.equal(ua.pivots.value[2].w,1)
  assert.equal(ua.pivots.value[2].x,pivot.position.x)
  assert.equal(ub.pivots.value[2].w,Math.PI)
  assert.notEqual(ua.scars.value,ub.scars.value)
})

test('destruction reuses the actual geometry and separates rigid assemblies',()=>{
  const wrecks=new Wreckage()
  const v={kind:'scout',x:3,z:-1,scale:.46,angle:.78,pitch:0,bank:0,vx:2,vz:-1}
  wrecks.destroy(v)
  const [wreck]=wrecks.children
  assert.equal(wreck.geometry,ship(v.kind).geometry)
  const {assembly,position}=wreck.geometry.attributes
  assert.equal(assembly.count,position.count)
  const ids=new Set()
  for(let i=0;i<assembly.count;i+=3){
    const seed=assembly.getW(i)
    ids.add(seed)
    assert.equal(seed,assembly.getW(i+1))
    assert.equal(seed,assembly.getW(i+2))
  }
  assert.ok(ids.size>10)
  wrecks.update(.5)
  assert.equal(wreck.position.x,4)
  assert.equal(wreck.position.z,-1.5)
  wrecks.update(7)
  assert.equal(wreck.visible,false)
})

test('secondary explosions respect their delay and reset between flights',()=>{
  const blasts=new Detonations()
  blasts.ignite({x:1,z:0},3,1,.15)
  blasts.advance(.05)
  assert.equal(blasts.children[0].visible,false)
  blasts.advance(.15)
  assert.equal(blasts.children[0].visible,true)
  blasts.ignite({x:2,z:0},3,1,.15)
  blasts.clearBursts()
  blasts.advance(.3)
  assert.ok(blasts.children.every(b=>!b.visible))
})

test('resolution scaling waits for sustained load and recovers with headroom',()=>{
  const quality=new Resolution()
  const simulate=(frames,dt)=>{for(let i=0;i<frames;i++)quality.sample(dt)}
  simulate(180,1/30)
  quality.sample(.35)
  assert.equal(quality.scale,1)
  simulate(90,1/24)
  assert.equal(quality.scale,1)
  simulate(60,1/10)
  assert.ok(quality.scale<1)
  simulate(600,1/5)
  assert.equal(quality.scale,.58)
  simulate(2200,1/60)
  assert.equal(quality.scale,1)
})

test('the drive light matches the actual nozzle positions and has independent power per ship',()=>{
  for(const name of Object.keys(MOUNTS)){
    const a=ship(name),b=ship(name)
    const u=a.material.uniforms
    assert.equal(u.engineCount.value,a.userData.engines.length)
    for(const [i,m] of a.userData.engines.entries()){
      assert.deepEqual(u.nozzles.value[i].toArray(),[m.x,m.y,m.z,m.r])
    }
    u.drive.value.set(1.9,4)
    assert.equal(b.material.uniforms.drive.value.x,0)
  }
})
