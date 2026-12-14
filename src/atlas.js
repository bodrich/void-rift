import {coupler} from './fleet.js'
import {railDrop} from './port-routes.js'
import {CivilianScene} from './civilian-scene.js'
import * as T from 'three'
import {cladding,gate,station,wreck,rescueTug} from './landmarks.js'
import {rockMesh} from './geology.js'
import {distance} from './flight.js'
import {rayState} from './rays.js'
import {BY_ID,BOUNDS,STATIONS,portAxis} from './sector.js'
import {cameraFrustum,inFrame} from './traffic.js'

export class Atlas extends T.Group{
  planes=new T.Frustum()
  stones=new Map()
  landmarks=[]
  constructor(game,orbit,map){
    super()
    this.civilians=new CivilianScene(this)
    this.rings=orbit.station
    const metal=this.metal=cladding(orbit.clock)
    const ports=cladding(orbit.clock,true)
    for(const o of game.points){
      if(o.type==='patrol'||o.type==='field')continue
      const group=new T.Group()
      group.position.set(o.x,o.type==='station'&&o.id!=='B2'?-8:0,o.z)
      this.add(group)
      const animate=o.type==='gate'?gate(group,metal,map):
        o.type==='station'?station(group,ports,map,o.id):wreck(group,o.id==='P5'?ports:metal,map,o)
      this.landmarks.push({group,animate,id:o.id})
    }
    const box=new T.BufferGeometry().setFromPoints([[-1,-1],[1,-1],[1,1],[-1,1]].map(
      ([x,z])=>new T.Vector3(x*BOUNDS.x,0,z*BOUNDS.z)))
    const edge=this.edge=new T.LineLoop(box,new T.LineDashedMaterial({color:0xff853c,transparent:true,opacity:.74,dashSize:.6,gapSize:.41}))
    edge.computeLineDistances();this.add(edge)
    this.tug=rescueTug(this)
    this.tug.visible=false
    // A fixed set of eight surface meshes and eight corresponding hulls
    // serves every field. Fine fragments share one draw per field.
    const shapes=Array.from({length:8},(_,i)=>rockMesh(1+i*1.87))
    const low=Array.from({length:8},(_,i)=>rockMesh(1+i*1.87,4))
    const rubble=new T.MeshStandardMaterial({color:0x6d87ae,roughness:.78})
    for(const [i,o] of game.rocks.entries()){
      const m=new T.Mesh(shapes[i%8],orbit.rocks[0].material)
      m.userData.high=m.geometry;m.userData.low=low[i%8];m.userData.field=o.field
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
  deckLights(game,t){
    const station=STATIONS.find(o=>(!game.remote||game.locations.has(o.id))&&distance(game.player,o.approach)<22)
    if(!station)return
    const axis=portAxis(station.id),dock=station.approach
    const gap=distance(coupler(game.player),dock)
    const sweep=game.lane?1-T.MathUtils.smoothstep(gap,0,9):0
    const lights=rayState.localLights.value
    for(let i=0;i<4;i++){
      const index=lights.length-1-i,lamp=lights[index]
      if(lamp.w)continue
      const dx=i<2?-3.2:1.8-3.4*sweep,dz=i%2?2.98:-2.98
      const x=dock.x+axis.x*dx-axis.z*dz,z=dock.z+axis.z*dx+axis.x*dz
      const pulse=.5+.5*Math.sin((dx-8)*1.31+(game.lane?.mode==='out'?1:-1)*t*3.4)
      lamp.set(x,-1.89-railDrop(8-dx),z,.60+.38*pulse+(i>=2?.88*sweep:0))
      rayState.lightTint.value[index].setHex(i===2?0xff347f:0x16cfff)
    }
  }
  update(game,camera,time,photo=false,height=720,reduced=false){
    const p=game.player,eye=camera.position
    const focus=photo?eye:p
    const planes=cameraFrustum(camera,this.planes)
    this.civilians?.update(game,camera,planes,height,reduced)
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
      if(game.remote&&!game.locations.has(id)){group.visible=false;continue}
      const d=visibleDistance(BY_ID[id])-BY_ID[id].r
      // A capital ship's tracking camera can see a station beyond both
      // distance cutoffs. Keep its full envelope including the upper mast.
      const site=BY_ID[id]
      group.visible=id==='G1'||inFrame(planes,{...group.position,r:animate?site.r*3+8:site.r*2.3+27})
      if(site.type==='station'){
        // Retarget prebuilt variants even when the arrival camera faces away.
        const point=game.locations?.get(id)??site
        if(group.visible||group.userData.activePort!==point.id){
          const lod=animate(time,d,game,point,camera,height)
          if(id==='B2')this.rings.userData.detail(lod,group.userData.pixels)
        }
      }else if(group.visible&&animate)animate(time,d,game,game.locations?.get(id)??game.points.find(o=>o.id===id))
    }
    for(const mesh of this.stones.values()){
      const d=visibleDistance(mesh.position)
      mesh.visible=(!game.remote||game.locations.has(mesh.userData.field))&&
        inFrame(planes,{...mesh.position,r:mesh.scale.x*1.5})
      if(!mesh.visible)continue
      const {high,low}=mesh.userData
      if(d<58)mesh.geometry=high
      else if(d>68)mesh.geometry=low
    }
    this.tug.visible=game.towHeight!=null
    if(this.tug.visible){
      this.tug.position.set(p.x,game.towHeight,p.z)
      if(p.vx||p.vz)this.tug.rotation.y=Math.atan2(p.vx,p.vz)
    }
  }
}
