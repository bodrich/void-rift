import * as T from 'three'
import {cladding,gate,station,wreck,rescueTug} from './landmarks.js'
import {rockMesh} from './geology.js'
import {distance} from './flight.js'
import {rayState} from './rays.js'
import {BY_ID,BOUNDS,DOCK} from './sector.js'

export class Atlas extends T.Group{
  stones=new Map()
  landmarks=[]
  constructor(game,orbit,map){
    super()
    const metal=this.metal=cladding(orbit.clock)
    for(const o of game.points){
      if(o.type==='patrol'||o.type==='field')continue
      const group=new T.Group()
      group.position.set(o.x,o.type==='station'&&o.id!=='B2'?-8:0,o.z)
      this.add(group)
      const animate=o.type==='gate'?gate(group,metal,map):
        o.type==='station'?station(group,metal,map,o.id):wreck(group,metal,map,o)
      this.landmarks.push({group,animate,id:o.id})
    }
    const box=new T.BufferGeometry().setFromPoints([[-1,-1],[1,-1],[1,1],[-1,1]].map(
      ([x,z])=>new T.Vector3(x*BOUNDS.x,0,z*BOUNDS.z)))
    const edge=this.edge=new T.LineLoop(box,new T.LineDashedMaterial({color:0xff853c,transparent:true,opacity:.74,dashSize:.6,gapSize:.41}))
    edge.computeLineDistances();this.add(edge)
    this.tug=rescueTug(this,metal,map)
    this.tug.visible=false
    // A fixed set of eight surface meshes and eight corresponding hulls
    // serves every field. Fine fragments share one draw per field.
    const shapes=Array.from({length:8},(_,i)=>rockMesh(1+i*1.87))
    const low=Array.from({length:8},(_,i)=>rockMesh(1+i*1.87,4))
    const rubble=new T.MeshStandardMaterial({color:0x6d87ae,roughness:.78})
    for(const [i,o] of game.rocks.entries()){
      const m=new T.Mesh(shapes[i%8],orbit.rocks[0].material)
      m.userData.high=m.geometry;m.userData.low=low[i%8]
      m.position.set(o.x,0,o.z);m.scale.setScalar(o.r)
      m.rotation.set(i*2.61,i*1.8,i*.7)
      m.updateMatrixWorld()
      m.matrixAutoUpdate=false
      this.add(m);this.stones.set(o.id,m)
    }
    let seed=458931
    const random=()=> (seed=seed*16807%2147483647)/2147483647
    const data=new T.Object3D()
    for(const field of game.points.filter(o=>o.type==='field')){
      const mesh=new T.InstancedMesh(low[3],rubble,340)
      mesh.position.set(field.x,0,field.z)
      for(let i=0;i<mesh.count;i++){
        data.position.set((random()-.5)*field.r*3,-3-random()*23,(random()-.5)*field.r*3)
        data.scale.setScalar(.041+random()**4*.69)
        data.rotation.set(random()*6,random()*6,random()*6)
        data.updateMatrix();mesh.setMatrixAt(i,data.matrix)
      }
      this.add(mesh)
      this.landmarks.push({id:field.id,group:mesh})
    }
  }
  deckLights(p,t){
    if(distance(p,DOCK)>22)return
    const lights=rayState.localLights.value
    for(let i=0;i<4;i++){
      const index=lights.length-1-i,lamp=lights[index]
      if(lamp.w)continue
      const x=DOCK.x+(i<2?-3.2:1.8)
      const pulse=.5+.5*Math.sin(x*1.31-t*3.4)
      lamp.set(x,-.27,DOCK.z+(i%2?2.98:-2.98),.68+.45*pulse)
      rayState.lightTint.value[index].setHex(i===2?0xff347f:0x16cfff)
    }
  }
  update(game,camera,time,photo=false){
    const p=game.player,eye=camera.position
    const focus=photo?eye:p
    // Long lenses on capital ships can sit several kilometres behind the
    // play area. Keep nearby obstacles and navigation markers in that shot.
    const visibleDistance=o=>Math.min(distance(eye,o),distance(focus,o))
    const gap=Math.min(BOUNDS.x-Math.abs(p.x),BOUNDS.z-Math.abs(p.z))
    this.edge.visible=!photo&&gap<33
    this.edge.material.opacity=.72*(1-T.MathUtils.smoothstep(gap,10,33))
    this.metal.uniforms.cover.value.set(p.x,game.towHeight||0,p.z,photo?0:1)
    const near=game.obstacles(focus,focus,41)
    const rank=r=>distance(focus,r)/r.r
    near.sort((a,b)=>rank(a)-rank(b))
    rayState.bodies.value.forEach((v,i)=>{
      const o=near[i]
      if(o)v.set(o.x,0,o.z,o.r)
      else v.set(0,-5000,0,0)
    })
    for(const {id,group,animate} of this.landmarks){
      const d=visibleDistance(BY_ID[id])-BY_ID[id].r
      group.visible=id==='G1'||d<(animate?260:110)
      if(group.visible&&animate)animate(time,d,game,game.points.find(o=>o.id===id))
    }
    for(const mesh of this.stones.values()){
      const d=visibleDistance(mesh.position)
      mesh.visible=d<180
      if(!mesh.visible)continue
      const {high,low}=mesh.userData
      if(d<58)mesh.geometry=high
      else if(d>68)mesh.geometry=low
    }
    this.tug.visible=game.towHeight!=null
    if(this.tug.visible){
      this.tug.position.set(p.x,game.towHeight,p.z)
      if(p.vx||p.vz)this.tug.rotation.y=Math.atan2(-p.vx,-p.vz)
    }
  }
}
