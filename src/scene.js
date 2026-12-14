import {QuestScene} from './quest-scene.js'
import {prepareCraft} from './civilian-hulls.js'
import {fitPatrolModel,preparePatrol,freePatrolModel} from './patrol-model.js'
import {signalLeaders} from './patrol-alert.js'
import {DEFAULT_VIEW,advanceReturn,setFlightView} from './flight-camera.js'
import {turn} from './flight.js'
import {Traffic,cameraFrustum,inFrame} from './traffic.js'
import {SignalScene} from './signal-scene.js'
import {titleDocks} from './yard.js'
import * as T from 'three'
import {Resolution} from './resolution.js'
import {belt} from './belt.js'
import {ship,syncMounts,syncDamage,poseMount,warmProject} from './hulls.js'
import {Optics} from './optics.js'
import {rayState} from './rays.js'
import {exhaust,driveOrigin} from './drive.js'
import {PassingLight} from './passing-light.js'
import {Plumes} from './plumes.js'
import {Atlas} from './atlas.js'
import {POINTS,createRocks} from './sector.js'
import {Orbit} from './orbit.js'
import {Ordnance} from './ordnance.js'
import {ripple,shield,REFRACTION_LAYER} from './shield.js'
import {scarLocation} from './impacts.js'
import {shipSpec} from './fleet.js'
import {rcsLayout,rcsAxis} from './systems.js'
import {pickHull} from './targeting.js'
import skyURL from './orbit.png'

const rad = Math.PI/180
function glowTexture(){
  const c = document.createElement('canvas')
  c.width=c.height=128
  const ctx=c.getContext('2d')
  const g=ctx.createRadialGradient(64,64,0,64,64,64)
  for(const [r,a] of [[0,1],[.06,.91],[.13,.68],[.23,.34],[.4,.148],[.7,.039],[1,0]]) g.addColorStop(r,'rgba(255,255,255,'+a+')')
  ctx.fillStyle=g;ctx.fillRect(0,0,128,128)
  return new T.CanvasTexture(c)
}

function lights(hull,tex) {
  const mat={map:tex,depthWrite:false,blending:T.AdditiveBlending,transparent:true}
  const glow=(x,y,z,w,h,color,opacity)=>{
    const flare=new T.Sprite(new T.SpriteMaterial({...mat,color,opacity}))
    flare.position.set(x,y,z)
    flare.scale.set(w,h,1)
    hull.add(flare)
    return flare
  }
  const data=hull.userData
  data.running=[]
  const pilot=data.kind==='player'
  const tint=pilot?0x32caff:0xff2347
  data.rcs=rcsLayout(data.kind,data).map(([x,y,z,r])=>{
    const jet=glow(x,y,z,1.43,.9,tint,0)
    const plume=exhaust(r*1.06,new T.Color(tint).convertLinearToSRGB())
    const {dx,dz}=rcsAxis({x,z})
    plume.rotation.y=Math.atan2(dx,dz)
    plume.position.set(x,y,z)
    plume.visible=false
    hull.add(plume)
    return {jet,plume}
  })
  if(pilot)data.charges=shipSpec(data).guns.map(x=>glow(x,.41,-7.43,3.17,3.17,0x6aeaff,0))
  data.jets=data.engines.map(({x,y,z,r,color})=>{
    const jet=exhaust(r,new T.Color(color).convertLinearToSRGB())
    jet.position.set(x,y,z+.054*r)
    hull.add(jet)
    return jet
  })
  hull.userData.beacons=[]
  for(const {x,y,z,size,color} of hull.userData.lamps) {
    if(pilot&&color>=0xff0000){
      const wing=z>4,extent=wing?2.27:1.32
      const core=glow(x,y+.052,z,extent*.5,extent*.5,wing?0xffb739:0xff2c13,1)
      const halo=glow(x,y+.044,z,extent,extent,color,1)
      const streak=glow(x,y+.051,z,extent*1.33,extent*.063,color,1)
      hull.userData.beacons.push({core,halo,streak,delay:(wing?0:1.678)+(x<0?.21:0)})
      continue
    }
    data.running.push(glow(x,y+.024,z,size*6,size*6,color,1.03))
    if(size>.1)data.running.push(glow(x,y+.024,z,size*11,size*.47,color,.9))
  }
}
function jets(hull,power,t,fade=1,glow=power) {
  const u=hull.material.uniforms
  const data=hull.userData
  data.jets.forEach((jet,i)=>jet.visible=power>.001&&fade>0&&u.nozzles.value[i].w>0)
  u.drive.value.set(fade>0&&data.jets.some((_,i)=>u.nozzles.value[i].w>0)?glow:0,t)
  for(const light of data.running)light.visible=fade>0&&!u.disabled.value
  for(const b of hull.userData.beacons){
    const beacon=Math.pow(.5+.5*Math.cos(t*4.+b.delay),11)
    b.halo.visible=b.core.visible=b.streak.visible=fade>0&&!u.disabled.value
    b.halo.material.opacity=fade*(.62+.52*beacon)
    b.core.material.opacity=fade*(1.04+.65*beacon)
    b.streak.material.opacity=fade*(.21+.42*beacon)
  }
  for(const o of hull.children) {
    if(o.isMesh && o.material.uniforms?.time) {
      o.material.uniforms.time.value=t
      if(o.rotation.y===0)o.material.uniforms.power.value=power
    }
  }
}
function stars(){
  const coords=[],col=[]
  for(let i=0;i<1800;i++){
    coords.push(Math.random()*130-65,Math.random()*38-23,Math.random()*110-55)
    const b=(Math.random()**4)*.8+.14
    col.push(.6*b,.78*b,b)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(coords,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(col,3))
  return new T.Points(geo,new T.PointsMaterial({size:1.44,vertexColors:true,blending:T.AdditiveBlending,transparent:true,opacity:.48,depthWrite:false}))
}
export class View {
  motionPreference=matchMedia('(prefers-reduced-motion: reduce)')
  reducedMotion=this.motionPreference.matches
  resolution=new Resolution()
  renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'})
  optics=new Optics(this.renderer)
  scene=new T.Scene()
  questScene=new QuestScene(this.scene)
  menuCamera=new T.OrthographicCamera(-1,1,1,-1,.1,300)
  passingLight=new PassingLight()
  camera=new T.PerspectiveCamera(44,1,.36,1800)
  bearing=DEFAULT_VIEW.bearing
  inclination=DEFAULT_VIEW.inclination
  range=DEFAULT_VIEW.range
  targetRange=DEFAULT_VIEW.range
  ray=new T.Raycaster()
  plane=new T.Plane(new T.Vector3(0,1,0),0)
  center=new T.Vector3()
  lead=new T.Vector3()
  bubble=shield(true,this.optics)
  hero=ship('player')
  trails=new Plumes(this.hero.userData.engines)
  dust=stars()
  pointer={x:0,y:0}
  enemies=new Map()
  traffic=new Traffic()
  signalScene=new SignalScene()
  pool={scout:[],heavy:[]}
  glow=glowTexture()
  backdrop=titleDocks(this.glow)
  fire=new Ordnance(this.glow)
  bg=document.querySelector('#space')
  constructor(){
    this.motionPreference.addEventListener('change',event=>{this.reducedMotion=event.matches})
    this.bg.style.backgroundImage='url('+skyURL+')'
    this.renderer.domElement.id='flight'
    this.renderer.setClearColor(0x000000,0)
    document.querySelector('#universe').append(this.renderer.domElement)
    this.scene.add(this.backdrop,this.hero,this.dust,this.bubble,this.fire,this.trails)
    this.scene.add(this.traffic,this.signalScene)
    this.fire.useDepth(this.optics)
    this.signalScene.visible=false
    lights(this.hero,this.glow)
    this.fire.rockFor=(id,rock)=>this.atlas?.stones.get(id)??
      this.orbit?.rocks.find(m=>m.position.x===rock?.x&&m.position.z===rock?.z)
    this.fire.camera=this.camera
    this.fire.shipFor=body=>body.kind==='player'?this.hero:this.enemies.get(body)
    this.resize()
  }
  warmCombat(lights){
    // Some drivers defer specialisation until the first actual draw. Run a
    // single small offscreen pass using the same HDR and MSAA attachments.
    const {renderer:r,fire,bubble,camera}=this
    const frame=this.optics.frame
    const sample={x:0,height:.2,z:0,vx:2,vz:-22,kind:'plasma',friend:true,age:.09}
    fire.emit('muzzle',sample)
    fire.blasts.ignite(sample,1,.5)
    fire.wreckage.destroy({kind:'scout',scale:.46,pitch:0,angle:0,bank:0,x:0,z:0,vx:0,vz:0})
    fire.impacts.flakes.addChip(0,new T.Vector3(),new T.Vector3(1,0,0),true,.21,.6)
    const rocket={...sample,kind:'missile',x:1}
    const beam={...sample,kind:'beam',endX:-2,endZ:1,endHeight:.4,power:.72,color:0xff285c}
    fire.update({time:.05,resultTime:0,shots:[sample,rocket],beams:[beam]})
    fire.impacts.cuts.write(new T.Vector3(),new T.Vector3(0,1,0),new T.Vector3(1,0,0),.3,.01,1,false,[.4,.8,.8],1)
    fire.impacts.cuts.finish()
    const hit={kind:'player',scale:.36,pitch:0,angle:0,bank:0,x:0,z:0,hp:1,impact:0}
    ripple(hit,0,true,sample)
    bubble.userData.update(this.hero,hit,.05)
    camera.position.set(0,3,6)
    camera.lookAt(0,0,0)
    frame.viewport.set(0,0,48,48)
    r.setRenderTarget(frame)
    // The number of scene lights forms part of the shader cache key.
    // Use the same temporary clones as the sector upload, never the sun
    // or station fixtures from the live scene.
    fire.add(...lights)
    r.render(fire,camera)
    this.optics.drawParticles(camera)
    bubble.add(...lights)
    r.setRenderTarget(frame)
    r.render(bubble,camera)
    bubble.remove(...lights)
    const field=this.optics.refraction,mask=camera.layers.mask
    field.viewport.set(0,0,48,48)
    r.setRenderTarget(field)
    camera.layers.set(REFRACTION_LAYER)
    r.render(bubble,camera)
    camera.layers.mask=mask
    field.viewport.set(0,0,field.width,field.height)
    r.setRenderTarget(null)
    frame.viewport.set(0,0,frame.width,frame.height)
    bubble.visible=false
    fire.clear()
  }
  resize(){
    this.w=innerWidth
    this.h=innerHeight
    this.pixelRatio=Math.min(devicePixelRatio,2,2880/this.w,Math.sqrt(4147200/(this.w*this.h)))
    this.renderer.setPixelRatio(this.pixelRatio*this.resolution.scale)
    this.renderer.setSize(this.w,this.h)
    this.optics.resize()
    this.camera.aspect=this.w/this.h
    this.camera.updateProjectionMatrix()
  }
  adapt(dt){
    if(this.resolution.sample(dt)){
      this.renderer.setDrawingBufferSize(this.w,this.h,this.pixelRatio*this.resolution.scale)
      this.optics.resize()
    }
  }
  setup(px,angle,x=0,z=0){
    const {menuCamera:c,w,h}=this
    this.elevation=angle
    this.zoom=px
    this.foreshorten=Math.sin(angle*rad)
    this.camX=x;this.camZ=z
    c.top=h/px/2
    c.right=w/px/2
    c.bottom=-c.top
    c.left=-c.right
    c.updateProjectionMatrix()
    c.position.set(x,100*this.foreshorten,100*Math.cos(angle*rad)+z)
    c.lookAt(x,0,z)
  }
  clearBattle(){
    this.passingLight.clear()
    rayState.passAxis.value.w=0
    this.traffic.clearTraffic()
    this.signalScene.visible=false
    for(const mesh of this.signalSeams??[])mesh.visible=false
    this.questScene.clear()
    this.atlas?.civilians?.clear()
    this.pick=null
    this.miningView?.clear()
    this.orbit?.sector(false)
    this.camera.clearViewOffset()
    for(const [e,obj] of this.enemies)this.recycle(e,obj)
    this.enemies.clear()
    if(this.worldGroup)this.worldGroup.visible=false
    rayState.inSector.value=false
    rayState.takeoff.value=0
    this.bg.style.opacity=1
    this.optics.reset()
    this.optics.arrival.value=1
    this.fire.clear()
    this.trails.clear()
    syncDamage(this.hero)
    delete this.hero.userData.socket
    this.hero.material.uniforms.hotSocket.value.w=0
    this.hero.material.uniforms.valveLight.value.w=0
    this.hero.userData.rcs.forEach(q=>{q.jet.material.opacity=0;q.plume.visible=false})
    this.hero.userData.charges.forEach(c=>{c.material.opacity=0})
    this.hero.userData.mounts.forEach((g,i)=>{
      poseMount(g,i===2?Math.PI:0)
      g.position.fromArray(shipSpec(this.hero.userData).mounts[i])
    })
    syncMounts(this.hero)
    this.dust.visible=true
    this.bubble.visible=false
    this.hero.visible=true
    this.hero.material.uniforms.valveLight.value.w=0
    this.hero.material.uniforms.hit.value=0
    this.hero.material.uniforms.scarCount.value=0
  }
  enemy(kind){
    const obj=ship(kind)
    obj.userData.bubble=shield(false,this.optics)
    lights(obj,this.glow)
    return obj
  }
  recycle(e,obj){
    this.scene.remove(obj,obj.userData.bubble)
    obj.userData.bubble.visible=false
    freePatrolModel(obj)
    this.pool[e.kind].push(obj)
  }
  release(hull){
    this.scene.remove(hull)
    hull.traverse(o=>{
      o.material?.dispose()
      if(o.userData.replaceable){
        o.geometry.dispose()
        o.userData.depth?.dispose()
      }
    })
  }
  cameraUpdate(p,dt,shake={x:0,z:0}){
    const c=this.camera
    advanceReturn(this,dt)
    if(this.shiftX||this.shiftY)c.setViewOffset(this.w,this.h,this.shiftX*this.w,this.shiftY*this.h,this.w,this.h)
    else if(c.view?.enabled)c.clearViewOffset()
    const zoom=T.MathUtils.damp(this.range,this.targetRange,10,dt)
    this.range=T.MathUtils.clamp(zoom,this.range*.955,this.range*1.045)
    this.hullScale=p.scale/.505
    const radius=this.range*this.hullScale*Math.max(1,1/c.aspect)
    const a=this.inclination*rad,arm=radius*Math.cos(a)
    const lead=this.towHeight?0:this.reducedMotion?.035:.18
    const offset=new T.Vector3(p.vx*lead,0,p.vz*lead).clampLength(0,this.hullScale*1.95)
    this.lead.lerp(offset,1-Math.exp(-3.7*dt))
    this.center.set(p.x+shake.x,this.towHeight||0,p.z+shake.z).add(this.lead)
    c.position.set(arm*Math.sin(this.bearing),radius*Math.sin(a),arm*Math.cos(this.bearing)).add(this.center)
    c.lookAt(this.center)
    c.updateMatrixWorld()
    this.zoom=this.h/(2*radius*Math.tan(22*rad))
  }
  inView(point){return inFrame(cameraFrustum(this.camera,this.traffic.planes),point)}
  project(x,z,y=0){
    const a=new T.Vector3(x,y,z).applyMatrix4(this.camera.matrixWorldInverse)
    const d=-a.z
    a.applyMatrix4(this.camera.projectionMatrix)
    return {x:(1+a.x)*this.w*.5,y:(1-a.y)*this.h*.5,px:this.h/(2*Math.max(.1,d)*Math.tan(22*rad)),depth:d,behind:d<0}
  }
  aim(cursor,p,enemies){
    this.ray.setFromCamera({x:cursor.x/this.w*2-1,y:1-cursor.y/this.h*2},this.camera)
    if(enemies?.length){
      this.pick=pickHull(this.ray,this.enemies,p,enemies)
      if(this.pick)return this.pick
    }else this.pick=null
    const point=this.ray.ray.intersectPlane(this.plane,new T.Vector3())||
      this.ray.ray.at(200,new T.Vector3())
    return {ax:point.x-p.x,az:point.z-p.z}
  }
  equip(loadout){
    if(!loadout||this.loadout===loadout)return
    this.loadout=loadout
    // Docking creates a fresh loadout snapshot even when no item changed.
    // Keep its actual geometry and all private GPU textures in this case.
    const key=JSON.stringify(loadout)
    if(key===this.loadoutKey)return
    this.loadoutKey=key
    const hero=ship('player',loadout)
    hero.position.copy(this.hero.position)
    hero.rotation.copy(this.hero.rotation)
    lights(hero,this.glow)
    this.release(this.hero)
    this.release(this.trails)
    this.hero=hero
    this.trails=new Plumes(hero.userData.engines)
    this.scene.add(this.hero,this.trails)
    rayState.driveTint.value.setHex(loadout.engine.color)
  }
  inspect(selected){
    const {mounts,fittings}=this.hero.userData
    for(const [i,m] of mounts.entries()){
      const active=selected==='turret'+i
      m.material.uniforms.inspection.value.set(0,.21,-.3,active?1.31:0)
      m.userData.barrel.material.uniforms.inspection.value.set(0,0,-.71,active?1.26:0)
    }
    if(this.hero.userData.drill?.material?.uniforms?.inspection){
      this.hero.userData.drill.material.uniforms.inspection.value.set(0,.23,0,selected==='drill'?2:0)
    }
    const mark=fittings.material.uniforms.inspection.value
    if(selected==='gun'||selected==='gun2'){
      const guns=shipSpec(this.hero.userData).guns
      mark.set(guns[selected==='gun'?0:1],.48,-6.5,guns.length===1?1.91:1.17)
    }
    else if(selected==='shield')mark.set(0,1,-2.22,.95)
    else if(selected==='repair')mark.set(0,1,-1.09,.85)
    else mark.w=0
    this.hero.material.uniforms.inspection.value.set(0,0,5.63,selected==='engine'?3.25:0)
    this.bubble.visible=false
  }
  markSlot(slot,camera=this.menuCamera){
    const pin=document.getElementById('location')
    const turret=this.hero.userData.mounts.find((_,i)=>slot==='turret'+i)
    const anchor=turret||this.hero,guns=shipSpec(this.hero.userData).guns
    const v=turret?new T.Vector3(0,.35,0):new T.Vector3(...{
      drill:[0,1.75,-2.8],gun:[guns[0],.48,-6.5],gun2:[guns[1],.48,-6.5],shield:[0,1,-2.22],repair:[0,1,-1.09],engine:[0,0,5.4]
    }[slot])
    v.applyMatrix4(anchor.matrixWorld).project(camera)
    pin.hidden=false
    pin.style.transform='translate3d('+((v.x+1)*this.w*.5)+'px,'+((1-v.y)*this.h*.5)+'px,0) rotate(45deg)'
  }
  prepareWorld(){
    // Allocate the unloaded sector before the first menu gesture. The
    // construction data has no pilot, combat state or campaign timers.
    const world=this.worldGroup=new T.Group()
    const orbit=this.orbit=new Orbit(this.glow)
    const atlas=this.atlas=new Atlas({points:POINTS,rocks:createRocks()},orbit,this.glow)
    this.belt=belt()
    world.add(orbit,this.belt,atlas)
    world.visible=false
    this.scene.add(world)
    for(const [kind,count] of [['scout',6],['heavy',4]]){
      while(this.pool[kind].length<count)this.pool[kind].push(this.enemy(kind))
    }
    // Draw offscreen with the same target as flight, uploading each unique
    // mesh once. Share the actual resources with the first visible pass.
    const batch=new T.Group(),seen=new Set()
    for(const root of [atlas,orbit.station,this.pool.scout[0],this.pool.heavy[0]]){
      root.traverse(o=>{
        if(!o.isMesh||seen.has(o.geometry))return
        seen.add(o.geometry)
        const m=o.isInstancedMesh?new T.InstancedMesh(o.geometry,o.material,1):new T.Mesh(o.geometry,o.material)
        m.frustumCulled=false
        batch.add(m)
      })
    }
    const lights=orbit.children.filter(o=>o.isLight).map(o=>o.clone())
    this.warmCombat(lights)
    batch.add(...lights)
    this.miningView.prepare(batch)
    prepareCraft(batch)
    preparePatrol(batch)
    // Instancing with colour selects a different program. The scanner
    // barrier and signal lights deliberately share a cube but use separate
    // materials, so do not deduplicate this pass by geometry alone.
    const tint=new T.Color()
    for(const source of [...this.signalScene.children,...Object.values(this.traffic.batches)]){
      const sample=new T.InstancedMesh(source.geometry,source.material,1)
      sample.setColorAt(0,tint)
      sample.frustumCulled=false
      batch.add(sample)
    }
    const {renderer:r,camera}=this,frame=this.optics.frame
    frame.viewport.set(0,0,32,32)
    r.setRenderTarget(frame)
    r.render(batch,camera)
    r.setRenderTarget(null)
    frame.viewport.set(0,0,frame.width,frame.height)
    for(const mesh of batch.children)if(mesh.isInstancedMesh)mesh.dispose()
    batch.clear()
  }
  depart(game){
    this.equip(game.player.loadout)
    this.inspect(null)
    const {hero,w,h}=this
    const oldPos=hero.position.clone(),oldRot=hero.rotation.clone()
    const px=this.zoom||Math.min(w/21,h/12)
    const elevation=this.elevation||33
    const yaw=game.player.angle-Math.PI-oldRot.y
    const delta=Math.atan2(Math.sin(yaw),Math.cos(yaw))
    this.orbit.sector(!!game.sector)
    this.orbit.location(game.campaign?.system)
    this.belt.visible=!game.sector
    this.atlas.visible=!!game.sector
    this.dust.visible=false
    this.worldGroup.visible=true
    this.backdrop.visible=false
    this.lead.set(0,0,0)
    setFlightView(this,game.campaign)
    this.towHeight=0
    this.cameraUpdate(game.player,0)
    const c=this.camera.clone(),p=game.player
    const target=this.center.clone()
    const finalHeight=2*this.range*this.hullScale*Math.tan(22*rad)
    // Match the orthographic title composition with a long lens, then
    // widen to the combat focal length as the camera cranes above the deck.
    return phase=>{
      const k=phase*phase*(3-2*phase),thrust=Math.sin(phase*Math.PI)
      const size=T.MathUtils.lerp(h*p.scale/px,finalHeight*Math.max(1,this.h/this.w),k)
      c.fov=T.MathUtils.lerp(10,44,k)
      const radius=size/(2*Math.tan(c.fov*rad*.5))
      const az=T.MathUtils.lerp(elevation,this.inclination,k)*rad
      const bearing=this.bearing*k
      c.position.set(Math.sin(bearing)*Math.cos(az)*radius,Math.sin(az)*radius,Math.cos(bearing)*Math.cos(az)*radius).add(target)
      c.lookAt(target)
      c.setViewOffset(this.w,this.h,-oldPos.x*px*(1-k)*this.w/w,
        -oldPos.z*px*Math.sin(elevation*rad)*(1-k)*this.h/h,this.w,this.h)
      c.updateMatrixWorld()
      this.orbit.animate(phase-1,c)
      if(game.sector)this.atlas.update(game,c,game.time,false,this.h,this.reducedMotion)
      hero.position.copy(target)
      hero.rotation.set(oldRot.x*(1-k),oldRot.y+k*delta+this.bearing*(k-1)*k,oldRot.z*(1-k)+delta*thrust*.32,'YXZ')
      hero.scale.setScalar(p.scale)
      jets(hero,1.77*thrust+.72*(1-k)+.14*k,phase)
      this.bg.style.opacity=1-T.MathUtils.smoothstep(k,0,.38)
      this.optics.arrival.value=T.MathUtils.smoothstep(k,.13,.798)
      rayState.takeoff.value=T.MathUtils.smoothstep(k,.04,.891)
      this.optics.focus.value=radius
      this.optics.render(this.scene,c)
    }
  }
  drawShip(game,obj,data,bubble,pose=data,berth,fade=1){
    const t=game.time
    obj.position.set(pose.x,0,pose.z)
    obj.scale.setScalar(data.scale)
    obj.rotation.set(data.pitch,pose.angle+Math.PI,data.bank,'YXZ')
    obj.material.uniforms.hit.value=data.flash*1.39
    const uniforms=obj.material.uniforms
    uniforms.scarCount.value=data.burns.length
    data.burns.forEach((b,i)=>{
      const {x,z}=scarLocation(b)
      uniforms.scars.value[i].set(x,z,t<b.when?0:b.radius,Math.max(0,t-b.when))
    })
    const throttle=Math.max(0,data.thrust)
    const cruise=Math.min(1,Math.hypot(data.vx,data.vz)/7.55)
    const {mounts,rcs,charges}=obj.userData
    mounts.forEach((m,i)=>{
      const mount=data.turrets[i]
      poseMount(m,mount.yaw??mount.angle-data.angle,mount.elevation,mount.kick)
    })
    syncDamage(obj,data)
    for(const piece of obj.userData.patrol?.extra??[]){
      if(piece.material.uniforms?.disabled)piece.material.uniforms.disabled.value=Number(data.disabled>0)
    }
    if(data.kind==='player'){
      const flame=data.flame??(data.overdrive?2.1:throttle*1.46)
      const glow=flame+.13*Math.max(0,1-flame/1.15)
      jets(obj,flame,this.reducedMotion?0:t,fade,glow)
    }else jets(obj,.13+.21*cruise+throttle*1.12,this.reducedMotion?0:t,fade)
    const socket=obj.userData.socket
    uniforms.hotSocket.value.w=0
    if(socket?.target===data&&t>=socket.time&&t<socket.time+.49)
      uniforms.hotSocket.value.set(socket.x,socket.y,socket.z,(1-(t-socket.time)/.49)**2)
    else delete obj.userData.socket
    const valve=uniforms.valveLight.value
    valve.w=0
    if(rcs){
      for(const [i,{jet,plume}] of rcs.entries()){
        const nozzle=data.rcs?.[i]
        const level=data.disabled||!nozzle?.hp||berth||game.lane||game.campaign?.docked?0:nozzle.power
        jet.material.opacity=level*2.1*fade
        jet.visible=plume.visible=level>.015&&fade>0
        if(plume.visible){
          if(level>valve.w)valve.set(nozzle.x,nozzle.y,nozzle.z,level)
          plume.material.uniforms.power.value=1.92*level
          plume.scale.setScalar(Math.sqrt(level))
        }
      }
      charges?.forEach((charge,i)=>{
        const level=data.primaries[i]?.charge||0
        charge.visible=level>0&&!data.disabled
        charge.material.opacity=level*2.6
        charge.scale.setScalar(3.17*(1.15-.76*level))
      })
    }
    bubble.userData.update(obj,data,t)
  }
  updateTraffic(game,projection,berth){
    const ships=this.traffic.update(projection,game)
    signalLeaders(this,game,ships)
    for(const [e,obj] of this.enemies){
      if(!ships.get(e)?.full){
        this.recycle(e,obj)
        this.enemies.delete(e)
      }
    }
    let prepared=false
    for(const [e,{full,fade,pose,pixels}] of ships){
      // Predict one approaching model per frame, outside each transition.
      if(!prepared&&e.projectId&&pixels>19&&(!full||pixels>68&&pixels<119)){
        prepared=warmProject(e,full)
      }
      if(!full)continue
      let obj=this.enemies.get(e)
      const old=obj?.userData.patrol
      const fine=!e.projectId||pixels>(old?.fine?98:119)
      const refit=!obj||old?.fine!==fine||old?.projectId!==e.projectId
      if(!obj){
        obj=this.pool[e.kind].pop()||this.enemy(e.kind)
        this.scene.add(obj,obj.userData.bubble)
        this.enemies.set(e,obj)
      }
      if(refit)fitPatrolModel(obj,e,fine)
      // Keep the assignment through the hysteresis band, but never draw
      // the pooled hull or its additive lights over the distant silhouette.
      obj.visible=fade>0
      this.drawShip(game,obj,e,obj.userData.bubble,pose,berth,fade)
      if(!fade)obj.userData.bubble.visible=false
      if(refit||obj.material.uniforms.coverage.value!==fade)obj.traverse(child=>{
        const coverage=child.material?.uniforms?.coverage
        if(coverage)coverage.value=fade
      })
    }
  }
  fight(game,shake,dt=0,berth){
    const p=game.player,t=game.time
    this.towHeight=game.towHeight||0
    if(berth){
      this.equip(berth.loadout)
      const {x,y,width:w,height:h,rotation,zoom}=berth
      const c=this.camera
      const k=1-Math.exp(-6*Math.min(dt,.034))
      const limit=Math.min(.034,dt)*1.65
      const base=berth.camera??(this.reducedMotion?this.pilotView:{bearing:-.55,inclination:35})
      this.bearing+=T.MathUtils.clamp(turn(this.bearing,base.bearing-rotation)*k,-limit,limit)
      this.inclination=T.MathUtils.lerp(this.inclination,base.inclination,k)
      this.targetRange=Math.max(8,this.h*10/Math.max(1,Math.min(w*.74,h)*zoom)/Math.max(1,1/c.aspect))
      this.shiftX=T.MathUtils.lerp(this.shiftX,((this.w-w)/2-x)/this.w,k)
      this.shiftY=T.MathUtils.lerp(this.shiftY,((this.h-h)/2-y)/this.h,k)
    }
    this.optics.arrival.value=1
    this.dust.visible=false
    this.worldGroup.visible=true
    this.cameraUpdate(p,dt,shake)
    this.orbit.haze.value=T.MathUtils.damp(this.orbit.haze.value,game.fog?1:0,4,dt)
    this.orbit.animate(t,this.camera,this.reducedMotion?null:p)
    if(game.sector){
      this.atlas.update(game,this.camera,t+game.resultTime,false,this.h,this.reducedMotion)
      this.questScene.update(game)
    }
    this.hero.visible=p.hp>0
    this.drawShip(game,this.hero,berth?.pilot??p,this.bubble,undefined,berth)
    if(berth)this.inspect(berth.selected)
    if(game.sector&&!berth)this.miningView?.update(game)
    driveOrigin(this.hero,rayState.driveSource.value,rayState.exhaustAxis.value)
    this.updateTraffic(game,this,berth)
    this.signalScene.update(game,this)
    this.trails.update(this.hero,p,t)
    rayState.inSector.value=true
    rayState.takeoff.value=1
    this.fire.reducedMotion=this.reducedMotion
    this.fire.viewportHeight=this.h
    this.fire.update(game)
    if(game.sector)this.atlas.deckLights(game,t)
    this.passingLight.update(this,game,rayState)
    this.optics.update(this,p,game.time+game.resultTime)
    this.optics.render(this.scene,this.camera,!berth&&!game.free&&!document.body.classList.contains('cinematic'))
    if(berth&&berth.selected)this.markSlot(berth.selected,this.camera)
  }
  menu(t,cursor,loadout,hangar){
    this.equip(loadout)
    this.inspect(hangar?.selected)
    const {w,h,hero}=this
    const p=this.pointer
    p.x+=(cursor.x/w-.5-p.x)*.045
    p.y+=(cursor.y/h-.5-p.y)*.045
    const narrow=w/h<.93
    if(hangar){
      const width=hangar.width??hangar.w,height=hangar.height??hangar.h
      const rotation=hangar.rotation||0
      const angle=-1.026+rotation
      const px=Math.max(1,Math.min(width/15.65,height/11.4)*(hangar.zoom||1))
      this.setup(px,41)
      this.backdrop.visible=false
      const left=hangar.x+(width-w)*.5,top=hangar.y+(height-h)*.5
      hero.position.set(left/px,0,top/px/this.foreshorten)
      hero.rotation.set(.042,angle,-.048,'YXZ')
      hero.scale.setScalar(1)
      jets(hero,hangar.selected==='engine'?.62:.18,t)
      // A diagnostic pulse shows the installed field colour, wavefront and
      // lattice while leaving the ship unobscured between demonstrations.
      if(hangar.selected==='shield'&&loadout){
        const sample=this.sample??={kind:'player',scale:1,hp:1,angle:0,pitch:0,bank:0,impact:0}
        sample.loadout=loadout
        const age=this.reducedMotion?.18:t%2.62
        ripple(sample,t-age,false,{scatter:{x:.43,y:.94,z:-.41}})
        this.bubble.userData.update(hero,sample,t)
      }
    }else{
      const compact=narrow&&h<=620
      const px=Math.min(w*(narrow?.071:.0408),h*(compact?.027:narrow?.038:.074))
      const elevation=33+Math.sin(t*.41)*1.6+p.y*7
      this.setup(px,elevation)
      this.backdrop.visible=!narrow
      this.backdrop.userData.update(t,p.x,p.y,w/px,h/px,elevation*rad)
      const y=compact?-.303:narrow?-.26:.012
      hero.position.set((narrow?.013:.174)*w/px,0,(y*h/px+.092*Math.sin(t*.81))/this.foreshorten)
      hero.scale.setScalar(1)
      hero.rotation.set(.076+.018*Math.sin(t),-1.01+Math.sin(t*.287)*.064+p.x*.2,-.073+.035*Math.cos(t*.52),'YXZ')
      jets(hero,.72,t)
    }
    this.dust.position.set(-p.x*1.85-t%80*.033,0,p.y+t%80*.013)
    this.bg.style.transform='translate('+(-p.x*12)+'px,'+(-p.y*12)+'px) scale(1.022)'
    this.optics.render(this.scene,this.menuCamera)
    if(hangar)this.markSlot(hangar.selected)
  }
}
