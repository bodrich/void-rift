import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {lighting,sunlight,sunRadius,projectSun} from '../src/lighting.js'
import {rockMesh} from '../src/geology.js'
import {shipyard} from '../src/yard.js'
import {shield,REFRACTION_LAYER} from '../src/shield.js'
import {Battle} from '../src/battle.js'
import {Ordnance} from '../src/ordnance.js'
import {rayState} from '../src/rays.js'
import {renderTransients,sounds} from '../src/timbre.js'

test('the solar meter tracks the physical source, lens, view offset and frustum',()=>{
  const cam=new T.PerspectiveCamera(44,16/9,.36,1800)
  cam.position.set(0,23.6,20.5)
  cam.lookAt(0,0,4)
  cam.updateMatrixWorld()
  const uv=new T.Vector3(),size=new T.Vector2()
  projectSun(cam,uv,size)
  const projected=sunlight.clone().project(cam)
  assert.equal(uv.z,1)
  assert.ok(Math.abs(uv.x-(.5+.5*projected.x))<1e-7)
  assert.ok(Math.abs(uv.y-(.5+.5*projected.y))<1e-7)
  assert.ok(Math.abs(size.y*size.x-.5*sunRadius*cam.projectionMatrix.elements[5])<1e-6)
  const x=uv.x
  cam.setViewOffset(1920,1080,96,0,1920,1080)
  projectSun(cam,uv,size)
  assert.ok(Math.abs(uv.x-x+.05)<1e-6)
  cam.lookAt(sunlight.clone().negate())
  cam.updateMatrixWorld()
  projectSun(cam,uv,size)
  assert.equal(uv.z,0)
  assert.equal(size.x,0)
  projectSun(new T.OrthographicCamera(),uv,size)
  assert.equal(uv.z,0)
})

test('asteroid displacement is stable across complete meshes, with no split triangle edges',()=>{
  const stone=rockMesh(7.14,8),again=rockMesh(7.14,8)
  const p=stone.getAttribute('position'),n=stone.getAttribute('normal')
  assert.deepEqual(p.array,again.getAttribute('position').array)
  const seams=new Map()
  for(let i=0;i<p.count;i++){
    const a=new T.Vector3().fromBufferAttribute(p,i)
    const key=[n.getX(i),n.getY(i),n.getZ(i)].join('/')
    assert.ok(a.length()>.59&&a.length()<1.43)
    if(seams.has(key))assert.ok(a.distanceTo(seams.get(key))<1e-6)
    else seams.set(key,a)
  }
  assert.ok(seams.size<p.count/3)
})

test('the yard and traffic stay below the flight plane and freeze at the same simulation time',()=>{
  const yard=shipyard({value:0},new T.Texture())
  const [frame,lamps,...cars]=yard.children
  assert.equal(frame.material.uniforms.warmth,lighting.warmth)
  assert.ok(lamps.geometry.attributes.position.count>300)
  assert.equal(cars.length,3)
  const at=t=>{
    yard.userData.animate(t)
    yard.updateMatrixWorld(true)
    return cars.map(car=>car.getWorldPosition(new T.Vector3()))
  }
  const a=at(4.2),b=at(16.5)
  assert.deepEqual(a,at(4.2))
  assert.ok(a.every((p,i)=>p.y<0&&p.distanceTo(b[i])>2))
  assert.ok(new T.Box3().setFromObject(yard).max.y<0)
})

test('the refraction pass shares the shield wave and is absent from the normal camera layer',()=>{
  const lensUniforms={sceneDepth:{value:new T.Texture()},invSize:{value:new T.Vector2()}}
  const bubble=shield(true,{lensUniforms})
  const [optical]=bubble.children
  assert.ok(!optical.layers.test(bubble.layers))
  assert.ok(optical.layers.isEnabled(REFRACTION_LAYER))
  assert.equal(optical.geometry,bubble.geometry)
  assert.equal(optical.material.uniforms.fronts,bubble.material.uniforms.fronts)
  assert.equal(optical.material.uniforms.sceneDepth,lensUniforms.sceneDepth)
})

test('a rupture starts at the failed section, launches delayed discharges and clears on restart',()=>{
  const fx=new Ordnance(new T.Texture())
  const [target]=new Battle().enemies
  target.burns.push({x:.83,z:1.16})
  fx.explode(target)
  const wreck=fx.wreckage.children[0]
  assert.equal(wreck.material.uniforms.breach.value.x,.83)
  assert.equal(wreck.material.uniforms.breach.value.z,1.16)
  assert.equal(fx.blasts.children.length,6)
  const advance=time=>fx.update({time,resultTime:0,shots:[]})
  advance(.01)
  assert.equal(fx.blasts.children.filter(b=>b.visible).length,1)
  advance(.49)
  assert.ok(fx.blasts.children.filter(b=>b.visible).length>=5)
  assert.ok(rayState.localLights.value.some(v=>v.w>1))
  const age=wreck.material.uniforms.age.value
  advance(.49)
  assert.equal(wreck.material.uniforms.age.value,age)
  fx.clear()
  assert.ok(!wreck.visible)
  assert.ok(fx.blasts.children.every(b=>!b.visible))
  assert.ok(rayState.localLights.value.every(v=>v.w===0))
})

test('the procedural bank has finite normalised PCM, silent boundaries and different takes',()=>{
  const bank=new Map()
  renderTransients((key,pcm,rate)=>{
    let max=0,energy=0
    for(const x of pcm){
      max=Math.max(max,Math.abs(x))
      energy+=x*x
    }
    assert.equal(rate,32000)
    assert.equal(max,1)
    assert.ok(Math.abs(pcm[0])<.00001&&Math.abs(pcm.at(-1))<.00001)
    assert.ok(energy/pcm.length>.001&&energy/pcm.length<.15)
    bank.set(key,pcm)
  })
  assert.equal(bank.size,15)
  for(const pool of Object.values(sounds)){
    for(const key of pool)assert.ok(bank.has(key))
    assert.notDeepEqual(bank.get(pool[0]),bank.get(pool[1]))
  }
})
