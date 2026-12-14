// The chart keeps the original ten compositions solely for pre-0.8 saves.
// Every live encounter owns an immutable blueprint, even after a partial kill.
import {BOUNDS,BY_ID,START,STATIONS,encounterRandom} from './sector.js'
import {distance} from './flight.js'
import {patrolProfiles,projectsByClass} from './patrol-profiles.js'
import {command} from './watch.js'

const S='scout',F='frigate',C='corvette',L='cruiser'
const frigateScale=.8061
const cruiserScale=1.5*patrolProfiles.frigate.length*frigateScale/patrolProfiles.cruiser.length
export const frames={
  scout:{name:'Скаут',cost:1,kind:S,scale:.5121,hp:135,shield:12,speed:7,turn:2.2,
    fronts:['gatling','pulse','cutter'],slots:0},
  frigate:{name:'Фрегат',cost:2,kind:S,scale:frigateScale,hp:270,shield:26,speed:5.3,turn:1.18,
    fronts:['gatling','pulse','flak'],slots:3},
  corvette:{name:'Корвет',cost:3,kind:'heavy',scale:1.7853,hp:480,shield:58,speed:4.4,turn:.78,
    fronts:['flak','pulse','gatling'],slots:3},
  cruiser:{name:'Крейсер',cost:5,kind:'heavy',scale:cruiserScale,hp:900,shield:98,speed:3,turn:.5,
    fronts:['beam','plasma'],slots:5}
}
export const roleNames={recon:'Разведчик',courier:'Курьер',guard:'Сторож',escort:'Эскорт',
  hauler:'Транспорт',collector:'Сборщик',observer:'Наблюдатель',interceptor:'Перехватчик',
  flank:'Дозорный',flagship:'Флагман'}
const hardware={gatling:'автопушка',pulse:'импульс',cutter:'резак',flak:'флэк',beam:'луч',
  plasma:'плазма',laser:'лазер',bullet:'пулемёт',missile:'ракеты'}
export function equipmentText(e){
  const count={}
  for(const key of [...e.guns,...e.turrets.filter(t=>t.hp>0).map(t=>t.model)])count[key]=(count[key]||0)+1
  return Object.entries(count).map(([key,n])=>hardware[key]+(n>1?' ×'+n:'')).join(' · ')
}

// Direction in the chart is measured clockwise from south (+Z).
// The near end of a field loop faces the veins, the far end leaves them quiet.
const regions={
  R1:[2,4,7,S,'Y2'], R2:[2,4,6,F,'P3'], R3:[1,3,4,S,'Y2'], R4:[2,4,7,C,'P4'],
  R5:[2,5,8,F,-1.55], R6:[1,3,3,S], R7:[2,4,8,C,'Y6'], R8:[3,5,10,L,'G1'],
  R9:[2,5,9,F,'P7'], R10:[3,5,12,L],
  Y1:[1,3,4,S,Math.PI],Y2:[1,3,4,F,-1.55],Y3:[2,4,6,F,'P2'],Y4:[1,3,5,S,-2.38],
  Y5:[1,2,3,F,0],Y6:[2,4,7,F,'P6'],Y7:[2,4,8,C,1.6],Y8:[1,3,5,S,'P7'],Y9:[1,2,3,F,.65],
  P1:[1,2,3,F,0],P2:[1,3,4,S,1.92],P3:[1,2,3,S,Math.PI],P4:[1,3,4,F,0],
  P5:[1,3,5,F,1.57],P6:[1,3,6,C,2.9],P7:[1,3,6,C,.13],P8:[1,3,5,F,-1.15]
}
export const patrolZone=o=>Object.hasOwn(regions,o.id)
export const MIN_PATROL=12,MAX_PATROL=15
// Keep the regional mix of specialist ships. Fill the rest with scouts
// instead of enumerating all combinations of up to fifteen hulls.
export const patrolRules=Object.fromEntries(Object.entries(regions).map(([id,[coreMin,coreMax,coreBudget,preferred,axis]])=>
  [id,{min:MIN_PATROL,max:MAX_PATROL,budget:coreBudget+MAX_PATROL-coreMin,coreMin,coreMax,coreBudget,preferred,axis}]))
const tutorial=id=>id==='R6'||id==='Y5'
const choices=new Map()
const pick=(rng,items)=>items[Math.floor(rng()*items.length)]
const range=(rng,lo,hi)=>lo+Math.floor((hi-lo+1)*rng())
const TAU=2*Math.PI
export function patrolSummary(g){
  if(!g||!patrolZone(g))return ''
  const {min,max}=patrolRules[g.id]
  const title=g.type==='field'?'Охрана поля':g.type==='ruin'?'Дозор':'Патруль'
  if(g.state==='cleared')return g.id+' · Зачищено'
  if(g.state==='pending')return g.id+' · Смена караула'
  if(!g.detected||!g.members?.length)return g.id+' · '+title+' · '+min+'–'+max
  const biggest=g.members.reduce((a,b)=>(frames[a.classId]?.cost??0)>(frames[b.classId]?.cost??0)?a:b)
  const state=g.truceUntil?'Перемирие':g.decoyUntil?'Отвлечён':({search:'Поиск',contact:'Контакт',chase:'Погоня',return:'Отход'})[g.state]
  const label=frames[biggest.classId]?.name??(biggest.kind==='heavy'?'Эсминец':'Фрегат')
  const w=g.watch
  const order=w?.order
  const extra=w?.call?'Вызов · '+Math.ceil(w.call.time)+' с':w?.offer?'Проход · '+Math.ceil(w.offer.time)+' с':
    order?command[order.type].order+' · '+Math.ceil(order.time)+' с':w?.rally?'›‹ Сбор':''
  return [g.id,title,g.members.length+' · '+label,extra||state].filter(Boolean).join(' · ')
}

function candidates(id,n){
  const key=id+'-'+n
  if(choices.has(key))return choices.get(key)
  const {coreBudget:budget,preferred}=patrolRules[id]
  const pool=tutorial(id)?[S,F]:id==='R8'||id==='R10'?[S,F,C,L]:[S,F,C]
  const rows=[]
  function visit(classes,remaining,weight){
    if(classes.length===n){
      if(id==='R7'&&!classes.some(k=>k===F||k===C))return
      if(n>=3&&new Set(classes).size===1&&budget>n)weight*=.18
      rows.push({classes,weight,cost:budget-remaining})
      return
    }
    for(const k of pool){
      if(k===L&&classes.includes(L)||frames[k].cost+n-classes.length-1>remaining)continue
      visit([...classes,k],remaining-frames[k].cost,weight*(k===preferred?2:1))
    }
  }
  visit([],budget,1)
  choices.set(key,rows)
  return rows
}
function select(rows,rng){
  let w=rng()*rows.reduce((sum,r)=>sum+r.weight,0)
  for(const row of rows)if((w-=row.weight)<=0)return row
  return rows.at(-1)
}
function jobs(id,k,n){
  if(k===L)return ['flagship']
  if(id==='P2'||id==='P4')return ['observer']
  if(id==='P6'||id==='P7')return ['guard']
  if(['P1','P3','R5','Y3'].includes(id))return [k===S?'recon':'collector']
  if(id==='P5'||id==='P8')return [k===S?'interceptor':'collector']
  if(id==='R7'||id==='R9')return ['escort']
  if(k===S)return n>1?['recon','courier']:['recon']
  if(k===C)return ['flank']
  return id[0]==='Y'?['guard','escort']:['guard','escort','collector']
}
function role(id,k,rng,n){
  const options=jobs(id,k,n)
  if(options.length===1)return options[0]
  if(k===S)return rng()<.23?'courier':'recon'
  return pick(rng,options)
}
function outfit(id,row,roles,rigs){
  const {classes,cost}=row
  const {coreBudget:budget}=patrolRules[id]
  const carrier=id==='R7'?classes.findIndex(k=>k===F||k===C):-1
  const light=tutorial(id)
  const mounts=!light&&budget>=6?['bullet','laser','missile']:['bullet','laser']
  return classes.map((classId,i)=>{
    const {slots,fronts}=frames[classId]
    const models=light?['gatling','pulse']:fronts
    const full=rigs()<.92-.65*cost/budget
    const n=classId===C||classId===S&&full?2:1
    const guns=Array.from({length:n},()=>pick(rigs,models))
    const min=classId===L?2:1
    const count=slots?light?1:range(rigs,min,full?slots:slots-1):0
    const turrets=Array(slots).fill(null)
    const first=rigs()<.5?0:1
    for(let j=0;j<count;j++)turrets[j<2?j^first:j]=pick(rigs,mounts)
    return {classId,role:i===carrier?'hauler':role(id,classId,roles,classes.length),guns,turrets}
  })
}
export function validRoster(id,rows,legacy=false){
  const {min,max,coreMin,coreMax,coreBudget}=patrolRules[id]
  if(!Array.isArray(rows)||rows.length<(legacy?coreMin:min)||rows.length>(legacy?coreMax:max))return false
  let cost=0,cruisers=0,transports=0
  for(const item of rows){
    if(!item||!Object.hasOwn(frames,item.classId)||!Object.hasOwn(roleNames,item.role))return false
    const {classId:k,guns,turrets}=item,frame=frames[k]
    if(!Array.isArray(guns)||!Array.isArray(turrets)||turrets.length!==frame.slots||
      !guns.length||guns.length>(k===C||k===S?2:1)||k===C&&guns.length!==2||
      !guns.every(s=>frame.fronts.includes(s)&&(!tutorial(id)||['pulse','gatling'].includes(s)))||
      !turrets.every(s=>s===null||s==='laser'||s==='bullet'||s==='missile'&&coreBudget>=6))return false
    const n=turrets.filter(Boolean).length
    if(k!==S&&!n||k===L&&n<2||tutorial(id)&&(n>1||![S,F].includes(k)))return false
    if(k===L&&(!['R8','R10'].includes(id)||++cruisers>1))return false
    if(item.role==='hauler'){
      if(id!=='R7'||k!==F&&k!==C)return false
      transports++
    }else if(!jobs(id,k,rows.length).includes(item.role))return false
    cost+=frame.cost
  }
  return cost<=coreBudget+(legacy?0:rows.length-coreMin)&&(id!=='R7'||transports===1)
}

export const envelope=Object.fromEntries(Object.entries(patrolProfiles).map(([id,p])=>[id,
  Math.max(...p.contact.map(([z,r,x=0])=>Math.hypot(z,x)+r))*frames[id].scale+.03]))
function circuit(home,classes,rng,reverse){
  const {id}=home,{axis}=patrolRules[id]
  const q=BY_ID[axis]
  let angle=q?Math.atan2(q.x-home.x,q.z-home.z):axis??home.axis+Math.PI/2
  const heavy=classes.includes(C),big=classes.includes(L)
  const clearance=Math.max(...classes.map(k=>envelope[k]))
  // b is the short radius, a is the extent across the lane. Bound the
  // minimum chord between neighbours even on the tightest turn.
  const gaps=classes.map((k,i)=>envelope[k]+envelope[classes[(i+1)%classes.length]]+.6)
  const perimeter=gaps.reduce((a,b)=>a+b,0)
  const width=Math.max(...gaps.map(d=>d/(2*Math.sin(Math.PI*d/perimeter))))
  const slots=[0]
  for(let i=1;i<classes.length;i++)slots.push(slots[i-1]+TAU*gaps[i-1]/perimeter)
  let a,b,offset,pace
  if(id[0]==='Y'){
    // Keep at least one full hull clear of the charted entrance. Several
    // routes point at a landmark directly behind this approach.
    const approach=Math.atan2(home.ux,home.uz)
    const diff=Math.atan2(Math.sin(angle-approach),Math.cos(angle-approach))
    if(Math.abs(diff)<1.29)angle=approach+(diff<0?-1:1)*1.29
    b=width
    a=Math.max(b,home.r+(id==='Y7'?7:3))
    offset=home.r+clearance+b+.5
    pace=id==='Y8'?3.9:2.8
  }else if(id[0]==='P'){
    angle=Math.atan2(home.cache.x-home.x,home.cache.z-home.z)
    offset=distance(home.cache,home)
    b=Math.max(width,heavy?12:10)
    a=Math.max(b,heavy?19:16)
    pace=2.4
  }else{
    b=Math.max(width,big?20:heavy?13:7.5)
    a=Math.max(b+2,id==='R6'?10:big?24:heavy?18:15)
    offset=id==='R6'||id==='R8'?0:4
    pace=id==='R7'?1.82:big?2.3:3.1
  }
  return {angle,a,b,offset,slots,phase:rng()*TAU,rate:(reverse?-1:1)*pace/a}
}

export function patrolPose(home,index,time,route=home.route,total=home.total){
  const {angle,a,b,offset,phase,rate}=route
  const x=Math.sin(angle),z=Math.cos(angle)
  let t=time*rate+phase,speed=rate
  if(home.id==='R2'||home.id==='Y3'){
    speed*=1-.9*Math.cos(t)
    t-=.9*Math.sin(t)
  }
  t+=route.slots?.[index]??index*TAU/total
  if(!route.slots&&home.id==='Y7'&&total>2&&index%2)t-=.32
  const c=Math.cos(t),s=Math.sin(t)
  let along=c*b+offset,dAlong=-s*b
  if(!route.slots&&home.id==='R1'&&index<2&&total>=3&&c>0){
    // Leading pair peels off toward Y2, smoothly rejoining the home arc.
    along+=7*c*c
    dAlong-=14*c*s
  }
  if(!route.slots&&home.id==='Y4'){
    // Spiral inward over the second half-turn without touching the rocks.
    along+=3*s*s
    dAlong+=6*s*c
  }
  const across=s*a
  const vx=(c*a*z+dAlong*x)*speed,vz=(-c*a*x+dAlong*z)*speed
  return {x:home.x+across*z+along*x,z:home.z-across*x+along*z,vx,vz,angle:Math.atan2(vx,vz)}
}
const swept=new WeakMap()
function freeCircuit(home,route,classes,terrain){
  // Initial phase, direction and generation cannot change the swept path.
  if(!swept.has(terrain))swept.set(terrain,new Map())
  const fits=swept.get(terrain)
  const key=[home.id,route.angle,route.a,route.b,route.offset,classes.join('.')].join('/')
  if(fits.has(key))return fits.get(key)
  const period=TAU/Math.abs(route.rate)
  const ok=()=>{
    for(let j=0;j<40;j++){
      const positions=[]
      for(const [i,k] of classes.entries()){
        const p=patrolPose(home,i,period*j/40,route,classes.length)
        const r=envelope[k]+.13
        if(Math.abs(p.x)+r>BOUNDS.x||Math.abs(p.z)+r>BOUNDS.z||distance(p,START)<24+r||
          home.type==='field'&&distance(home,p)>home.r+38+envelope[k]-.2||
          home.approach&&distance(home.approach,p)<r+3.3||
          home.cache&&distance(home.cache,p)<r+3.3||
          STATIONS.some(s=>distance(p,s)<s.safe+r)||distance(p,BY_ID.G1)<BY_ID.G1.inner+r||
          terrain.query(p,p,r).some(o=>distance(o,p)<r+o.r)||
          positions.some(o=>distance(o,p)<o.r+r))return false
        positions.push({...p,r})
      }
    }
    return true
  }
  const accepted=ok()
  fits.set(key,accepted)
  return accepted
}

export const catalogVersion=1
export function validProjects({catalogVersion:version,projects,roster}){
  if(version===undefined&&projects===undefined)return true
  if(version!==catalogVersion||!Array.isArray(projects)||!Array.isArray(roster)||
    projects.length!==roster.length||new Set(projects).size!==projects.length)return false
  for(const [i,id] of projects.entries()){
    const k=roster[i]?.classId
    if(!Object.hasOwn(projectsByClass,k)||!projectsByClass[k].includes(id))return false
  }
  return true
}

function assignProjects(seed,system,home,number,roster){
  const bags={}
  return roster.map(({classId})=>{
    if(!bags[classId]){
      const rng=encounterRandom(seed,[system,home,number,classId,'yard',catalogVersion].join('/'))
      const ids=bags[classId]=projectsByClass[classId].slice()
      for(let i=ids.length-1;i>0;i--){
        const j=Math.floor(rng()*(i+1))
        ;[ids[i],ids[j]]=[ids[j],ids[i]]
      }
    }
    return bags[classId].pop()
  })
}

export function generation(home,seed,number,terrain,previous,reverse=false,system='atlas'){
  const {id,type}=home,{min,max,coreMin,coreMax}=patrolRules[id]
  const stream=part=>encounterRandom(seed,type+'/'+id+'/'+number+'/v14.2/'+part)
  const size=range(stream('formation'),min,max),bodies=stream('hulls')
  const rigs=stream('mounts'),roles=stream('roles'),path=stream('route')
  for(let n=range(stream('size'),coreMin,coreMax);n>=coreMin;n--){
    let available=candidates(id,n)
    while(available.length){
      const row=select(available,bodies)
      const classes=row.classes.concat(Array(size-n).fill(S))
      const route=circuit(home,classes,path,reverse)
      if(freeCircuit(home,route,classes,terrain)){
        const roster=outfit(id,{...row,classes},roles,rigs)
        if(previous&&JSON.stringify(previous)===JSON.stringify(roster)){
          const guns=roster[0].guns
          guns[0]=roster[0].classId===L?(guns[0]==='beam'?'plasma':'beam'):(guns[0]==='pulse'?'gatling':'pulse')
        }
        return {route,roster,catalogVersion,projects:assignProjects(seed,system,id,number,roster)}
      }
      available=available.filter(choice=>choice.cost<row.cost)
    }
  }
  return null
}
