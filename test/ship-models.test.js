import {test} from 'node:test'
import assert from 'node:assert/strict'
import {MathUtils,Raycaster,Sprite,SpriteMaterial,Texture,Vector3} from 'three'
import {CHAPTERS,ROOMS,chapterShip} from '../src/chapters.js'
import {patrolMemory,poseMount,ship} from '../src/hulls.js'
import {fitPatrolModel,freePatrolModel} from '../src/patrol-model.js'
import {patrolProjects} from '../src/patrol-profiles.js'
import {dock} from '../src/station.js'

const designs=CHAPTERS.flatMap(ch=>[...Object.values(ch.fleet),...ch.bosses])

test('fore and aft plating leaves the sockets and detachable engine faces open at both detail levels',()=>{
  const pool={scout:ship('scout'),heavy:ship('heavy')}
  const ray=new Raycaster(),forward=new Vector3(0,0,-1),aft=new Vector3(0,0,1)
  for(const spec of designs){
    const body=chapterShip(spec,10),mesh=pool[body.kind]
    const project=patrolProjects[body.projectId]
    for(const fine of [true,false]){
      fitPatrolModel(mesh,body,fine)
      const {fixture,paint}=mesh.geometry.attributes
      for(const [i,[x,y,z,r]] of project.drives.entries()){
        // The centre alone misses a pedestal cutting into the upper lip.
        for(const [u,v] of [[0,0],[.32,0],[-.32,0],[0,.32],[0,-.32]]){
          ray.set(new Vector3(x+u*r,y+v*r,z+1.3*r),forward)
          const id=project.id+' drive '+i+' at '+[u,v]
          const hit=ray.intersectObject(mesh,false)[0]
          assert.ok(hit,id)
          assert.equal(fixture.getX(hit.face.a),i+1,id)
          assert.equal(paint.getW(hit.face.a),4,id)
        }
      }
      // Socket lenses occupy the first .024 units behind the bow. Test
      // only the pressure hull, excluding the attached fittings.
      ray.far=.124
      for(const [x,y,z] of project.bows){
        for(const dx of [0,-.08,.08]){
          ray.set(new Vector3(x+dx,y,z-.1),aft)
          assert.equal(ray.intersectObject(mesh,false).length,0,project.id+' bow at '+x)
        }
      }
      ray.far=Infinity
    }
    freePatrolModel(mesh)
  }
  assert.equal(patrolMemory().active,0)
})

test('moving fittings clear the raised bridges, cooling stacks and receivers over their whole arc',()=>{
  const pool={scout:ship('scout'),heavy:ship('heavy')},vertex=new Vector3()
  for(const spec of designs){
    const body=chapterShip(spec,10),mesh=pool[body.kind]
    if(!body.turrets.length)continue
    fitPatrolModel(mesh,body)
    for(const t of body.turrets){
      const mount=mesh.userData.mounts[t.index],barrel=mount.userData.barrel
      const pos=barrel.geometry.attributes.position
      let gap=Infinity
      for(let j=0;j<=36;j++){
        const yaw=MathUtils.lerp(t.minYaw,t.maxYaw,j/36)
        for(const kick of [0,1]){
          poseMount(mount,yaw,t.liftAt(yaw),kick)
          barrel.updateWorldMatrix(true,false)
          for(let k=0;k<pos.count;k++){
            vertex.fromBufferAttribute(pos,k).applyMatrix4(barrel.matrixWorld)
            gap=Math.min(gap,vertex.y-t.deck.height(vertex.x,vertex.z))
          }
        }
      }
      assert.ok(gap>0,body.projectId+' mount '+t.index+' clearance '+gap)
    }
    freePatrolModel(mesh)
  }
})

test('one set of navigation halos follows a pooled hull back into training',()=>{
  const body=chapterShip(CHAPTERS[0].bosses.at(-1),ROOMS)
  const mesh=ship(body.kind),lamp=new Sprite(new SpriteMaterial({map:new Texture()}))
  mesh.add(lamp)
  mesh.userData.running=[lamp]
  const legacy=mesh.userData.running
  for(const fine of [true,false,true]){
    fitPatrolModel(mesh,body,fine)
    const {running,lamps}=mesh.userData
    assert.equal(lamp.parent,null)
    assert.equal(running.length,fine?1:0)
    if(fine){
      assert.equal(running[0].count,lamps.length)
      assert.equal(running[0].parent,mesh)
    }
  }
  fitPatrolModel(mesh,{kind:body.kind})
  assert.equal(mesh.userData.running,legacy)
  assert.equal(lamp.parent,mesh)
  assert.ok(!mesh.children.some(o=>o.isInstancedMesh))
})

test('B2 wings clear the rotating terminals and all levels follow the same shadow transforms',()=>{
  const station=dock(new Texture())
  const [hub,outer,inner]=station.children
  const {turns,heights}=hub.material.uniforms
  const point=new Vector3()
  let boom=Infinity,roof=-Infinity
  for(const part of [hub,outer,inner]){
    assert.equal(part.material,hub.material)
    const pos=part.geometry.attributes.position
    for(let i=0;i<pos.count;i++){
      point.fromBufferAttribute(pos,i)
      const r=Math.hypot(point.x,point.z)
      // Limits of the dock-local shadow volume, including ring rotation.
      assert.ok(r<17&&Math.abs(point.y)<8)
      if(part===hub&&r>4)boom=Math.min(boom,point.y)
      if(part===outer)roof=Math.max(roof,point.y)
    }
  }
  assert.ok(boom>roof+.1)
  const shuttles=station.children.filter(o=>o.name==='shuttle')
  assert.equal(shuttles.length,2)
  for(const t of [0,17,130,230]){
    station.userData.animate(t)
    for(const level of [0,1,2]){
      station.userData.detail(level)
      const active=station.children.filter(o=>o.isMesh&&o.visible)
      assert.equal(active.length,3)
      const [,a,b]=active
      assert.equal(a.rotation.y,outer.rotation.y)
      assert.equal(b.rotation.y,inner.rotation.y)
      assert.deepEqual(turns.value.toArray(),[Math.cos(a.rotation.y),Math.sin(a.rotation.y),
        Math.cos(b.rotation.y),Math.sin(b.rotation.y)])
      assert.equal(a.material.uniforms.heights.value,heights.value)
      assert.ok(shuttles.every(o=>o.visible===(level>0)))
    }
  }
})
