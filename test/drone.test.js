import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Object3D,Texture,Vector3} from 'three'
import {companionDrone,flyDrone} from '../src/drone.js'

test('the compact escort has one central drive and stays to starboard through a turn',()=>{
  const drone=companionDrone(new Texture()),hero=new Object3D()
  const {engines,jet,beacon}=drone.userData
  assert.equal(engines.length,1)
  assert.equal(engines[0].x,0)
  assert.ok(jet.position.z>0&&jet.position.x===0)
  hero.position.set(9,0,4)
  hero.scale.setScalar(.505)
  const clip=new Vector3()
  hero.material={uniforms:{warpPlane:{value:clip}}}
  for(const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2]){
    hero.rotation.set(.07,yaw,.3,'YXZ')
    flyDrone(drone,hero,1,{omega:1,flame:1})
    const delta=drone.position.clone().sub(hero.position)
    assert.ok(delta.x*Math.cos(yaw)-delta.z*Math.sin(yaw)>3)
    assert.ok(delta.length()<4.6)
  }
  clip.set(0,1,-12)
  flyDrone(drone,hero,2,{})
  assert.ok(drone.material.uniforms.warpPlane.value.equals(clip))
  assert.equal(beacon.material.opacity,0)
  assert.equal(jet.visible,false)
  clip.set(0,0,0)
  flyDrone(drone,hero,3,{})
  assert.ok(jet.visible&&beacon.material.opacity>0)
  hero.visible=false
  flyDrone(drone,hero,4,{})
  assert.equal(drone.visible,false)
})

test('D-01 uses side pairs for strafing, opposite diagonals for yaw and bow jets for braking',()=>{
  const drone=companionDrone(new Texture()),hero=new Object3D()
  hero.material={uniforms:{warpPlane:{value:new Vector3()}}}
  const {rcs,jet}=drone.userData
  assert.equal(rcs.length,6)
  for(const port of rcs){
    const direction=new Vector3(0,0,1).applyQuaternion(port.jet.quaternion)
    assert.ok(direction.distanceTo(new Vector3(port.dx,0,port.dz))<1e-6)
    assert.ok(port.jet.position.equals(new Vector3(port.x,port.y,port.z)))
  }
  function check(command,expected){
    flyDrone(drone,hero,1,command)
    const active=rcs.filter(p=>p.jet.visible)
    assert.equal(active.length,expected?2:0)
    for(const port of active){
      assert.ok(expected(port))
      assert.ok(port.beacon.visible&&port.jet.material.uniforms.power.value>0)
    }
  }
  for(const sign of [-1,1]){
    check({lateral:sign},p=>p.dx===-sign)
    check({torque:sign},p=>p.dx===-sign*Math.sign(p.z))
  }
  check({thrust:-1},p=>p.dz===-1)
  assert.equal(jet.visible,false)
  check({thrust:1,flame:1})
  assert.ok(jet.visible)
  check({})
})

test('warp clips the two sides of the escort independently, without touching another instance',()=>{
  const drone=companionDrone(new Texture()),other=companionDrone(new Texture())
  const hero=new Object3D(),clip=new Vector3()
  hero.material={uniforms:{warpPlane:{value:clip}}}
  const command={torque:1}
  flyDrone(drone,hero,0,command)
  clip.set(1,0,-drone.position.x)
  flyDrone(drone,hero,0,command)
  const active=drone.userData.rcs.filter(p=>p.jet.visible)
  assert.equal(active.length,1)
  assert.equal(active[0].dx,1)
  assert.ok(other.userData.rcs.every(p=>!p.jet.visible&&!p.beacon.visible))
  clip.set(0,0,0)
  flyDrone(drone,hero,0,command)
  assert.equal(drone.userData.rcs.filter(p=>p.jet.visible).length,2)
})
