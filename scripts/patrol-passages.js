// Controlled, isolated geometry pass. Exercise actual view assignment,
// detail thresholds, fixtures, lit shaders, commander and cargo overlays.
import * as T from 'three'
import {View} from '../src/scene.js'
import {Orbit} from '../src/orbit.js'
import {hull} from '../src/battle.js'
import {Traffic} from '../src/traffic.js'
import {patrolProjects} from '../src/patrol-profiles.js'
import {frames,generation} from '../src/patrol.js'
import {configureRaider} from '../src/patrol-combat.js'
import {preparePatrol} from '../src/patrol-model.js'
import {patrolMemory} from '../src/hulls.js'
import {rayState} from '../src/rays.js'
import {BY_ID,Obstacles,createRocks} from '../src/sector.js'
const camera=new T.PerspectiveCamera(44,16/9,.36,1800),scene=new T.Scene()
const renderer=new T.WebGLRenderer({preserveDrawingBuffer:true,antialias:true})
renderer.setSize(768,432)
const gl=renderer.getContext(),probe=new Uint8Array(4)
const traffic=new Traffic(),orbit=new Orbit(null)
const view=Object.assign(Object.create(View.prototype),{camera,w:768,h:432,scene,traffic,pool:{heavy:[],scout:[]},enemies:new Map()})
const home={members:[],near:true,state:'patrol'}
const game={groups:[home],campaign:{},sector:true,time:0}
const freight=generation(BY_ID.R7,1,1,new Obstacles(createRocks()))
scene.add(traffic,orbit.sky,orbit.planet)
rayState.inSector.value=true
const ids=Object.keys(patrolProjects)
function boat(id,x,z,rank=null,kit,old=false){
  const {classId}=patrolProjects[id],{kind,slots}=frames[classId]
  const plan=kit??{classId,role:'escort',guns:classId==='corvette'?['pulse','pulse']:['pulse'],turrets:Array(slots).fill('bullet')}
  const e=configureRaider(hull(kind,x,z,Math.PI),plan,old?null:id)
  e.ticket={commander:rank}
  e.index=home.members.length;e.thrust=.71
  home.members.push(e)
  return e
}
function draw(range,t,sky=true){
  const focus=new T.Vector3(0,0,-.45)
  camera.position.setFromSphericalCoords(range,1,-.63).add(focus)
  camera.lookAt(focus)
  camera.updateMatrixWorld()
  orbit.sky.visible=orbit.planet.visible=sky
  game.time=orbit.clock.value=t
  view.updateTraffic(game,view)
  renderer.render(scene,camera)
}
export function capture(label){
  const frames=[],detail=[]
  home.members=[]
  let range=23
  if(label[0]==='L'){
    boat(label,-2.3,0,'pole')
    boat('F02',6.7,0)
  }else if(label[0]==='R'){
    for(const i of [1,2])boat(freight.projects[label==='R7a'?i:3-i],i===1?-3.7:3.7,0,i===2?'relay':null,freight.roster[i])
    range=16
  }else if(label==='scouts'){
    for(let i=0;i<15;i++)boat(ids[i],(i%5-2)*5,(Math.floor(i/5)-1)*5)
    range=31
  }else{
    boat('C03',0,0,'brace')
  }
  for(let i=0;i<48;i++){
    const f=i/47
    for(const e of home.members){
      e.angle=Math.PI-.63+f*2.47
      e.bank=.32*Math.sin(Math.PI*2*f)
    }
    if(label==='detail')range=19*Math.exp(3.14*Math.abs(2*f-1))
    draw(range,i/24)
    if(label==='detail'){
      const e=home.members[0],level=traffic.visibleShips.get(e),m=view.enemies.get(e)
      detail.push([i,level.pixels,level.fade,m?m.userData.patrol.fine?'near':'mid':'far'])
    }
    frames.push(renderer.domElement.toDataURL('image/jpeg',.94))
  }
  return {frames,detail}
}
export function warm(){
  const start=performance.now(),batch=new T.Group()
  preparePatrol(batch)
  scene.add(batch)
  renderer.setViewport(0,0,32,32)
  draw(25,0,false)
  gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,probe)
  renderer.setViewport(0,0,view.w,view.h)
  scene.remove(batch)
  return {ms:performance.now()-start,...patrolMemory()}
}

export function bench(old){
  const runs=[]
  for(let pass=0;pass<2;pass++){
    const timings=[]
    for(const id of ids){
      home.members=[]
      const e=boat(id,0,0,null,null,old)
      const d=patrolProjects[id].length*e.scale
      const row=[]
      for(let j=0;j<5;j++){
        const t=performance.now()
        e.angle=Math.PI+j*.25
        draw(1.75*d,j/24,false)
        gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,probe)
        const ms=performance.now()-t
        row.push(Number(ms.toFixed(2)))
      }
      const {render,memory,programs}=renderer.info
      timings.push({id,row,calls:render.calls,tris:render.triangles,...memory,programs:programs.length,
        heap:performance.memory?.usedJSHeapSize,...patrolMemory()})
    }
    runs.push(timings)
  }
  return runs
}
