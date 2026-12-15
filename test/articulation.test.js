import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {fullLoadout} from './loadout.js'
import {MODULE_MAX} from '../src/equipment.js'
import {ship,poseMount,syncMounts} from '../src/hulls.js'
import {systems} from '../src/systems.js'
import {fitTurrets,muzzle} from '../src/traverse.js'
import {deckProfile} from '../src/clearance.js'
import {pickHull} from '../src/targeting.js'
import {Breakaway} from '../src/breakaway.js'

const deg=Math.PI/180
test('the deck height map includes upgraded emitters and stops at its bounds',()=>{
  const fit=fullLoadout(),base=deckProfile('player',fit)
  const tower=base.height(0,.46,.3)
  assert.ok(base.bridge(0,.46)&&tower>1.7)
  assert.equal(base.height(8,0),0)
  assert.equal(base.height(-8,0),0)
  for(const [item,z,track] of [[fit.shield,-2.22,'regenLevel'],[fit.repair,-1.09,'delayLevel']]){
    const height=deck=>deck.height(0,z,.48)
    for(const key of ['level','moduleLevel',track]){
      item[key]=3
      assert.ok(height(deckProfile('player',fit))>height(base),key)
      item[key]=1
      assert.equal(height(deckProfile('player',fit)),height(base))
    }
  }
})

test('the swept 3D barrel vertices clear the actual deck, including the full recoil stroke',()=>{
  const vertex=new T.Vector3()
  const mounts=['laser','bullet','missile']
  let raised=false
  for(const kind of ['player','heavy','scout']){
    for(let cycle=0;cycle<(kind==='player'?3:1);cycle++){
      const fit=kind==='player'?fullLoadout():undefined
      if(fit){
        fit.shield.level=fit.repair.level=fit.engine.level=3
        fit.turrets.forEach((item,i)=>Object.assign(item,{kind:mounts[(i+cycle)%3],damageLevel:MODULE_MAX,rateLevel:MODULE_MAX}))
      }
      const hull=ship(kind,fit)
      const body=fitTurrets({kind,angle:0,...systems(kind,1,0,fit)},fit)
      for(const t of body.turrets){
        const mount=hull.userData.mounts[t.index],barrel=mount.userData.barrel
        const pos=barrel.geometry.attributes.position
        let gap=Infinity
        for(let j=0;j<=36;j++){
          const yaw=T.MathUtils.lerp(t.minYaw,t.maxYaw,j/36)
          const pitch=t.liftAt(yaw)
          raised||=pitch>5*deg
          for(const kick of [0,1]){
            poseMount(mount,yaw,pitch,kick)
            hull.updateMatrixWorld()
            assert.deepEqual(mount.position.toArray(),[t.x,t.y,t.z])
            assert.equal(mount.rotation.x,0)
            for(let i=0;i<pos.count;i++){
              vertex.fromBufferAttribute(pos,i).applyMatrix4(barrel.matrixWorld)
              gap=Math.min(gap,vertex.y-t.deck.height(vertex.x,vertex.z))
            }
          }
        }
        assert.ok(gap>0,kind+' mount '+t.index+' clips the deck by '+(-gap))
      }
    }
  }
  assert.ok(raised)
})

test('elevated barrels remain pickable, cast raised shadows and leave the seat as one piece',()=>{
  const mesh=ship('scout')
  const body={kind:'scout',x:0,z:0,vx:0,vz:0,scale:1,angle:Math.PI,pitch:0,bank:0,hp:20,...systems('scout',1,Math.PI)}
  const [mount]=mesh.userData.mounts
  const {profile,barrel}=mount.userData
  poseMount(mount,.52,14*deg,.73)
  syncMounts(mesh)
  mesh.updateMatrixWorld()
  const shadow=mesh.material.uniforms.bore.value[0]
  assert.equal(shadow.x,14*deg)
  assert.ok(Math.abs(shadow.y-profile.muzzle+.73*profile.recoil)<1e-7)
  const point=barrel.localToWorld(new T.Vector3(.178,0,-1.139))
  const ray=new T.Raycaster(point.clone().add(new T.Vector3(0,5,0)),new T.Vector3(0,-1,0))
  const pick=pickHull(ray,new Map([[body,mesh]]),{x:0,z:0})
  assert.equal(pick.local.part,body.turrets[0])
  const broken=new Breakaway()
  broken.detach(body,body.turrets[0],mesh)
  const [piece]=broken.children
  assert.equal(piece.geometry.attributes.position.count,
    mount.geometry.attributes.position.count+barrel.geometry.attributes.position.count)
  const pos=piece.geometry.attributes.position
  const detached=new T.Vector3().fromBufferAttribute(pos,pos.count-1).add(piece.position)
  const original=barrel.geometry.attributes.position
  const before=new T.Vector3().fromBufferAttribute(original,original.count-1).applyMatrix4(barrel.matrixWorld)
  assert.ok(before.distanceTo(detached)<1e-5)
})


test('every firing port shares the rendered world pose on a banking frigate',()=>{
  const fit=fullLoadout()
  fit.turrets[1].kind='bullet'
  const body=fitTurrets({kind:'player',angle:1.45,pitch:.083,bank:-.31,scale:.505,x:-2,z:7,
    ...systems('player',.505,1.45,fit)},fit)
  const mesh=ship('player',fit)
  mesh.position.set(body.x,0,body.z)
  mesh.rotation.set(body.pitch,body.angle+Math.PI,body.bank,'YXZ')
  mesh.scale.setScalar(body.scale)
  for(const t of body.turrets){
    const mount=mesh.userData.mounts[t.index]
    t.yaw=t.home+.453
    t.kick=.643
    t.elevation=.259
    poseMount(mount,t.yaw,t.elevation,t.kick)
    for(const [index,local] of t.rig.ports.entries()){
      t.port=index
      const shot=muzzle(body,t)
      const origin=mount.userData.barrel.localToWorld(new T.Vector3().copy(local))
      assert.ok(origin.distanceTo(new T.Vector3(shot.x,shot.height,shot.z))<1e-7)
    }
  }
})
