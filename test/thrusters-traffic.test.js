import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Group,Frustum,Vector4} from 'three'
import {Atlas} from '../src/atlas.js'
import {Traffic,detailLevel,cameraFrustum,inFrame,screenSpan} from '../src/traffic.js'
import {pilotHull} from '../src/battle.js'
import {distance,integrate} from '../src/flight.js'
import {START,BY_ID} from '../src/sector.js'
import {SectorBattle} from '../src/simulation.js'
import {createCampaign,getLoadout} from '../src/inventory.js'
import {Mining} from '../src/mining.js'
import {validProfile} from '../src/profile.js'
import {restore} from '../src/systems.js'

const pilot=(ship='frigate')=>pilotHull(getLoadout({...createCampaign(),ship}),0,0,0)
const active=p=>p.rcs.flatMap(({power,index})=>power>.32?[index]:[])
const world=(ship='dreadnought',c={...createCampaign(),seed:5,ship,docked:false})=>{
  const g=new SectorBattle(undefined,getLoadout(c),c)
  g.mining=new Mining(g)
  return g
}
test('Q E A D S, combined movement and X drive the ports opposite each acceleration',()=>{
  for(const ship of ['frigate','scout','corvette','cruiser','dreadnought']){
    for(const [lateral,yaw,reverse,brake,vx,vz,expected] of [
      [-1,0,0,false,0,0,[3,4]],[1,0,0,false,0,0,[0,1]],[0,1,0,false,0,0,[1,3]],[0,-1,0,false,0,0,[0,4]],
      [0,0,-1,false,0,0,[2,5]],[-1,1,0,false,0,0,[3]],[1,-1,0,false,0,0,[0]],
      [0,0,0,true,2,0,[0,1]],[0,0,0,true,-2,0,[3,4]],[0,0,0,true,0,2,[2,5]],[0,0,0,true,0,-2,[]]
    ]){
      const p=pilot(ship)
      Object.assign(p,{vx,vz})
      integrate(p,.14,reverse,yaw,lateral,brake,false)
      assert.deepEqual(active(p),expected,ship+' '+[lateral,yaw,reverse,brake,vx,vz])
      if(vz<0)assert.ok(p.thrust>0)
    }
    const p=pilot(ship)
    integrate(p,.33,0,1,0,false,false)
    integrate(p,.14,0,0,0,false,false)
    assert.deepEqual(active(p),[0,4],ship+' counter-torque')
  }
})
test('loss of one right-hand impulse halves acceleration and survives a save, docking and repair',()=>{
  const a=pilot(),b=pilot()
  a.rcs[0].hp=0
  for(const p of [a,b])integrate(p,.15,0,0,1,false,false)
  assert.equal(a.vx*2,b.vx)
  assert.deepEqual(active(a),[1])
  a.rcs[1].hp=0
  integrate(a,.01,0,0,1,false,false)
  assert.equal(a.rcs[1].power,0)
  const game=world('frigate')
  game.player.rcs[0].hp=0
  game.snapshot()
  assert.ok(validProfile(game.campaign))
  const loaded=world('frigate',structuredClone(game.campaign))
  const p=loaded.player
  assert.equal(p.rcs[0].hp,0)
  assert.deepEqual(p.rcs.map(o=>o.index),[0,1,2,3,4,5])
  loaded.step(.15,{strafe:1})
  assert.deepEqual(active(p),[1])
  loaded.step(.02,{docking:true})
  assert.ok(p.rcs.every(o=>!o.power))
  p.loadout.repair={delay:0,regen:50,service:50}
  restore(p,1)
  assert.ok(p.rcs[0].hp>0)
  integrate(p,.15,0,0,1,false,false)
  assert.deepEqual(active(p),[0,1])
})
function viewAt(p,w,h,inclination,range,bearing=0){
  const camera=new PerspectiveCamera(44,w/h,.36,1800)
  const r=range*(p.scale/.505)*Math.max(1,h/w),rad=inclination*Math.PI/180
  const arm=r*Math.cos(rad)
  camera.position.set(p.x+Math.sin(bearing)*arm,r*Math.sin(rad),p.z+Math.cos(bearing)*arm)
  camera.lookAt(p.x,0,p.z)
  camera.updateMatrixWorld()
  return {camera,w,h}
}
test('S1 to R3, the same remote patrol remains visible during the entire transition to local simulation',()=>{
  const g=world(),p=g.player,e=g.groupsById.R3.members[0],traffic=new Traffic()
  const contact=(distance(START,e)-44-p.extent-e.sensorReach)*20
  for(let m=Math.floor(contact)-179;m<=contact+179;m++){
    const f=m/(distance(START,e)*20)
    p.x=START.x+(e.x-START.x)*f;p.z=START.z+(e.z-START.z)*f
    g.populate()
    const result=traffic.update(viewAt(p,1280,720,55,28.8),g).get(e)
    assert.ok(result?.light>0)
    assert.equal(g.enemies.includes(e),m>contact)
    assert.equal(e.id,'R3-1-1')
    assert.equal(g.groupsById.R3.state,'patrol')
  }
})
test('visibility follows the frustum and projected size rather than the target array or hull class',()=>{
  const traffic=new Traffic()
  for(const key of ['dreadnought','cruiser','dreadnought-guard-arc','cruiser-line-arc','frigate']){
    const g=world(key),p=g.player
    for(const [w,h] of [[1280,720],[2560,1080],[390,844]]){
      for(const t of [15,46,79])for(const r of [10,28.8,53]){
        const view=viewAt(p,w,h,t,r),planes=cameraFrustum(view.camera)
        const map=traffic.update(view,g)
        for(const group of g.groups)for(const e of group.members){
          assert.equal(map.has(e),inFrame(planes,e))
          if(!map.has(e))continue
          const {pixels,light,fade}=map.get(e)
          assert.equal(pixels,screenSpan(view.camera,h,e))
          assert.ok(Number.isFinite(pixels))
          if(pixels>=2)assert.equal(light,1)
          if(pixels>=47)assert.equal(fade,1)
        }
      }
    }
  }
  assert.equal(detailLevel(32,false).full,false)
  assert.equal(detailLevel(32,true).full,true)
  assert.equal(detailLevel(30,true).full,false)
})
test('V12 recomputing traffic with the photo camera restores an offscreen contact without advancing time',()=>{
  const g=world('frigate'),e=g.groupsById.R3.members[0],traffic=new Traffic()
  Object.assign(g.player,{x:e.x+27,z:e.z})
  g.populate()
  const local=[...g.enemies]
  const sample=range=>traffic.update(viewAt(g.player,1280,720,46,range),g).get(e)
  assert.equal(sample(28.8),undefined)
  assert.ok(sample(53)?.full)
  assert.equal(sample(28.8),undefined)
  assert.equal(g.time,0)
  assert.deepEqual(g.enemies,local)
})
test('V01–V03 distant port, ruins, field debris and rock stay visible across the former distance cutoffs',()=>{
  const g=world(),p=g.player
  const q=g.rocks.find(r=>r.id==='Y5-1')
  const atlas={edge:{material:{}},metal:{uniforms:{cover:{value:new Vector4()}}},tug:{},planes:new Frustum(),
    landmarks:['B3','P4','Y5'].map(id=>{
      const obj=BY_ID[id],group=new Group()
      group.position.set(obj.x,id==='B3'?-8:0,obj.z)
      return {group,id,animate:id==='Y5'?null:()=>{}}
    }),stones:new Map()}
  const rock=new Group()
  rock.position.set(q.x,0,q.z)
  rock.scale.setScalar(q.r)
  atlas.stones.set(q.id,rock)
  for(const [target,dx] of [
    [atlas.landmarks[0].group,267],[atlas.landmarks[1].group,-270],
    [atlas.landmarks[2].group,126],[rock,180]
  ]){
    for(const offset of [-.025,.025]){
      Object.assign(p,{x:target.position.x+dx+offset,z:target.position.z})
      const check=range=>Atlas.prototype.update.call(atlas,g,viewAt(p,1280,720,79,range).camera,0)
      check(53)
      assert.ok(target.visible)
      p.x+=Math.sign(p.x-target.position.x)*54
      check(10)
      assert.equal(target.visible,false)
    }
  }
})

test('43 | a damaged engine, reverse braking, yaw and a save on the coast',()=>{
  const g=world('frigate'),p=g.player
  Object.assign(p,{angle:0,vx:0,vz:11.5})
  p.engines[0].hp=0
  g.pilot(.05,{throttle:1,steer:1,strafe:1})
  assert.ok(p.feed===1&&p.emission===.42&&p.omega>0)
  assert.ok(p.rcs.some(j=>!j.dz&&j.power>0))
  g.snapshot()
  const h=world('frigate',structuredClone(g.campaign))
  for(const b of [g,h])b.pilot(.01,{throttle:1})
  assert.equal(h.player.vz,p.vz)
  assert.equal(h.player.emission,p.emission)
  for(const e of p.engines)e.hp=0
  g.pilot(.01,{throttle:1,boost:true})
  assert.equal(p.flame+p.emission+p.refraction,0)
  assert.equal(p.overdrive,false)
  g.pilot(.1,{throttle:-1})
  assert.ok(p.rcs.filter(j=>j.dz).every(j=>j.power>0))
  const reverse=pilot()
  reverse.vz=-5
  integrate(reverse,.1,0,0,0,true,false)
  assert.ok(reverse.flame>1&&reverse.vz>-5)
})

test('43 | a turn does not restart the flame ramp, a saved overspeed coasts without reverse jets',()=>{
  const g=world('frigate'),p=g.player,step=1/120
  Object.assign(p,{angle:0,vx:0,vz:7.55})
  for(let j=0;j<180;j++)g.pilot(step,{throttle:1,steer:.2})
  assert.ok(p.flameTime>.1)
  assert.ok(Math.abs(p.flame-p.flameGoal)<1e-8)
  Object.assign(p,{angle:.34,vx:11.83*Math.sin(.34),vz:11.83*Math.cos(.34),omega:0})
  g.snapshot()
  const copy=world('frigate',structuredClone(g.campaign)),q=copy.player
  for(let i=0;i<360;i++){
    const input={throttle:i%2,steer:i<12?.1:0}
    g.pilot(step,input)
    copy.pilot(step,input)
    assert.ok(distance(q,p)<1e-8&&Math.hypot(q.vx-p.vx,q.vz-p.vz)<1e-8)
    assert.ok(!q.rcs.some(r=>r.dz&&r.power))
  }
})
