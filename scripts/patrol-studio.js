// Local capture stage. Use the live meshes and mounts, replacing surface
// shading with a single matte finish for the blind identification pass.
import * as T from 'three'
import {hull} from '../src/battle.js'
import {configureRaider} from '../src/patrol-combat.js'
import {fitPatrolModel,freePatrolModel} from '../src/patrol-model.js'
import {patrolProjects} from '../src/patrol-profiles.js'
import {ship} from '../src/hulls.js'
import {frames} from '../src/patrol.js'
import {integrate} from '../src/flight.js'

const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,100)
const light=new T.DirectionalLight(0xe3eeff,2.2),rim=new T.DirectionalLight(0x8bc5ff,2.7)
light.position.set(-5,7,4)
rim.position.set(3,1,-7)
scene.background=new T.Color(0x071121)
scene.add(light,rim,new T.HemisphereLight(0xd8e6ff,0x8078a6,1.12))
const finish=new T.MeshStandardMaterial({color:0xa5b7cb,roughness:.65,metalness:.14,side:T.DoubleSide,flatShading:true})
scene.overrideMaterial=finish
const ships={scout:[],heavy:[]}
function actor(id,old=false,fine=true){
  const p=patrolProjects[id],{classId}=p,{kind,slots}=frames[classId]
  const e=configureRaider(hull(kind,0,0,Math.PI),{classId,role:'escort',
    guns:classId==='corvette'?['pulse','pulse']:['pulse'],turrets:Array(slots).fill('bullet')},old?null:id)
  const mesh=ships[kind].pop()??ship(kind)
  fitPatrolModel(mesh,e,fine)
  mesh.scale.setScalar(e.scale)
  scene.add(mesh)
  return {e,mesh,p}
}
function release({mesh,e}){
  freePatrolModel(mesh)
  scene.remove(mesh)
  ships[e.kind].push(mesh)
}
function draw(actors,span,focus,elevation,yaw){
  const {width,height}=renderer.domElement
  const a=span*width/height
  camera.left=-a;camera.right=a;camera.top=span;camera.bottom=-span
  camera.updateProjectionMatrix()
  camera.position.setFromSphericalCoords(36,Math.PI/2-elevation,yaw).add(focus)
  camera.lookAt(focus)
  for(const {e,mesh} of actors){
    mesh.position.set(e.x,0,e.z)
    mesh.rotation.set(e.pitch,e.angle-Math.PI,e.bank,'YXZ')
  }
  renderer.render(scene,camera)
}
function aim({p,e}){
  const angle=e.angle-Math.PI,z=(p.nose+p.stern)*.5*e.scale
  return new T.Vector3(e.x+Math.sin(angle)*z,0,e.z+Math.cos(angle)*z)
}
const poses=[[1.57078,0],[.012,Math.PI/2],[.56,-.73]]
export function views(ids){
  const size=300,n=ids.length,w=4
  renderer.setSize(size,size)
  const sheet=document.createElement('canvas')
  sheet.width=size*w;sheet.height=size*Math.ceil(n/w)
  const ctx=sheet.getContext('2d')
  return poses.map(([pitch,yaw])=>{
    const masks={}
    ctx.fillStyle='#071121';ctx.fillRect(0,0,sheet.width,sheet.height)
    ids.forEach((id,i)=>{
      const a=actor(id),span=a.p.length*a.e.scale*.66
      draw([a],span,aim(a),pitch,yaw)
      const x=i%w*size,y=Math.floor(i/w)*size
      ctx.drawImage(renderer.domElement,x,y)
      const rgba=ctx.getImageData(x,y,size,size).data
      const mask=new Uint8Array(size*size)
      for(let k=0;k<mask.length;k++)mask[k]=Number(rgba[k*4]>9)
      masks[id]=mask
      release(a)
    })
    const pairs=[]
    for(const [i,id] of ids.entries())for(const other of ids.slice(0,i)){
      const a=masks[id],b=masks[other]
      let intersection=0,union=0
      for(let j=0;j<a.length;j++){intersection+=a[j]&b[j];union+=a[j]|b[j]}
      pairs.push([other,id,Number((intersection/union).toFixed(4))])
    }
    return {sheet:sheet.toDataURL('image/jpeg',.94),pairs:pairs.sort((a,b)=>b[2]-a[2])}
  })
}

export function framesFor(ids,pilot=false,reverse=false){
  const clips=[]
  renderer.setSize(pilot?800:480,pilot?480:384)
  for(const id of ids){
    const a=actor(id,false,!pilot),actors=[a]
    const length=a.p.length*a.e.scale
    if(pilot){
      const mate=actor(id,true)
      actors.push(mate)
      a.e.x=-length*.63
      mate.e.x=length*.63
    }
    for(let i=0;i<48;i++){
      const t=i/47
      for(const {e} of actors)for(let j=0;j<5;j++)integrate(e,1/60,.64,Math.cos(t*Math.PI)*.86,.21,false,false)
      const focus=aim(a)
      if(pilot)focus.lerp(aim(actors[1]),.5)
      draw(actors,length*(pilot?.99:.76),focus,.48+.93*Math.sin(t*Math.PI),-.85+.67*t+(reverse?Math.PI:0))
      clips.push(renderer.domElement.toDataURL('image/jpeg',.92))
    }
    actors.forEach(release)
  }
  return clips
}
