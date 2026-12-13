import {BY_ID} from './sector.js'
import {distance} from './flight.js'
import {epilogue,extras,reserveCargo} from './quest-gate.js'
import {dockId,gap,inAtlas} from './quest-signals.js'
import {freeSpace,available} from './trade.js'
import {postFinance} from './finance.js'
import {plan} from './quest-steps.js'

export const jobs={
  cargo:['Перевозка',80,'Две упаковки под пломбой · четыре места. Передать в доке B2.'],
  escort:['Сопровождение',140,'Сверить позывные у двух буёв. Не удаляться от каравана более чем на 500 м. Встреча в доке B2.'],
  survey:['Разведка',120,'Снизьте скорость до 40 м/с у двух кромок туманности. Сканер считает по три секунды. Отчёт по связи.'],
  mine:['Добыча',240,'Отделите и заберите четыре единицы шеелита. Приёмка B3 по частям. Руда включена в расчёт.'],
  rescue:['Спасение',120,'Сравнять скорость с капсулой и захватить лучом. Передать экипаж буксиру.'],
  open:['Открытая память',120,'Окно спасательного рейса. Сверьте две стоянки архивной трассы с современными огнями.'],
  quiet:['Право на тишину',120,'Заберите закрытую накладную у диспетчера. На буе проверьте только код, без имён.'],
  watch:['Общая вахта',120,'Присоединитесь к памятному катеру и передайте рисунок огней на следующей стоянке.']
}
const point=(id,x=0,z=0)=>({id,x:BY_ID[id].x+x,z:BY_ID[id].z+z})
const dock=id=>({id,...BY_ID[id].approach,dock:true})
const period=g=>Math.floor((g.campaign.industry?.time??g.time)/600)
const slots={B1:'rescue',B2:'mine',B3:'escort',B4:'cargo'}
const site=(g,avoid)=>Object.values(g.campaign.veins??{}).find(v=>v.kind==='scheelite'&&v.sections>0&&!avoid.has(v.field))
const pick=(a,i)=>a[i%a.length]
const routeKey=t=>t.kind+'-'+t.waypoints.map(p=>p.id).join('-')
function route(g,kind,port,rotation,occupied){
  const c=g.campaign
  const seq=['Y5','Y4','Y3','Y1','Y2','Y7','Y8','Y6','Y9'].filter(id=>!occupied.has(id))
  if(seq.length<2)return
  const a=pick(seq,rotation),b=pick(seq,rotation+1)
  const side=rotation%2===0?-1:1
  switch(kind){
    case 'cargo':if(freeSpace(c)>=4)return [dock('B2')];break
    case 'escort':if(!Object.values(c.quests.cases).some(r=>r.convoy))
      return [point('R8',side*29,-17),point('Y4',-22,9),dock('B2')]
      break
    case 'survey':return [point(a,0,-25),point(b,side*24,3)]
    case 'rescue':return [point(a,21,-16),point(b,20,12)]
    case 'mine':{
      const v=site(g,occupied)
      if(!v||!g.player.loadout.drill||freeSpace(c)<2)return
      return [point(v.field),dock('B3')]
    }
    case 'quiet':return [point('B2',-14,7),point(a,-21,-14)]
    case 'open':return [point('P3',-10,8),point('P8',9,12)]
    case 'watch':{
      const chain=['B2','B1','B4','B3']
      const prev=Math.floor((g.time-c.quests.epilogue)/48)%4
      return [point(chain[prev],-10,0),point(chain[(prev+1)%4],-10,0)]
    }
  }
}
export function board(g,port){
  const c=g.campaign
  if(!epilogue(c)||!inAtlas(c)||!Object.hasOwn(slots,port))return []
  const rev=period(g),rows=[]
  const occupied=new Set()
  for(const [id,r] of Object.entries(c.quests.cases)){
    if(r.status!=='active')continue
    const step=plan(Number(id.slice(1)),c.quests.cases,r.legacy)[r.step]
    if(step?.place)occupied.add(step.place)
    if(r.convoy)occupied.add('R8')
  }
  const last=c.extras?.contracts.at(-1)
  const candidates=['survey',slots[port],port==='B2'?c.quests.cases.Q024.choices.ending:
    (c.life?.reputation?.[port]??0)>=20?pick(['rescue','mine'],rev+Number(port.slice(1))):'survey']
  for(const [slot,choice] of candidates.entries()){
    const id=['atlas',port,rev,slot].join('/')
    if(c.extras?.contracts.some(q=>q.id===id))continue
    for(const kind of [choice,'rescue','survey']){
      const rotation=rev+slot+Number(port.slice(1))
      let waypoints=route(g,kind,port,rotation,occupied)
      if(!waypoints)continue
      if(last&&routeKey(last)===routeKey({kind,waypoints})){
        waypoints=route(g,kind,port,rotation+1,occupied)
        if(!waypoints||routeKey(last)===routeKey({kind,waypoints}))continue
      }
      rows.push({id,kind,port,serial:rev,slot,waypoints,amount:jobs[kind][1],system:'atlas'})
      break
    }
  }
  return rows
}
export function sign(g,id,window=1){
  const c=g.campaign
  const offer=board(g,dockId(c)).find(r=>r.id===id)
  if(!offer||c.extras?.contract||!Number.isInteger(window)||window<1||window>9)return false
  const x=extras(c),o=BY_ID[offer.port].approach
  x.contract={...offer,participant:id+'/01',window,step:0,proofs:[],signed:g.time,accepted:[],
    code:100+((c.seed??0)+offer.serial*73)%899}
  const t=x.contract
  if(t.kind==='cargo')t.seals=[id+'/A',id+'/B']
  if(t.kind==='mine')t.excluded=[...c.cargo,...(c.loot??[]).map(d=>d.item)].map(x=>x.id)
  if(t.kind==='open')t.waypoints[0].x+=window*2
  if(t.kind==='escort')t.actor={...o,angle:0}
  reserveCargo(x)
  return true
}
const eligible=(item,t)=>item.type==='mineral'&&item.kind==='scheelite'&&item.id.startsWith('ore-')&&
  !t.excluded.includes(item.id)&&available(item)
const total=t=>t.accepted.reduce((n,x)=>n+x.quantity,0)
export function returnOre(c){
  const x=c.extras
  if(dockId(c)!=='B3'||!x?.pending.length)return false
  let n=0
  while(x.pending.length&&freeSpace(c)>=x.pending[0].volume){
    c.cargo.push(x.pending.shift());n++
  }
  return n>0
}
export function cancelJob(c){
  const x=c.extras,t=x?.contract
  if(!t||t.kind==='cargo'&&dockId(c)!==t.port||t.kind==='mine'&&t.accepted.length&&dockId(c)!=='B3')return false
  x.pending.push(...t.accepted)
  x.contract=null
  reserveCargo(x)
  returnOre(c)
  return true
}
export function watchActor(g){
  const legs=['B2','B1','B4','B3','B2'].map(id=>BY_ID[id])
  const u=((g.time-(g.campaign.quests.epilogue??0))/48+4)%4,k=Math.floor(u),r=u-k
  const a=legs[k],d=legs[k+1]
  return {id:a.id,next:d.id,x:a.x+(d.x-a.x)*r,z:a.z+(d.z-a.z)*r,angle:Math.atan2(d.x-a.x,d.z-a.z),y:2}
}
export function jobTarget(g){
  const c=g.campaign,t=c.extras?.contract
  if(!t||!inAtlas(c))return
  if(t.kind==='escort'&&t.lost)return t.actor
  if(t.kind==='watch'&&!t.step)return watchActor(g)
  if(t.kind==='mine'){
    if(dockId(c)==='B3'||c.cargo.some(x=>eligible(x,t)))return t.waypoints[1]
    const vein=site(g,new Set())
    return vein?point(vein.field):t.waypoints[0]
  }
  return t.waypoints[t.step]
}
const finish=g=>{
  const c=g.campaign,x=c.extras,t=x.contract
  const receipt=postFinance(c,t.amount,jobs[t.kind][0]+' · рейс '+t.id,{category:'Контракты',ref:t.id})
  if(!receipt)return 'Не удалось провести расчёт.'
  x.contracts.push({id:t.id,kind:t.kind,amount:t.amount,receipt:receipt.id,waypoints:t.waypoints,
    lots:t.accepted.map(v=>v.id),proofs:t.proofs,participant:t.participant})
  x.contract=null
  reserveCargo(x)
  g.questChanged?.('Расчёт · +'+t.amount+' CR',jobs[t.kind][0])
  return ''
}
function checkIn(g){
  const t=g.campaign.extras.contract
  t.proofs.push({x:g.player.x,z:g.player.z,time:g.time})
  t.step++
  g.jobHold=0
  if(t.step===t.waypoints.length&&t.kind!=='survey')return finish(g)
  g.questChanged?.(jobs[t.kind][0],t.step===t.waypoints.length?'Передайте отчёт':'Следующая отметка · '+t.waypoints[t.step].id)
  return ''
}
export function submitJob(g,id,index,answer){
  const c=g.campaign,t=c.extras?.contract
  if(!t||t.id!==id||t.step!==index||!inAtlas(c))return 'Заявка изменилась'
  if(t.kind==='survey'&&index===2)return finish(g)
  if(t.kind==='mine'){
    if(dockId(c)!=='B3')return 'Приёмка только на B3'
    const stack=c.cargo.find(item=>eligible(item,t))
    if(!stack)return 'Нужна партия шеелита, добытая после подписания'
    const n=Math.min(stack.quantity,4-total(t))
    if(n===stack.quantity){c.cargo.splice(c.cargo.indexOf(stack),1);t.accepted.push(stack)}
    else{
      stack.quantity-=n;stack.volume-=n
      t.accepted.push({...stack,id:t.id+'/ore-'+t.accepted.length,quantity:n,volume:n})
    }
    t.proofs.push({x:g.player.x,z:g.player.z,time:g.time,lot:stack.id})
    t.step++
    if(total(t)===4)return finish(g)
    return ''
  }
  const dest=jobTarget(g)
  if(!dest||t.lost||t.kind==='survey'||t.kind==='rescue'&&!index||
    (dest.dock?dockId(c)!==dest.id:gap(g.player,dest)>10))return 'Сначала выполните этап в полёте'
  if(t.kind==='escort'&&!dest.dock&&distance(t.actor,dest)>19)return 'Дождитесь каравана'
  if(t.kind==='quiet'&&index===1&&Number(answer)!==t.code)return 'Неверный код получателя'
  if(t.kind==='watch'){
    if(index===0)t.waypoints[1]=point(dest.next,-10,0)
    else if(answer!==c.quests.cases.Q022?.choices.lights)return 'Начните с борта, выбранного в Q022.'
  }
  return checkIn(g)
}
export function jobStep(g,dt,input){
  const c=g.campaign,t=c.extras?.contract
  if(!t||!inAtlas(c))return
  if(t.kind==='escort'){
    const p=g.player,a=t.actor
    if(t.lost){
      if(gap(p,a)<10)t.lost=false
      return
    }
    if(gap(p,a)>25){
      Object.assign(a,t.proofs.at(-1)??BY_ID[t.port].approach)
      t.lost=true
      g.questChanged?.('Разрыв связи','Караван ждёт у последнего буя')
      return
    }
    const dx=p.x+3-a.x,dz=p.z-4-a.z,rate=Math.min(1,10*dt/Math.max(.01,Math.hypot(dx,dz)))
    a.x+=dx*rate;a.z+=dz*rate;a.angle=Math.atan2(dx,dz)
    return
  }
  if(t.kind!=='survey'&&(t.kind!=='rescue'||t.step))return
  const dest=jobTarget(g),rescue=t.kind==='rescue'
  if(!dest||gap(g.player,dest)>9||Math.hypot(g.player.vx,g.player.vz)>(rescue?.4:2)||
    rescue&&(!input.capture||input.boost||input.lootId||g.mining?.lock)){
    g.jobHold=0;return
  }
  if(rescue&&g.mining)g.mining.held=true
  g.jobHold=(g.jobHold??0)+dt
  if(g.jobHold>=(rescue?1.5:3)-1e-7)checkIn(g)
}
const validPoint=p=>Number.isFinite(p?.x)&&Number.isFinite(p.z)
const validOre=v=>v?.kind==='scheelite'&&v.type==='mineral'&&typeof v.id==='string'&&v.quantity===v.volume&&Number.isSafeInteger(v.volume)&&v.volume>0
export function validJobs(c){
  const x=c.extras
  if(!x)return true
  if(!Array.isArray(x.contracts)||!Array.isArray(x.pending)||!x.pending.every(validOre))return false
  const seen=new Set(),cargo=new Set(c.cargo.map(item=>item.id))
  for(const lot of [...x.pending,...(x.contract?.accepted??[])]){
    if(cargo.has(lot.id))return false
    cargo.add(lot.id)
  }
  for(const t of [...x.contracts,...(x.contract?[x.contract]:[])]){
    const legs=t.kind==='escort'?3:t.kind==='cargo'?1:2
    if(!epilogue(c)||!Object.hasOwn(jobs,t.kind)||jobs[t.kind][1]!==t.amount||seen.has(t.id)||
      !/^atlas\/B[1-4]\/\d+\/[0-2]$/.test(t.id)||t.participant!==t.id+'/01'||
      !Array.isArray(t.waypoints)||t.waypoints.length!==legs||!t.waypoints.every(v=>validPoint(v)&&Object.hasOwn(BY_ID,v.id))||
      !Array.isArray(t.proofs)||!t.proofs.every(p=>validPoint(p)&&Number.isFinite(p.time)&&p.time>=0))return false
    seen.add(t.id)
    if(t!==x.contract){
      const row=c.finance?.rows[t.receipt-1]
      if(row?.ref!==t.id||row.amount!==t.amount||!Array.isArray(t.lots)||
        (t.kind==='mine'?!t.proofs.length||t.proofs.length>4||t.lots.length!==t.proofs.length:t.proofs.length!==legs))return false
    }else if(!Object.hasOwn(slots,t.port)||t.step!==t.proofs.length||!Array.isArray(t.accepted)||
      t.system!=='atlas'||t.id!==[t.system,t.port,t.serial,t.slot].join('/')||!Number.isSafeInteger(t.serial)||
      !Number.isSafeInteger(t.window)||t.window<1||t.window>9||!Number.isFinite(t.signed)||t.signed<0||
      (t.kind==='mine'?t.step!==t.accepted.length:t.accepted.length||t.step>=legs+(t.kind==='survey'?1:0))||
      !t.accepted.every(validOre)||total(t)>=4||t.kind==='escort'&&!validPoint(t.actor)||
      t.kind==='cargo'&&(t.seals?.[0]!==t.id+'/A'||t.seals?.[1]!==t.id+'/B')||
      t.kind==='mine'&&!Array.isArray(t.excluded))return false
  }
  return true
}
