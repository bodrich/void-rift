import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {station,portLOD} from '../src/ports.js'
import {dock} from '../src/station.js'
import {Atlas} from '../src/atlas.js'
import {wreck} from '../src/landmarks.js'
import {BY_ID,portStation,portAxis,portBeacon,STATIONS} from '../src/sector.js'
import {localPoints} from '../src/star-routes.js'
import {approach,Manoeuvre} from '../src/docking.js'
import {DEFAULT_VIEW,setFlightView} from '../src/flight-camera.js'
import {berth,coupler} from '../src/fleet.js'
import {harbourRoute,railDrop} from '../src/port-routes.js'

const systems=['atlas','solveig','cinnabar']
const ports=system=>system==='atlas'?STATIONS:localPoints(system).filter(o=>o.type==='station')
const all=systems.flatMap(ports)
const close=(x,y,eps=1e-6)=>assert.ok(Math.abs(x-y)<eps,x+' vs '+y)
const map=new T.Texture(),metal=new T.MeshBasicMaterial()
test('P5 bucket extends below the flight plane without moving the archive',()=>{
  const site=BY_ID.P5,root=new T.Group()
  const animate=wreck(root,metal,map,site)
  const solids=root.children.filter(m=>m.isMesh)
  const pod=solids.find(m=>m.position.x===site.cache.x-site.x&&m.position.z===site.cache.z-site.z)
  const claw=solids.find(m=>m.position.x<0)
  const docked=claw.position.x
  assert.ok(pod)
  for(const m of solids){
    assert.ok(m.geometry.attributes.position.array.every(Number.isFinite))
    m.geometry.computeBoundingBox()
    if(m!==pod)assert.ok(m.geometry.boundingBox.max.y<0)
  }
  for(const age of [0,.5,1,5]){
    animate(10+age,0,null,{opened:true,completedAt:10})
    close(claw.position.x,docked-2.5*Math.min(1,age))
    close(pod.position.x,site.cache.x-site.x)
  }
  animate(0,0,null,{opened:false})
  close(claw.position.x,docked)
})

const rings=dock(map)
const models=new Map(STATIONS.map(site=>{
  const group=new T.Group()
  group.position.set(site.x,site.id==='B2'?0:-8,site.z)
  return [site.id,{id:site.id,group,animate:station(group,metal,map,site.id)}]
}))
const camera=new T.PerspectiveCamera(44,16/9,.36,1800)
function pose(site,range){
  camera.position.set(site.x,range,site.z+10)
  camera.lookAt(site.x,-7,site.z)
  camera.updateMatrixWorld()
  return camera
}
const visit=(site,range=37,time=0,game={})=>{
  const model=models.get(portStation(site.id).id)
  model.group.visible=true
  const lod=model.animate(time,range,game,site,pose(site,range),720)
  if(site.id==='B2')rings.userData.detail(lod,model.group.userData.pixels)
  return model.group
}

test('38 · offscreen jumps select one local model, warehouse, deck and cargo train',()=>{
  const atlas=Object.assign(Object.create(Atlas.prototype),{
    landmarks:[...models.values()],rings,planes:new T.Frustum(),edge:{material:{}},
    metal:{uniforms:{cover:{value:new T.Vector4()}}},stones:new Map(),tug:{}
  })
  const game={player:{x:0,z:0},campaign:{industry:{firms:{mill:{port:'B3'}}}},obstacles:()=>[]}
  for(const system of ['atlas','solveig','atlas','cinnabar','atlas']){
    game.remote=system!=='atlas'
    game.locations=game.remote?new Map(ports(system).map(o=>[o.asset,o])):null
    for(const o of ports(system)){
      const site=portStation(o.id)
      pose(site,88);camera.rotateY(Math.PI);camera.updateMatrixWorld()
      atlas.update(game,camera,0)
      const {group}=models.get(site.id)
      assert.equal(group.visible,false)
      assert.equal(group.userData.activePort,o.id)
      atlas.update(game,pose(site,38),0)
      assert.ok(group.visible)
      assert.equal(group.children.filter(c=>c.name==='pier').length,1)
      const main=group.children.filter(c=>c.visible&&/^(?:K|S)?B\d$/.test(c.name))
      assert.deepEqual(main.map(c=>c.name),o.id==='B2'?[]:[o.id])
      assert.equal(group.getObjectByName('crane').visible,o.id==='B3')
      if(site.id==='B3')assert.equal(group.getObjectByName('containers').visible,o.id==='B3')
      if(o.id==='B2')assert.equal(group.userData.lod,rings.userData.lod)
    }
  }
  game.campaign.industry.firms.mill.paused=true
  assert.equal(visit(STATIONS[2],48,1,game).getObjectByName('crane').visible,false)
})

test('38 · camera projection, hysteresis, service continuity and triangle budgets',t=>{
  assert.deepEqual([61,81,72,69,240,261,239,229].reduce((a,x)=>[...a,portLOD(x,a.at(-1))],[]),[0,1,1,0,1,2,2,1])
  const unique=new Set()
  let bytes=0
  function count(o){
    if(!o.isMesh||unique.has(o.geometry))return
    const geo=o.geometry
    unique.add(geo)
    for(const v of Object.values(geo.attributes))bytes+=v.array.byteLength
    bytes+=geo.index?.array.byteLength??0
  }
  for(const {group} of models.values())group.traverse(count)
  rings.traverse(count)
  t.diagnostic(unique.size+' unique meshes, '+bytes+' bytes of vertex and index data')
  for(const o of all){
    const cap=o.id==='B2'?90000:20000
    const game={campaign:{industry:{firms:{test:{port:o.id}}}}}
    const tri=[]
    const route=harbourRoute(o.id,49)
    for(const [i,range] of [750,157,35].entries()){
      const group=visit(o,range,49,game),tug=group.getObjectByName('tug')
      assert.equal(group.userData.lod,i)
      close(tug.position.x,route.x);close(tug.position.z,route.z)
      close(tug.rotation.y,route.yaw)
      assert.equal(tug.visible,i!==0)
      let n=0
      const add=m=>{if(m.isMesh)n+=(m.geometry.index??m.geometry.attributes.position).count/3}
      group.traverseVisible(add)
      if(o.id==='B2')rings.traverseVisible(add)
      assert.ok(n<=(i?cap:cap*.1),o.id+' level '+i+' '+n)
      tri.push(n)
    }
    assert.ok(tri[0]<tri[1]&&tri[1]<tri[2])
    t.diagnostic(o.id+' '+tri.join(' / '))
    assert.equal(visit(o,750,49,{lane:{port:o.id}}).userData.lod,2)
  }
})

test('38 · B2 shadows, counter-rotation and shuttle tracks share the simulation clock',()=>{
  const [hub,outer,inner]=rings.children
  const {heights,turns}=hub.material.uniforms
  const bytes=heights.value.image.data
  for(const [i,m] of [hub,outer,inner].entries()){
    assert.ok(bytes.some((v,p)=>p%4===i&&v>0))
    m.geometry.computeBoundingBox()
    const {min,max}=m.geometry.boundingBox
    for(const p of [min,max])assert.ok(Math.abs(p.x)<=17&&Math.abs(p.z)<=17&&Math.abs(p.y)<=8)
  }
  const shuttles=rings.children.filter(m=>m.name==='shuttle')
  assert.equal(shuttles.length,2)
  for(let time=0;time<54;time+=.51){
    rings.userData.animate(time)
    close(outer.rotation.y,.029*time);close(inner.rotation.y,-.039*time)
    close(turns.value.y,Math.sin(outer.rotation.y));close(turns.value.w,Math.sin(inner.rotation.y))
    const [a,b]=shuttles.map(m=>m.position.clone())
    assert.ok(a.y< -2.5&&b.y<-.81&&b.y>-2.09)
    // Include the station tilt in the west approach clearance.
    const track=a.clone().applyEuler(rings.rotation).add(new T.Vector3(0,-11,0))
    if(track.x<-8&&Math.abs(track.z)<5)assert.ok(track.y< -7.5)
    rings.userData.detail(0);rings.userData.animate(time);rings.userData.detail(2)
    assert.ok(shuttles[0].position.equals(a)&&shuttles[1].position.equals(b))
    rings.userData.animate(time+.001)
    for(const [i,p] of [a,b].entries()){
      const dir=new T.Vector3(0,0,1).applyQuaternion(shuttles[i].quaternion)
      const tangent=shuttles[i].position.clone().sub(p).normalize()
      assert.ok(dir.dot(tangent)>.999)
    }
  }
})

test('38 · all port axes, beacon, gates and full manoeuvres for both nose couplers',()=>{
  for(const system of systems)for(const o of ports(system))for(const ship of ['cruiser','dreadnought']){
    const id=o.id,axis=portAxis(id),beacon=portBeacon(id)
    const player={ship,angle:Math.atan2(axis.x,axis.z),hp:30}
    const game={player,campaign:{system,industry:{firms:{test:{port:id}}}}}
    const view={reducedMotion:true}
    setFlightView(view,{camera:{bearing:1.21,inclination:42,range:21}})
    const location=berth(player,id)
    const set=(d,speed)=>Object.assign(player,{x:location.x-d*axis.x,z:location.z-d*axis.z,vx:speed*axis.x,vz:speed*axis.z})
    set(10.05,2);assert.match(approach(game).text,/Подойдите на 200 м/)
    set(10,2.05);assert.match(approach(game).text,/Снизьте скорость до 40/)
    set(10,2);assert.ok(approach(game).allowed,id)
    const deck=visit(o).getObjectByName('pier')
    const joint=deck.localToWorld(new T.Vector3(-8,0,0))
    close(joint.x,beacon.x);close(joint.z,beacon.z);close(joint.y,0)
    for(const [i,m] of deck.children.filter(c=>c.isSprite).entries()){
      const lamp=m.getWorldPosition(new T.Vector3()),dz=(i?1:-1)*2.98
      close(lamp.x,beacon.x-axis.x*3.2-axis.z*dz)
      close(lamp.z,beacon.z-axis.z*3.2+axis.x*dz);close(lamp.y,-1.89-railDrop(11.2))
    }
    const doors=deck.children.filter(m=>m.name==='shutter')
    assert.equal(doors.length,2)
    for(const mode of ['in','out']){
      const m=new Manoeuvre(game,mode,view)
      assert.equal(m.port,id)
      for(let i=0;i<=50;i++){
        m.step(game,m.duration/50,view)
        visit(o,44,i*1.17,game)
        close(view.bearing,DEFAULT_VIEW.bearing)
        close(doors[0].position.z,-doors[1].position.z)
        // Use boxes in the pier frame. World AABBs would overlap at 45°.
        const bounds=m=>{
          m.updateMatrix()
          return new T.Box3().setFromBufferAttribute(m.geometry.attributes.position).applyMatrix4(m.matrix)
        }
        const [a,b]=doors.map(bounds)
        assert.ok(!a.intersectsBox(b)&&a.max.y<-1.6&&b.max.y<-1.6)
        const crane=bounds(deck.getObjectByName('crane'))
        assert.ok(!crane.intersectsBox(a)&&!crane.intersectsBox(b)&&crane.max.y<-2)
      }
      if(mode==='in'){
        const node=coupler(player)
        close(node.x,beacon.x);close(node.z,beacon.z)
      }
    }
    close(view.range,DEFAULT_VIEW.range);close(view.inclination,DEFAULT_VIEW.inclination)
  }
})

test('38 · approach lamps stay in the blue light range and skip absent remote ports',async()=>{
  const {rayState}=await import('../src/rays.js')
  const lamps=rayState.localLights.value
  for(const system of systems)for(const site of STATIONS){
    const game={player:site.approach,remote:system!=='atlas',locations:new Map(ports(system).map(p=>[p.asset,p]))}
    const active=!game.remote||game.locations.has(site.id)
    for(let j=0;j<80;j++){
      lamps.forEach(l=>l.set(0,0,0,0))
      Atlas.prototype.deckLights(game,j*.035)
      const on=lamps.filter(l=>l.w)
      assert.equal(on.length,active?4:0)
      for(const l of on)assert.ok(l.w>=.6&&l.w<=1)
    }
  }
})

test('38 · every dreadnought clears the pier through the whole yaw sweep, including triangle interiors',async t=>{
  const {HULLS,couplerDistance}=await import('../src/fleet.js')
  const {hullGeometry}=await import('../src/hulls.js')
  const {demoLoadout}=await import('../src/equipment.js')
  // In (distance along pier, height) the separating surface is piecewise
  // linear. Check each triangle at its vertices AND where edges cross a
  // change of slope. Testing vertices alone misses the sloping bow skin.
  const separator=d=>-1.75-Math.max(0,Math.min(2.52,(d-8)*.49))
  const bends=[8,8+2.52/.49,21.5]
  let margin=Infinity
  function edge(x,y,u,v,sign){
    if(x<=21.5)margin=Math.min(margin,sign*(y-separator(x)))
    for(const b of bends)if((x<b)!==(u<b)){
      const z=y+(b-x)*(v-y)/(u-x)
      margin=Math.min(margin,sign*(z-separator(b)))
    }
  }
  const pier=visit(STATIONS[1],37,0,{campaign:{industry:{firms:{f:{port:'B2'}}}}}).getObjectByName('pier')
  for(const m of pier.children){
    if(!m.isMesh)continue
    m.updateMatrix()
    for(let k=0;k<(m.isInstancedMesh?m.count:1);k++){
      const transform=m.matrix.clone()
      if(m.isInstancedMesh){
        m.getMatrixAt(k,transform)
        transform.premultiply(m.matrix)
      }
      const geometry=m.geometry.clone().applyMatrix4(transform)
      const a=geometry.attributes.position,index=geometry.index.array
      for(let i=0;i<index.length;i+=3)for(let j=0;j<3;j++){
        const x=index[i+j],y=index[i+(j+1)%3]
        edge(-a.getX(x),a.getY(x),-a.getX(y),a.getY(y),-1)
      }
    }
  }
  assert.ok(margin>0,'deck margin '+margin)
  t.diagnostic('deck margin '+margin.toFixed(3))
  let ships=0
  margin=Infinity
  for(const [ship,spec] of Object.entries(HULLS)){
    if(spec.classId!=='dreadnought')continue
    const scale=.505*spec.scale,center=8+couplerDistance({ship})
    const a=hullGeometry('player',{...demoLoadout(),ship}).attributes.position.array
    // A rotating point cannot reach closer to the station than its radius.
    // The interpolated radius overestimates that of any interior point.
    for(let i=0;i<a.length;i+=9)for(let j=0;j<3;j++){
      const x=i+j*3,y=i+((j+1)%3)*3
      if(Math.min(a[x+1],a[y+1])*scale>-1.7)continue
      const d=center-scale*Math.hypot(a[x],a[x+2]),e=center-scale*Math.hypot(a[y],a[y+2])
      edge(d,a[x+1]*scale,e,a[y+1]*scale,1)
    }
    assert.ok(margin>0,ship+' '+margin)
    ships++
  }
  assert.equal(ships,41)
  t.diagnostic('hull margin '+margin.toFixed(3))
})

test('38 · paused bearings, tilted mirror and moving cabin survive range and system changes',()=>{
  for(const [id,field] of [['B1','quaternion'],['B4','position']]){
    const site=portStation(id)
    const poseAt=(range,t)=>{
      const root=visit(site,range,t)
      const moving=root.children.find(m=>m.visible&&m.name===id)
      return moving.children[1][field].clone()
    }
    const near=poseAt(35,11.5)
    const mid=poseAt(156,11.5)
    assert.ok(near.equals(mid))
    if(id==='B1')visit(ports('solveig')[0],40,156)
    else visit(site,650,156)
    assert.ok(near.equals(poseAt(35,11.5)))
    assert.ok(!near.equals(poseAt(35,12.4)))
  }
})
