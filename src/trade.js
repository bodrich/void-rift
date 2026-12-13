import {GOODS,COMMODITIES} from './goods.js'
import {cargoUsed,locked,unitSize} from './cargo.js'
import {shipSpec} from './fleet.js'
import {postFinance,accounts} from './finance.js'
import {clamp} from './flight.js'

export const PORTS=['B1','B2','B3','B4']
export const at=(c,port)=>!!c.docked&&(c.port??'B2')===port&&!c.recovery
export const nonnegative=n=>Number.isSafeInteger(n)&&n>=0
export const positive=n=>nonnegative(n)&&n>0
export const freeSpace=c=>shipSpec(c).capacity-cargoUsed(c)
export const itemID=c=>'LOT-'+(++c.industry.serial)
export const marketPeriod=300
export function createMarket(){
  return Object.fromEntries(PORTS.map((port,j)=>[port,
    Object.fromEntries(COMMODITIES.map(g=>[g.kind,g.stock[j]]))]))
}
export function lot(c,kind,quantity,cost,source=c.port??'B2',id=itemID(c)){
  const {name,price,size}=GOODS[kind]
  return {id,type:'trade',kind,name,price,source,quantity,volume:quantity*size,cost}
}
export function available(item){
  return !item.sealed&&!item.pinned&&!item.marked&&!item.book&&!item.company&&!item.quest&&!item.locked&&
    (item.type==='trade'||!locked(item)&&['mineral','scrap'].includes(item.type))
}
const lists=(c,store)=>store&&at(c,'B2')?[c.cargo,c.minerals,c.industry?.store??[]]:[c.cargo]
const isMaterial=(item,kind)=>item.kind===kind&&available(item)&&
  (Object.hasOwn(GOODS,kind)?item.type==='trade':item.type!=='trade')
export function materials(c,kind,store=false){
  return lists(c,store).flat().filter(x=>isMaterial(x,kind)).reduce((n,x)=>n+x.quantity,0)
}
// Remainders go to the earliest units. Even when sold one by one, their
// expense adds up to exactly the price on the original invoice.
function split(list,item,n){
  const cost=item.cost??0
  const volume=unitSize(item)*n
  const part={...item,quantity:n,volume,cost:item.units?item.units.slice(0,n).reduce((s,v)=>s+v,0):
    Math.floor(cost/item.quantity)*n+Math.min(n,cost%item.quantity)}
  if(n===item.quantity)list.splice(list.indexOf(item),1)
  else{
    if(item.units)part.units=item.units.splice(0,n)
    item.quantity-=n
    item.volume-=volume
    if(item.cost!=null)item.cost-=part.cost
  }
  return part
}
export function takeMaterials(c,needs,store=false,preferred=[]){
  const requirements=Object.entries(needs)
  if(!requirements.length||requirements.some(([k,n])=>!positive(n)||materials(c,k,store)<n))return null
  const parts=[]
  for(const [kind,count] of requirements){
    let left=count
    for(const list of lists(c,store)){
      const match=list.filter(x=>isMaterial(x,kind)).sort((a,b)=>Number(preferred.includes(b.id))-Number(preferred.includes(a.id)))
      for(const x of match){
        const n=Math.min(left,x.quantity)
        parts.push(split(list,x,n))
        if(!(left-=n))break
      }
      if(!left)break
    }
  }
  return parts
}
export function storeGoods(c,id,retrieve=false){
  if(!at(c,'B2'))return false
  const src=retrieve?c.industry.store:c.cargo,dst=retrieve?c.cargo:c.industry.store
  const item=src.find(x=>x.id===id)
  if(item?.type!=='trade'||!available(item)||retrieve&&item.volume>freeSpace(c))return false
  dst.push(...src.splice(src.indexOf(item),1))
  return true
}
export function reserved(c,port,kind){
  return c.cargo.reduce((n,x)=>n+(x.kind===kind&&x.book?.port===port&&x.book.until>c.industry.time?x.quantity:0),0)
}
export function addStock(c,port,kind,amount,deliveryId){
  const i=c.industry,s=i?.stock[port]
  if(!s||!Object.hasOwn(s,kind)||!Number.isSafeInteger(amount))return 0
  if(deliveryId!=null&&i.delivered.includes(deliveryId))return 0
  const actual=clamp(amount,-s[kind],80-reserved(c,port,kind)-s[kind])
  s[kind]+=actual
  if(deliveryId!=null&&actual)i.delivered.push(deliveryId)
  return actual
}
export function discounts(c,port){
  const skills=c.personnel?.skills??[]
  const ability=Number(skills.includes('trade1'))+Number(skills.includes('trade2'))
  return ability+clamp(c.life?.discounts?.[port]??0,-3,2)
}
export function marketPrice(c,port,kind,stock=c.industry.stock[port][kind]){
  const events=c.industry.events.filter(x=>x.port===port&&x.kind===kind)
  const bonus=clamp(events.reduce((n,x)=>n+x.percent,0),-10,10)
  // Units of half a percentage point avoid a one-credit floating-point
  // discrepancy at a rounding boundary, e.g. 57 for glass with zero stock.
  const ref=GOODS[kind].price*clamp(240-stock+2*bonus,140,260)
  const discount=discounts(c,port)
  return {buy:Math.ceil(ref*(105-discount)/20000),sell:Math.floor(ref*95/20000),stock,events,discount}
}
export function quoteLot(c,port,kind,n,side='buy'){
  if(!PORTS.includes(port)||!GOODS[kind]?.stock||!positive(n)||n>96||!['buy','sell'].includes(side))return null
  const i=c.industry,start=i.stock[port][kind],hold=reserved(c,port,kind)
  const limit=side==='buy'?start:80-start-hold
  let total=0,stock=start
  const lines=[]
  for(let left=n;left>0;left-=8){
    const count=Math.min(left,8),price=marketPrice(c,port,kind,stock)[side]
    total+=price*count
    lines.push({count,price})
    stock+=side==='buy'?-count:count
  }
  return {port,kind,n,side,total,limit,lines,start,hold,period:i.period,revision:accounts(c).rows.length}
}
const sameQuote=(c,q)=>q&&at(c,q.port)&&q.n<=q.limit&&
  JSON.stringify(q)===JSON.stringify(quoteLot(c,q.port,q.kind,q.n,q.side))
export function purchaseGoods(c,kind,quantity,total,units){
  if(!c.docked||!GOODS[kind]||!positive(quantity)||!nonnegative(total)||c.credits<total||
    quantity*GOODS[kind].size>freeSpace(c)||c.recovery)return false
  const item=lot(c,kind,quantity,total)
  if(units)item.units=units
  item.flight=accounts(c).flight+1
  item.route=c.industry.route??''
  c.cargo.push(item)
  postFinance(c,-total,'Покупка · '+item.name+' ×'+quantity,{category:'Торговля',profit:0,lot:item.id,flight:item.flight})
  return item
}
export function sellGoods(c,kind,quantity,total){
  if(!c.docked||!GOODS[kind]?.stock||!nonnegative(total)||!positive(quantity)||!Number.isSafeInteger(c.credits+total)||c.recovery)return false
  const parts=takeMaterials(c,{[kind]:quantity})
  if(!parts)return false
  sale(c,parts,total)
  return true
}
function sale(c,parts,total){
  const cost=parts.reduce((s,x)=>s+(x.cost??0),0)
  const n=parts.reduce((s,x)=>s+x.quantity,0)
  postFinance(c,total,'Сдача · '+parts[0].name+' ×'+n,{category:parts[0].recipe?'Переработка':'Торговля',
    lot:parts.map(x=>x.id).join(', '),profit:total-cost,detail:'Себестоимость '+cost+' CR',
    flight:parts[0].flight??accounts(c).flight,route:parts[0].route})
}
export function executeQuote(c,q,itemId){
  if(!sameQuote(c,q))return false
  const {port,kind,n,side,total}=q
  if(side==='buy'){
    const bought=purchaseGoods(c,kind,n,total,q.lines.flatMap(l=>Array(l.count).fill(l.price)))
    if(!bought)return false
    addStock(c,port,kind,-n)
    return bought
  }
  const x=c.cargo.find(x=>x.id===itemId)
  if(!x||x.type!=='trade'||!available(x)||x.kind!==kind||n>x.quantity||!Number.isSafeInteger(c.credits+total))return false
  sale(c,[split(c.cargo,x,n)],total)
  addStock(c,port,kind,n)
  return true
}
export function bookBuyer(c,id,q){
  const x=c.cargo.find(x=>x.id===id)
  if(!x||!available(x)||x.type!=='trade'||!c.docked||c.recovery||!q||q.side!=='sell'||q.port===c.port||
    q.n!==x.quantity||q.kind!==x.kind||q.n>q.limit||c.credits<12||
    JSON.stringify(q)!==JSON.stringify(quoteLot(c,q.port,q.kind,q.n,q.side)))return false
  x.book={port:q.port,until:c.industry.time+600,total:q.total,lines:q.lines}
  postFinance(c,-12,'Бронь приёмки · '+q.port,{category:'Торговля',lot:x.id,flight:accounts(c).flight+1})
  return true
}
export function settleBook(c,id,cancel=false){
  const x=c.cargo.find(x=>x.id===id),b=x?.book
  if(!b||c.recovery)return false
  if(cancel){delete x.book;return true}
  if(!at(c,b.port)||b.until<=c.industry.time||!Number.isSafeInteger(c.credits+b.total))return false
  c.cargo.splice(c.cargo.indexOf(x),1)
  addStock(c,b.port,x.kind,x.quantity)
  sale(c,[x],b.total)
  return true
}
export function freight(c,id){
  const i=c.industry
  if(!i.order){
    if(id||!at(c,'B1')||freeSpace(c)<4)return false
    const item=lot(c,'sensors',4,0,'B1')
    i.order=item.id
    item.sealed='B2'
    c.cargo.push(item)
    return true
  }
  const x=c.cargo.find(x=>x.id===i.order&&x.id===id&&x.sealed==='B2'&&x.kind==='sensors'&&x.quantity===4)
  if(!x||!at(c,'B1')&&!at(c,'B2'))return false
  c.cargo.splice(c.cargo.indexOf(x),1)
  if(at(c,'B2'))postFinance(c,80,'Фрахт · B1 → B2',{category:'Фрахт',lot:id})
  i.order=null
  return true
}
export function acceptDeliveries(c,period=c.industry.period){
  const queue=c.life?.deliveries
  if(!queue?.length)return
  // One receipt per partial unloading. Keep the surplus aboard until the
  // terminal has room, including when a buyer's reservation blocks space.
  for(const d of queue){
    if(d.period>period)continue
    const key=d.id+'-dock-'+d.amount
    d.amount-=addStock(c,d.port,d.kind,d.amount,key)
    if(d.amount)d.period=period+1
  }
  c.life.deliveries=queue.filter(d=>d.amount)
}
export function advanceMarket(c){
  const i=c.industry,p=++i.period
  acceptDeliveries(c,p)
  i.events=i.events.filter(e=>e.until>p)
  i.shortage={}
  if(p%8===3)i.events.push({port:'B1',kind:'glass',percent:10,until:p+2,name:'Замена купола'})
  if(p%8===5)i.events.push({port:'B2',kind:'parts',percent:0,until:p+1,name:'Вторая смена на верфи'})
  if(p%8===7)i.events.push({port:'B4',kind:'wrap',percent:0,until:p+1,name:'Задержка каравана'})
  const quest=c.quests?.cases?.Q043
  for(const g of COMMODITIES)for(const [j,port] of PORTS.entries()){
    let flow=g.change[j]
    if(g.kind==='glass'&&port==='B3'&&quest?.status==='done'&&quest.choices?.vent==='wait')flow++
    if(g.kind==='parts'&&port==='B2'&&p%8===5)flow-=3
    if(g.kind==='wrap'&&port==='B4'){
      if(p%8===7){i.delayed=flow;flow=0}
      else if(i.delayed){flow+=i.delayed;i.delayed=0}
    }
    const actual=addStock(c,port,g.kind,flow)
    if(flow<actual)i.shortage[port+g.kind]=actual-flow
  }
  if(p%2===0&&i.kits<2){
    i.kits++
    if(i.waitKit){i.alert='B4 · Получен заверенный комплект';i.waitKit=false}
  }
}
