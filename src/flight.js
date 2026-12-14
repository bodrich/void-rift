// Dynamics live on the orbital XZ plane. One simulation unit represents 20 m.
export const RADIUS=54
export const RUSH_DURATION=3
export const ROCKS=[
  [-15,-5,1.72],[14,-11,2.3],[6,15,1.38],[-11,17,2.1],
  [-5,-18,1.18],[19,6,1.54],[-23,7,2.6],[5,-27,2.12],[-32,-15,2.3],
  [-24,26,1.14],[22,20,2.48],[25,-25,2.6],[39,-7,2.16],[0,37,2.44],
  [-11,-37,1.57],[30,32,2.22],[-40,16,1.9]
].map(([x,z,r])=>({x,z,r,kind:'rock'}))
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
export const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x))
const approach=(x,y,d)=>x+clamp(y-x,-d,d)
const damp=(x,y,k,dt)=>x+(y-x)*(1-Math.exp(-k*dt))
export const turn=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a))
export const heading=(a,b)=>Math.atan2(b.x-a.x,b.z-a.z)

export function fromLocal(body,point){
  const sin=Math.sin(body.angle),cos=Math.cos(body.angle)
  return {
    x:body.x-body.scale*(cos*point.x+sin*point.z),
    z:body.z+body.scale*(sin*point.x-cos*point.z)
  }
}
export function toLocal(body,point){
  const dx=(point.x-body.x)/body.scale,dz=(point.z-body.z)/body.scale
  const sin=Math.sin(body.angle),cos=Math.cos(body.angle)
  return {x:-cos*dx+sin*dz,z:-sin*dx-cos*dz}
}

// Fore, midship and drive sections in world units. Contact velocities include
// rotation about the mass centre. Shots query the same shapes as collisions.
const SECTIONS={
  player:[[-1.65,1.51],[-.32,1.17],[.79,1.01],[1.76,.81],[2.63,.56]],
  heavy:[[-.97,1.62],[.19,1.82],[1.22,1.4]],
  scout:[[-.53,1.01],[.35,1.08],[1.05,.72]]
}
export function zones(body){
  if(body.kind==='rock')return [body]
  const dx=Math.sin(body.angle),dz=Math.cos(body.angle)
  return (body.sections??SECTIONS[body.kind]).map(([offset,r,side=0])=>({
    x:body.x+dx*offset-dz*side,z:body.z+dz*offset+dx*side,r}))
}
// Closest point on the union of the projected hull sections. Contacts
// inside that footprint have zero separation, regardless of ship length.
export function surface(body,point){
  let result={x:body.x,z:body.z,distance:Infinity}
  for(const zone of zones(body)){
    const d=distance(point,zone),gap=Math.max(0,d-zone.r)
    if(gap>=result.distance)continue
    if(!gap)return {x:point.x,z:point.z,distance:0}
    result={x:zone.x+(point.x-zone.x)*zone.r/d,z:zone.z+(point.z-zone.z)*zone.r/d,distance:gap}
  }
  return result
}
export function covers(body,point,extra=0){
  if(distance(body,point)>extra+Math.max(3.4,body.extent||body.r||0))return false
  return zones(body).some(o=>distance(o,point)<extra+o.r)
}

// Distance to first contact along a unit direction. Continuous collision
// detection keeps fast pulses and hitscan beams on the same side of a rock.
export function intercept(origin,dx,dz,body,radius=0,range=Infinity){
  if(distance(origin,body)>range+Math.max(4,body.extent||body.r||0)+radius)return Infinity
  let hit=Infinity
  const check=({x,z,r})=>{
    x-=origin.x;z-=origin.z
    const along=x*dx+z*dz,side=x*dz-z*dx
    const disc=(r+radius)**2-side**2
    if(disc<0)return
    const half=Math.sqrt(disc)
    if(along+half>=0)hit=Math.min(hit,Math.max(0,along-half))
  }
  for(const zone of zones(body))check(zone)
  // Outboard pods can sit just beyond the collision hull.
  if(body.parts){
    for(const part of body.parts){
      if(part.hp>0)check({...fromLocal(body,part),r:part.radius*body.scale})
    }
  }
  return hit<=range?hit:Infinity
}

export function resolve(a,b,slide){
  if(distance(a,b)>(a.extent??3.5)+(b.kind==='rock'?b.r:b.extent??3.5))return
  let penetration=0,normal,point
  const za=zones(a),zb=zones(b)
  for(const x of za)for(const y of zb){
    // Skip distant section pairs before computing the precise impulse arm.
    const dx=x.x-y.x,dz=x.z-y.z,reach=x.r+y.r-penetration
    if(reach<=0||dx*dx+dz*dz>reach*reach)continue
    const d=distance(x,y),overlap=x.r+y.r-d
    if(overlap<=penetration)continue
    penetration=overlap
    const nx=d?(y.x-x.x)/d:1,nz=d?(y.z-x.z)/d:0
    normal={x:nx,z:nz}
    point={x:x.x+nx*(x.r-overlap*.5),z:x.z+nz*(x.r-overlap*.5)}
  }
  if(!point)return
  const {x:nx,z:nz}=normal
  const arm=o=>(point.z-o.z)*nx-(point.x-o.x)*nz
  const ra=arm(a),rb=arm(b),stat=b.kind==='rock'
  const vn=(a.vx-(b.vx||0))*nx+(a.vz-(b.vz||0))*nz+ra*a.omega-rb*(b.omega||0)
  const tangent=(a.vz-(b.vz||0))*nx-(a.vx-(b.vx||0))*nz
  if(slide&&vn<=1.6&&vn>=-.3&&Math.abs(tangent)>1.3)
    slide({...point,vx:-nz*tangent,vz:nx*tangent})
  const wa=1/a.mass,wb=stat?0:1/b.mass,ia=1/a.inertia,ib=stat?0:1/b.inertia
  // On boost, divert the incoming component along the rock without
  // kicking the nose around. Ordinary collisions retain their restitution.
  const glide=stat&&a.overdrive&&a.loadout?.perks?.has('glide')&&vn>0&&!(a.glideCooldown>0)
  if(glide){
    a.glideCooldown=5
    a.glideTime=2
    a.omega=0
    const incoming=Math.max(0,a.vx*nx+a.vz*nz)
    a.vx-=incoming*nx
    a.vz-=incoming*nz
  }
  const impulse=glide?0:1.22*Math.max(0,vn)/(wa+wb+ra*ra*ia+rb*rb*ib)
  const push=(body,weight,dw)=>{
    body.x+=nx*weight*penetration/(wa+wb);body.z+=nz*weight*penetration/(wa+wb)
    body.vx+=nx*impulse*weight;body.vz+=nz*impulse*weight
    body.omega+=impulse*dw
  }
  push(a,-wa,-ra*ia)
  if(!stat)push(b,wb,rb*ib)
  if(vn>1.6&&!glide)return point
}

// Mix turn, strafe and reverse in local space for ships and their escorts.
export function jetDemand(port,yaw,lateral,reverse){
  return port.dz?reverse:(yaw*Math.sign(-port.z)-lateral)*port.dx
}

// The same pairs of side jets that light up during a manoeuvre supply the
// impulse. A missing port jet weakens starboard strafing, not port strafing.
function jetPower(body,yaw,lateral,reverse=false){
  if(body.intactJets)return 1
  let live=0,count=0
  for(const jet of body.rcs){
    if(jetDemand(jet,yaw,lateral,reverse)<=0)continue
    count++
    if(jet.hp>0)live++
  }
  return count?live/count:1
}

// Mix commands at the individual valves before smoothing. The opposing
// diagonal fires while braking a turn, even when steering has been released.
export function jetsAt(body,dt,yaw=0,lateral=0,reverse=0){
  for(const port of body.rcs){
    const next=clamp(jetDemand(port,yaw,lateral,reverse),0,1)
    port.power=body.disabled||port.hp<=0?0:damp(port.power,next,next>port.power?21:15,dt)
    if(port.power<.003)port.power=0
  }
}

// The pilot and the instrument forecast share the same boost latch. Holding
// an empty button cannot recharge or retrigger it.
export function pilotDrive(p,dt,input){
  const ready=p.boost>(p.overdrive?0:.1)&&p.engines.some(port=>port.hp>0)
  const active=!!(input.boost&&!input.brake&&ready)
  if(active)p.boost=Math.max(0,p.boost-dt)
  else if(!input.boost)p.boost=Math.min(p.boostMax,p.boost+dt*(p.loadout.engine.recovery??.53))
  if(p.boost<1e-9)p.boost=0
  p.overdrive=active&&p.boost>0
  if(p.glideCooldown>0)p.glideCooldown=Math.max(0,p.glideCooldown-dt)
  if(p.glideTime>0)p.glideTime=Math.max(0,p.glideTime-dt)
  if(p.loadout.perks?.has('rush')){
    p.boostHeld=p.overdrive?(p.boostHeld??0)+dt:0
    p.rushCooldown=Math.max(0,(p.rushCooldown??0)-dt)
    p.rushTime=Math.max(0,(p.rushTime??0)-dt)
    if(p.boostHeld>=.5-1e-8&&!p.rushCooldown){
      p.rushTime=RUSH_DURATION
      p.rushCooldown=6
    }
  }
  integrate(p,dt,p.overdrive?1:input.throttle||0,input.steer||0,input.strafe||0,input.brake,p.overdrive)
}

export function coast(f,k,dt,hold){
  const cap=7.55*k,d=f-cap
  const drop=Math.min(d,dt*Math.min(2.3*k,3*d))
  const next=d-drop<.01*k?cap:f-drop
  return hold?next:Math.min(next,Math.max(0,f-.58*dt))
}

// Valve illumination is visual only. The hot gas takes time to clear, while
// new wake samples and the refraction field must stop on the release step.
export function feedDrive(p,dt,command,accel,boost,cut){
  const live=!p.disabled&&p.engines?.some(e=>e.hp>0)
  const demand=live?clamp(command,0,1):0
  const gain=live?clamp(accel,0,1):0
  const goal=!live?0:boost?2.10:1.15*demand+.31*gain
  // A turn changes the measured acceleration continuously. Only an actual
  // command edge or a large change in load starts a new transition.
  const mode=!live||cut?0:boost?3:demand>0?2:1
  if(p.flameMode!==mode||Math.abs(p.flameGoal-goal)>.08){
    p.flameMode=mode
    p.flameStart=p.flame??0
    p.flameTime=0
  }
  p.flameGoal=goal
  p.flameTime+=dt
  const u=clamp(p.flameTime/(goal>p.flameStart?.1:.22),0,1)
  p.flame=!live||cut?goal:p.flameStart+(goal-p.flameStart)*u*u*(3-2*u)
  if(cut||!live)p.flameStart=goal
  p.feed=demand
  p.emission=!live?0:boost?1:.42*demand+.23*gain
  p.refraction=!live?0:boost?.79:.16*demand+.12*gain
}

// Constant acceleration from each thruster pair, with a damped flight computer.
// Turning the hull changes the thrust vector but never rotates its momentum.
export function integrate(p,dt,throttle,steer,strafe,brake,boost) {
  const pilot=p.kind==='player', fast=p.kind==='scout'
  const spec=pilot?1:fast?1.57:.68
  const drive=p.loadout?.engine
  const handling=spec*(drive?.handling??1)*(p.disabled?.17:1)
  const working=p.engineFraction??p.engines.reduce((n,port)=>n+Number(port.hp>0),0)/Math.max(1,p.engines.length)
  const previous=p.omega
  const turnPower=handling*(p.yawRate??1)*jetPower(p,steer||-previous,0)
  p.omega=approach(previous,steer*1.09*turnPower,dt*(steer?1.94:2.52)*turnPower)
  p.angle+=.5*(previous+p.omega)*dt
  const sin=Math.sin(p.angle),cos=Math.cos(p.angle)
  const f=p.vx*sin+p.vz*cos,s=-p.vx*cos+p.vz*sin
  const axial=(brake?f>0:throttle<0)?jetPower(p,0,0,true):working
  const motion=p.motionFactor??1
  const lateral=handling*(p.strafeRate??1)*jetPower(p,0,brake||!strafe?-s:strafe)*(p.glideTime>0?1.2:1)*motion
  const engine=(boost?11.5:5.28*spec)*(p.acceleration??1)*axial*(drive?.thrust??1)*motion
  const cap=(boost?12.2:pilot?7.55:fast?6.3:4.25)*(drive?.speed??1)*motion
  const stopping=(drive?.brake??1)*(p.acceleration??1)
  const drift=pilot&&!brake&&!boost&&throttle>=0&&(!working||!cap)
  const coasting=pilot&&!brake&&!boost&&throttle>=0&&f>cap
  const a=drift?approach(f,0,dt*.58):coasting?coast(f,drive?.speed??1,dt,throttle>0):brake?approach(f,0,dt*8.3*axial*stopping):throttle?
    approach(f,throttle*cap,engine*dt*(throttle<0?.71:1)):
    approach(f,0,dt*.58)
  const b=approach(s,brake?0:strafe*cap*.62,dt*(brake?7.9*stopping:strafe?3.4:1.85)*lateral)
  // Predicted poses use the same acceleration and momentum, but never
  // drive lights or change a shared jet's animation state.
  if(!p.forecast){
    const yaw=(p.omega-previous)/(dt*(steer?1.94:2.52)*turnPower||1)
    p.torque=damp(p.torque,yaw,9,dt)
    const axialRequest=coasting||drift?0:brake||throttle?(a-f)/(dt*(brake?8.3*axial*stopping:engine*(throttle<0?.71:1))||1):0
    const sideRequest=(b-s)/(dt*(brake?7.9*stopping:3.4)*lateral||1)
    jetsAt(p,dt,yaw,sideRequest,-axialRequest)
    if(pilot){
      const aftBrake=brake&&axialRequest>0
      feedDrive(p,dt,aftBrake?axialRequest:brake?0:throttle,axialRequest,boost,brake||throttle<0)
    }
    p.thrust=damp(p.thrust,clamp(axialRequest,-1,1),8,dt)
    p.lateral=damp(p.lateral,clamp(sideRequest,-1,1),7,dt)
    p.bank=damp(p.bank,clamp(p.omega*.176-p.lateral*.097,-.34,.34),3.6,dt)
    p.pitch=damp(p.pitch,clamp((a-f)/dt*.009,-.08,.08),3.8,dt)
  }
  const vx=a*sin-b*cos,vz=a*cos+b*sin
  if(p.bounds&&!p.forecast){
    const last=p.previous??={}
    last.x=p.x;last.z=p.z
  }
  p.x+=(p.vx+vx)*dt*.5;p.z+=(p.vz+vz)*dt*.5
  p.vx=vx;p.vz=vz
  if(p.bounds){
    // Keep tangential velocity intact, even when approaching a corner.
    for(const key of ['x','z']){
      const v=key==='x'?'vx':'vz',edge=p.bounds[key]
      let margin=0
      if(pilot&&Math.abs(p[key])+6+(p.extent??3.5)>edge){
        const axis=Math.sign(p[key])*(key==='x'?sin:cos)
        const across=Math.sign(p[key])*(key==='x'?-cos:sin)
        for(const [offset,r,side=0] of p.sections??SECTIONS.player)margin=Math.max(margin,axis*offset+side*across+r)
      }
      const gap=edge-margin-Math.abs(p[key])
      if(gap<6&&p[key]*p[v]>0)p[v]*=Math.exp(-dt*5*(1-gap/6)**2)
      if(gap<0){
        p[key]=Math.sign(p[key])*(edge-margin)
        if(p[key]*p[v]>0)p[v]=0
      }
    }
    return
  }
  const d=Math.hypot(p.x,p.z)
  if(d>RADIUS-4){
    const nx=p.x/d,nz=p.z/d
    const push=(d-RADIUS+4)*dt*4
    p.vx-=nx*push;p.vz-=nz*push
    if(d>RADIUS){
      const v=Math.max(0,nx*p.vx+nz*p.vz)
      p.x=nx*RADIUS;p.z=nz*RADIUS
      p.vx-=nx*v*1.17;p.vz-=nz*v*1.17
    }
  }
}

