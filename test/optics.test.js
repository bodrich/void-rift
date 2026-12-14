import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Plumes} from '../src/plumes.js'
import {driveOrigin,exhaust} from '../src/drive.js'
import {addressLights} from '../src/quest-scene.js'
import {GATE} from '../src/sector.js'
import {drift,phenomenon} from '../src/sector-life.js'
import {particles,setCloud} from '../src/anomaly-field.js'
import {Diffusion} from '../src/diffusion.js'
import {Optics} from '../src/optics.js'
import {driveLamp,rayState} from '../src/rays.js'
import {Battle} from '../src/battle.js'
import {Ordnance} from '../src/ordnance.js'
import {shield} from '../src/shield.js'
import {CuttingBeam,TractorBeam,salvageKit} from '../src/mining-fx.js'

const mount={x:0,y:0,z:0,r:.44,color:0x73eaff}
const near=(a,b,eps=1e-5)=>assert.ok(Math.abs(a-b)<eps,a+' vs '+b)
function path(hz,turn){
  const jet=new T.Object3D(),pilot={vx:0,vz:8,x:0,z:0}
  const trails=new Plumes([mount]),{attr,power}=trails.strips[0]
  for(let i=0;i<=hz*3;i++){
    const t=i/hz
    pilot.x=turn?8*Math.cos(t):0
    pilot.z=turn?8*Math.sin(t):8*t
    jet.position.set(pilot.x,0,pilot.z)
    jet.rotation.y=turn?-t:0
    trails.update(jet,pilot,t)
  }
  const before=attr.array.slice()
  trails.update(jet,pilot,3)
  assert.deepEqual(before,attr.array)
  if(!turn)near(attr.getZ(0)-attr.getZ(attr.count-2),6)
  pilot.thrust=0
  trails.update(jet,pilot,3.02)
  assert.equal(power.getX(0),0)
  assert.ok(power.getX(14)>0)
  pilot.thrust=1
  pilot.disabled=1
  trails.update(jet,pilot,3.05)
  assert.equal(power.getX(0),0)
  assert.ok(power.getX(14)>0)
  pilot.x=jet.position.x=120
  trails.update(jet,pilot,3.06)
  assert.equal(attr.getX(0),attr.getX(attr.count-2))
  assert.equal(trails.visible,false)
  return before
}

test('39.1 · fixed flight-time wake on a bank, straight, pause, outage and teleport',()=>{
  for(const turn of [false,true]){
    const a=path(120,turn)
    for(const hz of [30,60]){
      const b=path(hz,turn)
      a.forEach((x,i)=>near(x,b[i],.002))
    }
  }
})

test('boost ribbons stay parallel to banked nozzles during a hard turn despite sideways drift',()=>{
  const jet=new T.Object3D(),p={x:0,z:0,vx:12,vz:0,overdrive:true}
  jet.scale.setScalar(.505)
  const trails=new Plumes([-1,1].map(x=>({...mount,x,z:5})))
  for(let i=0;i<80;i++){
    jet.position.x=p.x=i*.2
    jet.rotation.set(.08,i*.04,-.3,'YXZ')
    trails.update(jet,p,i/60)
    for(const {mount:m,attr} of trails.strips){
      for(let j=0;j<attr.count;j++){
        const local=jet.worldToLocal(new T.Vector3().fromBufferAttribute(attr,j))
        near(local.x,m.x+(j%2-.5)*m.r*2.46)
        near(local.y,m.y)
        if(j>=attr.count-2)near(local.z,m.z+.054*m.r+9/jet.scale.z)
      }
    }
  }
})

test('39.1 · heat axis is the transformed area centroid of active bells only',()=>{
  const ship=new T.Object3D(),src=new T.Vector4(),axis=new T.Vector3()
  ship.material={uniforms:{drive:{value:new T.Vector2(2,0)}}}
  ship.userData.jets=[-1,1].map(x=>{
    const jet=exhaust(.5,new T.Color(0x87edff))
    jet.position.set(x,0,5)
    return jet
  })
  ship.position.set(5,0,21)
  ship.rotation.set(.1,2,.35,'YXZ')
  for(const scale of [.505,.7575,5.05]){
    ship.scale.setScalar(scale)
    const [a,b]=ship.userData.jets
    a.visible=b.visible=true
    driveOrigin(ship,src,axis)
    assert.ok(new T.Vector3().copy(src).distanceTo(ship.localToWorld(new T.Vector3(0,0,5)))<1e-5)
    near(src.w,2)
    a.visible=false
    driveOrigin(ship,src,axis)
    assert.ok(new T.Vector3().copy(src).distanceTo(ship.localToWorld(b.position.clone()))<1e-5)
    near(src.w,1)
    b.visible=false
    driveOrigin(ship,src,axis)
    assert.equal(src.w,0)
  }
})

test('39.2 · diffuse a constant signal with unit total weight, including the first expansion',()=>{
  const d=new Diffusion(T.HalfFloatType,''),q={},levels=new Map([[d.layers[0].read.texture,.25]])
  const renderer={setRenderTarget(target){this.dst=target.texture},render(){
    const u=q.material.uniforms
    assert.notEqual(this.dst,u.source.value)
    let value=levels.get(u.source.value)
    if(q.material===d.spread)value=value*u.sourceWeight.value+levels.get(u.detail.value)*u.weight.value
    levels.set(this.dst,value)
  }}
  d.render(renderer,null,q,0)
  near(levels.get(d.irradiance.value),.25)
  d.weights=[.092,.137,.193,.232,.254,1]
  d.render(renderer,null,q,0)
  near(levels.get(d.irradiance.value),.477)
})

test('39.3 · simultaneous player hits use two incoming sides, then a single ruptured front',()=>{
  const fx=new Ordnance(),g=new Battle((kind,object)=>fx.emit(kind,object))
  const p=g.player,b=shield(true),ship=new T.Object3D()
  const hit=(x,damage)=>g.damage(p,{x:p.x+x,z:p.z,height:.29,vx:-x*13,vz:0,damage,age:.13,kind:'pulse'})
  hit(1,8);hit(-1,8)
  b.userData.update(ship,p,.08)
  const u=b.material.uniforms
  assert.ok(u.fronts.value.every(v=>v.w<1))
  assert.equal(fx.impacts.active.length,2)
  hit(1,98);b.userData.update(ship,p,.14)
  assert.equal(u.rupture.value,1)
  assert.equal(u.fronts.value[1].w,1)
  b.userData.update(ship,p,.541)
  assert.ok(!b.visible)
})

test('39.4 · weather follows drift reversal and synchronized telemetry, with no incremental animation',()=>{
  const cloud=particles(),u=cloud.material.uniforms,z=phenomenon('Z',3,0,0)
  for(const t of [7.99,8,11.99,12,15,16,8]){
    const p={x:4,z:5,vx:0,vz:0}
    setCloud(cloud,z,t)
    drift([z],p,t,.1)
    assert.equal(Math.sign(p.vx),u.signX.value)
    near(u.phase.value,t%12)
    near(u.time.value,t)
  }
})

test('39.4 · address lamps lie in the vertical aperture with different pulse counts',()=>{
  for(const [address,expected] of [['solveig',2],['cinnabar',4]]){
    const peaks=[]
    addressLights({box(x,y,z,w,h,d,c,gain){
      near(Math.hypot(x-GATE.x,y),20.92)
      near(z,GATE.z)
      peaks.push(gain)
    }},{address},1.4)
    const maxima=peaks.filter((v,i)=>v>2&&v>peaks[i-1]&&v>peaks[i+1])
    assert.equal(maxima.length,expected)
  }
})

test('39.4 · the cutting ribbon dies first, pickup leaves only the receiver light',()=>{
  const cut=new CuttingBeam(new T.Texture()),grab=new TractorBeam(new T.Texture())
  const a=new T.Vector3(0,-.5,0),b=new T.Vector3(4,0,2)
  cut.aim(a,b,2,.7,false)
  cut.cool(2.04)
  assert.ok(cut.visible&&!cut.children[0].visible)
  cut.cool(2.22)
  assert.ok(!cut.visible)
  grab.aim(a,b,2,.4,true,1)
  const u=grab.beam.material.uniforms
  assert.deepEqual(u.source.value,a)
  assert.deepEqual(u.target.value,b)
  assert.ok(grab.beam.material.depthTest&&u.clock.value>0)
  grab.receive(a,.05,1)
  assert.ok(grab.visible&&!grab.beam.visible&&!grab.flare.visible)
  grab.receive(a,.31,1)
  assert.ok(!grab.visible)
})

test('45.3 · the hull occludes the tow cable and an aborted lock drains from the receiver without a pickup flash',()=>{
  const grab=new TractorBeam(new T.Texture())
  const a=new T.Vector3(0,-.51,0),b=new T.Vector3(0,.23,-6)
  const u=grab.beam.material.uniforms
  grab.interrupt(0)
  assert.ok(!grab.visible)
  const bank=new T.Quaternion().setFromEuler(new T.Euler(-.08,.9,.34,'YXZ'))
  grab.aim(a,b,1,.3,false,.505,bank)
  assert.deepEqual(u.keel.value,new T.Vector3(0,-1,0).applyQuaternion(bank))
  for(const reduced of [false,true]){
    grab.aim(a,b,2,.3,reduced,.505)
    assert.ok(grab.beam.geometry.parameters.widthSegments>=16)
    assert.ok(grab.beam.material.depthTest&&grab.hatch.visible)
    assert.deepEqual(u.keel.value,new T.Vector3(0,-1,0))
    assert.ok(u.dip.value>.45)
    near(u.release.value,0)
    grab.interrupt(2.07)
    near(u.release.value,.5)
    near(grab.flare.material.opacity,.25)
    assert.ok(grab.visible&&grab.beam.visible&&!grab.hatch.visible)
    grab.interrupt(2.15)
    assert.ok(!grab.visible)
    grab.aim(a,b,3,1,reduced,.505)
    near(u.release.value,0)
    near(u.dip.value,0)
    near(grab.flare.material.opacity,1)
    grab.receive(a,.09,.505)
    assert.ok(grab.visible&&grab.hatch.visible&&!grab.beam.visible)
    grab.interrupt(3.1)
    assert.ok(!grab.visible)
  }
})

test('45.3 · sharp crystal, thin scrap and reinforced case share local light slots but no stale pickup highlight',()=>{
  const {geometries,material}=salvageKit()
  const size=key=>{
    const obj=geometries[key]
    obj.computeBoundingBox()
    return obj.boundingBox.getSize(new T.Vector3())
  }
  assert.ok(size('panel').y<.15&&size('container').y>.5&&size('scheelite').y>.65)
  const u=material.uniforms
  assert.equal(u.localLights,rayState.localLights)
  assert.equal(u.passAxis,rayState.passAxis)
  assert.deepEqual([u.claw.value.w,u.transfer.value.w],[0,0])
  assert.notEqual(u.claw.value,u.transfer.value)
})

test('39.5 · reduced motion suppresses all projection shifts without replay on return',()=>{
  const o=new Optics({getContext:()=>({getInternalformatParameter:()=>[]}),extensions:{has:()=>false}})
  const view={hero:new T.Object3D(),camera:new T.PerspectiveCamera(),w:1280,h:720,center:new T.Vector3(),
    bubble:{visible:true},enemies:new Map(),fire:{impacts:{active:[]}},inclination:46,
    project:(x,z)=>({x,y:z,px:12,depth:24})}
  const p={vx:9,vz:2,thrust:1}
  driveLamp.driveSource.value.set(640,360,0,1)
  driveLamp.exhaustAxis.value.set(0,0,1)
  o.shock({x:0,z:0},1)
  o.update(view,p,.02)
  assert.ok(o.wake.w&&o.pulse.w&&o.speed.value)
  view.reducedMotion=true
  o.update(view,p,.04)
  assert.deepEqual([o.wake.w,o.pulse.w,o.speed.value,o.contact.w,o.refractShield.value],[0,0,0,0,false])
  view.reducedMotion=false
  o.update(view,p,.06)
  assert.equal(o.pulse.w,0)
  assert.ok(o.wake.w)
  driveLamp.driveSource.value.w=0
  o.update(view,p,.08)
  assert.equal(o.wake.w,0)
})
