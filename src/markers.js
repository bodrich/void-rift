import {BOUNDS} from './sector.js'
import {clamp,distance} from './flight.js'
import {disengage} from './guidance.js'

export const pinKinds={note:'Флаг',ore:'Жила',danger:'Опасность',via:'Обход'}
export const pinShape={note:'M-5 8V-8H7L3 -4L7 0H-3V8Z',ore:'M0 -8L7 0L0 8L-7 0Z',danger:'M0 -8L9 7H-9Z',via:'M-8 4V2H1V-5H-2L2 -9L6 -5H3V4Z'}
export const bounded=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.z)&&Math.abs(p.x)<=BOUNDS.x&&Math.abs(p.z)<=BOUNDS.z
const local=(g)=>g.campaign.system??'atlas'
export function mountPins(g){
  const sets=g.campaign.marks??={}
  g.pins=sets[local(g)]??=[]
}
export function validMarkers(c){
  if(c.route!=null&&!bounded(c.route))return false
  if(c.marks===undefined)return true
  return !!c.marks&&!Array.isArray(c.marks)&&typeof c.marks==='object'&&Object.entries(c.marks).every(([system,list])=>
    ['atlas','solveig','cinnabar'].includes(system)&&Array.isArray(list)&&list.length<=100&&new Set(list.map(p=>p.id)).size===list.length&&
    list.every(p=>bounded(p)&&p.system===system&&p.type==='pin'&&typeof p.id==='string'&&/^M[1-9]\d{0,8}$/.test(p.id)&&
     typeof p.name==='string'&&p.name.length<=32&&typeof p.note==='string'&&p.note.length<=160&&Object.hasOwn(pinKinds,p.kind)&&typeof p.star==='boolean'&&
     typeof p.source==='string'&&p.source.length<32&&Number.isFinite(p.seenAt)&&p.seenAt>=0&&[0,5,12.5,25].includes(p.r)))
}
export function setPin(g,data,id){
  let pin=g.pins.find(p=>p.id===id)
  if(!pin&&g.pins.length>=100||!bounded(data)||!Object.hasOwn(pinKinds,data.kind))return
  if(!pin){
    const next=1+Math.max(0,...g.pins.map(o=>+o.id.slice(1)),+(g.undoPin?.old?.id.slice(1)??0))
    pin={id:'M'+next,system:local(g),type:'pin'}
    g.pins.push(pin)
  }
  g.undoPin={id:pin.id,old:pin.name?{...pin}:null}
  if(g.target?.id===pin.id||g.autopilot?.via?.id===pin.id)disengage(g,'Метка изменена')
  return Object.assign(pin,{x:data.x,z:data.z,kind:data.kind,source:data.source??'',star:!!data.star,
    name:(data.name?.trim()||pinKinds[data.kind]+' '+pin.id.slice(1)).slice(0,32),note:(data.note??'').slice(0,160),
    r:data.kind==='danger'&&[5,12.5,25].includes(data.r)?data.r:0,seenAt:data.seenAt??g.time})
}
export function removePin(g,id){
  const i=g.pins.findIndex(p=>p.id===id)
  if(i<0)return
  if(g.target?.id===id||g.autopilot?.via?.id===id){
    disengage(g,'Метка удалена')
    if(g.target?.id===id)g.target=null
    g.campaign.route=null
  }
  g.undoPin={id,old:g.pins.splice(i,1)[0]}
}
export function undoPin(g){
  const snapshot=g.undoPin
  if(!snapshot)return
  removePin(g,snapshot.id)
  if(snapshot.old)g.pins.push(snapshot.old)
  g.undoPin=null
  return true
}
export const atPin=(p,dx=0,dz=0)=>({x:clamp(p.x+dx,-BOUNDS.x,BOUNDS.x),z:clamp(p.z+dz,-BOUNDS.z,BOUNDS.z)})
export function samePin(g,draft){return g.pins.find(p=>p.id!==draft.id&&p.kind===draft.kind&&distance(p,draft)<=1)}
export function markTarget(g){
  const o=g.target
  if(!o)return null
  if(o.type==='pin')return {pin:o.id,system:local(g)}
  if(o.type==='civilian'||o.type==='call'||o.type==='weather')return null
  return o.id
}
