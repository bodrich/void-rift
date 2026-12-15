import * as T from 'three'
import {attitude,toWorld} from './shield.js'
import {scarLocation} from './impacts.js'
import {shockLife,shockRadius} from './detonation.js'
import {noiseFor} from './surface.js'

const copper=[2.34,.43,.021],gold=[2.37,1.06,.092]
const arc=[.13,.48,1.62],violet=[.34,.22,1.65]
const front=[1.04,.49,.21]
const tau=Math.PI*2
const random=Math.random

function scatter(ship,fire,core,at,size,detail,orientation){
  const random=noiseFor(ship.id??ship.kind,Math.round(at*1000))
  const count=Math.ceil((16+size)*detail)
  let angle=random()*tau
  for(let i=0;i<count;i++){
    angle+=2.4+(random()-.5)*1.32
    const lag=random()**2*.13
    const start=new T.Vector3(core.x+ship.vx*lag,core.height,core.z+ship.vz*lag)
    const velocity=new T.Vector3(Math.sin(angle),random()*1.41-.65,Math.cos(angle))
    velocity.applyQuaternion(orientation).normalize().multiplyScalar((1.16+random()**1.62*3.41)*size)
    velocity.x+=ship.vx;velocity.z+=ship.vz
    const seed=random(),radius=(.017+.019*seed)*size
    fire.impacts.flakes.emit(at+lag,start,velocity,1.18+seed*.86,radius,seed,1.2+seed,7+random()*14)
    fire.cinders.emit(at+lag,start,velocity,.52+seed*.71,ship.vx,ship.vz,radius,seed)
  }
  // A few fast splinters escape together through each opening, ahead of
  // the slower burning fragments. Avoid a uniform radial spray.
  for(let i=0;i<Math.round(3*detail);i++){
    angle+=2.4+(random()-.5)
    for(let j=0;j<6;j++){
      const a=angle+(random()-.5)*.37
      const v=new T.Vector3(Math.sin(a),.22+random()*.47,Math.cos(a))
      v.applyQuaternion(orientation).multiplyScalar((3.2+random()*4.2)*size)
      const dt=(i-1)*.022+random()*.021
      const spot={x:core.x+ship.vx*dt,height:core.height,z:core.z+ship.vz*dt}
      fire.flares.put(7,at+dt,spot,copper,.14+random()*.21,v.x+ship.vx,v.y,v.z+ship.vz)
    }
  }
}

// Propagate from the last failed plate. Each compartment carries the ship's
// velocity until the front arrives. All the secondary events are scheduled
// on simulation time so pause, frame drops and photos keep the same phase.
export function rupture(ship,fire,blast=false,detail=1,elapsed=fire.elapsed){
  const {flares,blasts}=fire
  // The damage tick can be several physics steps past the previous frame.
  // Advance new geometry only for the part of this frame after the hit.
  const offset=Math.max(0,elapsed-fire.elapsed)
  const scale=ship.scale
  const mark=ship.burns.at(-1)
  const hit=mark&&scarLocation(mark)
  const origin=new T.Vector3(hit?.x||0,hit?.y??.5,hit?.z||0)
  const {vents,reactor}=fire.wreckage.destroy(ship,origin,fire.shipFor?.(ship),offset)
  const orientation=attitude(ship)
  const extent=ship.extent??(ship.kind==='scout'?1.8:2.7)
  const size=Math.min(11.8,1.91+extent*1.08)
  const reduced=fire.reducedMotion
  const point=(local,delay)=>{
    const p=toWorld(ship,local)
    return {x:p.x+ship.vx*delay,height:p.y,z:p.z+ship.vz*delay}
  }
  const contact=point(origin,0)
  // Eject a lopsided spray at the fracture and retain inherited momentum.
  const outward=origin.clone().applyQuaternion(orientation).normalize()
  for(let j=0;j<41*detail;j++){
    const v=outward.clone().addScaledVector(new T.Vector3().randomDirection(),.6+random()*.96)
    v.normalize().multiplyScalar(4.5+random()**1.35*19.4)
    flares.put(3,elapsed+random()*.047,contact,j%4?copper:gold,.21+random()*.6,
      v.x+ship.vx,v.y,v.z+ship.vz)
  }
  if(!blast)blasts.ignite({...contact,vent:true,vx:ship.vx,vz:ship.vz},size*.38,.72,offset)

  // Keep the reactor at every LOD. A simultaneous impact replaces only
  // the first breach, never the delayed release further inside the hull.
  const core=point(reactor.local,reactor.delay)
  const at=elapsed+reactor.delay
  blasts.ignite({...core,main:true,vx:ship.vx,vz:ship.vz},size*(reduced?.72:1),1.31+size*.046,offset+reactor.delay)
  if(!reduced){
    flares.put(8,at,core,front,shockLife,size*shockRadius,ship.vx,ship.vz)
    scatter(ship,fire,core,at,size,detail,orientation)
  }
  const count=Math.round(vents.length*detail)
  for(let i=0;i<count;i++){
    const {local:place,delay}=vents[Math.floor(i*vents.length/count)]
    const p=point(place,delay)
    const start=elapsed+delay
    const r=size*(.29+random()*.17)
    const vent=new T.Vector3(.83*Math.sign(place.x),.18+random()*.53,Math.sign(place.z)*.51).applyQuaternion(orientation)
    const heat={...p,vent:true,vx:ship.vx+vent.x*r,vz:ship.vz+vent.z*r,vy:vent.y*r}
    blasts.ignite(heat,r,.72+random()*.31,offset+delay)
    for(let j=0;j<17*detail;j++){
      const v=vent.clone().addScaledVector(new T.Vector3().randomDirection(),.74).normalize()
      v.multiplyScalar(1.89+random()*8.85)
      v.x+=ship.vx;v.z+=ship.vz
      flares.put(3,start+.05*random(),p,j%3?copper:gold,.27+random()*.66,v.x,v.y,v.z)
      if(j%4===0){
        flares.put(6,start+.08*random(),p,gold,.38+random()*.91,v.x*.81,v.y*.76,v.z*.82)
      }
    }
  }
  if(!ship.disabled&&detail>0&&!reduced)for(const e of ship.engines){
    if(e.hp<=0)continue
    const port=new T.Vector3(e.x,e.y,e.z)
    const dt=Math.min(.51,.078+port.distanceTo(origin)*scale*.094)
    const aft=point(port,dt)
    for(let j=0;j<7*detail;j++){
      const phi=random()*tau
      const local=new T.Vector3(Math.sign(e.x)*(1.1+random()*1.77),Math.cos(phi)*1.76+.39,Math.sin(phi)*1.54+1.31)
      local.applyQuaternion(orientation).normalize().multiplyScalar(5.4+random()*7.1)
      flares.put(3,elapsed+dt+random()*.14,aft,j%3?arc:violet,.34+random()*.58,
        ship.vx+local.x,local.y,ship.vz+local.z)
    }
  }
  return contact
}
