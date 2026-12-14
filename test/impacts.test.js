import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Battle} from '../src/battle.js'
import {Ordnance} from '../src/ordnance.js'
import {ripple,shield,toWorld,attitude} from '../src/shield.js'
import {scarLocation,plate,ejecta} from '../src/impacts.js'
import {impactAxes,noiseFor,stoneSurface} from '../src/surface.js'
import {intensity,beamPower,Afterglow,MISS_LIMIT} from '../src/afterglow.js'
import {rayState} from '../src/rays.js'
import {withdraw} from '../src/signals.js'

const shot=v=>({x:v.x+.66,z:v.z+.62,vx:-12,vz:-39,height:.47,
  kind:'pulse',friend:true,age:.18,damage:7})

test('a banked shield receives a pulse on the near side of its ellipsoid',()=>{
  const [v]=new Battle().enemies
  v.bank=.29
  const s=shot(v),p=ripple(v,2,false,s)
  const r=p.clone().divide(new T.Vector3(3.6,2.4,4.36))
  assert.ok(Math.abs(r.length()-1)<1e-6)
  const world=toWorld(v,p)
  assert.ok(Math.abs(world.y-s.height)<1e-6)
  assert.ok(world.z>s.z)
  const field=shield(false),obj=new T.Object3D()
  obj.quaternion.copy(attitude(v))
  field.userData.update(obj,v,2.1)
  assert.equal(field.visible,true)
  ripple(v,2.18,true,s)
  field.userData.update(obj,v,2.25)
  const u=field.material.uniforms
  assert.equal(u.rupture.value,1)
  assert.equal(u.fronts.value[1].w,1)
  field.userData.update(obj,v,2.9)
  assert.equal(field.visible,false)
})

test('plating, trailing light, freeze and reset use simulation time',()=>{
  const fx=new Ordnance(new T.Texture())
  const g=new Battle((kind,hit)=>fx.emit(kind,hit))
  const [v]=g.enemies
  v.shield=0
  const s=shot(v)
  g.damage(v,s)
  g.time=.036
  fx.update(g)
  const loc=scarLocation(v.burns[0])
  assert.ok(loc.isVector3)
  const tail=fx.tracers[0],pos=tail.position.clone()
  assert.ok(pos.distanceTo(toWorld(v,loc))<1e-6)
  const t=tail.material.uniforms.fade.value
  fx.update(g)
  assert.equal(tail.material.uniforms.fade.value,t)
  assert.deepEqual(tail.position,pos)
  v.angle+=.36
  v.x+=.22
  g.time=.079
  fx.update(g)
  assert.ok(tail.position.distanceTo(toWorld(v,loc))<1e-6)
  assert.ok(tail.position.distanceTo(pos)>.05)
  assert.ok(tail.material.uniforms.fade.value>t)
  g.time=.14
  fx.update(g)
  assert.equal(tail.visible,false)
  assert.ok(fx.impacts.flakes.visible)
  fx.clear()
  assert.equal(fx.impacts.active.length,0)
  assert.equal(fx.impacts.flakes.geometry.instanceCount,0)
  assert.equal(fx.visible,false)
})

test('a broadside reaches the side, the top centre and the opposite shoulder of both hulls',()=>{
  for(const kind of ['scout','heavy']){
    const g=new Battle()
    if(kind==='heavy'){g.enemies.length=0;g.nextWave()}
    const [v]=g.enemies
    v.angle=Math.PI
    const s={x:v.x+1.6,z:v.z+.1,height:.51,vx:-43,vz:0,spread:.36}
    const [side,center,far]=['side','deck','far'].map(lane=>plate(v,{...s,lane}))
    assert.ok(side.x>1.1&&side.y>=0)
    assert.ok(Math.abs(center.x)<.34&&center.y>.47)
    assert.ok(far.x<-.9&&far.y>.1)
    for(let i=0;i<16;i++){
      v.angle=i*Math.PI/8
      v.bank=Math.cos(i)*.29
      for(const lane of ['side','deck','far']){
        const hit=plate(v,{...s,lane})
        assert.ok(Number.isFinite(hit.length())&&hit.y>=0)
      }
    }
  }
})

test('44 · mesh normals, radial fallback, stable grazing fans and LOD reprojection',()=>{
  const stone={x:0,z:0,id:'r5',kind:'rock',r:1}
  const fx=new Ordnance(),mesh=new T.Mesh(new T.BoxGeometry(1.7,1.6,1.5))
  mesh.rotation.y=.15
  mesh.updateMatrixWorld()
  fx.rockFor=id=>id===stone.id?mesh:null
  const b={time:1,eventId:19,surface:'rock',x:.1,height:.1,z:1,kind:'pulse',
    vx:0,vz:-67,rockId:stone.id,rock:stone}
  const facet=stoneSurface(b,mesh)
  assert.ok(Math.abs(facet.normal.x-Math.sin(.15))<1e-7)
  assert.ok(Math.abs(facet.local.z-.75)<1e-7)
  const grazing=stoneSurface({...b,height:1.5},mesh)
  assert.ok(grazing.local&&Math.abs(grazing.local.y-.8)<1e-7)
  const center=stoneSurface({...b,x:0,height:0,z:0},null)
  assert.equal(center.normal.z,1)
  const n=new T.Vector3(0,0,1)
  for(const vx of [0,.00001,1,100]){
    const axes=impactAxes({vx,vz:-1},n),random=noiseFor(stone.id,4),replay=noiseFor(stone.id,4)
    for(let i=0;i<31;i++){
      const v=ejecta(axes,n,5,random)
      assert.ok(v.dot(n)>0)
      if(vx>10)assert.ok(v.x>0)
      assert.deepEqual(v,ejecta(axes,n,5,replay))
    }
  }
  fx.emit('spark',b)
  fx.emit('spark',{...b,eventId:20,time:1.07})
  assert.equal(fx.impacts.stones.length,1)
  assert.equal(fx.impacts.stones[0].refreshed,1.07)
  fx.emit('spark',{...b,eventId:21,time:1.091})
  fx.emit('spark',{...b,eventId:22,time:1.092,x:.5})
  assert.equal(fx.impacts.stones.length,3)
  const origins=fx.impacts.flakes.geometry.attributes.origin.array.slice()
  mesh.geometry=new T.BoxGeometry(1.6,1.4,1.3)
  fx.update({time:1.099,resultTime:0,shots:[]})
  assert.ok(Math.abs(fx.impacts.stones[0].local.z-.65)<1e-6)
  assert.deepEqual(fx.impacts.flakes.geometry.attributes.origin.array,origins)
  assert.equal(fx.impacts.cuts.geometry.instanceCount,3)
  fx.clear()
  assert.equal(fx.impacts.stones.length,0)
  assert.equal(fx.impacts.cuts.visible,false)
})

test('44 · a sustained cut moves the hot spot without restarting the first flash',()=>{
  const fx=new Ordnance(),mesh=new T.Mesh(new T.BoxGeometry(2,2,2))
  const b={time:1,eventId:19,surface:'rock',x:0,height:.1,z:1,kind:'beam',source:'pilot/0',
    vx:0,vz:-47,rockId:'r5',rock:{x:0,z:0,r:1,id:'r5'}}
  fx.rockFor=()=>mesh
  fx.emit('spark',b)
  for(const [dt,expected] of [[.01,1],[.028,.5],[.046,0],[.2,0]]){
    const beam={...b,x:0,z:6,endX:dt,endHeight:.1,endZ:1,power:1,color:0x55ffff}
    fx.update({time:1+dt,resultTime:0,shots:[],beams:[beam]})
    const {attributes,instanceCount}=fx.impacts.cuts.geometry
    assert.equal(instanceCount,1)
    assert.ok(Math.abs(attributes.anchor.getX(0)-dt)<1e-6)
    assert.equal(attributes.anchor.getW(0),0)
    assert.ok(Math.abs(attributes.along.getW(0)-expected)<1e-6)
  }
})

test('44 · an arena cut follows its rotating facet after the mesh becomes visible, fragments remain in world space',()=>{
  const fx=new Ordnance(),mesh=new T.Mesh(new T.BoxGeometry(2,2,2))
  const rock={x:-15,z:-5,r:1.72,kind:'rock'}
  mesh.position.set(rock.x,0,rock.z)
  mesh.scale.set(1.4,1,1.2)
  mesh.visible=false
  fx.rockFor=(id,body)=>body===rock?mesh:null
  fx.emit('spark',{time:1,eventId:27,surface:'rock',rock,rockId:'-15/-5',
    x:rock.x,height:.2,z:rock.z+rock.r,kind:'pulse',vx:.3,vz:-19})
  const draw=time=>fx.update({time,resultTime:0,shots:[]})
  draw(1.01)
  assert.ok(!fx.impacts.cuts.visible)
  mesh.visible=true
  draw(1.03)
  assert.ok(fx.impacts.cuts.visible)
  const [cut]=fx.impacts.stones
  const point=cut.point.clone().sub(mesh.position),axis=cut.axes.axis.clone(),normal=cut.normal.clone()
  const origins=fx.flares.geometry.attributes.launch.array.slice()
  mesh.rotation.y=.56
  draw(1.09)
  assert.ok(cut.point.distanceTo(point.applyQuaternion(mesh.quaternion).add(mesh.position))<1e-6)
  assert.ok(cut.normal.distanceTo(normal.applyQuaternion(mesh.quaternion))<1e-6)
  assert.ok(cut.axes.axis.distanceTo(axis.applyQuaternion(mesh.quaternion))<1e-6)
  assert.deepEqual(fx.flares.geometry.attributes.launch.array,origins)
})

test('44 · exact depletion has no panel, overflow waits 35 ms and there is no second hot peak',()=>{
  for(const damage of [5,6]){
    const fx=new Ordnance(),g=new Battle((name,obj)=>fx.emit(name,obj),true)
    const p=g.player
    p.shield=5
    g.damage(p,{...shot(p),damage})
    const [hit]=fx.impacts.active
    assert.ok(hit.glass&&hit.broken)
    assert.equal(p.burns.length,damage-5)
    assert.equal(fx.impacts.flakes.geometry.instanceCount>0,damage>5)
    g.time=.034;fx.update(g)
    assert.equal(fx.impacts.cuts.visible,false)
    g.time=.035;fx.update(g)
    assert.equal(fx.impacts.cuts.visible,damage>5)
    if(damage>5){
      assert.equal(p.burns[0].when,.035)
      assert.equal(fx.impacts.cuts.geometry.attributes.along.getW(0),0)
    }
  }
})

test('47 · every layer fades on the simulation clock and reused meshes reset all coefficients',()=>{
  const fx=new Ordnance(),g=new Battle(undefined,true)
  const dt=1/120
  g.obstacles=()=>[]
  for(const [kind,duration] of [['bullet',.1],['grenade',.1],['pulse',.18],['emp',.18],['plasma',.22],['salvo',.22],['swarm',.22],['missile',.22]]){
    const b={...shot({x:0,z:0}),kind,friend:false,life:.198,age:0,r:.14,z:20,vx:12,vz:0,angle:0}
    g.shots=[b]
    fx.update(g)
    const m=fx.tracers[0],u=m.material.uniforms
    assert.deepEqual([u.headPower.value,u.tailPower.value,u.trim.value],[1,1,0])
    if(kind!=='plasma')assert.ok(rayState.localLights.value[0].w<0)
    for(let i=0;i<24;i++)g.step(dt)
    const [s]=g.traces.misses
    assert.equal(s.duration,duration)
    fx.update(g)
    const pose=m.position.clone()
    assert.ok(rayState.localLights.value.every(l=>l.w===0))
    assert.ok(u.headPower.value<.65&&u.tailPower.value<.55)
    if(s.path){
      assert.equal(s.path.length,17)
      assert.equal(s.path[0].x,s.x)
      assert.deepEqual(u.path.value[16].toArray(),Object.values(s.path[16]))
      assert.equal(m.children[2].material.depthWrite,false)
    }
    const trim=u.trim.value
    fx.update(g)
    assert.equal(u.trim.value,trim)
    g.step(.052)
    fx.update(g)
    assert.deepEqual(m.position,pose)
    assert.equal(u.headPower.value,0)
    assert.ok(!m.children[1].visible&&!m.children[2].visible)
    assert.ok(u.tailPower.value>0&&u.trim.value>trim)
    g.step(duration)
    fx.update(g)
    assert.ok(!m.visible)
  }
})

test('47 · beam residuals are keyed by holder and slot, cancellation only purges signal traces',()=>{
  const g=new Battle(undefined,true),fx=new Ordnance()
  const b={kind:'beam',x:0,z:0,height:.4,endX:1,endZ:6,endHeight:.4,age:.1,power:1,color:0xff8800,surface:'free'}
  g.beams=['a/1','a/2','b/1'].map(source=>({...b,source}))
  g.traces.advance(0,g.beams)
  g.beams=[]
  g.traces.advance(.01,[])
  assert.equal(g.traces.beams.size,3)
  assert.ok(Math.abs(beamPower([...g.traces.beams.values()][0],.05)-.5)<1e-7)
  for(const signal of [true,false])g.traces.miss({...shot(g.player),signal},.02,g.player)
  g.signals={active:{id:0}}
  withdraw(g)
  // A volley already selected by the current simulation loop still gets
  // the final collision check, but cannot recreate a cancelled afterimage.
  g.obstacles=()=>[]
  g.projectile({...shot(g.player),friend:false,signal:true,x:55,r:.12,life:.002},1/120)
  assert.deepEqual(g.traces.misses.map(s=>s.signal),[false])
  g.time=.05
  fx.camera=new T.PerspectiveCamera()
  fx.update(g)
  assert.equal(typeof g.traces.visible,'function')
  assert.equal(fx.streams.children.length,3)
  assert.equal(fx.streams.children[0].material.uniforms.openEnd.value,1)
  fx.clear()
  assert.equal(g.traces.visible,undefined)
  assert.equal(g.traces.misses.length,0)
  assert.equal(g.traces.beams.size,0)
  assert.equal(beamPower({kind:'rail',age:.16},4),0)
})

test('47 · a turning missile leaves the same world path between frames and through a paused camera orbit',()=>{
  function replay(hz,reduced){
    const g=new Battle(undefined,true),fx=new Ordnance()
    fx.camera=new T.PerspectiveCamera(44,16/9,.3,500)
    fx.reducedMotion=reduced
    g.obstacles=()=>[]
    const target={x:7,z:17,vx:.08,vz:-.17,hp:1}
    g.shots=[{x:0,z:0,height:.4,vx:8,vz:0,angle:Math.PI/2,life:.266,age:0,
      friend:true,r:.17,kind:'missile',guidance:{target}}]
    const frames=[]
    for(let i=1;i<=60;i++){
      g.step(1/120)
      if(i%(120/hz))continue
      fx.update(g)
      if(i%4||i<28)continue
      const m=fx.tracers[0],u=m.material.uniforms
      assert.ok(m.material.depthTest&&m.material.premultipliedAlpha)
      assert.equal(u.steady.value,Number(reduced))
      if(i===60){assert.ok(!m.visible);continue}
      assert.ok(m.visible)
      const path=u.path.value.map(p=>p.toArray())
      fx.camera.position.set(i,7,-9)
      fx.camera.lookAt(m.position)
      fx.camera.updateMatrixWorld()
      fx.update(g)
      assert.deepEqual(u.path.value.map(p=>p.toArray()),path)
      frames.push([path,u.tailPower.value,u.headPower.value,u.trim.value])
    }
    assert.notDeepEqual(frames[0][0],frames[1][0])
    for(const frame of frames.slice(2))assert.deepEqual(frame[0],frames[1][0])
    return frames
  }
  const baseline=replay(120,false)
  assert.deepEqual(replay(60,false),baseline)
  assert.deepEqual(replay(30,true),baseline)
})

test('47 · a packed pool drops invisible afterimages before fresh nearby shots',()=>{
  const traces=new Afterglow(),eye={x:0,z:0}
  traces.visible=s=>s.x>0
  for(let i=1;i<=MISS_LIMIT;i++)traces.miss({kind:'plasma',x:i===7?-1:i,z:0},.2,eye)
  traces.miss({kind:'pulse',x:.2,z:0},.27,eye)
  assert.equal(traces.misses.length,MISS_LIMIT)
  assert.ok(traces.misses.every(b=>b.x>0))
  assert.deepEqual(intensity({life:0,age:.55},0),{light:0,head:.65,tail:.55,trim:0})
  assert.deepEqual(intensity({life:.01,age:.03},0),{light:1,head:1,tail:1,trim:0})
  traces.advance(.49,[])
  assert.equal(traces.misses.length,0)
})

test('44 · a saturated spray yields to hot grains and active ports before recycling a full flash',()=>{
  const {flares}=new Ordnance()
  const put=(kind,t,x)=>flares.put(kind,t,{x,z:0},[1,1,1],.1,.2,.1)
  const {launch}=flares.geometry.attributes
  assert.equal(launch.count,3584)
  put(1,1,7)
  for(let i=1;i<launch.count;i++)put(0,1,-1)
  flares.advance(1.03)
  put(7,1.15,9)
  assert.equal(launch.getX(0),7)
  assert.equal(launch.getX(1),9)
  for(let i=2;i<launch.count;i++)put(0,1.04,-1)
  put(0,1.16,-2)
  assert.equal(launch.getX(0),7)
  assert.equal(launch.getX(1),9)
  assert.equal(launch.getX(2),-2)
  flares.reset()
  put(0,0,11)
  assert.equal(launch.getX(0),11)
})
