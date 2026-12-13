import {accounts,postFinance,reconcile,validFinance} from './finance.js'
import {GOODS,COMMODITIES,validGoods} from './goods.js'
import {TARIFFS} from './economy.js'
import {FIRMS,SPECIALISTS,capacity,stepCompanies} from './enterprise.js'
import {HULLS,ownShip} from './fleet.js'
import {issueModule} from './inventory.js'
import {BY_ID,portStation} from './sector.js'
import {distance} from './flight.js'
import {PORTS,at,advanceMarket,acceptDeliveries,createMarket,freeSpace,lot,itemID,materials,nonnegative,positive,
  purchaseGoods,reserved,takeMaterials} from './trade.js'
import {rareStep,validProspecting} from './prospecting.js'

export function initIndustry(c){
  c.port??='B2'
  accounts(c)
  return c.industry??={
    time:0,period:0,serial:0,stock:createMarket(),shortage:{},delivered:[],events:[],kits:1,
    policies:{},firms:{},store:[],visits:[],routes:[],visited:c.docked?{[c.port]:true}:{},
    drones:[],favorites:['glass','optics'],orders:[],survey:{attempt:0,next:600,misses:0,history:[]}
  }
}
export const RECIPES={
  alloy:{inputs:{scheelite:4},fee:40,quantity:5,seconds:60},
  exchanger:{inputs:{alloy:1,tantalite:1},fee:15,quantity:1,seconds:30},
  sink:{inputs:{exchanger:1,sperrylite:1},fee:140,quantity:1,seconds:90}
}
export function canRefine(c,kind){
  const recipe=RECIPES[kind]
  return recipe&&at(c,'B3')&&!c.industry.job&&c.credits>=recipe.fee&&
    Object.entries(recipe.inputs).every(([k,n])=>materials(c,k)>=n)
}
export function refine(c,kind,preferred=[]){
  if(!canRefine(c,kind))return false
  const i=c.industry,{inputs,fee,quantity,seconds}=RECIPES[kind]
  const parts=takeMaterials(c,inputs,false,preferred)
  if(!parts)return false
  const cost=parts.reduce((n,x)=>n+x.cost,fee)
  const output={...lot(c,kind,quantity,cost,'B3'),recipe:true}
  const id=itemID(c)
  i.job={id,kind,parts,output,ready:i.time+seconds}
  postFinance(c,-fee,'Заказ B3 · '+output.name,{category:'Переработка',profit:0,lot:id,
    detail:'Сырьё '+parts.map(x=>x.id+' ×'+x.quantity).join(', ')})
  return true
}
export function collectRefined(c,id){
  const i=c.industry,job=i.job
  if(!at(c,'B3')||!job||job.id!==id||i.time+1e-7<job.ready||freeSpace(c)<job.output.volume)return false
  c.cargo.push(job.output)
  i.orders.push({id,kind:job.kind,time:i.time,issued:job.output.id,inputs:job.parts.map(x=>[x.id,x.quantity])})
  i.job=null
  return true
}
export function unpack(c,id){
  if(!at(c,'B2')||!c.cargo.some(x=>x.id===id&&x.type==='trade'&&x.kind==='sink'&&
    !x.pinned&&!x.locked&&!x.marked&&!x.book&&!x.sealed))return false
  const parts=takeMaterials(c,{sink:1},false,[id])
  if(!parts)return false
  issueModule(c,'sink',2,'Литейная · '+id)
  return true
}
export function acquireKit(c){
  const i=c.industry
  if(!at(c,'B4')||!i.kits||!purchaseGoods(c,'kit',1,450))return false
  i.kits--
  return true
}
export function droneEquipment(c,action,id){
  if(!at(c,'B2'))return false
  const i=c.industry,active=i.drones.find(d=>d.ship===c.ship),drone=i.drones.find(d=>d.id===id)
  if(action==='buy'){
    if(active||c.credits<450)return false
    i.drones.push({id:itemID(c),ship:c.ship,minerals:true,scrap:true})
    postFinance(c,-450,'Сборщик · грузовой люк',{category:'Имущество',profit:0})
  }else if(action==='remove'&&active)active.ship=null
  else if(action==='equip'&&drone&&!active&&!drone.ship)drone.ship=c.ship
  else return false
  return true
}
export function research(c){
  const s=c.industry.survey
  if(!at(c,'B1'))return false
  if(!s.study)s.study={north:false,south:false}
  else if(!s.filter&&s.study.north&&s.study.south){s.filter=true;s.enabled=true}
  else if(s.filter)s.enabled=!s.enabled
  else return false
  return true
}
function scanRoute(game){
  const c=game.campaign,i=c.industry,p=game.player,f=BY_ID.Y5
  game.atMine=distance(p,f)<=f.r+4&&Math.hypot(p.vx,p.vz)<=2
  if(game.atMine)i.visited.Y5=true
  const s=i.survey.study,y=BY_ID.Y3
  if(!s||i.survey.filter)return
  for(const [key,side] of [['north',-1],['south',1]]){
    const t={x:y.x+side*y.ux*y.r,z:y.z+side*y.uz*y.r}
    if(!s[key]&&distance(p,t)<=6){
      s[key]=true
      i.alert=s.north&&s.south?'Спектры совпали · вернитесь на B1':'Y3 · Получен первый спектр'
    }
  }
}
// World time also advances during a docking sequence. Industry time is
// advanced only by active flight steps. Large replay steps cross every
// delivery, clock and payout boundary in chronological order.
export function stepIndustry(game,dt){
  const c=game.campaign
  if(!c||c.docked||c.recovery||game.end||game.free||game.paused||!(dt>0&&Number.isFinite(dt)))return
  const i=c.industry??initIndustry(c),end=i.time+dt
  reconcile(c)
  if(game.player&&(!c.system||c.system==='atlas'))scanRoute(game)
  else game.atMine=false
  do{
    const market=(i.period+1)*300
    let next=Math.min(market,end)
    const all=Object.values(i.firms)
    for(const f of all){
      next=Math.min(next,f.next)
      if(f.shipment?.mode==='network')next=Math.min(next,f.shipment.arrival)
    }
    i.time=Math.max(i.time,next)
    if(Math.abs(i.time-Math.round(i.time))<1e-8)i.time=Math.round(i.time)
    for(const x of c.cargo)if(x.book&&x.book.until<=i.time){
      i.alert='Бронь истекла · '+x.name+' · проверьте ставку'
      delete x.book
    }
    for(const [ship,policy] of Object.entries(i.policies))if(policy.until<=i.time)delete i.policies[ship]
    if(i.time>=market)acceptDeliveries(c,i.period+1)
    if(all.length){
      const arrival=i.firms.mill?.shipment?.arrival
      const patrol=arrival<=i.time&&!game.remote&&game.groups?.some(q=>
        ['contact','chase'].includes(q.state)&&q.members.some(p=>distance(p,BY_ID.Y5)+distance(p,BY_ID.B3)<distance(BY_ID.Y5,BY_ID.B3)+18))
      stepCompanies(c,patrol)
    }
    if(i.time>=market)advanceMarket(c)
    if(i.job&&i.job.ready<=i.time&&!i.job.notified){
      i.job.notified=true
      i.alert='B3 · Готово к выдаче · '+i.job.output.name
    }
    if(game.mining&&(!c.system||c.system==='atlas'))rareStep(game)
  }while(i.time+1e-7<end)
  if(i.alert&&game.mining?.notify){
    game.mining.notify(i.alert)
    delete i.alert
  }
}
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x)
const time=x=>Number.isFinite(x)&&x>=0
function validCompany(f,id,i){
  const a=FIRMS[id]
  return !!a&&f.id===id&&nonnegative(f.cash)&&nonnegative(f.reserve)&&nonnegative(f.minimum)&&
    nonnegative(f.shift)&&time(f.next)&&f.next>i.time-1e-6&&f.next<=i.time+300.000001&&
    Object.hasOwn(SPECIALISTS,f.specialist)&&['save','invest','dividend'].includes(f.mode)&&
    ['contract','personal','fleet','network','hold'].includes(f.supply)&&
    Array.isArray(f.stock)&&f.stock.length<=capacity(f)&&f.stock.every(validGoods)&&
    Array.isArray(f.products)&&f.products.length<=capacity(f)&&f.products.every(validGoods)&&
    Array.isArray(f.history)&&f.history.length<=6&&f.history.every(x=>Number.isSafeInteger(x.profit))&&
    (!f.stored||validGoods(f.stored))&&(!f.shipment||id==='mill'&&validGoods(f.shipment.raw)&&
      f.shipment.raw.kind==='ore'&&f.shipment.raw.quantity===4&&['В пути','На погрузке'].includes(f.shipment.stage)&&
      ['personal','fleet','network'].includes(f.shipment.mode)&&
      (f.shipment.mode!=='network'?f.shipment.arrival==null:f.shipment.stage==='В пути'&&time(f.shipment.arrival)&&
        f.shipment.arrival>i.time&&f.stock.length<capacity(f)))
}
const traded=kind=>COMMODITIES.some(g=>g.kind===kind)
const routeFields=['name','port','to','kind','backKind','amount','min','max','via']
const validRoute=r=>obj(r)&&Object.keys(r).every(key=>routeFields.includes(key))&&
  typeof r.name==='string'&&r.name.length<=40&&PORTS.includes(r.port)&&PORTS.includes(r.to)&&r.to!==r.port&&
  traded(r.kind)&&(r.backKind===''||traded(r.backKind))&&positive(r.amount)&&r.amount<=96&&
  nonnegative(r.min)&&nonnegative(r.max)&&typeof r.via==='string'
const validService=s=>Number.isSafeInteger(s.hp)&&Array.isArray(s.rcs)&&s.rcs.every(Number.isSafeInteger)
function validBooking(c,x){
  const b=x.book,t=c.industry.time
  if(!traded(x.kind)||!c.cargo.includes(x)||!PORTS.includes(b.port)||!positive(b.total)||
    x.quantity>80||!time(b.until)||b.until<=t||b.until>t+600.000001||
    !Array.isArray(b.lines)||b.lines.length!==Math.ceil(x.quantity/8)||
    !b.lines.every((l,i)=>l.count===Math.min(8,x.quantity-8*i)&&positive(l.price))||
    b.lines.reduce((n,l)=>n+l.count*l.price,0)!==b.total||
    !c.finance?.rows.some(r=>r.lot===x.id&&r.amount===-12&&Math.abs(r.time+600-b.until)<1e-6))return false
  // Inventory and events can change after signing. Reconstruct every
  // possible historical starting index instead of comparing today's quote.
  // 240 - stock + 2 * bonus, stock <= 80 - quantity, |bonus| <= 10.
  const base=GOODS[x.kind].price
  for(let start=140+x.quantity;start<=260;start++){
    if(b.lines.every((l,i)=>l.price===Math.floor(base*(start-i*8)*95/20000)))return true
  }
  return false
}
export function validIndustry(c){
  try{
    if(!validFinance(c.finance)||!portStation(c.port))return false
    const i=c.industry
    if(i===undefined)return !c.cargo.some(x=>x.type==='trade')
    if(!time(i.time)||!nonnegative(i.serial)||Math.floor(i.time/300)!==i.period||
      !nonnegative(i.kits)||i.kits>2||!obj(i.firms)||!obj(i.policies)||!obj(i.visited)||!obj(i.stock)||
      !Array.isArray(i.routes)||!Array.isArray(i.store)||!Array.isArray(i.orders)||!Array.isArray(i.favorites)||
      !Array.isArray(i.events)||!Array.isArray(i.drones)||!Array.isArray(i.delivered)||
      !validProspecting(c)||new Set(i.delivered).size!==i.delivered.length)return false
    if(i.favorites.length>2||!i.favorites.every(traded)||i.routes.length>20||!i.routes.every(validRoute)||
      i.route!=null&&!i.routes.some(r=>r.name===i.route)||i.service&&(!validService(i.service.before)||!validService(i.service.after))||
      !i.orders.every(j=>Object.hasOwn(RECIPES,j.kind)&&time(j.time)&&j.time<=i.time&&Array.isArray(j.inputs))||
      !i.delivered.every(x=>typeof x==='string'))return false
    for(const p of PORTS)for(const {kind} of COMMODITIES){
      const v=i.stock[p][kind]
      if(!nonnegative(v)||v+reserved(c,p,kind)>80)return false
    }
    if(!i.events.every(e=>PORTS.includes(e.port)&&traded(e.kind)&&nonnegative(e.until)&&Number.isFinite(e.percent)&&Math.abs(e.percent)<=10))return false
    for(const [id,f] of Object.entries(i.firms))if(!validCompany(f,id,i))return false
    for(const [ship,p] of Object.entries(i.policies))if(!Object.hasOwn(HULLS,ship)||!ownShip(c,ship)||!positive(p.id)||
      !TARIFFS[p.tariff]?.fee||!time(p.until)||p.until<=i.time||p.until>i.time+1800.000001)return false
    const ids=new Set(),ships=new Set()
    const unique=x=>/^LOT-[1-9][0-9]*$/.test(x.id)&&Number(x.id.slice(4))<=i.serial&&!ids.has(x.id)&&ids.add(x.id)
    for(const f of Object.values(i.firms)){
      for(const x of [...f.stock,...f.products])if(!unique(x))return false
      if(f.stored&&(!unique(f.stored)||f.id!=='cells'))return false
      if(f.shipment&&f.shipment.mode!=='personal'&&!unique(f.shipment.raw))return false
    }
    for(const d of i.drones){
      if(!unique(d)||typeof d.minerals!=='boolean'||typeof d.scrap!=='boolean')return false
      if(d.ship&&(!ownShip(c,d.ship)||ships.has(d.ship)))return false
      if(d.ship)ships.add(d.ship)
    }
    if(i.job){
      const j=i.job,r=RECIPES[j.kind]
      if(!r||!time(j.ready)||j.ready>i.time+r.seconds+1e-6||!unique(j)||
        !validGoods(j.output)||j.output.kind!==j.kind||j.output.quantity!==r.quantity||!unique(j.output)||
        !Array.isArray(j.parts)||!j.parts.every(x=>positive(x.quantity)&&nonnegative(x.cost)&&Object.hasOwn(r.inputs,x.kind))||
        !Object.entries(r.inputs).every(([kind,n])=>j.parts.filter(x=>x.kind===kind).reduce((a,x)=>a+x.quantity,0)===n)||
        j.output.cost!==j.parts.reduce((n,x)=>n+x.cost,r.fee))return false
    }
    if(i.order&&!c.cargo.some(x=>x.id===i.order&&x.kind==='sensors'&&x.quantity===4&&x.sealed==='B2'))return false
    if(i.firms.mill?.shipment?.mode==='personal'&&!c.cargo.some(x=>x.id===i.firms.mill.shipment.raw.id&&x.company==='mill'))return false
    for(const x of [...i.store,...c.cargo.filter(x=>x.type==='trade')]){
      if(!validGoods(x)||!unique(x)||x.kind==='sensors'&&x.id!==i.order||
        x.kind==='ore'&&(x.id!==i.firms.mill?.shipment?.raw.id||x.sealed!=='B3'||x.quantity!==4))return false
      if(x.book&&!validBooking(c,x))return false
    }
    return true
  }catch{return false}
}
