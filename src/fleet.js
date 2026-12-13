import {SLOTS} from './equipment.js'
import {portAxis,portBeacon} from './sector.js'
import {designs,capitalFrame} from './hull-catalog.js'

// One physical hull per design. Positions below are in the yard's local frame.
// The first three indices keep their historical meaning in saved profiles.
export const moduleNames={engine:'Двигатель',shield:'Щит',repair:'Ремонт'}
function layout({key,classId=key,mounts,guns,size,drill=false,modules=[],...spec}){
  const slots=mounts.map(([x],i)=>{
    const side=x<0?'port':x>0?'starboard':'aft'
    const n=i<3?1:2+Math.floor((i-3)/2)
    const label=x<0?'Левый борт':'Правый борт'
    return {key:side+(n===1?'':n),type:'turret',size:'L',drill,
      name:!x||mounts.length===3?SLOTS[i].name:label+' · '+n}
  })
  guns.forEach((x,i)=>slots.push({key:i?'gun2':'gun',type:'gun',size,
    name:x?(x<0?'Курсовое · Л':'Курсовое · П')+' / '+size:'Курсовое орудие'}))
  slots.push(...SLOTS.slice(4))
  modules.forEach((group,i)=>slots.push({key:'mod'+(i+1),type:'module',group,
    name:'Корпус '+(i+1)+' · '+moduleNames[group]}))
  return {key,classId,mounts,guns,size,slots,drill,modules,...spec,length:12.545716*.505*20*spec.scale}
}

const frigateMounts=[[-1.22,.99,-2.16],[1.22,.99,-2.16],[0,1.04,2.8]]
const pair=z=>[[-1.91,1.06,z],[1.91,1.06,z]]
const aft=[0,1.13,3.62]
// Off-axis sections follow the corners of large engine pods and the
// twin bows. Their third component is lateral displacement in sim units.
const pods=(z,r,x)=>[[z,r,x],[z,r,-x]]
const aftPods=pods(-2.37,.47,1.005)
export const FLEET={
  scout:layout({key:'scout',name:'Скаут',role:'Разведка',price:300,
    scale:.5,capacity:8,hp:90,turn:1.5,lateral:1.8,thrust:1.38,mass:1.5,
    guns:[-.9,.9],size:'S',mounts:[],
    sections:[...aftPods,[-1.72,1.12],[-.74,1.49],[.34,1.24],[1.35,.94],[2.43,.77],[3.08,.41]]}),
  frigate:layout({key:'frigate',name:'Фрегат',role:'Патруль',price:0,
    scale:1,capacity:24,hp:180,turn:3.17,lateral:1,thrust:1,mass:3.2,
    guns:[0],size:'L',mounts:frigateMounts,drill:true}),
  corvette:layout({key:'corvette',name:'Корвет',role:'Промысел',price:1200,
    scale:2,capacity:36,hp:320,turn:4.5,lateral:.8,thrust:.83,mass:7.2,
    guns:[-1,1],size:'M',mounts:frigateMounts,drill:true,
    sections:[...aftPods,[-1.39,1.45],[-.21,1.46],[.94,1.09],[1.91,.89],...pods(2.68,.391,.49),...pods(3.205,.281,.503)]}),
  cruiser:layout({key:'cruiser',name:'Крейсер',role:'Эскорт',price:2600,
    scale:1.5,capacity:60,hp:600,turn:7,lateral:.55,thrust:.67,mass:15,
    guns:[0],size:'L',mounts:[...pair(-2.49),aft,...pair(2.23)],
    sections:[...aftPods,[-1.51,1.34],[-.54,1.32],[.57,1.38],[1.48,1.19],[2.44,.76],[3.12,.37]]}),
  dreadnought:layout({key:'dreadnought',name:'Дредноут',role:'Флагман',price:5800,
    scale:10,capacity:96,hp:1200,turn:12,lateral:.3,thrust:.45,mass:38,
    guns:[-.81,.81],size:'L',mounts:[...pair(-4.16),aft,...pair(-1.64),...pair(.88),...pair(3.4)],
    sections:[...aftPods,[-1.52,1.33],[-.55,1.42],[.57,1.42],[1.56,1.33],[2.08,1.19],...pods(2.21,.382,.962),[2.94,.55],...pods(3.16,.31,.389)]})
}
// Original keys remain valid for old saves, the starter and demo loadouts.
export const VARIANTS=Object.fromEntries(Object.values(FLEET).map(base=>[base.key,designs(base).map(layout)]))
// The experimental frames reuse the same dimensional stations, mounts
// and collision builder as the production yard. They never enter its 200 rows.
function prototype(classId,source,id,model,capacity,hp,price){
  const base=designs(FLEET[classId]).find(v=>v.key===classId+'-'+source)
  return layout({...base,key:'prototype-'+id,prototypeId:id,name:FLEET[classId].name+' «'+model+'»',
    model,role:'Опытный',guns:[0],capacity,hp,price,modules:['engine','repair'],drill:true})
}
export const PROTOTYPES=[
  prototype('frigate','deep-ray','imprint','Оттиск',28,155,900),
  prototype('corvette','deep-arc','isthmus','Перешеек',44,285,1600)
]
export const HULLS={...FLEET,...Object.fromEntries([...Object.values(VARIANTS).flat(),...PROTOTYPES].map(s=>[s.key,s]))}
export const shipSpec=body=>HULLS[body?.ship??'frigate']
export const forSale=spec=>!!spec&&!spec.prototypeId&&spec.classId!=='dreadnought'
export const ownShip=(c,key)=>shipSpec(c).key===key||Object.hasOwn(c.parked??{},key)
export function emptyHull(key){
  return {installed:Object.fromEntries(HULLS[key].slots.map(s=>[s.key,null])),previousTurrets:null}
}

// Heavy ships use the forward coupler on the outside of the pier. Facing
// the station this places that coupler precisely at the standard B2 beacon.
export const hasCoupler=c=>capitalFrame(shipSpec(c))
export const couplerDistance=c=>hasCoupler(c)?6.91*.505*shipSpec(c).scale:0
export function berth(c,port=c.port){
  const axis=portAxis(port),dock=portBeacon(port),d=couplerDistance(c)
  return {x:dock.x-axis.x*d,z:dock.z-axis.z*d}
}
export function coupler(p){
  const d=couplerDistance(p)
  return {x:p.x+Math.sin(p.angle)*d,z:p.z+Math.cos(p.angle)*d}
}
