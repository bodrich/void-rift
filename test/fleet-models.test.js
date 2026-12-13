import test from 'node:test'
import assert from 'node:assert/strict'
import {Color,Group,Matrix4,PerspectiveCamera,Ray,Sprite,Vector3} from 'three'
import {getLoadout} from '../src/inventory.js'
import {importSnapshot} from '../src/save-vault.js'
import {oldFleet} from '../scripts/fleet-fixture.mjs'
import {SectorBattle} from '../src/simulation.js'
import {deckProfile} from '../src/clearance.js'
import {hullGeometry,ship} from '../src/hulls.js'
import {frames} from '../src/patrol.js'
import {patrolProfiles} from '../src/patrol-profiles.js'
import {fitPatrolModel} from '../src/patrol-model.js'
import {Traffic,cameraFrustum} from '../src/traffic.js'
import {CivilianScene} from '../src/civilian-scene.js'
import {serviceCraft} from '../src/service-craft.js'
import {SignalScene} from '../src/signal-scene.js'
import {gapAngle,splitOffset,activeGate,sectorAngle,stonePositions} from '../src/signals.js'
import {spans} from '../src/signal-hulls.js'
import {turn,distance} from '../src/flight.js'
import {START} from '../src/sector.js'

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-5,x+' vs '+y)
function world(){
  const c=importSnapshot(oldFleet.exports.owner).data
  c.docked=false;c.seed=5
  delete c.world
  return new SectorBattle(()=>{},getLoadout(c),c)
}
function blocked(geo,x,z){
  const pos=geo.attributes.position
  const ray=new Ray(new Vector3(x,10,z),new Vector3(0,-1,0))
  const [a,b,c,p]=Array.from({length:4},()=>new Vector3())
  for(let i=0;i<pos.count;i+=3){
    if(ray.intersectTriangle(a.fromBufferAttribute(pos,i),b.fromBufferAttribute(pos,i+1),
      c.fromBufferAttribute(pos,i+2),false,p))return true
  }
  return false
}
test('37 · shared near and far profiles retain physical gaps and nozzle positions',()=>{
  const {batches}=new Traffic()
  const holes={scout:[1.42,-.86],frigate:[.94,1.26],corvette:[0,-2.61],cruiser:[1.12,-.266]}
  const budget={scout:11362,frigate:12498,corvette:14722,cruiser:17686}
  const metres={}
  for(const [classId,{kind,scale}] of Object.entries(frames)){
    const fine=hullGeometry(kind,{classId}),coarse=batches[classId].geometry
    assert.notEqual(deckProfile(kind),deckProfile(kind,{classId}))
    assert.ok(fine.attributes.position.count/3<=budget[classId]*1.10)
    assert.ok(coarse.attributes.position.count/3<=48&&batches[classId].isInstancedMesh)
    for(const geo of [fine,coarse]){
      assert.ok(!blocked(geo,...holes[classId]),classId+' gap')
      assert.ok(blocked(geo,0,.045),classId+' keel')
      geo.computeBoundingBox()
      near(geo.boundingBox.min.z,patrolProfiles[classId].nose)
      near(geo.boundingBox.max.z,patrolProfiles[classId].stern)
    }
    metres[classId]=patrolProfiles[classId].length*scale*20
    const lights=coarse.attributes.tone.array
    let i=lights.indexOf(3)
    for(const [x,y,z,r] of patrolProfiles[classId].drives){
      const pos=coarse.attributes.position
      near((pos.getX(i)+pos.getX(i+1))*.5,x)
      near(pos.getY(i),y)
      near(pos.getZ(i),z+.068*r)
      i+=3
    }
  }
  near(metres.cruiser,metres.frigate*1.5)
})

test('37 · a hauler and a courier return to their pool without cargo, beacons or rank marks',()=>{
  const g=world()
  for(const [id,role] of [['R7','hauler'],['R10','courier']]){
    const group=g.groupsById[id]
    const actor=group.members.find(e=>e.role===role)
    const plain=group.members.find(e=>e.role!==role&&e.kind===actor.kind)
    const hull=ship(actor.kind),lamp=new Sprite(),legacy=hull.geometry
    hull.userData.beacons=[]
    hull.userData.rcs=[{jet:new Sprite()}]
    hull.add(lamp,hull.userData.rcs[0].jet)
    fitPatrolModel(hull,{...actor,ticket:{commander:'relay'}})
    const data=hull.userData
    assert.ok(!lamp.parent)
    assert.equal(data.beacons.length,role==='courier'?1:0)
    const specialty=data.patrol.extra.slice(actor.ports.length)
    assert.equal(specialty.length,2)
    fitPatrolModel(hull,{...plain,ticket:null})
    assert.ok(specialty.every(o=>!o.parent))
    assert.equal(data.beacons.length,0)
    assert.ok(!hull.children.some(o=>o.isSprite&&o!==data.rcs[0].jet))
    assert.equal(data.mounts.length,plain.turrets.length)
    fitPatrolModel(hull,{kind:actor.kind})
    assert.equal(lamp.parent,hull)
    assert.equal(hull.geometry,legacy)
  }
})

test('37 · old dreadnought crosses the contact boundary twice, including a camera turn',()=>{
  const g=world(),p=g.player,e=g.groupsById.R3.members[0],traffic=new Traffic()
  const camera=new PerspectiveCamera(44,1280/720,.36,1800)
  const length=distance(START,e)*20
  const contact=length-20*(44+p.extent+e.sensorReach)
  const r=28.8*p.scale/.505
  for(let i=0;i<=716;i++){
    const m=Math.floor(contact)-179+Math.min(i,716-i),f=m/length,yaw=i*Math.PI/358
    p.x=START.x+(e.x-START.x)*f;p.z=START.z+(e.z-START.z)*f
    g.populate()
    camera.position.set(p.x+r*.574*Math.sin(yaw),r*.819,p.z+r*.574*Math.cos(yaw))
    camera.lookAt(p.x,0,p.z);camera.updateMatrixWorld()
    assert.ok(traffic.update({camera,h:720},g).get(e)?.light>0)
    assert.equal(g.enemies.includes(e),m>contact)
    assert.equal(e.id,'R3-1-1')
  }
})

test('37 · civilian cradles, buckets, escort gear and calls keep exact counts and headings',()=>{
  const scene=new CivilianScene(new Group())
  const count=kind=>scene.craft.get(kind)?.count??0
  const flights=[0,1,2,3].map(i=>({x:0,z:0,angle:i*Math.PI/2,load:0,kind:'glass'}))
  const m=new Matrix4(),a=new Color(),b=new Color()
  const g={time:0,player:{x:0,z:0},campaign:{life:{flights}},call:{kind:1,x:0,z:0,boxes:0}}
  assert.deepEqual(oldFleet.c2.map(r=>r.filled),[6,6])
  for(const load of [0,1,5,6]){
    flights[0].load=load
    for(const n of [0,4,0]){
      flights[1].load=n
      scene.update(g)
      assert.equal(count('crate'),load)
      assert.equal(count('cradle'),6)
      assert.equal(count('lid'),n)
      assert.equal(count('skiff'),3)
      assert.equal(count('beacon'),1)
      assert.equal(scene.dropped,0)
      assert.ok(scene.glass.count>0&&scene.hull.count>0)
    }
  }
  scene.craft.get('crate').getColorAt(0,a)
  flights[0].kind='optics'
  scene.update(g)
  scene.craft.get('crate').getColorAt(0,b)
  assert.ok(!a.equals(b))
  for(const [i,kind] of ['clipper','miner','surveyor','tug'].entries()){
    scene.craft.get(kind).getMatrixAt(0,m)
    near(turn(flights[i].angle,Math.atan2(m.elements[8],m.elements[10])),0)
  }
  assert.equal(count('plume'),11)
  flights[0].wait=1;flights[1].hold=1;flights[2].delay=1;flights[3].status='Уступает створ'
  scene.update(g)
  assert.equal(count('plume'),0)
  scene.skiff(flights[2],0,0xff0000,'sensor')
  assert.equal(count('sensor'),1)
  scene.clear()
  assert.ok(!scene.group.visible&&scene.group.children.every(m=>m.count===0))
  for(const kind of ['tug','rescue','shuttle']){
    const model=serviceCraft(kind)
    const geo=model.children[0].geometry
    near(geo.boundingBox.max.z-geo.boundingBox.min.z,1)
    assert.ok(model.children.length<=3&&geo.attributes.position.count/3<=1200)
  }
  // A long lens sees the old cut-off independent of the simulation pilot.
  const camera=new PerspectiveCamera(44,16/9,.36,1800)
  camera.position.set(0,650,.1);camera.lookAt(0,0,0);camera.updateMatrixWorld()
  g.player.x=166
  scene.update(g,camera,cameraFrustum(camera),720)
  assert.equal(count('clipper-far'),1)
  assert.equal(count('clipper'),0)
})

test('37 · signal bearings, shutters, rocks and sails survive paused redraw and reset between encounters',()=>{
  const scene=new SignalScene(),game={sector:true,groups:[],time:7,signals:{},player:{x:0,z:9,extent:5}}
  const m=new Matrix4()
  for(const id of [0,1,2])for(const phase of [1,2,3])for(const clock of [1.99,2,2.01,9.5]){
    const s={id,phase,clock,x:0,z:0,start:{x:0,z:0},angle:.57,step:1,sequence:[1,2,0],
      entry:0,elapsed:clock+8,radius:15,cooldown:.79,window:0}
    game.signals.active=s
    scene.update(game)
    const sample=()=>scene.children.map(o=>Array.from(o.instanceMatrix.array.subarray(0,16*o.count)))
    const first=sample()
    scene.update(structuredClone(game))
    assert.deepEqual(sample(),first)
    assert.equal(scene.dropped,0)
    if(id===0){
      assert.equal(scene.blades.reduce((total,o)=>total+o.count,0),3)
      const a=phase===1?sectorAngle(s,activeGate(s)):gapAngle(s)
      for(const [j,blade] of scene.blades.entries())for(let i=0;i<blade.count;i++){
        blade.getMatrixAt(i,m)
        const centre=Math.atan2(m.elements[8],m.elements[10])
        const gap=phase===1?.54:phase===2?.71:1.28
        assert.ok(Math.abs(turn(a,centre))>=gap+spans[j]/2-1e-5)
        if(phase===2)assert.ok(Math.abs(turn(a+Math.PI,centre))>=gap+spans[j]/2-1e-5)
      }
    }else if(id===1){
      for(const sign of [-1,1]){
        scene.drum.getMatrixAt(sign<0?0:1,m)
        near(m.elements[12],sign*(splitOffset(s)-2.07))
      }
      if(phase===2)for(const [i,q] of stonePositions(s).entries()){
        scene.crystal.getMatrixAt(i,m)
        near(m.elements[12],q.x);near(m.elements[14],q.z)
      }
    }else{
      assert.equal(scene.sail.count,[0,16,4,8][phase])
      assert.equal(scene.masts.count,scene.sail.count)
    }
  }
  scene.update({sector:false})
  assert.ok(!scene.visible&&scene.children.every(m=>!m.visible&&m.count===0))
})
