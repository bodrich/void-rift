import {fitPatrolModel,freePatrolModel} from './patrol-model.js'
import {DEFAULT_VIEW,advanceReturn,setFlightView} from './flight-camera.js'
import {berthRing,engineLights} from './berth.js'
import {titleDocks} from './yard.js'
import * as T from 'three'
import {Resolution} from './resolution.js'
import {belt} from './belt.js'
import {motes} from './motes.js'
import {ship,syncMounts,syncDamage,poseMount} from './hulls.js'
import {Optics} from './optics.js'
import {rayState} from './rays.js'
import {exhaust,driveOrigin} from './drive.js'
import {PassingLight} from './passing-light.js'
import {Plumes} from './plumes.js'
import {Orbit} from './orbit.js'
import {WarpView} from './warp-view.js'
import {Ordnance} from './ordnance.js'
import {ripple,shield,REFRACTION_LAYER} from './shield.js'
import {updateScars} from './impacts.js'
import {shipSpec} from './fleet.js'
import {rcsLayout,rcsAxis} from './systems.js'
import {pickHull} from './targeting.js'
import {CHAPTERS} from './chapters.js'
import {defaults} from './profile.js'
import {lighting} from './lighting.js'
import atlas from './orbit.png'
import solveig from './skies/solveig.webp'
import cinnabar from './skies/cinnabar.webp'

const skyArt={atlas,solveig,cinnabar}

const rad = Math.PI/180,menuDistance=100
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
export class View {
  motionPreference=matchMedia('(prefers-reduced-motion: reduce)')
  reducedMotion=this.motionPreference.matches
  resolution=new Resolution()
  renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'})
  optics=new Optics(this.renderer)
  scene=new T.Scene()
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
  dust=motes(Math.random,1800)
  pointer={x:0,y:0}
  enemies=new Map()
  ring=berthRing()

  pool={scout:[],heavy:[]}
  glow=glowTexture()
  backdrop=titleDocks(this.glow)
  fire=new Ordnance(this.glow)
  bg=document.querySelector('#space')
  constructor(options=defaults){
    this.setGraphics(options)
    this.motionPreference.addEventListener('change',event=>{
      this.reducedMotion=event.matches
      this.setGraphics(options)
    })
    this.skies=CHAPTERS.map(({system})=>{
      const sky=new Image()
      sky.alt=''
      sky.dataset.system=system
      sky.src=skyArt[system]
      this.bg.append(sky)
      return sky
    })
    this.renderer.domElement.id='flight'
    this.renderer.setClearColor(0x000000,0)
    document.querySelector('#universe').append(this.renderer.domElement)
    this.scene.add(this.ring,this.backdrop,this.hero,this.dust,this.bubble,this.fire,this.trails)
    this.fire.useDepth(this.optics)
    lights(this.hero,this.glow)
    this.fire.rockFor=(id,rock)=>this.orbit?.rocks.find(m=>m.position.x===rock?.x&&m.position.z===rock?.z)
    this.fire.camera=this.camera
    this.fire.shipFor=body=>body.kind==='player'?this.hero:this.enemies.get(body)
    this.resize()
  }
  setGraphics(options){
    rayState.tracing.value=options.tracing
    this.optics.setEffects(options,this.reducedMotion)
    // The menu's planet is an image behind the 3D docks.
    this.bg.style.filter=options.blur?`blur(${options.blur*.05}px)`:''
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
    fire.impacts.flakes.emit(0,new T.Vector3(),new T.Vector3(1,0,0),.6,.21,.5,1,17)
    fire.cinders.emit(0,new T.Vector3(),new T.Vector3(1,0,0),.6,0,0,.12,.5)
    fire.impacts.stone({...sample,time:0,rock:{x:0,z:-1,r:1}},null)
    const rocket={...sample,kind:'missile',x:1}
    const beam={...sample,kind:'beam',endX:-2,endZ:1,endHeight:.4,power:.72,color:0xff285c}
    fire.update({time:.05,resultTime:0,shots:[sample,rocket],beams:[beam]})
    fire.impacts.flashes.write(new T.Vector3(),new T.Vector3(0,1,0),new T.Vector3(1,0,0),1,.01,[.4,.8,.8],1)
    fire.impacts.flashes.finish()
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
    c.position.set(x,menuDistance*this.foreshorten,menuDistance*Math.cos(angle*rad)+z)
    c.lookAt(x,0,z)
  }
  clearBattle(){
    this.passingLight.clear()
    rayState.passAxis.value.w=0
    this.pick=null
    this.orbit?.sector(false)
    this.camera.clearViewOffset()
    for(const [e,obj] of this.enemies)this.recycle(e,obj)
    this.enemies.clear()
    if(this.warp)this.warp.visible=false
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
    this.ring.visible=true
    this.dust.visible=true
    this.bubble.visible=false
    this.hero.visible=true
    this.hero.material.uniforms.warpPlane.value.set(0,0,0)
    this.hero.material.uniforms.valveLight.value.w=0
    this.hero.material.uniforms.hit.value=0
    updateScars(this.hero,[],0)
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
  cameraUpdate(p,dt,shake={x:0,z:0},gate,lossTime=0){
    const c=this.camera
    advanceReturn(this,dt)
    if(this.shiftX||this.shiftY)c.setViewOffset(this.w,this.h,this.shiftX*this.w,this.shiftY*this.h,this.w,this.h)
    else if(c.view?.enabled)c.clearViewOffset()
    const zoom=T.MathUtils.damp(this.range,this.targetRange,10,dt)
    this.range=T.MathUtils.clamp(zoom,this.range*.955,this.range*1.045)
    this.hullScale=p.scale/.505
    const lead=this.towHeight?0:this.reducedMotion?.035:.18
    const offset=new T.Vector3(p.vx*lead,0,p.vz*lead).clampLength(0,this.hullScale*1.95)
    this.lead.lerp(offset,1-Math.exp(-3.7*dt))
    this.center.set(p.x+shake.x,this.towHeight||0,p.z+shake.z).add(this.lead)
    // Once flight has ended the simulation stops, but the wreck coasts.
    // Follow its momentum and ease off the lead without changing pilot zoom.
    const close=T.MathUtils.smoothstep(lossTime,0,.84)
    if(lossTime>0){
      this.center.x+=p.vx*lossTime
      this.center.z+=p.vz*lossTime
      this.center.addScaledVector(this.lead,-close)
    }
    const warp=gate&&!this.reducedMotion?this.warp.frame(gate,p,this.center):null
    this.optics.warp.value=warp?.flash??0
    this.optics.aperture.value=warp?(1-warp.scale)*.55:0
    const radius=this.range*this.hullScale*Math.max(1,1/c.aspect)*(warp?.scale??1)*(1-.32*close)
    const a=(this.inclination+(warp?.tilt??0)-6*close)*rad,arm=radius*Math.cos(a)
    const bearing=this.cameraBearing=this.bearing+(warp?.bearing??0)+.095*close
    c.position.set(arm*Math.sin(bearing),radius*Math.sin(a),arm*Math.cos(bearing)).add(this.center)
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
  inspect(){
    this.bubble.visible=false
  }
  prepareWorld(){
    const world=this.worldGroup=new T.Group()
    const orbit=this.orbit=new Orbit(this.glow,this.fire.impacts.rocks.uniforms)
    this.belt=belt()
    this.warp=new WarpView(this.glow)
    world.add(orbit,this.belt,this.warp)
    world.visible=false
    this.scene.add(world)
    for(const [kind,count] of [['scout',4],['heavy',2]]){
      for(let i=0;i<count;i++)this.pool[kind].push(this.enemy(kind))
    }
    this.warmCombat(orbit.children.filter(o=>o.isLight).map(o=>o.clone()))
  }
  depart(game,keepCamera=false){
    this.skyPosition=null
    lighting.preview.value.set(0,0)
    this.equip(game.player.loadout)
    this.inspect()
    const {hero,w,h}=this
    const oldPos=hero.position.clone(),oldRot=hero.rotation.clone()
    const px=this.zoom||Math.min(w/21,h/12)
    const elevation=this.elevation||33
    const yaw=game.player.angle-Math.PI-oldRot.y
    const delta=Math.atan2(Math.sin(yaw),Math.cos(yaw))
    this.orbit.sector(false)
    this.orbit.location(game.system)
    this.orbit.placeRocks(game.obstacles())
    this.ring.visible=false
    if(hero.userData.halo)hero.userData.halo.visible=false
    this.dust.visible=false
    this.worldGroup.visible=true
    this.backdrop.visible=false
    if(!keepCamera){
      this.lead.set(0,0,0)
      setFlightView(this,game.campaign)
    }
    this.towHeight=0
    this.cameraUpdate(game.player,0)
    if(game.gate){
      this.bg.style.opacity=0
      return null
    }
    const c=this.camera.clone(),p=game.player
    const target=this.center.clone()
    const finalHeight=2*this.range*this.hullScale*Math.tan(22*rad)
    // Match the orthographic title composition with a long lens, then
    // widen to the combat focal length as the camera cranes above the deck.
    return phase=>{
      const k=phase*phase*(3-2*phase),thrust=Math.sin(phase*Math.PI)
      // Linger alongside the hull as the drives light, then pull back.
      // The arc, bank and focus pull all settle before control returns.
      const sweep=thrust*thrust
      const size=T.MathUtils.lerp(h*p.scale/px,finalHeight*Math.max(1,this.h/this.w),k-.143*sweep)
      c.fov=T.MathUtils.lerp(10,44,k)
      const radius=size/(2*Math.tan(c.fov*rad*.5))
      const az=(T.MathUtils.lerp(elevation,this.inclination,k)-6.3*sweep)*rad
      const bearing=this.bearing*k-.24*sweep
      c.position.set(Math.sin(bearing)*Math.cos(az)*radius,Math.sin(az)*radius,Math.cos(bearing)*Math.cos(az)*radius).add(target)
      c.lookAt(target)
      c.rotateZ(.045*sweep)
      c.setViewOffset(this.w,this.h,-oldPos.x*px*(1-k)*this.w/w,
        -oldPos.z*px*Math.sin(elevation*rad)*(1-k)*this.h/h,this.w,this.h)
      c.updateMatrixWorld()
      this.orbit.animate(phase-1,c)
      hero.position.copy(target)
      hero.rotation.set(oldRot.x*(1-k),oldRot.y+k*delta+this.bearing*(k-1)*k,oldRot.z*(1-k)+delta*thrust*.32,'YXZ')
      hero.scale.setScalar(p.scale)
      jets(hero,1.77*thrust+.72*(1-k)+.14*k,phase)
      this.bg.style.opacity=1-T.MathUtils.smoothstep(k,.54,.84)
      this.optics.arrival.value=T.MathUtils.smoothstep(k,.055,.68)
      rayState.takeoff.value=T.MathUtils.smoothstep(k,.04,.891)
      this.optics.focus.value=radius
      this.optics.aperture.value=.48*sweep
      this.optics.render(this.scene,c)
    }
  }
  drawShip(game,obj,data,bubble,pose=data,berth,fade=1){
    const t=game.time
    obj.position.set(pose.x,0,pose.z)
    obj.scale.setScalar(data.scale)
    obj.rotation.set(data.pitch,pose.angle+Math.PI,data.bank,'YXZ')
    const uniforms=obj.material.uniforms
    uniforms.hit.value=data.flash*(data.shield>0?1.39:.32)
    updateScars(obj,data.burns,t)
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
  updateTraffic(game){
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
        fitPatrolModel(obj,e,true)
      }
      obj.visible=true
      this.drawShip(game,obj,e,obj.userData.bubble)
    }
  }
  fight(game,shake,dt=0){
    const p=game.player,t=game.time
    this.optics.arrival.value=1
    this.dust.visible=false
    this.worldGroup.visible=true
    this.cameraUpdate(p,dt,shake,game.gate,game.end==='lost'&&!this.reducedMotion?game.resultTime:0)
    this.orbit.haze.value=T.MathUtils.damp(this.orbit.haze.value,game.fog?1:0,4,dt)
    this.orbit.animate(t,this.camera,this.reducedMotion?null:p)
    this.hero.visible=p.hp>0
    const submerged=game.gate?.offset< -2.8||game.gate?.phase==='exit'&&game.gate.offset<2.8
    this.drawShip(game,this.hero,p,this.bubble,p,null,submerged?0:1)
    driveOrigin(this.hero,rayState.driveSource.value,rayState.exhaustAxis.value)
    this.updateTraffic(game)
    this.trails.update(this.hero,p,t,this.reducedMotion)
    rayState.inSector.value=true
    rayState.takeoff.value=1
    this.fire.reducedMotion=this.reducedMotion
    this.fire.viewportHeight=this.h
    this.fire.update(game)
    this.passingLight.update(this,game,rayState)
    this.warp.update(game,this,rayState)
    this.optics.update(this,p,game.time+game.resultTime)
    this.renderBattle(game)
  }
  renderBattle(game){
    this.optics.render(this.scene,this.camera,!game.free&&!document.body.classList.contains('cinematic'))
  }
  previewSky(position){
    if(this.skyPosition===position)return
    this.skyPosition=position
    const base=Math.floor(position),n=this.skies.length
    const first=(base%n+n)%n,second=(first+1)%n,t=position-base
    // The lower sky must remain opaque during a dissolve, also on the
    // return from the last world to the first. Match the hull light to it.
    const light=lighting.preview.value
    this.skies.forEach((sky,i)=>{
      const weight=i===first?1-t:i===second?t:0
      sky.style.opacity=weight&&i===Math.min(first,second)?1:weight
      if(sky.dataset.system==='solveig')light.x=weight
      if(sky.dataset.system==='cinnabar')light.y=weight
    })
  }
  menu(t,cursor,loadout,hangar,position=0,layout=null){
    this.previewSky(position)
    this.equip(loadout)
    this.inspect()
    const {w,h,hero}=this
    const p=this.pointer
    p.x+=(cursor.x/w-.5-p.x)*.045
    p.y+=(cursor.y/h-.5-p.y)*.045
    const frame=layout?.frame??Math.min(w,h*16/9)
    const px=frame*(hangar?.zoom??1)*(hangar?.size??.0435)
    const elevation=hangar?40:23+p.y*2
    this.setup(px,elevation)
    this.backdrop.visible=true
    this.backdrop.userData.update(t,p.x,p.y,w/px,h/px,elevation*rad)
    const [a,b]=this.backdrop.children
    a.position.set(.35*w/px,-.035*h/px,-36)
    b.position.set(-.39*w/px,-.321*h/px,-28)
    const x=layout?layout.x-w/2:hangar?0:-.161*frame
    const offset=layout?layout.y-h/2:(hangar?-.105:-.077)*frame*9/16
    hero.position.set(x/px,0,(offset/px+.065*Math.sin(t*.81))/this.foreshorten)
    hero.scale.setScalar(1)
    hero.rotation.set(.123,hangar?hangar.rotation-1.05:-.863+Math.sin(t*.27)*.021+p.x*.042,.021+.009*Math.cos(t),'YXZ')
    jets(hero,hangar?.28:.72,t)
    engineLights(hero,this.glow)
    this.ring.visible=!!hangar
    this.ring.rotation.x=-elevation*rad
    this.ring.position.set(x/px,(layout?offset:-.086*frame*9/16)/px-9*this.foreshorten,-9*Math.cos(elevation*rad))
    this.ring.scale.setScalar((hangar?.195:.234)*frame/px)
    this.dust.material.uniforms.clock.value=t
    this.dust.position.set(-p.x*1.85,0,p.y)
    this.bg.style.transform='translate('+(-p.x*12)+'px,'+(-p.y*12)+'px) scale(1.022)'
    // Vertical placement in the orthographic menu moves the hull along Z.
    // Keep it in focus even when the controls sit below the preview.
    this.optics.focus.value=menuDistance-hero.position.z*Math.cos(elevation*rad)
    this.optics.render(this.scene,this.menuCamera)
  }
}
