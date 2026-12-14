import * as T from 'three'
import {rcsLayout} from './systems.js'
import {fitFleetShield} from './shield.js'
import {patrolProfile,patrolProjects} from './patrol-profiles.js'
import {projectRole} from './patrol-project-yard.js'
import {releasePatrol,patrolHull,patrolPart,poseMount,syncMounts} from './hulls.js'
import {frames} from './patrol.js'
import {addBarrels,addTurret,turretProfile} from './hardware.js'
import {bowBarrel,transportCrates,courierBeacon} from './patrol-yard.js'

function hardpoint(model){
  const kind=model||'empty'
  const item={kind,empty:!model,damageLevel:1,rateLevel:1,color:model==='laser'?0xff246a:0xff963d}
  const gun=patrolPart('gun/'+kind,addTurret,item)
  const barrel=patrolPart('bore/'+kind,addBarrels,item)
  gun.userData={profile:turretProfile('player',item),barrel}
  gun.add(barrel)
  return gun
}
function beacon(mesh){
  const sample=mesh.children.find(o=>o.isSprite)
  if(!sample)return
  function flare(width,height){
    const node=new T.Sprite(sample.material.clone())
    node.position.set(0,1.06,2.09)
    node.scale.set(width,height,1)
    node.material.color.setHex(0xffa14a)
    mesh.add(node)
    return node
  }
  return {core:flare(.57,.57),halo:flare(1.42,1.42),streak:flare(2.8,.111),delay:.19}
}
const gunPart=kind=>patrolPart('bow/'+kind,bowBarrel,kind)
const cargo=()=>patrolPart('crates',transportCrates)

// Lens centres are part of the metalwork. Expand the soft halos in view
// space so that they all face the camera and cost one draw per ship.
const lens=new T.PlaneGeometry(1,1)
function halos(map){
  return new T.ShaderMaterial({
    uniforms:{glow:{value:map}},depthWrite:false,blending:T.AdditiveBlending,transparent:true,
    vertexShader:`
      varying vec3 tint;
      varying vec2 coord;
      void main(){
        vec4 center=modelViewMatrix*instanceMatrix[3];
        center.xy+=position.xy*instanceMatrix[0].x*length(modelViewMatrix[0].xyz);
        gl_Position=projectionMatrix*center;
        tint=instanceColor;
        coord=uv;
      }`,
    fragmentShader:`
      uniform sampler2D glow;
      varying vec3 tint;
      varying vec2 coord;
      void main(){gl_FragColor=texture2D(glow,coord)*vec4(tint,.72);}`
  })
}
function runningLights(mesh,pool,model){
  const n=model.lamps.length
  if(!n||!pool.lamps.length)return
  if(!pool.lights||pool.lights.instanceMatrix.count<n){
    const material=pool.lights?.material??halos(pool.lamps[0].material.map)
    pool.lights?.dispose()
    pool.lights=new T.InstancedMesh(lens,material,n)
  }
  const {lights}=pool,matrix=new T.Matrix4(),tint=new T.Color()
  lights.count=n
  model.lamps.forEach(({x,y,z,size,color},i)=>{
    lights.setMatrixAt(i,matrix.makeScale(size*7,size*7,1).setPosition(x,y+size*.27,z))
    lights.setColorAt(i,tint.setHex(color))
  })
  lights.instanceMatrix.needsUpdate=lights.instanceColor.needsUpdate=true
  lights.computeBoundingSphere()
  pool.extra.push(lights)
  mesh.userData.running.push(lights)
}
function insignia(b,key){
  const white=[0xd6f4ff,1],gold=[0xffb250,1],steel=[0x617585,3]
  if(key==='brace'){
    for(const sign of [-1,1]){
      for(const z of [-2.71,-2.46])b.box(sign*1.82,.653,z,.81,.073,.13,white)
      b.box(sign*.79,.85,-1.6,1.52,.093,.13,gold)
    }
  }else if(key==='relay'){
    b.box(0,1.51,.28,.13,1.59,.19,steel)
    for(let k=0;k<3;k++)b.box(0,1.48+k*.33,.28,.21,.14,.22,k===1?gold:white)
  }else{
    b.shell(0,[[-4.26,.18,.66,.86],[-1,.16,.71,2.33],[1.2,.13,.72,1.93]],steel)
    b.box(0,2.23,-.49,.18,.097,.89,gold)
    for(const side of [-1,1])for(let j=-5;j<=5;j++)
      b.box(side*(2.68-.018*j*j),1.39,j*.236-.4,.117,.078,.205,white)
  }
}

// Refit a pooled mesh on assignment, never in the per-frame render loop.
// The original loadout remains available on returning to the old arena.
export function freePatrolModel(mesh){
  const pool=mesh.userData.patrol
  if(!pool?.entry)return
  releasePatrol(pool.entry)
  pool.entry=null
  // Do not hold CPU arrays or voxel textures through an idle pool slot.
  mesh.geometry=pool.legacy.geo
  Object.assign(mesh.userData,pool.legacy)
  const u=mesh.material.uniforms
  u.hullGrid.value=pool.legacy.grid
  u.chapterHull.value=false
  u.depth.value=pool.legacy.depth
  mesh.onBeforeRender=()=>{}
}

export function fitPatrolModel(mesh,body,fine=true){
  const data=mesh.userData
  freePatrolModel(mesh)
  const pool=data.patrol??={legacy:patrolHull(body.kind),original:data.mounts,parts:new Map(),extra:[],beacons:data.beacons}
  pool.running??=data.running
  data.running=body.classId?[]:pool.running
  pool.lamps??=mesh.children.filter(o=>o.isSprite&&!data.rcs?.some(r=>r.jet===o))
  for(const lamp of pool.lamps){
    if(body.classId)mesh.remove(lamp)
    else if(lamp.parent!==mesh)mesh.add(lamp)
  }
  const cached=(key,build)=>{
    if(!pool.parts.has(key))pool.parts.set(key,build())
    return pool.parts.get(key)
  }
  for(const child of [...data.mounts,...pool.extra])mesh.remove(child)
  if(pool.beacon)mesh.remove(pool.beacon.core,pool.beacon.halo,pool.beacon.streak)
  pool.extra=[]
  data.beacons=pool.beacons
  const profile=patrolProfile(body)
  const model=patrolHull(body.kind,body.classId,false,body.projectId,fine,false)
  if(profile?.yard)fitFleetShield(profile,model.geo)
  if(body.projectId){
    pool.entry=model
    model.pins++
  }
  pool.fine=fine
  pool.projectId=body.projectId
  mesh.geometry=model.geo
  Object.assign(data,model)
  if(profile?.yard)runningLights(mesh,pool,model)
  const u=mesh.material.uniforms
  u.depth.value=model.depth
  u.chapterHull.value=!!profile?.yard
  u.hullGrid.value=model.grid??null
  u.hullStep.value=model.grid?.userData.step??.056
  u.engineCount.value=model.engines.length
  const tint=model.engines[0].color
  u.exhaustTint.value.setHex(tint)
  model.engines.forEach(({x,y,z,r,color},i)=>{
    u.nozzles.value[i].set(x,y,z,r)
    const jet=data.jets?.[i]
    if(!jet)return
    jet.position.set(x,y,z+.054*r)
    jet.material.uniforms.radius.value=r
    jet.material.uniforms.tint.value.setHex(color).convertLinearToSRGB()
  })
  const valves=profile?.rcs??rcsLayout(body.kind)
  data.rcs?.forEach(({jet,plume},i)=>{
    const [x,y,z,r]=valves[i]
    jet.position.set(x,y,z)
    jet.material.color.setHex(tint)
    if(!plume)return
    plume.position.set(x,y,z)
    plume.rotation.y=Math.sign(x)*Math.PI/2
    plume.material.uniforms.radius.value=r*1.06
    plume.material.uniforms.tint.value.setHex(tint).convertLinearToSRGB()
  })
  // Keep the full voxel pass in close-ups. At normal combat distance the
  // baked deck, moving mount shadows and reflection probes are sufficient.
  const closeRange=body.classId?(body.scale*11)**2:Infinity
  mesh.onBeforeRender=(_renderer,_scene,camera)=>{
    // The intel camera stays 30 units away regardless of the preview size.
    const distance=camera.isOrthographicCamera?0:camera.position.distanceToSquared(mesh.position)
    // After an eviction, restore the compact map only on approach.
    if(fine&&body.projectId&&u.tracing.value&&!model.grid&&distance<closeRange*1.3){
      patrolHull(body.kind,body.classId,false,body.projectId)
    }
    u.hullGrid.value=model.grid??null
    u.hullStep.value=model.grid?.userData.step??.056
    u.scanHull.value=!!model.grid&&distance<closeRange
  }
  if(body.classId){
    data.mounts=body.turrets.map(t=>{
      const mount=cached(t.index+'/'+t.model,()=>hardpoint(t.model))
      mount.position.set(t.x,t.y,t.z)
      poseMount(mount,t.yaw,t.elevation,t.kick)
      return mount
    })
    for(const [index,port] of body.ports.entries()){
      const gun=cached('bow/'+port.kind+'/'+index,()=>gunPart(port.kind))
      gun.position.set(port.x,port.y,port.z)
      pool.extra.push(gun)
    }
    const rolePart=(role,legacy,anchor)=>{
      if(!body.projectId)return cached(role,legacy)
      const key='role/'+role
      const part=cached(key,()=>patrolPart(key,projectRole,role))
      part.position.fromArray(anchor)
      return part
    }
    const bridge=profile.bridgeSeat?.slice()
    if(bridge)bridge[1]+=.46
    if(body.role==='hauler')pool.extra.push(rolePart('hauler',cargo,profile.cargoSeat))
    const mark=body.ticket?.commander
    if(mark)pool.extra.push(rolePart(mark,()=>patrolPart('rank/'+mark,insignia,mark),bridge))
    if(body.role==='courier'){
      pool.extra.push(rolePart('courier',()=>patrolPart('courier',courierBeacon),bridge))
      pool.beacon??=beacon(mesh)
      if(pool.beacon){
        const b=pool.beacon
        for(const sprite of [b.core,b.halo,b.streak]){
          if(bridge)sprite.position.set(bridge[0],bridge[1]+.27,bridge[2])
          else sprite.position.set(0,1.06,2.09)
        }
        mesh.add(b.core,b.halo,b.streak)
        data.beacons=[b]
      }
    }
  }else data.mounts=pool.original
  for(const child of [...data.mounts,...pool.extra])mesh.add(child)
  syncMounts(mesh)
}

export function preparePatrol(batch){
  const add=mesh=>{
    mesh.frustumCulled=false
    batch.add(mesh)
  }
  for(const [id,frame] of Object.entries(frames))add(patrolHull(frame.kind,id,true))
  // Warm static high-detail surfaces during the existing loading pass,
  // out of the first visible frame. The LRU still owns all resources.
  for(const {id,classId} of Object.values(patrolProjects)){
    add(patrolHull(frames[classId].kind,classId,true,id))
  }
  for(const kind of [null,'laser','bullet','missile'])add(hardpoint(kind))
  for(const kind of new Set(Object.values(frames).flatMap(f=>f.fronts)))add(gunPart(kind))
  for(const role of ['hauler','courier','brace','relay','pole'])add(patrolPart('role/'+role,projectRole,role))
  add(cargo())
  add(patrolPart('courier',courierBeacon))
  for(const mark of ['relay','brace','pole'])add(patrolPart('rank/'+mark,insignia,mark))
}
