import {clamp,distance} from './flight.js'
import {chartPosition,WEATHER_CENTRES} from './sector.js'
import {gap} from './quest-signals.js'
import {at,freeSpace,materials,purchaseGoods,sellGoods,marketPrice} from './trade.js'
import {postFinance} from './finance.js'
import {GOODS} from './goods.js'

export const ports={
  SB1:{name:'Оттепель',system:'solveig',stock:{parts:8,wrap:68,alloy:54},change:{parts:-4,wrap:4,alloy:2}},
  SB2:{name:'Спектр',system:'solveig',stock:{glass:80,optics:8,parts:20},change:{glass:6,optics:-5,parts:-2}},
  KB1:{name:'Горн',system:'cinnabar',stock:{alloy:76,wrap:0,parts:54},change:{alloy:5,wrap:-4,parts:3}},
  KB2:{name:'Порог',system:'cinnabar',stock:{optics:52,parts:8,glass:18},change:{optics:5,parts:-4,glass:-2}}
}
const systems=['solveig','cinnabar']
const blank=(c,system)=>({
  stock:Object.fromEntries(Object.entries(ports).filter(([,p])=>p.system===system).map(([key,p])=>[key,{...p.stock}])),
  period:c.industry?.period??0,mission:null,receipts:[],pilots:0,guild:0,extraParts:0
})
export function initFrontier(c){
  return c.frontier??=Object.fromEntries(systems.map(k=>[k,blank(c,k)]))
}
const routeNames={
  solveig:['Край тени · запад','Край тени · восток'],
  cinnabar:['Короткая дуга · в затишье','Внешняя дуга · ремонтная ферма']
}
export const routeLabel=(system,side)=>routeNames[system][side]
const here=c=>initFrontier(c)[c.system]
export function localQuote(c,id,kind,quantity,side){
  const v=initFrontier(c)[ports[id]?.system]
  if(!v||!Object.hasOwn(v.stock[id],kind)||!Number.isInteger(quantity)||quantity<1||quantity>80||
    !['buy','sell'].includes(side))return
  const stock=v.stock[id][kind],buy=side==='buy'
  let value=0
  for(let i=0;i<quantity;i+=8){
    const price=marketPrice(c,id,kind,stock+(buy?-i:i))[side]
    value+=price*Math.min(8,quantity-i)
  }
  const enough=buy?stock>=quantity&&freeSpace(c)>=quantity*GOODS[kind].size&&c.credits>=value:
    stock+quantity<=80&&materials(c,kind)>=quantity
  return {id,kind,quantity,side,stock,value,period:v.period,allowed:enough&&at(c,id)&&c.system===ports[id].system}
}
export function localTrade(c,quote){
  if(!quote?.allowed)return false
  const {id,kind,quantity,side,value}=quote
  const current=localQuote(c,id,kind,quantity,side)
  if(!current?.allowed||current.stock!==quote.stock||current.value!==value||current.period!==quote.period)return false
  const buy=side==='buy'
  const receipt=buy?purchaseGoods(c,kind,quantity,value):sellGoods(c,kind,quantity,value)
  if(!receipt)return false
  const market=here(c)
  market.stock[id][kind]+=buy?-quantity:quantity
  if(!buy){
    market.pilots=Math.min(100,market.pilots+1)
    if(id==='KB2'&&kind==='parts'){
      market.extraParts=Math.min(12,market.extraParts+quantity)
      market.guild=Math.min(100,market.guild+1)
    }
  }
  return true
}
const target=(id,name,x,z)=>({id,type:'call',name,detail:'Маршрут экспедиции',x,z})
function missionRoute(g,side){
  const find=id=>g.points.find(o=>o.id===id)
  if(g.campaign.system==='solveig'){
    const a=find('SY1'),b=find('SY2')
    if(!a||!b)return []
    // SA1 crosses the span between the two fields. A western or eastern
    // passage leads to the same receiving laboratory.
    return [target('SF1','Отражение I · Фар',a.x+6,a.z-21),
      target('SF2','Отражение II · Лин',a.x-16,a.z+13),
      target('SF3','Отражение III · ночная дуга',b.x-11,b.z+23),
      target('SF4','Провести картографов · '+routeLabel('solveig',side),WEATHER_CENTRES.SA1.x+(side?20:-20),WEATHER_CENTRES.SA1.z),
      find('SB2')]
  }
  if(g.campaign.system==='cinnabar'){
    const a=find('KY1')
    if(!a)return []
    const farm=chartPosition(-118,64)
    const legs=side?[target('KF1','Холодный створ',a.x+18,a.z-19),target('KF2','Ремонтная ферма · охлаждение',farm.x,farm.z)]:
      [target('KF3','Затишье между лунами',WEATHER_CENTRES.KA1.x,WEATHER_CENTRES.KA1.z)]
    return [...legs,find('KB2')]
  }
  return []
}
export function frontierTarget(g){
  const c=g.campaign,m=c.frontier?.[c.system]?.mission
  if(!m||m.closed)return
  return missionRoute(g,m.side)[m.index]
}
export function startMission(g,side){
  const c=g.campaign,r=here(c)
  if(!r||r.mission||![0,1].includes(side)||!at(c,c.system==='solveig'?'SB1':'KB1'))return false
  const route=missionRoute(g,side)
  if(!route.length)return false
  r.mission={side,index:0,proofs:[],closed:false,actor:{x:g.player.x+3,z:g.player.z+5,angle:0}}
  g.target=route[0]
  return true
}
export function finishMission(g){
  const c=g.campaign,r=here(c),m=r?.mission
  if(!m||m.closed||!at(c,c.system==='solveig'?'SB2':'KB2')||frontierTarget(g)?.id!==c.port)return false
  const ice=c.system==='solveig',name=ice?'Картографы Фара · три отражения':'Артель печей · холодная линия'
  const row=postFinance(c,ice?120:140,name,{category:'Экспедиции',ref:'expedition-'+c.system})
  if(!row)return false
  m.closed=true;delete m.actor
  r.receipts.push(row.id)
  r.pilots=Math.min(100,r.pilots+10)
  if(!ice){r.guild=Math.min(100,r.guild+10);r.extraParts=Math.min(12,r.extraParts+4)}
  return true
}
function advanceMarkets(c){
  for(const system of systems){
    const market=c.frontier[system],delta=(c.industry?.period??0)-market.period
    if(delta<=0)continue
    for(const [id,stock] of Object.entries(market.stock)){
      for(const key of Object.keys(stock)){
        const extra=id==='KB1'&&key==='parts'?market.extraParts:0
        stock[key]=clamp(stock[key]+ports[id].change[key]*delta+extra,0,80)
      }
    }
    market.period+=delta
    market.extraParts=0
  }
}
export function stepFrontier(g,dt){
  const c=g.campaign
  if(!c||c.docked||g.end||dt<=0)return
  if(!c.frontier)initFrontier(c)
  if(g.frontierPeriod!==c.industry?.period){advanceMarkets(c);g.frontierPeriod=c.industry?.period}
  const m=c.frontier[c.system]?.mission
  if(!m||m.closed)return
  const o=frontierTarget(g),p=g.player,ice=c.system==='solveig'
  if(!o)return
  if(!g.target||['SF','KF'].includes(g.target.id?.slice(0,2)))g.target=o
  if(!ice||m.index>=3){
    const a=m.actor,dx=p.x+4-a.x,dz=p.z+4-a.z
    const v=Math.min(1,8.4*dt/Math.max(.001,Math.hypot(dx,dz)))
    a.x+=dx*v;a.z+=dz*v;a.angle=Math.atan2(dx,dz)
  }
  if(o.type==='station')return
  const quiet=!ice&&!m.side
  if(gap(p,o)>10||Math.hypot(p.vx,p.vz)>2||ice&&g.blind||quiet&&g.time%16>8||
    (!ice||m.index>=3)&&distance(p,m.actor)>35+p.extent){
    g.frontierHold=0
    return
  }
  g.frontierHold=(g.frontierHold??0)+dt
  if(g.frontierHold<2-1e-7)return
  m.proofs.push({id:o.id,time:g.time})
  m.index++
  if(ice&&m.index===3)Object.assign(m.actor,{x:o.x+2,z:o.z+2})
  g.frontierHold=0
  g.target=frontierTarget(g)
  g.questChanged?.('Этап принят · '+m.index,g.target.id+' · '+g.target.name)
}
export function validFrontier(c){
  if(c.frontier===undefined)return true
  const nat=n=>Number.isSafeInteger(n)&&n>=0
  return systems.every(system=>{
    const r=c.frontier[system]
    if(!r||!nat(r.period)||r.period>(c.industry?.period??0)||!nat(r.pilots)||r.pilots>100||
      !nat(r.guild)||r.guild>100||!nat(r.extraParts)||r.extraParts>12||!Array.isArray(r.receipts))return false
    for(const [id,template] of Object.entries(blank(c,system).stock)){
      if(!Object.keys(template).every(key=>nat(r.stock[id][key])&&r.stock[id][key]<=80))return false
    }
    const m=r.mission
    if(!m)return r.receipts.length===0
    const expected=system==='solveig'?['SF1','SF2','SF3','SF4']:m.side?['KF1','KF2']:['KF3']
    return typeof m.closed==='boolean'&&[0,1].includes(m.side)&&nat(m.index)&&m.index<=expected.length&&Array.isArray(m.proofs)&&
      m.proofs.length===m.index&&m.proofs.every((p,i)=>p.id===expected[i]&&Number.isFinite(p.time))&&
      (m.closed?m.index===expected.length&&r.receipts.length===1&&c.finance?.rows[r.receipts[0]-1]?.ref==='expedition-'+system&&
        c.finance.rows[r.receipts[0]-1].amount===(system==='solveig'?120:140):
        Number.isFinite(m.actor?.x)&&Number.isFinite(m.actor?.z)&&Number.isFinite(m.actor?.angle)&&!r.receipts.length)
  })
}
