import {HULLS,PROTOTYPES,emptyHull,ownShip,shipSpec} from './fleet.js'
import {CREW,SKILLS} from './fleet-effects.js'
import {warehouse} from './inventory.js'
import {postFinance} from './finance.js'
import {BY_ID} from './sector.js'
import {at,takeMaterials} from './trade.js'
import {canFreight,startFreight,pickupFreight,deliverFreight} from './enterprise.js'

export const milestones=['Q001','Q004','Q008','Q012','Q016','Q020','Q024','archives']
export const crewLimit=s=>({scout:1,frigate:1,corvette:2,cruiser:3,dreadnought:3})[s.classId]
export const busy=(c,key)=>c.personnel?.trips.find(t=>t.ship===key)
export const assigned=(c,key)=>Object.keys(c.personnel?.crew??{}).filter(id=>c.personnel.crew[id].ship===key)
const archives=c=>c.quests?.contacts.filter(id=>/^P[1-8]$/.test(id))??[]
export const earned=c=>milestones.filter(id=>id==='archives'?new Set(archives(c)).size>=3:c.quests?.cases[id]?.status==='done')
const unique=a=>Array.isArray(a)&&new Set(a).size===a.length
const record=a=>!!a&&typeof a==='object'&&!Array.isArray(a)
const validTree=(tree,max)=>unique(tree)&&tree.length<=max&&tree.every(key=>{
  if(typeof key!=='string'||!/[123]$/.test(key))return false
  const branch=key.slice(0,-1)
  return Object.hasOwn(SKILLS,branch)&&tree.includes(branch+'1')
})
export function career(c){
  const p=c.personnel??={crew:{},skills:[],trips:[],completed:[],serial:0,plans:[],built:{}}
  p.awards=earned(c)
  return p
}
export function selectSkills(c,keys){
  if(!c.docked||!validTree(keys,earned(c).length))return false
  career(c).skills=[...keys]
  return true
}
export function hire(c,id){
  if(!at(c,'B2')||!Object.hasOwn(CREW,id)||c.personnel?.crew[id])return false
  const [name,fee]=CREW[id]
  const receipt=postFinance(c,-fee,name,{category:'Экипаж',ref:'hire-'+id})
  if(!receipt)return false
  career(c).crew[id]={ship:null,receipt:receipt.id}
  return true
}
export function assign(c,id,key){
  const person=c.personnel?.crew?.[id]
  if(!at(c,'B2')||!person||!Object.hasOwn(CREW,id)||busy(c,person.ship)||person.ship===key)return false
  if(key!==null&&(!ownShip(c,key)||busy(c,key)||assigned(c,key).length>=crewLimit(HULLS[key])))return false
  person.ship=key
  return true
}
export const routes={
  mail:{title:'Почта · B2 → B4 → B2',stops:['B2','B4','B2'],times:[0,150,300],volume:2},
  company:{title:'Шеелит артели · B2 → Y5 → B3 → B2',stops:['B2','Y5','B3','B2'],times:[0,60,240,300],volume:4}
}
const pilotOf=(c,key)=>assigned(c,key).find(id=>id==='rina'||id==='arlie')
export function tripBlock(c,key,kind){
  if(!at(c,'B2'))return 'Отправление только на B2'
  if(!c.parked?.[key]||!Object.hasOwn(routes,kind))return 'Нужен второй корабль'
  if(busy(c,key))return 'Занят · осталось '+remaining(busy(c,key))+' с'
  if(!c.parked[key].installed.engine)return 'Установите отдельный двигатель'
  if(!pilotOf(c,key))return 'Назначьте Рину или Арли'
  if(c.personnel.trips.some(t=>t.kind===kind))return 'Этот заказ уже выполняется'
  if(HULLS[key].capacity<routes[kind].volume)return 'Недостаточно места'
  if(kind==='mail')return c.credits>=12?'':'Нужно 12 CR'
  return c.industry&&canFreight(c)?'':'Нужны свободная партия артели и 12 CR в кассе'
}
export function dispatch(c,ship,kind){
  if(tripBlock(c,ship,kind))return false
  const p=career(c),id='flight-'+(p.serial+1)
  const freight=kind==='company'?startFreight(c):null
  if(kind==='company'&&!freight)return false
  if(kind==='mail'&&!postFinance(c,-12,'Доставка почты · обслуживание',{category:'Флот',ref:id}))return false
  p.serial++
  p.trips.push({id,ship,pilot:pilotOf(c,ship),kind,freight,elapsed:0,delay:0,
    recalled:false,delivered:false,loaded:kind==='mail'})
  return true
}
export function recall(c,id){
  const trip=c.personnel?.trips.find(t=>t.id===id)
  if(!trip||trip.recalled||trip.kind==='mail'&&trip.delivered)return false
  trip.recalled=true
  return true
}
export function delayFlight(c,id,seconds){
  const trip=c.personnel?.trips.find(t=>t.id===id)
  if(!trip||trip.delivered||trip.delay||!Number.isSafeInteger(seconds)||seconds<=0)return false
  trip.delay=seconds
  trip.waitAt=Math.max(trip.elapsed,trip.kind==='company'?60:0)
  return true
}
export const remaining=t=>Math.max(0,Math.ceil(300+t.delay-t.elapsed))
export function tripPosition(t){
  const route=routes[t.kind]
  const pause=t.waitAt??(t.kind==='company'?60:0)
  const elapsed=Math.min(300,t.elapsed<=pause?t.elapsed:Math.max(pause,t.elapsed-t.delay))
  const index=Math.min(route.times.length-1,route.times.findLastIndex(s=>s<=elapsed)+1)
  const a=BY_ID[route.stops[index-1]],b=BY_ID[route.stops[index]]
  const ratio=(elapsed-route.times[index-1])/(route.times[index]-route.times[index-1])
  const state=t.elapsed>=pause&&t.elapsed<pause+t.delay?'Ожидает конвой':elapsed===0?'Загружен':
    elapsed>=route.times.at(-2)?'Возвращается':elapsed>=route.times.at(-2)-5?'Сдаёт груз':'В пути'
  return {x:a.x+(b.x-a.x)*ratio,z:a.z+(b.z-a.z)*ratio,angle:Math.atan2(b.x-a.x,b.z-a.z),
    leg:a.id+' → '+b.id,state}
}
// Process each crossed threshold, including when a slow frame straddles
// pickup, unloading or a market tick. The employer owns the ore throughout.
export function advanceFleet(c,dt){
  const p=c.personnel
  if(!p?.trips.length||!Number.isFinite(dt)||dt<=0)return
  for(const t of [...p.trips]){
    const convoy=c.life?.flights?.[0]
    if(!t.delivered&&!t.delay&&convoy?.delay>0)delayFlight(c,t.id,Math.ceil(convoy.delay))
    t.elapsed+=dt
    if(t.kind==='company'){
      if(t.elapsed>=60-1e-7&&!t.loaded&&!t.delivered)t.loaded=!!pickupFreight(c,t.freight)
      if(t.elapsed>=240+t.delay-1e-7&&t.loaded&&deliverFreight(c,t.freight)){
        t.loaded=false;t.delivered=true
      }
      if(!t.delivered)continue
    }else if(t.elapsed>=150+t.delay-1e-7&&!t.recalled){
      t.delivered=true;t.loaded=false
    }
    if(t.elapsed<300+t.delay-1e-7)continue
    const amount=t.kind==='mail'&&t.delivered?40:0
    if(amount&&!postFinance(c,amount,'Почта доставлена · '+HULLS[t.ship].name,{category:'Флот',ref:t.id}))continue
    p.trips.splice(p.trips.indexOf(t),1)
    p.completed.push({...t,loaded:false,amount})
  }
}
export const PLANS={
  imprint:{parts:['P2','P5'],needs:{alloy:5,tantalite:2,exchanger:1},trophies:1,description:'Оценка дальности до позиции бурения'},
  isthmus:{parts:['P6','P7'],needs:{alloy:10,atlas:2,exchanger:2},trophies:2,description:'Предварительная цель для промышленного дрона'}
}
export function decodePlan(c,id){
  if(!at(c,'B1')||!Object.hasOwn(PLANS,id)||c.personnel?.plans.includes(id)||
    !PLANS[id].parts.every(k=>archives(c).includes(k)))return false
  career(c).plans.push(id)
  return true
}
export const salvage=c=>warehouse(c).filter(x=>x.origin==='loot'&&!x.locked&&!x.pinned&&!x.sockets.some(Boolean)&&
  ![c,...Object.values(c.parked??{})].some(h=>h.previousTurrets?.includes(x.id)))
export function assemble(c,id,picked=[]){
  const spec=PROTOTYPES.find(s=>s.prototypeId===id)
  if(!spec||!at(c,'B2')||!c.personnel?.plans.includes(id)||ownShip(c,spec.key)||
    c.personnel.built[id]||c.credits<spec.price||!unique(picked))return false
  const kit=PLANS[id].trophies-picked.length
  if(kit<0||!picked.every(k=>salvage(c).some(x=>x.id===k)))return false
  const parts=takeMaterials(c,{...PLANS[id].needs,...(kit?{kit}:{})},true)
  if(!parts)return false
  c.items=c.items.filter(x=>!picked.includes(x.id))
  ;(c.parked??={})[spec.key]=emptyHull(spec.key)
  const receipt=postFinance(c,-spec.price,spec.name+' · сборка',{category:'Верфь',ref:spec.key})
  c.personnel.built[id]={receipt:receipt.id,parts:parts.map(x=>x.id),picked:[...picked]}
  return true
}
export function validCareer(c){
  const p=c.personnel,shipment=c.industry?.firms?.mill?.shipment
  const freight=shipment?.mode==='fleet'?shipment:null
  if(p===undefined)return !freight&&PROTOTYPES.every(s=>!ownShip(c,s.key))
  if(!unique(p.awards)||!p.awards.every(id=>earned(c).includes(id))||!validTree(p.skills,earned(c).length)||
    !record(p.crew)||!Number.isSafeInteger(p.serial)||p.serial<0||!record(p.built)||!unique(p.plans)||
    !Object.keys(p.built).every(id=>p.plans.includes(id))||
    !p.plans.every(id=>Object.hasOwn(PLANS,id)&&PLANS[id].parts.every(k=>archives(c).includes(k))))return false
  for(const [id,person] of Object.entries(p.crew)){
    const receipt=c.finance?.rows[person.receipt-1]
    if(!Object.hasOwn(CREW,id)||receipt?.ref!=='hire-'+id||receipt.amount!==-CREW[id][1])return false
    const ship=person.ship
    if(ship!==null&&(!ownShip(c,ship)||assigned(c,ship).length>crewLimit(HULLS[ship])))return false
  }
  if(!Array.isArray(p.trips)||!Array.isArray(p.completed)||!unique(p.trips.map(t=>t.ship))||
    !unique(p.trips.map(t=>t.kind))||p.serial!==p.trips.length+p.completed.length||
    !unique([...p.trips,...p.completed].map(t=>t.id)))return false
  if(!!freight!==p.trips.some(t=>t.kind==='company'&&!t.delivered))return false
  const payments=new Map()
  if(p.serial)for(const row of c.finance.rows){
    if(!row.ref?.startsWith?.('flight-'))continue
    const paid=payments.get(row.ref)??[]
    paid.push(row.amount);payments.set(row.ref,paid)
  }
  for(const t of [...p.trips,...p.completed]){
    const active=p.trips.includes(t),mail=t.kind==='mail'
    if(!Object.hasOwn(routes,t.kind)||!/^flight-[1-9]\d*$/.test(t.id)||Number(t.id.slice(7))>p.serial||
      !ownShip(c,t.ship)||!['rina','arlie'].includes(t.pilot)||!p.crew[t.pilot]||
      active&&(!c.parked?.[t.ship]?.installed.engine||pilotOf(c,t.ship)!==t.pilot)||
      !Number.isFinite(t.elapsed)||t.elapsed<0||!Number.isSafeInteger(t.delay)||t.delay<0||
      t.delay&&(!Number.isFinite(t.waitAt)||t.waitAt<0||t.waitAt>(mail?150:240))||
      ['loaded','delivered','recalled'].some(k=>typeof t[k]!=='boolean')||t.loaded&&t.delivered||
      !active&&(t.loaded||t.elapsed<300+t.delay-1e-7||t.amount!==(mail&&t.delivered?40:0)))return false
    if(mail){
      const delivered=t.elapsed>=150+t.delay-1e-7&&!t.recalled
      if(t.delivered!==delivered||t.loaded!==(active&&!delivered)||
        payments.get(t.id)?.join(',')!==(!active&&delivered?'-12,40':'-12'))return false
    }else{
      const loaded=t.elapsed>=60-1e-7&&!t.delivered
      if(t.loaded!==loaded||t.delivered!==(t.elapsed>=240+t.delay-1e-7)||
        !t.delivered&&(!active||!freight||freight.raw.id!==t.freight||freight.fee!==12||
          freight.stage!==(loaded?'В пути':'На погрузке')))return false
    }
  }
  return PROTOTYPES.every(s=>ownShip(c,s.key)===!!p.built[s.prototypeId]&&(!p.built[s.prototypeId]||
    p.plans.includes(s.prototypeId)&&c.finance?.rows[p.built[s.prototypeId].receipt-1]?.ref===s.key&&
    c.finance.rows[p.built[s.prototypeId].receipt-1].amount===-s.price))
}
