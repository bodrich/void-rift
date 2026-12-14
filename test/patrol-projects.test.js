import test from 'node:test'
import assert from 'node:assert/strict'
import {Ray,Vector3} from 'three'
import {frames,envelope} from '../src/patrol.js'
import {patrolProjects,patrolProfiles,projectsByClass} from '../src/patrol-profiles.js'
import {hull} from '../src/battle.js'
import {configureRaider} from '../src/patrol-combat.js'
import {patrolHull,patrolMemory,patrolPart,ship,syncDamage,reserveWreck} from '../src/hulls.js'
import {addBarrels} from '../src/hardware.js'
import {projectRole} from '../src/patrol-project-yard.js'
import {bowBarrel} from '../src/patrol-yard.js'
import {fitPatrolModel,freePatrolModel} from '../src/patrol-model.js'
import {ready} from '../src/traverse.js'
import {Traffic} from '../src/traffic.js'
import {covers,fromLocal,intercept} from '../src/flight.js'
import {fracture} from '../src/fracture.js'
import {FLEET} from '../src/fleet.js'

function actor(p,model='bullet',gun=frames[p.classId].fronts[0]){
  const {classId,id}=p,{kind,slots}=frames[classId]
  const guns=classId==='corvette'||classId==='scout'?[gun,gun]:[gun]
  const kit={classId,role:'escort',guns,turrets:Array(slots).fill(model)}
  return configureRaider(hull(kind,0,0,Math.PI),kit,id)
}
function contains(geometry,x,z){
  const p=geometry.attributes.position
  const ray=new Ray(new Vector3(x,7,z),new Vector3(0,-1,0))
  const [a,b,c,d]=Array.from({length:4},()=>new Vector3())
  for(let i=0;i<p.count;i+=3)if(ray.intersectTriangle(a.fromBufferAttribute(p,i),
    b.fromBufferAttribute(p,i+1),c.fromBufferAttribute(p,i+2),false,d))return true
  return false
}
function checkBounds(geo,e,x=0,z=0){
  const p=geo.attributes.position,limit=envelope[e.classId]/e.scale
  for(let i=0;i<p.count;i++){
    if(!(Math.hypot(x+p.getX(i),z+p.getZ(i))<=limit))assert.fail(e.projectId+' exceeds route envelope')
  }
}

test('46 · silhouettes, contact, shadow maps and fracture all follow the 40 drawings',()=>{
  const traffic=new Traffic()
  const beam=[]
  assert.deepEqual(Object.values(projectsByClass).map(a=>a.length),[16,10,8,6])
  for(const p of Object.values(patrolProjects)){
    const {classId,id}=p,e=actor(p)
    const near=patrolHull(e.kind,classId,false,id)
    const mid=patrolHull(e.kind,classId,false,id,false)
    const far=traffic.batches[id].geometry
    assert.ok(near.grid&&near.grid.userData.step>0)
    assert.notEqual(mid.geo,near.geo)
    assert.ok(near.geo.attributes.position.count>mid.geo.attributes.position.count)
    assert.ok(e.extent<=envelope[classId])
    assert.equal(e.sensorReach,-patrolProfiles[classId].nose*e.scale)
    assert.ok(Math.abs(e.r*2-p.beam*e.scale)<1e-8)
    for(const geo of [near.geo,mid.geo,far]){
      checkBounds(geo,e)
      geo.computeBoundingBox()
      const {min,max}=geo.boundingBox
      assert.ok(Math.abs((max.z-min.z)*e.scale*20-FLEET[classId].length)<.1,id)
    }
    assert.equal(near.pieces.length,7)
    assert.deepEqual(near.engines.map(({x,y,z,r})=>[x,y,z,r]),p.drives)
    assert.deepEqual(e.engines.map(({x,y,z,r})=>[x,y,z,r]),p.drives)
    assert.deepEqual(e.rcs.map(({x,y,z,r})=>[x,y,z,r]),p.rcs)
    for(const [x,,z] of p.bows)for(const gun of frames[classId].fronts){
      checkBounds(patrolPart('bow/'+gun,bowBarrel,gun).geometry,e,x,z)
    }
    if(p.cargoSeat)checkBounds(patrolPart('role/hauler',projectRole,'hauler').geometry,e,p.cargoSeat[0],p.cargoSeat[2])
    for(const mark of classId==='scout'?['courier']:classId==='cruiser'?['pole']:['relay','brace']){
      checkBounds(patrolPart('role/'+mark,projectRole,mark).geometry,e,p.bridgeSeat[0],p.bridgeSeat[2])
    }
    const [x,,z]=p.seams[0].at(-1)
    assert.ok(covers(e,fromLocal(e,{x,z}),.05*e.scale),id)
    const {vents}=fracture(near.geo,{x,z},e.scale)
    assert.ok(vents.length>0&&vents.every(o=>contains(near.geo,o.local.x,o.local.z)),id)
    beam.push(e.r*2)
  }
  assert.ok(new Set(beam).size>30)
})

test('46 · corners remain tangible and open docks stay open across LOD transitions',()=>{
  const t=new Traffic()
  for(const [id,x,v] of [['C03',0,0],['F02',1,1],['L03',0,-10],['L06',1.26,11],['S10',1.01,-2],['F07',0,29]]){
    const p=patrolProjects[id],z=p.zAt(v),e=actor(p)
    for(const geo of [t.batches[id].geometry,...[false,true].map(f=>patrolHull(e.kind,e.classId,false,id,f).geo)]){
      assert.ok(!contains(geo,x,z),id+' bridged opening')
    }
    assert.equal(covers(e,fromLocal(e,{x,z})),false,id)
  }
  const dock=actor(patrolProjects.C03)
  const start=fromLocal(dock,{x:-.8,z:-.5})
  assert.equal(intercept(start,1,0,dock,.094,1.6*dock.scale),Infinity)
  assert.ok(Number.isFinite(intercept(start,1,0,dock,.094,6*dock.scale)))
  const scout=actor(patrolProjects.S01)
  const wing=fromLocal(scout,{x:3.2,z:patrolProjects.S01.nose})
  assert.ok(covers(scout,wing,.05))
})

test('46 · all hardpoint combinations retain class sectors, empty seats and independent damage',()=>{
  const kinds=[null,'laser','bullet','missile']
  for(const p of Object.values(patrolProjects)){
    const {classId,id}=p,{slots,kind,fronts}=frames[classId]
    const base=hull(kind,0,0,0)
    const reference=configureRaider(hull(kind,0,0,0),{classId,role:'escort',
      guns:[fronts[0]],turrets:Array(slots).fill('bullet')})
    const locations=p.mounts.map(a=>a.join())
    assert.equal(new Set(locations).size,slots)
    const kits=[]
    for(let n=0;n<4**slots;n++){
      const turrets=Array.from({length:slots},(_,i)=>kinds[n>>2*i&3])
      if(turrets.filter(Boolean).length<(slots===5?2:slots?1:0))continue
      kits.push(turrets)
    }
    const bows=fronts.flatMap(g=>[
      ...(classId==='corvette'?[]:[[g]]),
      ...(p.bows.length===2?fronts.map(h=>[g,h]):[])
    ])
    for(const guns of bows)for(const turrets of kits){
      const e=configureRaider(base,{classId,role:'escort',guns,turrets},id)
      assert.equal(e.mass,reference.mass)
      assert.equal(e.yawRate,reference.yawRate)
      assert.equal(e.ports.length,guns.length)
      assert.equal(e.parts.length,7+turrets.filter(Boolean).length)
      for(const [i,t] of e.turrets.entries()){
        assert.equal(t.minYaw,reference.turrets[i].minYaw)
        assert.equal(t.maxYaw,reference.turrets[i].maxYaw)
        assert.equal(t.index,i)
        assert.equal(t.empty,!turrets[i])
        assert.equal([t.x,t.y,t.z].join(),locations[i])
      }
    }
  }
})

test('46 · attached turrets traverse the hull and stay inside the radius swept on the route',()=>{
  for(const model of ['laser','bullet','missile']){
    const barrels=patrolPart('check/'+model,addBarrels,{kind:model,damageLevel:1,rateLevel:1,color:0xff1234})
    const vertices=barrels.geometry.attributes.position
    for(const p of Object.values(patrolProjects)){
      const e=actor(p,model)
      const limit=envelope[p.classId]/e.scale
      for(const t of e.turrets){
        // The radius of every vertex is maximal either at a stop or where
        // it points radially outwards along the line through the socket.
        for(let i=0;i<vertices.count;i++){
          const x=vertices.getX(i),z=vertices.getZ(i)
          let a=Math.atan2(t.x,t.z)-Math.atan2(x,z)
          while(a<t.minYaw)a+=2*Math.PI
          while(a>t.maxYaw)a-=2*Math.PI
          const peak=a>=t.minYaw?[a]:[t.minYaw,t.maxYaw]
          for(const yaw of peak){
            const c=Math.cos(yaw),s=Math.sin(yaw)
            assert.ok(Math.hypot(t.x+x*c+z*s,t.z-x*s+z*c)<limit,p.id)
          }
        }
        // Other mounts have their own live obstruction checks. Isolate
        // this sector from them to detect static deck interference.
        const local={...e,turrets:[t]}
        for(let d=t.minYaw;d<t.maxYaw+.001;d+=Math.PI/180){
          t.yaw=d
          assert.ok(ready(local,t),[p.id,model,t.index,d,t.blockReason].join('/'))
        }
      }
    }
  }
})

test('46 · reuse never transfers broken modules or evicts an active wreck',()=>{
  const mesh=ship('scout'),a=actor(patrolProjects.S09),b=actor(patrolProjects.S10)
  fitPatrolModel(mesh,a)
  const first=mesh.geometry,release=reserveWreck(mesh)
  let disposed=0
  first.addEventListener('dispose',()=>disposed++)
  a.engines[0].hp=a.rcs[1].hp=0
  syncDamage(mesh,a)
  const u=mesh.material.uniforms
  assert.equal(u.nozzles.value[0].w,0)
  assert.equal(u.damaged.value[5],1)
  fitPatrolModel(mesh,b)
  syncDamage(mesh,b)
  assert.notEqual(mesh.geometry,first)
  assert.ok(u.damaged.value.every(d=>!d))
  assert.deepEqual(u.nozzles.value[0].toArray(),patrolProjects.S10.drives[0])
  function tour(){
    for(const p of Object.values(patrolProjects))for(const fine of [false,true]){
      patrolHull(frames[p.classId].kind,p.classId,false,p.id,fine)
      const {used,byteLimit}=patrolMemory()
      assert.ok(used<=byteLimit)
    }
  }
  tour()
  assert.equal(disposed,0)
  release()
  release()
  tour()
  assert.equal(disposed,1)
  assert.equal(patrolMemory().active,1)
  freePatrolModel(mesh)
  assert.equal(patrolMemory().active,0)
})
