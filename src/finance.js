// Movement of money and realised earnings are deliberately independent.
// Paying for cargo creates an asset. The cost is recognised on its sale.
export function accounts(c){
  return c.finance??={opening:c.credits,balance:c.credits,rows:[],flights:[],flight:0}
}
function append(c,amount,label,o){
  const f=accounts(c),i=c.industry
  f.balance+=amount
  const row={id:f.rows.length+1,time:i?.time??0,port:o.port??c.port??'B2',ship:c.ship??'frigate',
    flight:o.flight??f.flight,route:o.route??i?.route??'',label,category:o.category??'Прочее',
    amount,balance:f.balance,profit:o.profit??amount}
  for(const k of ['company','lot','detail','transfer','ref'])if(o[k]!=null)row[k]=o[k]
  f.rows.push(row)
  return row
}
export function reconcile(c){
  const f=accounts(c)
  if(f.balance!==c.credits)append(c,c.credits-f.balance,'Расчёт по поручению',{category:'Задания',port:c.target??c.port})
}
export function postFinance(c,amount,label,options={}){
  if(!Number.isSafeInteger(amount)||!Number.isSafeInteger(c.credits+amount)||c.credits+amount<0)return false
  reconcile(c)
  c.credits+=amount
  return append(c,amount,label,options)
}
export function depart(c){
  const f=accounts(c)
  f.flights.push({id:++f.flight,from:c.port??'B2',start:c.industry.time,ship:c.ship})
}
export function land(c){
  const trip=accounts(c).flights.at(-1)
  if(trip&&trip.end==null)Object.assign(trip,{to:c.port,end:c.industry.time})
}
export function financeSummary(c,filter='all',sort='profit'){
  const f=accounts(c),i=c.industry,now=i?.time??0
  const rows=f.rows.filter(row=>filter==='flight'?row.flight===(c.docked&&f.rows.at(-1)?.flight>f.flight?f.flight+1:f.flight):
    filter==='route'?row.route&&row.route===i?.route:filter==='six'?row.time>=now-1800:true)
  const delta=rows.reduce((s,r)=>s+r.amount,0)
  const byTrip=new Map(),byKind={},companies={},groups={}
  let profit=0,company=0
  for(const r of rows){
    if(r.company){company+=r.profit;companies[r.company]=(companies[r.company]??0)+r.profit;continue}
    profit+=r.profit
    if(!r.profit)continue
    byKind[r.category]=(byKind[r.category]??0)+r.profit
    const trip=byTrip.get(r.flight)??{kinds:new Set(),value:0}
    trip.kinds.add(r.category)
    trip.value+=r.profit
    byTrip.set(r.flight,trip)
  }
  for(const trip of f.flights){
    if(trip.end==null)continue
    const entry=byTrip.get(trip.id)
    if(!entry)continue
    const kind=entry.kinds.size===1?[...entry.kinds][0]:'Смешанные'
    const g=groups[kind]??={kind,seconds:0,profit:0,values:[]}
    g.seconds+=trip.end-trip.start
    g.profit+=entry.value
    g.values.push(entry.value)
  }
  const stats=Object.values(groups).map(g=>{
    const v=g.values.sort((a,b)=>a-b),n=v.length
    return {...g,n,median:(v[Math.floor(n/2)]+v[Math.floor((n-1)/2)])/2,rate:g.seconds?60*g.profit/g.seconds:null}
  }).sort((a,b)=>(b[sort]??0)-(a[sort]??0))
  const assets=[...c.cargo,...(i?.store??[]),...(i?.job?[i.job.output]:[])]
  const cost=assets.reduce((n,x)=>n+(x.cost??0),0)
  const opening=rows.length?rows[0].balance-rows[0].amount:c.credits
  return {rows,delta,opening,closing:opening+delta,profit,company,companies,byKind,stats,cost}
}
export function validFinance(f){
  if(f===undefined)return true
  const nat=n=>Number.isSafeInteger(n)&&n>=0
  let balance=f?.opening
  return nat(balance)&&Array.isArray(f.flights)&&f.flights.length===f.flight&&
    f.flights.every((v,k)=>v.id===k+1&&Number.isFinite(v.start)&&v.start>=0&&(v.end==null||v.end>=v.start))&&
    Array.isArray(f.rows)&&f.rows.every((r,k)=>r.id===k+1&&Number.isSafeInteger(r.amount)&&
      nat(r.balance)&&(balance+=r.amount)===r.balance&&Number.isSafeInteger(r.profit)&&nat(r.flight)&&
      typeof r.label==='string'&&typeof r.category==='string'&&Number.isFinite(r.time)&&r.time>=0)&&balance===f.balance
}
