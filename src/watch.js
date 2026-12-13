import {encounterRandom} from './sector.js'

export const bounty={scout:100,frigate:100,corvette:250,cruiser:600}
export const command={
  brace:{name:'Скоба',order:'Сомкнуться',hint:'Передача до 20 ед. щита'},
  relay:{name:'Семафор',order:'Смена места',hint:'Обмен местами у транспорта'},
  pole:{name:'Полюс',order:'Общий сбор',hint:'Сбор у флагмана'}
}
const eligible=(id,row)=>id==='R7'&&row.role==='escort'&&['frigate','corvette'].includes(row.classId)?'relay':
  ['R4','R10'].includes(id)&&row.classId==='corvette'?'brace':
  ['R8','R10'].includes(id)&&row.classId==='cruiser'?'pole':null

// One stream per decision. Changes to command selection never advance the
// streams used for a route, formation, weapons, surrender or salvage.
export function createWatch(c,g,legacy=false){
  const key=[c.system??'atlas',g.id,g.generation].join('/')
  const random=encounterRandom(c.seed,key+'/command')
  const candidates=g.roster.flatMap((row,i)=>eligible(g.id,row)?[i]:[])
  const leader=!legacy&&g.total>1&&candidates.length&&random()<.3?
    candidates[Math.floor(random()*candidates.length)]:-1
  const tickets=g.roster.map((row,index)=>({
    base:legacy&&row.classId==='cruiser'?250:bounty[row.classId],
    commander:index===leader?eligible(g.id,row):null,
    result:legacy&&!g.members.some(e=>e.index===index)?'destroyed':'active',
    yield:encounterRandom(c.seed,key+'/offer/'+index)()<.5
  }))
  return {tickets,legacy,ordered:false,called:false,offered:false,rallied:false}
}
const point=o=>Number.isFinite(o?.x)&&Number.isFinite(o?.z)
const duration=(v,max)=>Number.isFinite(v)&&v>=0&&v<=max
export function validWatch(g){
  const w=g.watch
  if(w===undefined)return !g.outbound
  if(!g.roster||!Array.isArray(w?.tickets)||w.tickets.length!==g.roster.length||
    ![w.legacy,w.ordered,w.called,w.offered,w.rallied].every(x=>typeof x==='boolean'))return false
  let leaders=0,passed=0
  for(const [i,t] of w.tickets.entries()){
    const row=g.roster[i]
    if(!t||typeof t.yield!=='boolean'||t.base!==(w.legacy&&row.classId==='cruiser'?250:bounty[row.classId])||
      !['active','destroyed','passage'].includes(t.result)||
      (t.result==='active')!==g.members.some(e=>e.index===i)||
      t.commander&&(t.commander!==eligible(g.id,row)||++leaders>1||w.legacy)||
      t.retreat&&(!point(t.retreat)||!Number.isFinite(t.retreat.until))||
      t.aid&&(!point(t.aid)||typeof t.aid.to!=='string'||!Number.isSafeInteger(t.aid.generation)))return false
    if(t.result==='passage'&&(!w.offered||++passed>1||!['free','credits','cargo'].includes(t.choice)||!['B1','B2','B3','B4'].includes(t.service)))return false
  }
  const {offer,call,order,rally}=w
  if(offer){
    const e=g.members[0],t=w.tickets[e?.index]
    if(!w.offered||g.members.length!==1||offer.id!==e.id||!t.yield||!duration(offer.time,6)||
      !['B1','B2','B3','B4'].includes(offer.service)||offer.credits!==t.base*.4||offer.count!==Math.ceil(offer.credits/24))return false
  }
  if(call&&(!w.called||!duration(call.time,2)||typeof call.id!=='string'))return false
  if(order&&(!leaders||!w.ordered||!Object.hasOwn(command,order.type)||!duration(order.time,5)||!point(order)))return false
  if(rally&&(!w.rallied||!duration(rally.time,4)||!point(rally)))return false
  return !g.outbound||w.tickets[g.outbound.index]?.result==='passage'
}

// Bind events to the live generation, not the last autosave which may be
// one generation behind. The weak key also isolates simultaneous profiles.
const watches=new WeakMap()
export function bindWatches(c,groups){watches.set(c,groups)}
export function signedEvent(c,e){
  const group=watches.get(c)?.[e.group]
  return !group||group.generation===e.generation&&group.id+'-'+group.generation+'-'+(e.index+1)===e.id&&
    (!group.watch||group.watch.tickets[e.index]===e.ticket&&e.ticket.result==='destroyed')
}
