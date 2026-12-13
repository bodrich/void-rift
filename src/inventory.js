import {flightEffects} from './fleet-effects.js'
import {at} from './trade.js'
import {validGoods} from './goods.js'
import {postFinance} from './finance.js'
import {HULLS,forSale,shipSpec,ownShip,emptyHull} from './fleet.js'
import {CATALOG,SLOTS,fits} from './equipment.js'
import {MODULES,compatible,modified} from './modifications.js'
import {MINERALS,validScrap,stackable,locked,unitSize,cargoUsed} from './cargo.js'

// The old demonstration catalogue has three colour entries per turret. The
// campaign instead keys models by kind and issues as many copies as are owned.
export const MODELS=[
  ...CATALOG.filter(item=>!item.rarity).map(({id,...item})=>item.type==='turret'
    ? {...item,name:item.name.replace(/ I$/,' турель')} : item),
  {kind:'drill',type:'drill',name:'Буровой лазер',size:'3L',color:0xffbd67}
]
const models=new Map([...MODELS,...MODULES].map(m=>[m.kind,m]))
export const modelFor=kind=>models.get(kind)
const prices={
  laser:[500,1400,3200],bullet:[450,1200,2800],missile:[700,1800,4000],
  gun:[600,1600,3600],heavy:[1000,2500,5500],shield:[750,1900,4200],
  engine:[900,2200,4800],repair:[600,1500,3400],drill:[300,1300,3100],
  module:[150,450,1200]
}
const validNumber=n=>Number.isSafeInteger(n)&&n>=0
const tier=n=>[1,2,3].includes(n)
const keyFor=i=>'B2-'+String(i).padStart(4,'0')
const mounts=['port','starboard','aft']
const starter=['laser','laser','bullet','gatling','flux','quad','nano']
const slotFor=(c,key)=>shipSpec(c).slots.find(slot=>slot.key===key)

export function quote(kind,mk=1,sockets=1){
  const model=modelFor(kind)
  if(!model||!tier(mk)||![1,2,3,4].includes(sockets))return
  const {type,heavy}=model
  const category=type==='turret'?kind:heavy?'heavy':type
  // Multiply integer hundredths, so a half-credit always rounds up.
  const factor=type==='module'?100:[100,145,210,300][sockets-1]
  return Math.floor((prices[category][mk-1]*factor+50)/100)
}

function instance(id,kind,mk,sockets,origin,source){
  const {type,size,name}=modelFor(kind)
  const price=origin==='starter'?0:quote(kind,mk,sockets)
  const volume=type==='engine'?5:type==='repair'?2:type==='module'?0:({S:2,M:3,L:4}[size]??0)
  return {id,kind,mk,type,name,origin,price,volume,size,source,
    sockets:Array(type==='module'?0:sockets).fill(null)}
}
export function issueModule(c,kind,mk,source){
  const item=instance(keyFor(++c.serial),kind,mk,1,'shop',source)
  c.items.push(item)
  return item
}
export function trophy(id,kind,mk,sockets,source){
  if(!quote(kind,mk,sockets)||['drill','module'].includes(modelFor(kind).type))return
  return instance(id,kind,mk,sockets,'loot',source)
}
export const resale=item=>stackable(item)?item.quantity*item.price:Math.floor(item.price*3/5)

export function offerCargo(c,selections,action='sellCargo'){
  return {action,receipt:c.receipt.id+1,balance:c.credits,selections:selections.map(({id,quantity,list})=>{
    list??=c.cargo.some(it=>it.id===id)?'cargo':'minerals'
    const item=['cargo','minerals'].includes(list)&&c[list].find(it=>it.id===id)
    if(!item)return {id,quantity,list}
    return {id,quantity,list,kind:item.kind,volume:item.volume,
      value:stackable(item)?item.price*quantity:resale(item)}
  })}
}

// Both dialogs keep the quote intact. Resolve every ID in its original
// location before changing either store, even when two rows look identical.
function cargoPlan(c,op,expected){
  const {action,selections}=op,sale=action!=='transfer',quoted=action==='sellCargo'||op.receipt!=null
  if(!at(c,'B2'))return {reason:sale?'Для продажи вернитесь на B2 · Атлас':'Для разгрузки вернитесь на B2 · Атлас'}
  if(!Array.isArray(selections)||!selections.length)return {reason:'Выберите доступный груз.'}
  const ids=new Set(),moves=[]
  let amount=0
  for(const entry of selections){
    if(!entry||ids.has(entry.id))return {reason:'Партия указана повторно. Обновите выбор.'}
    ids.add(entry.id)
    const list=c.cargo.some(it=>it.id===entry.id)?'cargo':'minerals'
    const source=c[list],stack=source.find(it=>it.id===entry.id)
    if(!stack||((quoted||entry.list!=null)&&entry.list!==list)||(!sale&&list!=='cargo'))
      return {reason:'Партия уже перемещена. Выберите груз заново.'}
    if(locked(stack))return {reason:'Партия защищена или предназначена для терминала.'}
    const ore=stackable(stack),n=entry.quantity
    if(!validNumber(n)||!n||n>(ore?stack.quantity:1))return {reason:'Недостаточно груза. Уточните количество.'}
    if(!ore&&(action==='sellOre'||list!=='cargo'||stack.origin!=='loot'))return {reason:'Выберите трофей из трюма.'}
    const value=ore?stack.price*n:resale(stack)
    if(quoted&&(value!==entry.value||stack.volume!==entry.volume||stack.kind!==entry.kind))
      return {reason:'Цена или состав партии изменились. Повторите расчёт.'}
    if(sale)amount+=value
    moves.push({source,stack,ore,n})
  }
  if(expected!==c.receipt.id+1||quoted&&(op.receipt!==expected||op.balance!==c.credits))
    return {reason:'Квитанция устарела. Повторите расчёт.'}
  if(!validNumber(c.credits+amount)||!validNumber(c.serial+moves.length)||sale&&!validInventory(c))
    return {reason:'Груз или баланс не прошли проверку.'}
  return {amount,moves}
}
export const cargoIssue=(c,op)=>cargoPlan(c,op,op.receipt).reason

export function createCampaign(){
  const items=starter.map((kind,i)=>instance(keyFor(i+1),kind,1,1,'starter','Стартовый комплект'))
  return {ship:'frigate',parked:{},credits:300,serial:items.length,items,cargo:[],minerals:[],previousTurrets:null,
    installed:Object.fromEntries(SLOTS.map((slot,i)=>[slot.key,items[i].id])),
    receipt:{id:0,action:'start',amount:300}}
}
export const findItem=(c,id)=>c.items.find(item=>item.id===id)
export function parkedOn(c,id){
  return Object.keys(c.parked??{}).find(key=>Object.values(c.parked[key].installed).includes(id))
}
export function location(c,id){
  if(!id)return
  const slot=shipSpec(c).slots.find(s=>c.installed[s.key]===id)
  if(slot)return slot.key
  return parkedOn(c,id)??c.items.find(item=>item.sockets.includes(id))?.id
}
export function warehouse(c){
  const used=new Set([...Object.values(c.installed),
    ...Object.values(c.parked??{}).flatMap(p=>Object.values(p.installed)),...c.items.flatMap(i=>i.sockets)])
  return c.items.filter(i=>!used.has(i.id))
}
export function stats(c,item,extra,effects=flightEffects(c)){
  if(!item)return
  const parts=item.sockets.map(id=>findItem(c,id))
  // A frame module stays on its hull when the associated unit moves.
  // Apply both sources together so the usual modifier caps still hold.
  for(const slot of shipSpec(c).slots){
    if(slot.group===item.type)parts.push(findItem(c,c.installed[slot.key]))
  }
  if(extra)parts.push(extra)
  return modified(modelFor(item.kind),item,parts,effects[item.type])
}

function empty(slot){
  return {kind:'empty',type:slot.type,empty:true,name:'Не установлено',level:0,
    capacity:0,delay:0,regen:0,interval:1,cycle:1,nozzles:0,color:0x536077}
}
export function getLoadout(c,player){
  const effects=flightEffects(c,player)
  const spec=shipSpec(c),fit={ship:spec.key,turrets:[],drill:null,paint:c.yard?.paints?.[spec.key]}
  for(const slot of spec.slots){
    if(slot.type==='module')continue
    const item=findItem(c,c.installed[slot.key])
    if(item?.type==='drill')fit.drill??=stats(c,item,null,effects)
    const part=item&&item.type!=='drill'?stats(c,item,null,effects):empty(slot)
    if(slot.type==='turret')fit.turrets.push(part)
    else fit[slot.key]=part
  }
  return fit
}

// Update numbers in place. A threshold crossing must never rebuild the
// rendered ship, replenish shields or reset a damaged component.
export function updateFlightEffects(g,force=false){
  const c=g.campaign,p=g.player,s=shipSpec(c)
  const slow=s.project==='veil'&&Math.hypot(p.vx,p.vz)<=2
  const loaded=s.project==='freight'&&cargoUsed(c)*2>=s.capacity
  const dead=p.disabled||!p.engines.some(e=>e.hp>0)
  const state=Number(slow)+2*Number(loaded)+4*Number(!!dead)
  if(!force&&g.effectState===state&&g.effectHull===p)return
  g.effectState=state;g.effectHull=p
  const next=getLoadout(c,p)
  for(const key of ['engine','drill','repair','shield']){
    if(next[key]&&p.loadout[key])Object.assign(p.loadout[key],next[key])
  }
  p.boostMax=p.loadout.engine.boost??3.5
  p.boost=Math.min(p.boost,p.boostMax)
}
function validItem(item){
  const model=modelFor(item?.kind)
  if(!model||!tier(item.mk)||!Array.isArray(item.sockets)||typeof item.source!=='string')return false
  const module=model.type==='module',n=item.sockets.length
  if(module?n!==0:n<1||n>4)return false
  if(!['starter','shop','loot'].includes(item.origin))return false
  if(item.origin==='loot'&&(module||model.type==='drill'||item.id.startsWith('B2-')))return false
  const ref=instance(item.id,item.kind,item.mk,n||1,item.origin,item.source)
  return ['name','type','price','size','volume'].every(key=>item[key]===ref[key])
}
function validMineral(item){
  if(item.type==='scrap')return validScrap(item)
  const mineral=Object.hasOwn(MINERALS,item.kind)&&MINERALS[item.kind]
  return mineral&&mineral.name===item.name&&item.price===mineral.price&&typeof item.source==='string'&&
    validNumber(item.quantity)&&item.quantity>0&&item.quantity===item.volume
}

// Check the complete ownership graph, not just the visible slots. Every
// reference must point to a real compatible item exactly once. The drill's
// three mount references are the sole exception.
export function validInventory(c){
  if(!validNumber(c?.credits)||!validNumber(c.serial)||c.serial<7||
    !Array.isArray(c.cargo)||!Array.isArray(c.items)||!Array.isArray(c.minerals)||
    (c.ship!==undefined&&(typeof c.ship!=='string'||!Object.hasOwn(HULLS,c.ship)))||
    (c.parked!==undefined&&(!c.parked||typeof c.parked!=='object'||Array.isArray(c.parked)))||
    !validNumber(c.receipt?.id)||!Number.isSafeInteger(c.receipt.amount))return false
  if(c.loot!==undefined&&!Array.isArray(c.loot))return false
  const ids=new Set()
  const unique=item=>{
    if(typeof item?.id!=='string'||!item.id||ids.has(item.id))return false
    if(item.id.startsWith('B2-')){
      const number=Number(item.id.slice(3))
      if(!validNumber(number)||!number||number>c.serial||keyFor(number)!==item.id)return false
    }
    ids.add(item.id)
    return true
  }
  const items=new Map()
  for(const item of c.items){
    if(!unique(item)||!validItem(item))return false
    if(item.origin!=='loot'&&!item.id.startsWith('B2-'))return false
    if(item.origin==='starter'&&(item.mk!==1||item.sockets.length!==1||item.kind!==starter[Number(item.id.slice(3))-1]))return false
    items.set(item.id,item)
  }
  if(starter.some((_,i)=>items.get(keyFor(i+1))?.origin!=='starter'))return false
  const attached=new Set()
  for(const item of c.items)for(const id of item.sockets){
    if(id===null)continue
    if(attached.has(id)||!compatible(item,items.get(id)))return false
    attached.add(id)
  }
  const active=shipSpec(c).key
  if(!ownShip(c,'frigate')||Object.hasOwn(c.parked??{},active))return false
  for(const [key,hull] of [[active,c],...Object.entries(c.parked??{})]){
    if(!Object.hasOwn(HULLS,key)||!hull?.installed)return false
    const spec=HULLS[key],{installed,previousTurrets}=hull
    if(Object.keys(installed).length!==spec.slots.length)return false
    for(const slot of spec.slots){
      const id=installed[slot.key]
      if(id===null)continue
      const item=items.get(id)
      if(item?.type==='drill'){
        if(!slot.drill||mounts.some(key=>installed[key]!==id))return false
        if(slot.key!=='port')continue
      }else if(!fits(slot,item))return false
      if(attached.has(id))return false
      attached.add(id)
    }
    if(previousTurrets!==null){
      if(!spec.drill||!Array.isArray(previousTurrets)||previousTurrets.length!==3)return false
      const previous=previousTurrets.filter(id=>id!==null)
      if(new Set(previous).size!==previous.length||previous.some(id=>items.get(id)?.type!=='turret'))return false
    }
  }
  for(const item of c.minerals){
    if(!unique(item)||!stackable(item)||!validMineral(item))return false
  }
  const loose=(c.loot??[]).map(drop=>drop?.item).filter(Boolean)
  for(const item of [...c.cargo,...loose]){
    if(!unique(item))return false
    if(item.marked!==undefined&&(!validNumber(item.marked)||item.marked>(item.quantity??1)))return false
    if(item.type==='trade'){if(!validGoods(item)||!c.cargo.includes(item))return false}
    else if(stackable(item)){if(!validMineral(item))return false}
    else if(item.origin!=='loot'||!validItem(item)||item.sockets.some(id=>id!==null))return false
  }
  return cargoUsed(c)<=shipSpec(c).capacity
}

// All operations commit synchronously after their checks. The UI keeps the
// expected next receipt number, making a repeated confirmation a no-op.
export function transact(c,operation,expected=c.receipt.id+1){
  if(c.docked&&!at(c,'B2'))return false
  if(expected!==c.receipt.id+1||!validNumber(expected))return false
  const {action,id,slot,kind,mk=1,sockets=1,quantity=1}=operation
  const item=findItem(c,id)
  const occupied=c.personnel?.trips??[]
  if(occupied.length&&occupied.some(trip=>action==='board'&&kind===trip.ship||
    item&&parkedOn(c,item.id)===trip.ship))return false
  let amount=0
  switch(action){
    case 'buyHull':{
      if(!c.docked||typeof kind!=='string'||!Object.hasOwn(HULLS,kind)||!forSale(HULLS[kind])||ownShip(c,kind)||c.credits<HULLS[kind].price)return false
      amount=-HULLS[kind].price
      c.parked??={}
      c.parked[kind]=emptyHull(kind)
      break
    }
    case 'board':{
      if(!c.docked||typeof kind!=='string'||!Object.hasOwn(c.parked??{},kind))return false
      // Assemble a candidate fleet before touching the current one. All
      // references into the active mining simulation remain intact.
      const parked=structuredClone(c.parked),next=parked[kind]
      delete parked[kind]
      parked[shipSpec(c).key]={installed:{...c.installed},previousTurrets:c.previousTurrets}
      const trial={...c,ship:kind,parked,installed:next.installed,previousTurrets:next.previousTurrets}
      const {selections=[],moves=[]}=operation
      if(!Array.isArray(selections)||!Array.isArray(moves))return false
      if(selections.length){
        trial.cargo=structuredClone(c.cargo)
        trial.items=c.items.slice()
        trial.minerals=c.minerals.slice()
        if(!transact(trial,{action:'transfer',selections}))return false
      }
      for(const move of moves){
        if(!move||trial.installed[move.slot]!==null||!parkedOn(trial,move.id)||
          !transact(trial,{action:'borrow',slot:move.slot,id:move.id}))return false
      }
      if(!validInventory(trial))return false
      Object.assign(c,trial)
      break
    }
    case 'buy':{
      const price=quote(kind,mk,sockets)
      if(!price||!Number.isInteger(quantity)||quantity<1||quantity>99||c.credits<price*quantity||
         !validNumber(c.serial+quantity))return false
      amount=-price*quantity
      for(let i=0;i<quantity;i++)c.items.push(instance(keyFor(++c.serial),kind,mk,sockets,'shop','Магазин B2'))
      break
    }
    case 'sell':
      if(!item||location(c,id)||item.origin==='starter')return false
      amount=resale(item)
      if(!validNumber(c.credits+amount))return false
      // Removing the parent frees all its sockets in the derived warehouse.
      c.items.splice(c.items.indexOf(item),1)
      for(const hull of [c,...Object.values(c.parked??{})]){
        if(hull.previousTurrets)hull.previousTurrets=hull.previousTurrets.map(old=>old===id?null:old)
      }
      break
    case 'borrow':case 'equip':{
      const source=parkedOn(c,id),dest=slotFor(c,slot)
      if(!item||!dest||c.installed[slot]===id||Boolean(source)!==(action==='borrow'))return false
      if(source&&!c.docked)return false
      if(item.type==='drill'?!dest.drill:!fits(dest,item))return false
      // A socketed module must first be extracted from its parent item.
      if(item.type==='module'&&!source){
        const from=location(c,id)
        if(from&&!slotFor(c,from))return false
      }
      if(source){
        const from=c.parked[source].installed
        for(const key of Object.keys(from))if(from[key]===id)from[key]=null
      }
      const current=findItem(c,c.installed[slot])
      if(item.type==='drill'){
        if(current?.type!=='drill')c.previousTurrets=mounts.map(key=>c.installed[key])
        for(const key of mounts)c.installed[key]=id
      }else{
        const from=location(c,id)
        if(from)c.installed[from]=current?.id??null
        if(current?.type==='drill')for(const key of mounts)c.installed[key]=null
        c.installed[slot]=id
      }
      break
    }
    case 'remove':
      if(!slotFor(c,slot)||!c.installed[slot])return false
      if(findItem(c,c.installed[slot])?.type==='drill'){
        for(const key of mounts)c.installed[key]=null
      }else c.installed[slot]=null
      break
    case 'restore':
      if(!c.previousTurrets)return false
      mounts.forEach((key,i)=>{
        const id=c.previousTurrets[i]
        c.installed[key]=id&&!parkedOn(c,id)?id:null
      })
      c.previousTurrets=null
      break
    case 'insert':{
      const mod=findItem(c,operation.module)
      if(!mod||location(c,mod.id)||!compatible(item,mod)||!item.sockets.includes(null))return false
      item.sockets[item.sockets.indexOf(null)]=mod.id
      break
    }
    case 'extract':{
      const index=item?.sockets.indexOf(operation.module)
      if(!operation.module||!(index>=0))return false
      item.sockets[index]=null
      break
    }
    case 'transfer':case 'sellOre':case 'sellCargo':{
      const plan=cargoPlan(c,operation,expected)
      if(plan.reason)return false
      amount=plan.amount
      for(const {source,stack,ore,n} of plan.moves){
        let moved=stack
        if(ore&&n<stack.quantity){
          const volume=unitSize(stack)*n
          stack.volume-=volume
          stack.quantity-=n
          if(stack.marked)stack.marked=Math.max(0,stack.marked-n)
          if(action==='transfer')moved={...stack,id:keyFor(++c.serial),quantity:n,volume}
        }else source.splice(source.indexOf(stack),1)
        if(action==='transfer'){
          delete moved.marked
          const dest=ore?c.minerals:c.items
          dest.push(moved)
        }
      }
      break
    }
    default:return false
  }
  if(amount){
    const category=action==='sellOre'||action==='sellCargo'?'Добыча':'Имущество'
    const name={buyHull:'Корпус',buy:'Покупка',sell:'Выкуп',sellOre:'Минералы',sellCargo:'Сдача груза'}[action]
    postFinance(c,amount,name+' · '+(item?.name??HULLS[kind]?.name??modelFor(kind)?.name??'B2'),
      {category,ref:expected,profit:category==='Добыча'?amount:0})
  }
  c.receipt={id:expected,action,amount}
  return true
}
