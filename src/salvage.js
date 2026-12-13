import {BOUNDS,BY_ID,START,DOCK,chartPosition,encounterRandom} from './sector.js'
import {distance,intercept,toLocal,clamp,surface} from './flight.js'
import {scrap,validScrap} from './cargo.js'
import {Vector3,Euler} from 'three'

// Slots persist independently of the finite lifetime of jettisoned cargo.
const sites={
  S1:['tank'],B1:['tank'],B2:['tank','cable'],B3:['shoe','tank'],B4:['tank'],
  P1:['panel','panel'],P2:['glass'],P3:['log'],P5:['cable','cable'],P6:['prism'],P7:['shoe'],P8:['log'],
  R1:['panel'],R3:['panel'],R4:['radiator','panel'],R6:['panel'],R9:['panel','radiator'],
  Y1:['cable'],Y3:['glass'],Y5:['cable'],Y6:['cable'],Y8:['cable'],Y9:['cable'],G1:['prism'],
  T1:['panel','tank','cable'],T2:['cable','panel','log']
}
export const lanes={T1:chartPosition(-68,-168),T2:chartPosition(42,138)}
const slots=Object.entries(sites).flatMap(([source,list])=>list.map((kind,i)=>({source,kind,i})))
function placement(g,slot,cycle,others){
  const {source,kind,i}=slots[slot]
  const center=BY_ID[source]??lanes[source]??START
  const id='salvage-'+source+'-'+i+'-'+cycle
  const random=encounterRandom(g.campaign.seed,id)
  for(let attempt=0;attempt<120;attempt++){
    const a=random()*Math.PI*2
    const radius=(center.r??4)+3+random()*7+attempt*.09
    let x=center.x+Math.sin(a)*radius,z=center.z+Math.cos(a)*radius
    if(source==='S1'&&cycle===1){x=START.x+7.8;z=START.z-3.7}
    if(lanes[source]){x=center.x+8*i+random();z=center.z+5*i+random()}
    const point={x,z}
    if(Math.abs(x)>BOUNDS.x-5||Math.abs(z)>BOUNDS.z-5||distance(point,DOCK)<12||
      center.cache&&distance(point,center.cache)<7||others.some(o=>!o.taken&&distance(point,o)<3.6))continue
    if(g.obstacles(point,point,5).some(o=>distance(o,point)<o.r+4))continue
    return {slot,id,cycle,x,z,seen:false,taken:false,renewAt:0,item:scrap(id,kind,1,source)}
  }
  throw Error('Нет места для находки '+id)
}
export function seedScrap(g){
  const drops=[]
  for(let i=0;i<slots.length;i++)drops.push(placement(g,i,1,drops))
  return drops
}
export function checkScrap(g){
  const c=g.campaign
  for(const o of c.scrap){
    const d=distance(o,g.player)
    if(!o.taken){
      if(!o.seen&&d<=31){o.seen=true;g.emit('salvage',o)}
    }else if(g.time>=o.renewAt&&d>100&&!g.inView?.(o)){
      const next=placement(g,o.slot,o.cycle+1,c.scrap)
      if(distance(next,g.player)>100&&!g.inView?.(next))Object.assign(o,next)
    }
  }
}
export function validSalvage(c,items){
  if(c.recordings!==undefined&&(!Array.isArray(c.recordings)||c.recordings.some(s=>typeof s!=='string')))return false
  if(c.scrap===undefined)return true
  if(!Array.isArray(c.scrap)||c.scrap.length!==slots.length)return false
  return c.scrap.every((o,slot)=>{
    const {kind,source,i}=slots[slot]
    if(o?.slot!==slot||o.id!=='salvage-'+source+'-'+i+'-'+o.cycle||
      !Number.isSafeInteger(o.cycle)||o.cycle<1||typeof o.seen!=='boolean'||typeof o.taken!=='boolean'||
      !Number.isFinite(o.x)||!Number.isFinite(o.z)||!(Math.abs(o.x)<BOUNDS.x&&Math.abs(o.z)<BOUNDS.z)||
      !Number.isFinite(o.renewAt)||o.inTransit!==undefined&&typeof o.inTransit!=='boolean'||
      o.inTransit&&(o.taken||!Number.isFinite(o.y)||!Number.isFinite(o.safe?.x)||!Number.isFinite(o.safe?.z)||
        Math.abs(o.safe.x)>=BOUNDS.x||Math.abs(o.safe.z)>=BOUNDS.z))return false
    return o.taken?o.renewAt>0&&!o.item:!items.has(o.id)&&o.renewAt===0&&o.item?.id===o.id&&
      validScrap(o.item)&&o.item.quantity===1&&o.item.kind===kind&&o.item.source===source
  })
}

const smooth=k=>k*k*(3-2*k)
const attitude=p=>new Euler(p.pitch||0,p.angle+Math.PI,p.bank||0,'YXZ')
const worldPoint=(p,v)=>v.multiplyScalar(p.scale).applyEuler(attitude(p)).add(new Vector3(p.x,0,p.z))
export const reach=(p,d)=>surface(p,d).distance
export function tractorLock(p,drop){
  const {x,z}=toLocal(p,drop),scale=p.scale
  const side=scale>1.5?clamp(z,-3.8,3.5):1
  const length=Math.hypot(x,z-side)||1
  const ux=x/length,uz=(z-side)/length
  const margin=.54/scale
  // A tiny allowance around the bounding box keeps rotating containers
  // outside the hull while they descend. Keep the chosen side until release.
  const edge=Math.min((3.55+margin)/Math.max(1e-6,Math.abs(ux)),
    ((uz<0?6.94+side:5.65-side)+margin)/Math.max(1e-6,Math.abs(uz)))
  const approach=Math.min(edge,length)
  const start=worldPoint(p,new Vector3(x,0,z))
  const gap=reach(p,drop)
  return {drop,seconds:1+gap/7+Math.max(0,scale-.505)*.52,progress:0,
    x,z,side,outerX:ux*approach,outerZ:side+uz*approach,initialY:.23-start.y,
    initial:{x:drop.x,z:drop.z},safe:{x:drop.x,z:drop.z}}
}
export function tractorPath(p,lock,t){
  const {x,z,side,outerX,outerZ,initialY}=lock
  const k=smooth(Math.min(1,t/.56)),u=smooth(Math.max(0,(t-.56)/.44))
  const dive=smooth(clamp((t-.05)/.47,0,1))
  const depth=-1.16-.56/p.scale
  // The entire object is below the keel before the final inward arc.
  const y=depth*dive+(-1.02-depth)*u**6
  const point=worldPoint(p,new Vector3((x+(outerX-x)*k)*(1-u),y,
    (z+(outerZ-z)*k)*(1-u)+side*u))
  // Preserve the initial world position while the beam takes up slack.
  // A pilot flying straight away can still break the lock.
  const tension=smooth(Math.min(1,t/.48))
  point.x=lock.initial.x+(point.x-lock.initial.x)*tension
  point.z=lock.initial.z+(point.z-lock.initial.z)*tension
  point.y+=initialY*(1-dive)
  return point
}
export function receiver(p,lock){
  return worldPoint(p,new Vector3(0,-1.02,lock.side))
}

export function obstructed(g,a,b,r=.38){
  const d=distance(a,b)
  return g.obstacles(a,b,r).some(o=>distance(a,o)<o.r+r||
    d>0&&intercept(a,(b.x-a.x)/d,(b.z-a.z)/d,o,r,d)<Infinity)
}
