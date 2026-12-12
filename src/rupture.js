import * as T from 'three'
import {attitude,toWorld} from './shield.js'
import {scarLocation} from './impacts.js'

const copper=[2.34,.43,.021],gold=[2.37,1.06,.092]
const arc=[.144,.198,2.98],violet=[.336,.068,2.46]
const tau=Math.PI*2
const random=Math.random

// Propagate from the last failed plate. Each compartment carries the ship's
// velocity until the front arrives. All the secondary events are scheduled
// on simulation time so pause, frame drops and photos keep the same phase.
export function rupture(ship,fire){
  const {flares,blasts,elapsed}=fire
  const scale=ship.scale
  const mark=ship.burns.at(-1)
  const hit=mark&&scarLocation(mark)
  const length=ship.kind==='player'?5.35:2.7
  const origin=new T.Vector3(hit?.x||0,hit?.y??.5,hit?.z||0)
  origin.z=T.MathUtils.clamp(origin.z,-length,length)
  fire.wreckage.destroy(ship,origin)
  const orientation=attitude(ship)
  const size=ship.kind==='scout'?2.71:3.72
  const point=(local,delay)=>{
    const p=toWorld(ship,local)
    return {x:p.x+ship.vx*delay,height:p.y,z:p.z+ship.vz*delay}
  }
  const contact=point(origin,0)
  flares.put(4,elapsed,contact,gold,.148,1.78)
  // Eject a lopsided spray at the fracture and retain inherited momentum.
  const outward=origin.clone().applyQuaternion(orientation).normalize()
  for(let j=0;j<41;j++){
    const v=outward.clone().addScaledVector(new T.Vector3().randomDirection(),.6+random()*.96)
    v.normalize().multiplyScalar(4.5+random()**1.35*19.4)
    flares.put(3,elapsed+random()*.047,contact,j%4?copper:gold,.21+random()*.6,
      v.x+ship.vx,v.y,v.z+ship.vz)
  }
  blasts.ignite({...contact,vx:ship.vx*3.12,vz:ship.vz*3.12},size*.44,.72)
  for(let i=-2;i<=2;i++){
    const place=new T.Vector3((i%2)*.57,.12+random()*.51,i*length*.443)
    const delay=place.distanceTo(origin)*scale*.13+.043+random()*.041
    const p=point(place,delay)
    const start=elapsed+delay
    const main=i===0
    const sign=i%2===0?1:-1
    const r=size*(main?.989:.36+random()*.19)
    const vent=new T.Vector3(.83*sign,.18+random()*.53,Math.sign(i)*.51).applyQuaternion(orientation)
    const heat={...p,vx:ship.vx*3.19+vent.x*3.48,vz:ship.vz*3.19+vent.z*3.48,vy:vent.y*.88}
    blasts.ignite(heat,r,main?1.51:.94+random()*.25,delay)
    flares.put(4,start,p,copper,main?.322:.186,main?2.66:1.24)
    for(let j=0;j<17;j++){
      const v=vent.clone().addScaledVector(new T.Vector3().randomDirection(),.74).normalize()
      v.multiplyScalar(1.89+random()*8.85)
      v.x+=ship.vx;v.z+=ship.vz
      flares.put(3,start+.05*random(),p,j%3?copper:gold,.27+random()*.66,v.x,v.y,v.z)
      if(j%4===0){
        flares.put(6,start+.08*random(),p,gold,.38+random()*.91,v.x*.81,v.y*.76,v.z*.82)
      }
    }
    // A few blue-white discharges leave the two drives in opposing fans.
    if(Math.abs(i)!==1)continue
    const port=new T.Vector3(i*1.5,.2,length*.83)
    const dt=.07+delay*.77
    const aft=point(port,dt)
    for(let j=0;j<7;j++){
      const phi=random()*tau
      const local=new T.Vector3(i*(1.1+random()*1.77),Math.cos(phi)*1.76+.39,Math.sin(phi)*1.54+1.31)
      local.applyQuaternion(orientation).normalize().multiplyScalar(5.4+random()*7.1)
      flares.put(5,elapsed+dt+random()*.14,aft,j%3?arc:violet,.41+random()*.87,
        ship.vx+local.x,local.y,ship.vz+local.z)
    }
  }
}
