import {titleDocks} from './yard.js'
import * as T from 'three'
import {Resolution} from './resolution.js'
import {belt} from './belt.js'
import {ship,syncMounts,syncDamage,poseMount} from './hulls.js'
import {Optics} from './optics.js'
import {rayState} from './rays.js'
import {exhaust} from './drive.js'
import {Plumes} from './plumes.js'
import {Atlas} from './atlas.js'
import {POINTS,createRocks} from './sector.js'
import {Orbit} from './orbit.js'
import {Ordnance} from './ordnance.js'
import {ripple,shield,REFRACTION_LAYER} from './shield.js'
import {scarLocation} from './impacts.js'
import {MOUNTS,rcsLayout} from './systems.js'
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
  const pilot=data.kind==='player'
  const tint=pilot?0x32caff:0xff2347
  data.rcs=rcsLayout(data.kind).map(([x,y,z,r])=>{
    const jet=glow(x,y,z,1.43,.9,tint,0)
    const plume=exhaust(r*.82,new T.Color(tint).convertLinearToSRGB(),.85)
    plume.rotation.y=z< -6?Math.PI:Math.sign(x)*Math.PI/2
    plume.position.set(x,y,z)
    plume.visible=false
    hull.add(plume)
    return {jet,plume,side:Math.sign(x),z}
  })
  if(pilot)data.charge=glow(0,.41,-7.43,3.17,3.17,0x6aeaff,0)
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
      const streak=glow(x,y+.051,z,extent*1.96,extent*.079,color,1)
      hull.userData.beacons.push({core,halo,streak,delay:(wing?0:1.678)+(x<0?.21:0)})
      continue
    }
    glow(x,y+.024,z,size*6,size*6,color,1.03)
    if (size>.1) glow(x,y+.024,z,size*11,size*.47,color,.9)
  }
}
function jets(hull,power,t) {
  const u=hull.material.uniforms
  const data=hull.userData
  data.jets.forEach((jet,i)=>jet.visible=u.nozzles.value[i].w>0)
  u.drive.value.set(data.jets.some(j=>j.visible)?power:0,t)
  for(const b of hull.userData.beacons){
    const beacon=Math.pow(.5+.5*Math.cos(t*4.+b.delay),11)
    b.halo.material.opacity=.62+.52*beacon
    b.core.material.opacity=1.04+.65*beacon
    b.streak.material.opacity=.53+.48*beacon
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
  reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches
  resolution=new Resolution()
  renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'})
  optics=new Optics(this.renderer)
  scene=new T.Scene()
  menuCamera=new T.OrthographicCamera(-1,1,1,-1,.1,300)
  camera=new T.PerspectiveCamera(44,1,.36,1800)
  bearing=0
  inclination=55
  range=28.8
  targetRange=28.8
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
  pool={scout:[],heavy:[]}
  glow=glowTexture()
  backdrop=titleDocks(this.glow)
  fire=new Ordnance(this.glow)
  bg=document.querySelector('#space')
  constructor(){
    this.bg.style.backgroundImage='url('+skyURL+')'
    this.renderer.domElement.id='flight'
    this.renderer.setClearColor(0x000000,0)
    document.querySelector('#universe').append(this.renderer.domElement)
    this.scene.add(this.backdrop,this.hero,this.dust,this.bubble,this.fire,this.trails)
    lights(this.hero,this.glow)
    this.fire.shipFor=body=>body.kind==='player'?this.hero:this.enemies.get(body)
    this.resize()
    this.warmCombat()
  }
  warmCombat(){
    // Some drivers defer specialisation until the first actual draw. Run a
    // single small offscreen pass using the same HDR and MSAA attachments.
    const {renderer:r,fire,bubble,camera}=this
    const frame=this.optics.frame
    const sample={x:0,height:.2,z:0,vx:2,vz:-22,kind:'plasma',friend:true,age:.09}
    fire.emit('muzzle',sample)
    fire.blasts.ignite(sample,1,.5)
    fire.wreckage.destroy({kind:'scout',scale:.46,pitch:0,angle:0,bank:0,x:0,z:0,vx:0,vz:0})
    fire.impacts.flakes.addChip(0,new T.Vector3(),new T.Vector3(1,0,0),true,.21,.6)
    fire.update({time:.05,resultTime:0,shots:[sample]})
    bubble.visible=true
    camera.position.set(0,3,6)
    camera.lookAt(0,0,0)
    frame.viewport.set(0,0,48,48)
    r.setRenderTarget(frame)
    r.render(fire,camera)
    r.render(bubble,camera)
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
    this.hero.userData.rcs.forEach(q=>{q.jet.material.opacity=0;q.plume.visible=false})
    this.hero.userData.charge.material.opacity=0
    this.hero.userData.mounts.forEach((g,i)=>{
      poseMount(g,i===2?Math.PI:0)
      g.position.fromArray(MOUNTS.player[i])
    })
    syncMounts(this.hero)
    this.dust.visible=true
    this.bubble.visible=false
    this.hero.visible=true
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
  resetCamera(){
    this.bearing=0;this.inclination=55;this.targetRange=28.8
  }
  rotate(dx,dy){
    this.bearing-=dx*.006
    this.inclination=T.MathUtils.clamp(this.inclination+dy*.2,15,79)
  }
  scale(delta){
    this.targetRange=T.MathUtils.clamp(this.targetRange*Math.exp(delta*.0012),10,53)
  }
  cameraUpdate(p,dt,shake={x:0,z:0}){
    const c=this.camera
    this.range=T.MathUtils.damp(this.range,this.targetRange,10,dt)
    const radius=this.range*Math.max(1,1.21/c.aspect)
    const a=this.inclination*rad,arm=radius*Math.cos(a)
    this.lead.lerp(this.towHeight?new T.Vector3():new T.Vector3(p.vx*.18,0,p.vz*.18),1-Math.exp(-3.7*dt))
    this.center.set(p.x+shake.x,this.towHeight||0,p.z+shake.z).add(this.lead)
    c.position.set(arm*Math.sin(this.bearing),radius*Math.sin(a),arm*Math.cos(this.bearing)).add(this.center)
    c.lookAt(this.center)
    c.updateMatrixWorld()
    this.zoom=this.h/(2*radius*Math.tan(22*rad))
  }
  project(x,z,y=0){
    const a=new T.Vector3(x,y,z).applyMatrix4(this.camera.matrixWorldInverse)
    const d=-a.z
    a.applyMatrix4(this.camera.projectionMatrix)
    return {x:(1+a.x)*this.w*.5,y:(1-a.y)*this.h*.5,px:this.h/(2*Math.max(.1,d)*Math.tan(22*rad)),depth:d,behind:d<0}
  }
  aim(cursor,p,enemies){
    this.ray.setFromCamera({x:cursor.x/this.w*2-1,y:1-cursor.y/this.h*2},this.camera)
    if(enemies?.length){
      this.pick=pickHull(this.ray,this.enemies,p)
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
    if(selected==='gun')mark.set(0,.48,-6.5,1.91)
    else if(selected==='shield')mark.set(0,1,-2.22,.95)
    else if(selected==='repair')mark.set(0,1,-1.09,.85)
    else mark.w=0
    this.hero.material.uniforms.inspection.value.set(0,0,5.63,selected==='engine'?3.25:0)
    this.bubble.visible=false
  }
  markSlot(slot,camera=this.menuCamera){
    const pin=document.getElementById('location')
    const turret=this.hero.userData.mounts.find((_,i)=>slot==='turret'+i)
    const anchor=turret||this.hero
    const v=turret?new T.Vector3(0,.35,0):new T.Vector3(...{
      drill:[0,1.75,-2.8],gun:[0,.48,-6.5],shield:[0,1,-2.22],repair:[0,1,-1.09],engine:[0,0,5.4]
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
    for(const root of [atlas,this.pool.scout[0],this.pool.heavy[0]]){
      root.traverse(o=>{
        if(!o.isMesh||seen.has(o.geometry))return
        seen.add(o.geometry)
        const m=o.isInstancedMesh?new T.InstancedMesh(o.geometry,o.material,1):new T.Mesh(o.geometry,o.material)
        m.frustumCulled=false
        batch.add(m)
      })
    }
    for(const lamp of orbit.children.filter(o=>o.isLight))batch.add(lamp.clone())
    this.miningView.prepare(batch)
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
    this.belt.visible=!game.sector
    this.atlas.visible=!!game.sector
    this.dust.visible=false
    this.worldGroup.visible=true
    this.backdrop.visible=false
    this.lead.set(0,0,0)
    this.resetCamera()
    this.towHeight=0
    if(game.sector){
      this.inclination=game.campaign.docked?35:24
      this.bearing=game.campaign.docked?-.55:game.player.angle-Math.PI+.22
      this.targetRange=game.campaign.docked?13:26.8
    }
    this.range=this.targetRange
    this.cameraUpdate(game.player,0)
    const c=this.camera.clone(),p=game.player
    const target=this.center.clone()
    const finalHeight=2*this.range*Math.max(1,1.21/c.aspect)*Math.tan(22*rad)
    // Match the orthographic title composition with a long lens, then
    // widen to the combat focal length as the camera cranes above the deck.
    return phase=>{
      const k=phase*phase*(3-2*phase),thrust=Math.sin(phase*Math.PI)
      const size=T.MathUtils.lerp(h*p.scale/px,finalHeight,k)
      c.fov=T.MathUtils.lerp(10,44,k)
      const radius=size/(2*Math.tan(c.fov*rad*.5))
      const az=T.MathUtils.lerp(elevation,this.inclination,k)*rad
      const bearing=this.bearing*k
      c.position.set(Math.sin(bearing)*Math.cos(az)*radius,Math.sin(az)*radius,Math.cos(bearing)*Math.cos(az)*radius).add(target)
      c.lookAt(target)
      c.setViewOffset(w,h,-oldPos.x*px*(1-k),-oldPos.z*px*Math.sin(elevation*rad)*(1-k),w,h)
      c.updateMatrixWorld()
      this.orbit.animate(phase-1,c)
      if(game.sector)this.atlas.update(game,c,game.time)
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
  fight(game,shake,dt=0,berth){
    const p=game.player,t=game.time
    this.towHeight=game.towHeight||0
    if(berth){
      this.equip(berth.loadout)
      const {x,y,width:w,height:h,rotation,zoom}=berth
      const c=this.camera
      this.bearing=-.55-rotation
      this.inclination=35
      this.range=this.targetRange=Math.max(8,this.h*10/Math.max(1,Math.min(w*.74,h)*zoom)/Math.max(1,1.21/c.aspect))
      this.lead.set(0,0,0)
      c.setViewOffset(this.w,this.h,(this.w-w)/2-x,(this.h-h)/2-y,this.w,this.h)
    }else if(this.camera.view?.enabled)this.camera.clearViewOffset()
    this.optics.arrival.value=1
    this.dust.visible=false
    this.worldGroup.visible=true
    this.cameraUpdate(p,dt,shake)
    this.orbit.animate(t,this.camera,this.reducedMotion?null:p)
    if(game.sector)this.atlas.update(game,this.camera,t+game.resultTime)
    const draw=(obj,data,bubble)=>{
      obj.position.set(data.x,0,data.z)
      obj.scale.setScalar(data.scale)
      obj.rotation.set(data.pitch,data.angle+Math.PI,data.bank,'YXZ')
      obj.material.uniforms.hit.value=data.flash*1.39
      const uniforms=obj.material.uniforms
      uniforms.scarCount.value=data.burns.length
      data.burns.forEach((b,i)=>{
        const {x,z}=scarLocation(b)
        uniforms.scars.value[i].set(x,z,b.radius,t-b.when)
      })
      const throttle=Math.max(0,data.thrust)
      const cruise=Math.min(1,Math.hypot(data.vx,data.vz)/7.55)
      const {mounts,rcs,charge}=obj.userData
      mounts.forEach((m,i)=>{
        const mount=data.turrets[i]
        poseMount(m,mount.yaw??mount.angle-data.angle,mount.elevation,mount.kick)
      })
      syncDamage(obj,data)
      jets(obj,.15+.28*cruise+throttle*1.13+(data.overdrive?.63:0),t)
      if(rcs){
        for(const [i,{jet,side,z,plume}] of rcs.entries()){
          const dead=data.disabled>0||data.rcs?.[i]?.hp<=0
          const level=dead?0:z< -6?-data.thrust:(data.torque*Math.sign(-z)-data.lateral)*side
          jet.material.opacity=Math.max(0,level)*1.65
          plume.visible=level>.08
          if(plume.visible)plume.scale.setScalar(Math.min(1.08,level))
        }
        if(charge)charge.material.opacity=(data.primary?.charge||0)*2.6
      }
      bubble.userData.update(obj,data,t)
    }
    this.hero.visible=p.hp>0
    draw(this.hero,p,this.bubble)
    if(berth)this.inspect(berth.selected)
    if(game.sector&&!berth)this.miningView?.update(game)
    const axis=rayState.exhaustAxis.value.set(0,0,1).applyQuaternion(this.hero.quaternion)
    const power=this.hero.material.uniforms.drive.value.x
    rayState.driveSource.value.set(p.x+axis.x*2.81,axis.y*2.81,p.z+axis.z*2.81,p.hp>0?power:0)
    for(const [e,obj] of this.enemies){
      if(!game.enemies.includes(e)){
        this.recycle(e,obj)
        this.enemies.delete(e)
      }
    }
    for(const e of game.enemies){
      let obj=this.enemies.get(e)
      if(!obj){
        obj=this.pool[e.kind].pop()||this.enemy(e.kind)
        this.scene.add(obj,obj.userData.bubble)
        this.enemies.set(e,obj)
      }
      draw(obj,e,obj.userData.bubble)
    }
    this.trails.update(this.hero,p,t)
    rayState.inSector.value=true
    rayState.takeoff.value=1
    this.fire.update(game)
    if(game.sector)this.atlas.deckLights(p,t)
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
      const px=Math.min(w*(narrow?.071:.0408),h*.074)
      const elevation=33+Math.sin(t*.41)*1.6+p.y*7
      this.setup(px,elevation)
      this.backdrop.visible=!narrow
      this.backdrop.userData.update(t,p.x,p.y,w/px,h/px,elevation*rad)
      hero.position.set((narrow?.013:.174)*w/px,0,((narrow?-.26:.012)*h/px+.092*Math.sin(t*.81))/this.foreshorten)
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
