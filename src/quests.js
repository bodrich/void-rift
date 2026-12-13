import {jobStep} from './quest-contracts.js'
import {gateStep} from './quest-gate.js'
import {career,earned} from './fleet-career.js'
import {postFinance} from './finance.js'
import {updateFlightEffects} from './inventory.js'
import {inAtlas,dockId,withinSignal} from './quest-signals.js'
import {QUESTS,QUEST_BY_ID} from './quest-catalog.js'
import {plan} from './quest-steps.js'
import {BY_ID,START} from './sector.js'
import {cargoUsed,scrap} from './cargo.js'
import {shipSpec} from './fleet.js'
import {tractorLock,tractorPath,obstructed,receiver} from './salvage.js'
import {distance,clamp,surface} from './flight.js'

const locations={...BY_ID,S1:START}
const origin=step=>locations[step.place]
const volume=q=>q.n===38?2:1
const elapsed=n=>Number.isFinite(n)&&n>=0
const point=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.z)
const record=o=>o!=null&&typeof o==='object'&&!Array.isArray(o)
const statusOf=(book,id)=>book.cases[id]?.status
const released=(book,id)=>statusOf(book,id)==='done'
const onboard=book=>book.packages.reduce((sum,p)=>sum+(p.stored?0:p.volume),0)
const cargoSpace=g=>shipSpec(g.campaign).capacity-cargoUsed(g.campaign)-(g.mining?.reserved??0)
const sourceKnown=(book,q)=>q.n<=24&&q.n>1?released(book,QUESTS[q.n-2].id):
  book.contacts.includes(book.version!==2||book.cases[q.id]?.legacy?q.issuer:q.source)
const knownPoint=s=>typeof s==='string'&&/^(B[1-4]|P[1-8]|Y[1-9]|R(?:[1-9]|10)|G1)$/.test(s)
export const available=book=>QUESTS.filter(q=>sourceKnown(book,q))
export const countQuests=book=>Object.values(book.cases).filter(c=>c.status==='done').length
export const RECEIVER_RANGE=55

function contact(g,id,quiet=false){
  const b=g.campaign.quests
  if(b.contacts.includes(id))return
  b.contacts.push(id)
  if(id.startsWith('P')&&earned(g.campaign).includes('archives')&&!g.campaign.personnel?.awards?.includes('archives')){
    career(g.campaign)
    if(!quiet)g.questChanged?.('Доступно очко','Журнал · Пилот')
  }
  if(!quiet){
    const names=QUESTS.filter(q=>q.source===id&&q.n>24&&!b.cases[q.id]).map(q=>q.from)
    if(!names.length)return
    const note=id==='B2'?'Мира · Лишняя чашка':id+' · '+names.join(' / ')
    g.questChanged?.(note,(g.key?.('map')??'M')+' · Журнал')
  }
}

export function initQuests(g){
  const c=g.campaign
  const legacy=!c.quests
  g.questActive=id=>current(g)?.step.place===id
  if(c.quests&&c.quests.version===undefined){
    for(const [id,row] of Object.entries(c.quests.cases)){
      const q=QUEST_BY_ID[id]
      if(q.n>24){row.legacy=true;row.source=q.issuer}
    }
    c.quests.version=2
    c.quests.moved=true
  }
  c.quests??={version:2,contacts:[],cases:{},tracked:null,packages:[],reserved:0,letters:[]}
  if(!inAtlas(c))return c.quests
  if(dockId(c)==='B2'||legacy&&(c.deaths||Object.keys(c.parked??{}).length||c.receipt?.id))contact(g,'B2',true)
  for(const o of g.points){
    if(o.type==='ruin'&&o.opened||o.type==='field'&&Object.hasOwn(c.surveyTime??{},o.id)||
      o.type==='station'&&o.id!=='B2'&&withinSignal(g,o.id))contact(g,o.id,true)
  }
  return c.quests
}

function parcel(q,index,step){
  return {id:q.id+'-'+(index+1),quest:q.id,name:step.parcel,volume:volume(q),stored:false}
}
export function neededSpace(q,cases){
  const n=plan(q.n,cases).reduce((sum,s)=>sum+Number(!!s.parcel)*volume(q),0)
  return q.n===6||q.n===26?1:n
}

// Reconstruct every proof, split and receipt from a single canonical script.
// A save with an extra pay-out or a second copy of an item is never loaded.
export function validQuests(c){
  const b=c.quests
  if(b===undefined)return true
  try{
    if(b.version!==undefined&&b.version!==2)return false
    if(b.version===undefined&&b.contacts.some(id=>/^[RG]/.test(id)))return false
    if(!record(b)||!record(b.cases)||!Array.isArray(b.contacts)||!b.contacts.every(knownPoint)||
      new Set(b.contacts).size!==b.contacts.length||!Array.isArray(b.letters)||
      !b.letters.every(id=>Object.hasOwn(QUEST_BY_ID,id))||new Set(b.letters).size!==b.letters.length||
      !Array.isArray(b.packages)||onboard(b)!==b.reserved||
      b.tracked!==null&&statusOf(b,b.tracked)!=='active')return false
    if(b.contacts.some(id=>id.startsWith('P')&&!c.world?.points?.some(o=>o.id===id&&o.opened)))return false
    if(b.epilogue!==undefined&&(!elapsed(b.epilogue)||b.epilogue>c.world.time||!released(b,'Q024')))return false
    const expected=new Map()
    for(const [id,row] of Object.entries(b.cases)){
      const q=QUEST_BY_ID[id]
      if(!q||!sourceKnown(b,q)||!['active','paused','done'].includes(row.status)||
        !record(row.choices)||!Array.isArray(row.proofs))return false
      if(b.version===2&&q.n>24&&row.source!==(row.legacy?q.issuer:q.source))return false
      if(row.legacy!==undefined&&(row.legacy!==true||q.n<=24||b.version!==2))return false
      const steps=plan(q.n,b.cases,b.version!==2||!!row.legacy),done=row.status==='done'
      if(!Number.isInteger(row.step)||row.step<0||row.step>steps.length||
        row.step!==row.proofs.length||done!==(row.step===steps.length))return false
      if(done?(row.receipt?.id!=='quest-'+id||row.receipt.amount!==q.reward):row.receipt!=null)return false
      if(row.rejected!==undefined&&(!Array.isArray(row.rejected)||row.rejected.length>32||
        !row.rejected.every(({index,option})=>Number.isInteger(index)&&index<=row.step&&
          steps[index]?.type==='test'&&Number.isInteger(option)&&steps[index].items[option]&&
          option!==steps[index].answer)))return false
      let splits=0,ships=0
      for(const [index,p] of row.proofs.entries()){
        const s=steps[index]
        if(!point(p)||!elapsed(p.time)||p.time>c.world.time||p.time<(row.proofs[index-1]?.time??0)||p.type!==s.type)return false
        if(s.type==='choice'){
          if(!Object.hasOwn(s.options,p.value)||p.value!==row.choices[s.key])return false
          splits++
        }else if(s.answer!==undefined&&p.value!==s.answer)return false
        if(s.type==='archive'&&!b.contacts.includes(s.place))return false
        if(s.parcel&&(!done||id==='Q006'&&!released(b,'Q019'))){
          const item=parcel(q,index,s)
          expected.set(item.id,item)
        }
        if(s.ships)ships=s.ships
      }
      if(Object.keys(row.choices).length!==splits)return false
      if((row.convoy?.actors.length??0)!==(done?0:ships))return false
      if(row.convoy){
        const {mode,actors,base}=row.convoy
        if(!['follow','wait','next','lost'].includes(mode)||!point(base)||!Array.isArray(actors)||
          !actors.every((p,i)=>point(p)&&(p.angle==null||Number.isFinite(p.angle))&&p.id===q.id+'-skiff-'+i))return false
      }
    }
    for(const item of b.packages){
      const expectedItem=expected.get(item.id)
      if(!expectedItem||item.quest!==expectedItem.quest||item.name!==expectedItem.name||
        item.volume!==expectedItem.volume||typeof item.stored!=='boolean')return false
      if(c.cargo?.some(p=>p.id===item.id)||c.loot?.some(p=>p.id===item.id))return false
      expected.delete(item.id)
    }
    return !expected.size
  }catch{return false}
}

const cache=new WeakMap()
export function stepsFor(q,book){
  const row=book.cases[q.id],saved=row&&cache.get(row)
  if(saved?.step===row?.step&&saved)return saved.steps
  const steps=plan(q.n,book.cases,book.version!==2||!!row?.legacy)
  if(row)cache.set(row,{step:row.step,steps})
  return steps
}

export function current(g,id=g.campaign.quests?.tracked){
  const book=g.campaign.quests,row=book?.cases[id]
  if(row?.status!=='active'||!inAtlas(g.campaign))return
  const q=QUEST_BY_ID[id],steps=stepsFor(q,book)
  return {book,row,q,step:steps[row.step],steps}
}

export function accept(g,id){
  const b=g.campaign.quests,q=QUEST_BY_ID[id]
  if(!q||!inAtlas(g.campaign)||released(b,id))return false
  if(q.n>24&&!b.cases[id]){
    if(!withinSignal(g,q.source))return false
    contact(g,q.source,true)
  }
  if(!sourceKnown(b,q))return false
  const row=b.cases[id]??={status:'active',step:0,proofs:[],choices:{}}
  if(q.n>24)row.source??=q.source
  row.status='active'
  if(!b.letters.includes(id))b.letters.push(id)
  b.tracked=id
  g.questHold=null
  return true
}

export function defer(g,id,trackOnly=false){
  const b=g.campaign.quests,row=b.cases[id]
  if(row?.status!=='active')return false
  if(!trackOnly)row.status='paused'
  if(b.tracked===id){b.tracked=null;g.questHold=null}
  return true
}

export function stash(g,id){
  const b=g.campaign.quests,obj=b.packages.find(item=>item.id===id)
  if(!obj||dockId(g.campaign)!=='B2'||(obj.stored&&cargoSpace(g)<obj.volume))return false
  obj.stored=!obj.stored
  b.reserved=onboard(b)
  return true
}

export function target(g,{step,row}){
  const o=origin(step)
  if(!o)return
  if(step.type==='archive')return o.cache
  if(row.convoy?.mode==='lost')return row.convoy.base
  const angle=g.time*.07
  return {x:o.x+step.x+(step.moving?Math.cos(angle)*2:0),
    z:o.z+step.z+(step.moving?Math.sin(angle)*2:0)}
}
const radius=(g,s)=>s.r+(shipSpec(g.campaign).scale>=4&&s.type!=='capture'?shipSpec(g.campaign).scale*3.5:0)
function close(g,c){
  if(c.step.remote)return true
  const d=target(g,c),gap=c.step.type==='capture'?surface(g.player,d).distance:distance(g.player,d)
  return gap<=radius(g,c.step)
}
function pursued(g,step){
  return ['chase','contact'].includes(g.groupsById?.[step.place]?.state)
}
function relative(g,s){
  const a=g.time*.07
  return 20*Math.hypot(g.player.vx+(s.moving?.14*Math.sin(a):0),g.player.vz-(s.moving?.14*Math.cos(a):0))
}
export function requirement(g,c){
  const {q,step:s,book,row}=c
  if(!s)return ''
  if(s.type==='archive')return book.contacts.includes(s.place)?'':'Решите задачу архива '+s.place+' через G'
  const stored=book.packages.find(item=>item.stored&&(item.quest===q.id||q.n===19&&item.quest==='Q006'))
  if(stored&&!(q.n===6&&s.type==='capture'))return 'Заберите на B2 · '+stored.name
  if(s.place){
    if(row.convoy?.mode==='lost')return 'Связь потеряна · вернитесь к метке катера'
    if(!close(g,c))return 'Подойдите к золотой метке на расстояние до '+Math.round(radius(g,s)*20)+' м'
    if(s.stealth&&pursued(g,s))return 'Разорвите контакт или очистите район'
    if(s.window&&g.time%7>4)return 'Следующий виток через '+Math.ceil(7-g.time%7)+' с'
    if(s.speed&&relative(g,s)>=s.speed)return 'Скорость '+Math.ceil(relative(g,s))+' · нужно < '+s.speed+' м/с'
    if(s.type==='escort'){
      if(row.convoy.mode==='wait')return 'Дайте катеру команду следовать'
      if(row.convoy.actors.some(p=>distance(p,target(g,c))>radius(g,s)+10))return 'Дождитесь ведомых'
      if(s.radio&&pursued(g,s)&&row.convoy.mode!=='next')return 'Уведите охрану или направьте катер в тень к следующей метке'
    }
    if(s.parcel&&cargoSpace(g)<volume(q))return 'Освободите места в трюме · '+volume(q)
  }
  return ''
}

function settle(g,c){
  const {book:b,q,row}=c
  const campaign=g.campaign
  row.status='done'
  row.receipt={id:'quest-'+q.id,amount:q.reward}
  delete row.convoy
  if(b.tracked===q.id)b.tracked=null
  postFinance(campaign,q.reward,q.name,{category:'Задания',ref:row.receipt.id,port:q.issuer})
  if(q.n===72||q.n===38&&row.choices.panel==='sell'){
    const item=b.packages.find(p=>p.quest===q.id)
    campaign.cargo.push(scrap(item.id,q.n===72?'cable':'panel',1,q.id))
  }
  b.packages=b.packages.filter(p=>q.n===6||p.quest!==(q.n===19?'Q006':q.id))
  b.reserved=onboard(b)
  if(q.n===18)g.patrolEvent?.('R9','reroute')
  if(q.n===45)g.patrolEvent?.('P1','truce')
  if(q.n===71)g.patrolEvent?.('Y7','reroute')
  if(q.n===24)b.epilogue=g.time
  const faction=q.issuer.startsWith('B')?q.issuer:q.issuer.startsWith('P')?'B1':'B3'
  g.reputation?.(faction,q.n<=24?2:1,'quest-'+q.id,q.name)
}

function answer(g,c,value){
  const {step:s,row,book,q}=c
  if(s.type==='choice'){
    row.choices[s.key]=value
    if(value==='decoy')g.patrolEvent?.('R10','decoy')
    if(value==='barter')g.patrolEvent?.('R7','truce')
    if(value==='panel')g.patrolEvent?.('R6','decoy')
  }
  if(s.parcel){
    book.packages.push(parcel(q,row.step,s))
    book.reserved=onboard(book)
  }
  const {x,z}=g.player
  if(s.ships){
    const actors=Array.from({length:s.ships},(_,i)=>({id:q.id+'-skiff-'+i,x:x+4-i*8,z:z+4}))
    row.convoy={actors,base:{x,z},mode:'follow'}
  }
  if(s.type==='escort'){
    row.convoy.base={x,z}
    row.convoy.mode='follow'
  }
  if(q.n===13&&s.stealth)row.quiet=!row.alert&&g.groupsById?.Y6?.state!=='cleared'
  row.proofs.push({type:s.type,value,time:g.time,x,z})
  row.step++
  g.questHold=null
  const next=stepsFor(q,book)[row.step]
  if(!next)settle(g,c)
  const awarded=!next&&earned(g.campaign).includes(q.id)
  if(awarded)career(g.campaign)
  g.questChanged?.(next?q.id+' · Записано':q.name+' · +'+q.reward+' CR',next?.label??(awarded?'Доступно очко · Журнал / Пилот':'Ответ получен · Журнал'))
  return ''
}

// The expected ordinal prevents an old dialog or a double click from
// confirming the next operation, even if the two controls look alike.
export function submit(g,id,index,value){
  const c=current(g,id)
  if(!c||c.row.step!==index)return 'Эта запись уже изменилась'
  const {step:s}=c,blocked=requirement(g,c)
  if(blocked)return blocked
  if(['hold','capture'].includes(s.type))return 'Удерживайте позицию в полёте'
  if(s.type==='choice'&&!Object.hasOwn(s.options,value))return 'Выберите решение'
  if(s.answer!==undefined&&value!==s.answer){
    if(s.type==='test'&&Number.isInteger(value)&&s.items[value]){
      const rejected=c.row.rejected??=[]
      if(!rejected.some(r=>r.index===index&&r.option===value))rejected.push({index,option:value})
    }
    return s.wrong??'Отметки расходятся. Проверьте сдвиг по шкале.'
  }
  return answer(g,c,s.type==='choice'||s.answer!==undefined?value:null)
}

export function command(g,id,mode){
  const c=current(g,id),convoy=c?.row.convoy
  if(!convoy||!['follow','wait','next'].includes(mode)||convoy.mode==='lost')return false
  if(mode==='next'&&c.step.type!=='escort')return false
  convoy.mode=mode
  return true
}

function follow(g,c,dt){
  const {row,step:s}=c,p=g.player,v=row.convoy
  if(v.mode==='lost'){
    if(distance(p,v.base)<15){v.mode='follow';g.questChanged?.('Связь восстановлена',c.q.name)}
    return
  }
  if(v.mode==='wait')return
  const lead=v.mode==='next'&&s.type==='escort'?target(g,c):p
  const slip=s.swing&&Math.abs(p.omega)*Math.hypot(p.vx,p.vz)>3.25
  const offset=shipSpec(p).scale*1.7
  for(const [i,boat] of v.actors.entries()){
    if(slip||distance(boat,p)>RECEIVER_RANGE+offset){
      for(const [k,actor] of v.actors.entries())Object.assign(actor,{x:v.base.x+4-8*k,z:v.base.z+4})
      v.mode='lost'
      g.questChanged?.(slip?'Подвес сорвался':'Обрыв связи','Катер у последней подтверждённой метки')
      return
    }
    const side=(i?1:-1)*(row.choices.lead==='archive'?-1:1)
    const dx=lead.x+side*(3+offset*.28)-boat.x,dz=lead.z+3-boat.z
    const rate=Math.min(1,(i?8.4:9)*dt/Math.max(.01,Math.hypot(dx,dz)))
    boat.x+=dx*rate;boat.z+=dz*rate
    if(Math.hypot(dx,dz)>.02)boat.angle=Math.atan2(dx,dz)
  }
  // Return only the last corridor leg when the student crosses its boundary.
  if(s.lane){
    const dest=target(g,c),x=dest.x-v.base.x,z=dest.z-v.base.z
    const t=clamp(((p.x-v.base.x)*x+(p.z-v.base.z)*z)/(x*x+z*z||1),0,1)
    if(distance(p,{x:v.base.x+t*x,z:v.base.z+t*z})>s.lane+offset){
      v.mode='lost'
      for(const actor of v.actors)Object.assign(actor,v.base)
      g.questChanged?.('Вне коридора','Повторите отрезок от последней метки')
    }
  }
}

export function questStep(g,dt,input={}){
  const b=g.campaign.quests
  if(!b||g.end||g.campaign.docked)return
  updateFlightEffects(g)
  if(!inAtlas(g.campaign))return
  gateStep(g,dt,input)
  jobStep(g,dt,input)
  if(g.time>=(g.questScan??0)){
    g.questScan=g.time+.18
    for(const o of g.points){
      if(b.contacts.includes(o.id))continue
      if(withinSignal(g,o.id))contact(g,o.id)
    }
  }
  for(const o of g.ruins??[])if(o.opened&&!b.contacts.includes(o.id))contact(g,o.id)
  const race=b.cases.Q037
  if(race?.status==='active'&&race.step>0&&race.step<3&&input.boost&&g.player.overdrive){
    race.proofs.length=race.step=0
    g.questChanged?.('Замечен форсаж','Вернитесь к стартовой дуге B2')
  }
  const c=current(g)
  if(!c)return
  const {row,step:s,q}=c
  if(row.convoy&&s.type==='escort')follow(g,c,dt)
  if(q.n===13&&pursued(g,s))row.alert=true
  if(!s.hold)return
  if(requirement(g,c)||s.type==='capture'&&(!input.capture||input.boost||g.mining?.lock||input.lootId)){
    g.questHold=null
    return
  }
  const hold=g.questHold??={id:q.id,time:0}
  if(s.type==='capture'){
    // A quest package uses the ship's lower hatch, but cannot enter the
    // general loot pool or expire before its evidence is delivered.
    if(g.mining)g.mining.held=true
    const lock=hold.lock??=tractorLock(g.player,target(g,c))
    if(typeof g.obstacles==='function'&&obstructed(g,receiver(g.player,lock),lock.drop)){
      g.questHold=null
      g.mining?.notify?.('Путь перекрыт')
      return
    }
    if(!hold.time)g.emit?.('capture',lock.drop)
  }
  hold.time+=dt
  if(hold.lock){
    const lock=hold.lock
    lock.progress=Math.min(1,hold.time/s.hold)
    if(!lock.drop.id){
      lock.drop.item=parcel(q,row.step,s)
      lock.drop.id=lock.drop.item.id
    }
    Object.assign(lock.drop,tractorPath(g.player,lock,lock.progress))
  }
  if(hold.time>=s.hold-1e-8){
    answer(g,c,null)
    if(s.type==='capture')g.emit?.('pickup',{item:parcel(q,row.step-1,s)})
  }
}
