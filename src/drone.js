import * as T from 'three'
import {patrolPart} from './hulls.js'
import {exhaust} from './drive.js'
import {itemFor} from './equipment.js'
import {turretProfile} from './hardware.js'
import {jetDemand} from './flight.js'

const ivory=0xe5ddcf, alloy=[0x8791a8,3], steel=[0x38425b,3], carbon=0x141a2b
const black=0x060917, driveColor=0x38adff
const ports=[-1,1].flatMap(side=>[
  {x:1.32*side,y:-.21,z:-.61,dx:side,dz:0,r:.09},
  {x:1.41*side,y:-.246,z:1.24,dx:side,dz:0,r:.09},
  {x:.265*side,y:.053,z:-2.225,dx:0,dz:-1,r:.078}
])

// The upper and lower shells share a chine. The two rear forks leave the
// engine exposed, with a continuous edge from each tip to the nose.
function fairing(b,side){
  const point=(x,y,z)=>[x*side,y,z]
  // z, inner edge, outer edge, shoulder height, chine, keel, bevel
  const stations=[
    [-2.18,0,.5,.22,.13,-.09,.014],[-.48,0,1.34,.37,-.08,-.43,.14],
    [.52,.31,1.46,.37,-.08,-.43,.13],[1.04,.47,1.44,.36,-.08,-.43,.12],
  ]
  const finish=[ivory,ivory,carbon,carbon,black,ivory]
  let prev
  function section(loop){
    if(prev)b.connect(prev,loop,i=>finish[i])
    else b.surface(loop,ivory)
    prev=loop
  }
  for(const [z,inset,width,h,chine,floor,bevel] of stations){
    section([point(inset,h,z),point(width-bevel,h,z),point(width,chine,z),
      point(width-.04,floor,z),point(inset,floor,z),point(inset,chine,z)])
  }
  section([point(.79,.244,2.13),point(1.04,.305,1.87),point(.97,-.15,2.235),
    point(.925,-.33,2.235),point(.79,-.33,2.235),point(.79,-.15,2.235)])
  b.surface([prev[0],prev[1],prev[2],prev[5]],ivory)
  b.surface(prev.slice(2),carbon)
}

function trim(b){
  // Recessed centre strip follows the slope of the nose.
  b.surface([[-.18,.23,-2.15],[.18,.23,-2.15],[.36,.338,-.94],[-.36,.338,-.94]],steel)
  for(const [x,y,z] of [[1.04,.332,1.5],[-.89,.28,1.94],[.745,.372,.618]]){
    b.hub(x,y-.023,z,.031,.03,steel,12)
    b.hub(x,y+.007,z,.023,.004,alloy,12)
    b.hub(x,y+.011,z,.009,.002,carbon,6)
  }
}

function radiator(b){
  const row=t=>[[.73+.48*t,.32+.17*t],[.98+.25*t,-.36+.1*t]]
  const slat=(a,c,y,m)=>b.plate([...row(a),...row(c).reverse()],y,y-.366,m)
  slat(0,1,.378,black)
  for(let i=1;i<4;i++)slat(i*.25-.047,i*.25+.047,.391,[0x1d2333,3])
}

// A single small luminous throat inside a much wider, unlit ceramic bell.
function drive(b){
  const y=-.17,z=1.84,r=.261
  const ring=(depth,radius)=>Array.from({length:24},(_,i)=>{
    const a=(i+.5)*Math.PI/12
    return [radius*Math.cos(a),y+radius*Math.sin(a),depth]
  })
  let rim=ring(.48,.57)
  b.surface(rim,carbon)
  for(const [depth,radius,material] of [
    [1.06,.59,steel],[1.085,.564,carbon],[1.42,.536,steel],[1.44,.49,carbon],
    [1.62,.48,carbon],[1.65,.516,steel],[1.83,.516,steel],[1.85,.49,steel],
    [1.85,.418,carbon],[1.65,.359,black],[1.65,.235,carbon],[1.8,.213,steel],
    [1.82,.196,carbon],[1.82,.144,black],[1.79,.125,steel]
  ]){
    const next=ring(depth,radius)
    b.connect(rim,next,material)
    rim=next
  }
  b.surface(rim,[driveColor,1])
  b.engines.push({x:0,y,z,r,color:driveColor})
}

// Each recess and its plume use the same local axis and exit position.
function thruster(b,{x,y,z,dx,dz,r}){
  const ring=(d,w)=>Array.from({length:16},(_,i)=>{
    const a=(i+.5)*Math.PI/8,u=r*w*Math.cos(a)
    return [x+dx*d*r+dz*u,y+r*w*Math.sin(a),z+dz*d*r-dx*u]
  })
  let rim=ring(-2.3,1.47)
  for(const [d,w,m] of [[-.32,1.47,carbon],[-.13,1.25,steel],[0,1.18,alloy],
    [0,.97,steel],[-.29,.78,black]]){
    const edge=ring(d,w)
    b.connect(rim,edge,m)
    rim=edge
  }
  b.surface(rim,0x112746)
}

// D-01 carries a streamlined Laser I. Bake the parked turret into the hull
// so the whole drone shares one shadow map, draw call and gate clip plane.
function laser(b){
  const item=itemFor({upgrades:{}},'laser-0')
  const profile=turretProfile('player',item)
  const light=[item.color,1]
  const pivot=-.2
  for(const [y,r,h,m] of [
    [.347,.89,.17,carbon],[.512,.875,.05,alloy],[.558,.794,.026,steel],
    [.578,.676,.048,black],[.621,.59,.109,steel]
  ])b.hub(0,y,pivot,r,h,m,48)

  const start=b.pos.length
  let prev
  for(const [z,w,base,h] of [[-.61,.51,.76,1.16],[-.19,.677,.652,1.21],
    [.28,.623,.685,1.207],[.584,.335,.778,1.12]]){
    const loop=[[-w+.13,h],[w-.13,h],[w,.978],[w-.06,base+.102],
      [w-.195,base],[-w+.195,base],[-w+.06,base+.102],[-w,.978]].map(([x,y])=>[x,y,z])
    if(prev)b.connect(prev,loop,i=>i<2||i===7?ivory:carbon)
    if(!prev||z>.5){
      b.surface([loop[7],...loop.slice(0,3)],ivory)
      b.surface(loop.slice(2),carbon)
    }
    prev=loop
  }
  b.shell(0,[[-.645,.315,1.1,1.279],[-.465,.366,1.1,1.365],
    [.33,.361,1.085,1.365],[.583,.316,1.034,1.119]],ivory,.47)
  b.box(0,.927,.586,.43,.174,.017,black)
  b.box(0,1.375,.032,.261,.067,.546,steel,.32)
  b.box(0,1.413,.032,.125,.018,.391,[0x1a99f8,1])
  for(const port of profile.ports){
    const x=port.x*1.5,y=.966,tip=port.z*1.75
    b.shell(x,[[-1.291,.177,y-.137,y+.142],[-1.193,.212,y-.185,y+.196],
      [-.57,.215,y-.191,y+.201]],0x232d46,.38)
    b.tube(x,y,-1.23,tip,.132,.105,steel,20)
    b.tube(x,y,tip+.3,tip+.22,.13,.125,light,20)
    b.tube(x,y,tip+.22,tip+.09,.112,.108,carbon,20)
    b.tube(x,y,tip+.094,tip,.113,.106,alloy,20)
    b.tube(x,y,tip,tip-.009,.075,.075,black,20)
    b.tube(x,y,tip-.009,tip-.014,.053,.053,light,20)
  }
  const yaw=-.23,c=Math.cos(yaw),s=Math.sin(yaw)
  for(let i=start;i<b.pos.length;i+=3){
    const x=b.pos[i],z=b.pos[i+2]
    b.pos[i]=x*c+z*s
    b.pos[i+2]=pivot+z*c-x*s
  }
}

function buildDrone(b){
  b.weld(()=>{
    fairing(b,-1)
    fairing(b,1)
    b.shell(0,[[-.53,.39,-.47,.352],[.56,.49,-.61,.35],[.819,.43,-.61,.309]],steel,.23)
    trim(b)
    radiator(b)
    drive(b)
    for(const port of ports)thruster(b,port)
    laser(b)
  })
}

export function companionDrone(glow){
  const drone=patrolPart('companion',buildDrone)
  drone.material.defines.ESCORT=1
  const u=drone.material.uniforms
  u.pilotHull.value=true
  u.exhaustTint.value.setHex(driveColor)
  const [engine]=drone.userData.engines
  function nozzle({x,y,z,r,dx=0,dz=1}){
    const beacon=new T.Sprite(new T.SpriteMaterial({map:glow,color:driveColor,depthWrite:false,
      blending:T.AdditiveBlending,transparent:true}))
    beacon.position.set(x+dx*r*.28,y,z+dz*r*.28)
    beacon.scale.setScalar(r*8)
    const jet=exhaust(r,new T.Color(driveColor))
    jet.position.set(x,y,z)
    jet.rotation.y=Math.atan2(dx,dz)
    jet.visible=beacon.visible=false
    drone.add(beacon,jet)
    return {beacon,jet}
  }
  const rcs=ports.map(port=>({...port,...nozzle(port)}))
  drone.userData={...drone.userData,...nozzle(engine),rcs}
  return drone
}

// Sprites and plumes are separate from the clipped hull. Fade them at the
// actual outlet, so a turn through the gate hides the near and far jets in order.
const outlet=new T.Vector3()
function lightJet(drone,{jet,beacon},time,power,brightness){
  const clip=drone.material.uniforms.warpPlane.value
  let fade=1
  if(clip.x||clip.y){
    outlet.copy(jet.position).applyQuaternion(drone.quaternion).multiplyScalar(drone.scale.x).add(drone.position)
    const d=clip.x*outlet.x+clip.y*outlet.z+clip.z
    fade=T.MathUtils.smoothstep(d,0,drone.scale.x*.64)
  }
  jet.visible=beacon.visible=power>.035&&fade>0
  beacon.material.opacity=brightness*fade
  const u=jet.material.uniforms
  u.coverage.value=fade
  u.power.value=power
  u.time.value=time
}

// Keep the escort in the render scene, outside the frigate's hit tests and
// equipment hierarchy. Bank independently so a roll never sweeps it into the hull.
export function flyDrone(drone,hero,time,player,flight=player?1:0){
  drone.visible=hero.visible
  if(!drone.visible)return
  const {x:pitch,y:yaw,z:bank}=hero.rotation
  const turn=player?.omega??0, thrust=player?.flame??.4*(1-flight)
  const scale=hero.scale.x
  const sway=Math.sin(time*1.24),side=6.6+.16*sway
  const aft=.12+.21*Math.sin(time*1.56)+flight*(1.05+thrust*.46+turn*.78)
  const c=Math.cos(yaw),s=Math.sin(yaw)
  drone.position.set(side*c+aft*s,1.12+.17*Math.sin(time*2.1),aft*c-side*s)
    .multiplyScalar(scale).add(hero.position)
  drone.rotation.set(pitch*.7,yaw-turn*.16+.05*Math.sin(time),bank*1.24+.05*Math.cos(time*1.7),'YXZ')
  drone.scale.setScalar(.56*scale)
  const u=drone.material.uniforms
  u.warpPlane.value.copy(hero.material.uniforms.warpPlane.value)
  const reverse=Math.max(0,-(player?.thrust??0))
  const power=(.34+.68*thrust)*(1-reverse)
  u.drive.value.set(power,time)
  lightJet(drone,drone.userData,time,power+.23*(1-reverse),.77+.22*thrust-.64*reverse)
  // In formation the pilot's damped acceleration drives the jets. At rest
  // a brief correction arrests the lateral drift at either end of the sway.
  const lateral=player?(player.lateral??0):-.62*sway*T.MathUtils.smoothstep(Math.abs(sway),.9,1)
  for(const port of drone.userData.rcs){
    const level=T.MathUtils.clamp(jetDemand(port,player?.torque??turn,lateral,reverse),0,1)
    lightJet(drone,port,time,1.48*level,(1.84+flight)*level)
  }
}
