import * as T from 'three'
import {patrolHull,patrolPart,poseMount,syncMounts} from './hulls.js'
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
export function fitPatrolModel(mesh,body){
  const data=mesh.userData
  const pool=data.patrol??={original:data.mounts,parts:new Map(),extra:[],beacons:data.beacons}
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
  const model=patrolHull(body.kind,body.classId)
  mesh.geometry=model.geo
  Object.assign(data,model)
  const u=mesh.material.uniforms
  u.depth.value=model.depth
  u.hullGrid.value=model.grid
  // Keep the full voxel pass in close-ups. At normal combat distance the
  // baked deck, moving mount shadows and reflection probes are sufficient.
  const closeRange=body.classId?(body.scale*11)**2:Infinity
  mesh.onBeforeRender=(_renderer,_scene,camera)=>{
    u.scanHull.value=camera.position.distanceToSquared(mesh.position)<closeRange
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
    if(body.role==='hauler')pool.extra.push(cached('crates',cargo))
    const mark=body.ticket?.commander
    if(mark)pool.extra.push(cached(mark,()=>patrolPart('rank/'+mark,insignia,mark)))
    if(body.role==='courier'){
      pool.extra.push(cached('courier',()=>patrolPart('courier',courierBeacon)))
      pool.beacon??=beacon(mesh)
      if(pool.beacon){
        const b=pool.beacon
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
  for(const kind of [null,'laser','bullet','missile'])add(hardpoint(kind))
  for(const kind of new Set(Object.values(frames).flatMap(f=>f.fronts)))add(gunPart(kind))
  add(cargo())
  add(patrolPart('courier',courierBeacon))
  for(const mark of ['relay','brace','pole'])add(patrolPart('rank/'+mark,insignia,mark))
}
