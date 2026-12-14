import {BY_ID,BOUNDS,WEATHER_CENTRES,encounterRandom} from './sector.js'
import {distance,heading,clamp,turn,surface} from './flight.js'
import {clearance} from './guidance.js'
import {scrap} from './cargo.js'
import {bounded} from './markers.js'
import {addStock,freeSpace,acceptDeliveries} from './trade.js'
import {tripPosition} from './fleet-career.js'

export const factions={B1:'Наблюдатели',B2:'Служба причалов',B3:'Союз смен',B4:'Лига караванов'}
export const privileges={B1:'Разведка бурь · дальний прогноз',B2:'Сигнальные огни буксира',B3:'Срочные заказы сплава',B4:'Сводка следующих партий'}
const routes=[
  ['Кромка',['B3','B1'],3.5],['Смена 4',['B3','Y5'],2.25],
  ['Параллакс',['B1','P2','Y3'],2.55],['Петля',['B2','Y4'],3.6]
]
export const incidents=[
  ['Сигнал бедствия','Сравняйте скорость с капсулой · до 5 м/с на 3 с','B2',5],
  ['Авария грузовика','Подберите два ящика захватом или вызовите подрядчика','B4',6],
  ['Пропавшая экспедиция','Сверьте отметки двух маяков. Найдите лодку на свежем луче','B1',6],
  ['Космическая буря','Проверьте два буя или предупредите караван','B1',6],
  ['Неожиданная находка','Осмотрите клеймо катушки. Для кабеля нужно одно место','B4',6]
]
const weather=[
  ['Гравитация','Снос к центру · до 3 м/с²'],
  ['Электромагнитный фронт','Пауза телеметрии на 3 с каждые 12 с'],
  ['Пылевая полоса','Видимость до 600 м'],
  ['Поперечный поток','Перемена сноса каждые 8 с']
]
export function phenomenon(id,kind,x,z,system='atlas',until=0){
  const [name,description]=weather[kind]
  return {id,type:'weather',system,x,z,kind,name,description,r:16,until,samples:[],sent:false}
}
function vessel(index){
  const [name,route]=routes[index],o=BY_ID[route[0]]
  return {id:'C'+(index+1),type:'civilian',name,x:o.x,z:o.z,angle:0,
    home:o.id,leg:0,to:route[1],status:'Под погрузкой',wait:12+index*9,trip:0,load:0,hold:0}
}
const rank=value=>value>=50?2:value>=20?1:0
const blank=()=>Object.fromEntries(Object.keys(factions).map(id=>[id,0]))
export function reputation(c,faction,delta,ref,reason){
  const l=c.life
  if(!l||!Object.hasOwn(factions,faction)||!ref||!Number.isInteger(delta))return false
  const key=[c.system??'atlas',ref,faction].join('/')
  if(Object.hasOwn(l.decisions,key))return false
  l.decisions[key]={reason,delta}
  l.reputation[faction]=clamp(l.reputation[faction]+delta,-100,100)
  l.discounts[faction]=rank(l.reputation[faction])
  l.reasons[faction]=reason
  return true
}
export function initLife(g){
  const c=g.campaign
  const l=c.life??={reputation:blank(),discounts:blank(),reasons:{},decisions:{},
    next:0,misses:0,roll:0,number:0,last:-1,flights:routes.map((_,i)=>vessel(i)),deliveries:[],reports:[],radio:[],
    zones:[['A1',0,'atlas'],['SA1',1,'solveig'],['KA1',0,'cinnabar'],['KA2',3,'cinnabar']]
      .map(([id,kind,system])=>phenomenon(id,kind,WEATHER_CENTRES[id].x,WEATHER_CENTRES[id].z,system))}
  g.reputation=(...args)=>reputation(c,...args)
  g.driftAt=(p,t,dt)=>drift(g.anomalies,p,t,dt)
  g.civilians=g.remote?[]:l.flights
  g.anomalies=l.zones.filter(z=>z.system===(c.system??'atlas'))
  g.call=g.remote?null:l.event
  g.lastTraffic=l.trafficTime??g.time
  return l
}
export function validLife(c){
  const l=c.life
  if(l===undefined)return true
  const natural=x=>Number.isSafeInteger(x)&&x>=0
  const time=x=>Number.isFinite(x)&&x>=0
  const e=l.event
  return !!l&&time(l.next)&&natural(l.number)&&natural(l.roll)&&natural(l.misses)&&l.misses<=3&&
    typeof l.decisions==='object'&&l.decisions&&!Array.isArray(l.decisions)&&l.reasons&&
    (!l.escort||Object.hasOwn(factions,l.escort.id)&&time(l.escort.until)&&[l.escort.x,l.escort.z,l.escort.angle].every(Number.isFinite))&&
    Object.keys(factions).every(id=>Number.isInteger(l.reputation[id])&&Math.abs(l.reputation[id])<=100&&l.discounts[id]===rank(l.reputation[id]))&&
    Array.isArray(l.flights)&&l.flights.length===4&&l.flights.every((v,i)=>bounded(v)&&v.id==='C'+(i+1)&&v.type==='civilian'&&
      time(v.wait)&&time(v.hold)&&(v.departedAt===undefined||time(v.departedAt))&&natural(v.trip)&&natural(v.load)&&v.load<=6&&routes[i][1].includes(v.to)&&
      (!v.load||i===0&&['glass','optics'].includes(v.kind)||i===1&&v.load<=4)&&(!v.rescue||i===3&&bounded(v.rescue))&&
      typeof v.name==='string'&&typeof v.status==='string'&&Number.isFinite(v.angle)&&natural(v.leg)&&v.leg<routes[i][1].length&&(!v.via||bounded(v.via)))&&
    Array.isArray(l.zones)&&l.zones.length<=6&&new Set(l.zones.map(z=>z.id)).size===l.zones.length&&
    l.zones.every(z=>['atlas','solveig','cinnabar'].includes(z.system)&&typeof z.name==='string'&&bounded(z)&&z.type==='weather'&&/^([SK]?A)\d+$/.test(z.id)&&natural(z.kind)&&z.kind<=3&&
      time(z.until)&&z.r===16&&Array.isArray(z.samples)&&z.samples.length<=2&&z.samples.every(Number.isFinite))&&
    Array.isArray(l.deliveries)&&new Set(l.deliveries.map(d=>d.id)).size===l.deliveries.length&&
    l.deliveries.every(d=>/^C1-[1-9]\d*$/.test(d.id)&&natural(d.period)&&natural(d.amount)&&d.amount>0&&d.amount<=6&&
      (d.port==='B1'&&d.kind==='glass'||d.port==='B3'&&d.kind==='optics'))&&
    Array.isArray(l.reports)&&l.reports.every(r=>typeof r==='string')&&Array.isArray(l.radio)&&l.radio.length<=96&&l.radio.every(r=>natural(r.line)&&r.line<24&&typeof r.id==='string'&&time(r.time))&&
    (!e||bounded(e)&&e.type==='call'&&e.id==='SOS'+l.number&&natural(e.kind)&&e.kind<5&&time(e.deadline)&&time(e.elapsed)&&
      (e.startedAt===undefined||time(e.startedAt))&&
      typeof e.sealed==='boolean'&&['L','R'].includes(e.side)&&natural(e.stage)&&e.stage<=2&&natural(e.boxes)&&e.boxes<=2&&(!e.boxes||e.kind===1)&&['offer','enroute','working'].includes(e.status))
}
function log(l,text){l.reports.unshift(text);l.reports.length=Math.min(l.reports.length,32)}
function moveShip(v,target,k){
  v.angle=heading(v,target)
  const step=Math.min(k,distance(v,target))
  v.x+=Math.sin(v.angle)*step;v.z+=Math.cos(v.angle)*step
  return distance(v,target)<.01
}
function convoy(g,v,i,dt){
  const c=g.campaign,l=c.life,[,route,speed]=routes[i]
  const from=route[v.leg],dest=BY_ID[v.to]
  if(v.wait>0){
    v.wait=Math.max(0,v.wait-dt)
    if(v.wait)return
    v.trip++
    v.departedAt=g.time
    if(i===0){
      v.kind=from==='B3'?'glass':'optics'
      v.load=-addStock(c,from,v.kind,-6,v.id+'-'+v.trip+'-out')
    }
    if(i===1&&from==='Y5')v.load=4
    v.status='В пути'
  }
  const goal=v.rescue||v.via||dest
  const near=!g.remote&&distance(v,g.player)<g.player.extent+6
  const lane=g.lane&&clearance(g.lane.from,g.lane.to,{...v,r:g.lane.radius+2})<0
  if(lane||near&&Math.hypot(g.player.vx,g.player.vz)>.8&&v.hold<4){
    v.hold+=dt;v.status='Уступает створ';return
  }
  if(v.delay>0){v.status='Укрытие · задержка';v.delay=Math.max(0,v.delay-dt);return}
  v.hold=0
  if(!v.via&&!v.rescue&&v.lastCheck!==Math.floor(g.time)){
    v.lastCheck=Math.floor(g.time)
    const risk=l.zones.find(z=>z.system==='atlas'&&clearance(v,dest,z)<3&&distance(v,z)<60)
    if(risk&&distance(v,risk)>risk.r){
      const angle=heading(v,risk)+Math.PI/2
      v.via={x:risk.x+Math.sin(angle)*29,z:risk.z+Math.cos(angle)*29}
    }
  }
  v.status=v.rescue?'По вызову':v.via?'Обход':'В пути'
  const arrived=moveShip(v,goal,speed*dt)
  if(!arrived){
    const wind={x:v.x,z:v.z,vx:0,vz:0}
    drift(l.zones.filter(z=>z.system==='atlas'),wind,g.time,dt)
    v.x+=wind.vx;v.z+=wind.vz
    return
  }
  if(v.rescue){v.rescue=null;v.to='B2';v.leg=1;return}
  if(v.via){v.via=null;return}
  if(v.load&&i===0){
    const express=dest.id==='B3'&&c.quests?.cases.Q043?.choices.vent==='fast'
    const d={period:c.industry.period+(express?0:1)+(v.late||0),port:dest.id,kind:v.kind,amount:v.load,id:v.id+'-'+v.trip}
    l.deliveries.push(d);v.late=0
  }
  if(i===1&&v.load&&dest.id==='B3')l.scheelite=(l.scheelite??0)+v.load
  log(l,v.name+' · '+v.to+' · '+(v.load?v.load+' ед.':'причал'))
  v.load=0;v.leg=(v.leg+1)%route.length;v.to=route[(v.leg+1)%route.length]
  v.wait=18;v.status='Разгрузка'
}
function schedule(g,dt){
  const c=g.campaign,l=c.life,i=c.industry
  for(let n=0;n<4;n++)convoy(g,l.flights[n],n,dt)
  acceptDeliveries(c)
  if(g.remote)return
  if(c.personnel?.trips.length){
    g.civilians=[...l.flights,...c.personnel.trips.map(t=>({...tripPosition(t),id:'F'+t.id,type:'civilian',
      name:t.ship,to:'B2',status:'Рейс флота'}))]
  }else g.civilians=l.flights
}
export const windSign=t=>Math.floor(t/8)%2?-1:1
export const frontPhase=t=>t%12

export function drift(zones,p,t,dt){
  for(const z of zones){
    if(z.kind!==0&&z.kind!==3)continue
    const d=distance(p,z)
    if(d>=z.r||!d)continue
    const a=Math.sin(Math.PI*d/z.r)*.15*dt
    if(z.kind===3)p.vx+=a*windSign(t)
    else{p.vx+=(z.x-p.x)*a/d;p.vz+=(z.z-p.z)*a/d}
  }
}
function weatherStep(g,dt){
  const p=g.player,c=g.campaign,l=c.life
  g.blind=g.fog=false;g.weatherHint=''
  for(const zone of g.anomalies){
    if(zone.until&&zone.until<=g.time){
      l.zones=l.zones.filter(v=>v!==zone);g.anomalies=g.anomalies.filter(v=>v!==zone)
      if(g.target===zone)g.target=null
      continue
    }
    const d=distance(p,zone)-zone.r
    if(d>p.extent+100)continue
    const gap=surface(p,zone).distance-zone.r
    const timeAhead=Math.max(6,Math.hypot(p.vx,p.vz)/Math.max(.25,p.acceleration*8.3*(p.loadout.engine.brake??1)))
    const edge=clearance(p,{x:p.x+p.vx*timeAhead,z:p.z+p.vz*timeAhead},zone)-p.extent
    const phase=frontPhase(g.time)
    if(gap<0){
      if(zone.kind===1&&phase<3)g.blind=true
      if(zone.kind===2)g.fog=true
    }
    if(gap<10||edge<=0){
      g.weatherHint=zone.name+' · '+(zone.kind===0?'Снос к центру':zone.kind===1?(phase<3?'Телеметрия · нет связи '+Math.floor(phase)+' с':'Импульс через '+Math.ceil(12-phase)+' с'):
        zone.kind===2?'Видимость 600 м':(windSign(g.time)<0?'←':'→')+' · смена через '+Math.ceil(8-g.time%8)+' с')
      if(g.weatherId!==zone.id){
        g.weatherId=zone.id
        g.say?.(c.personnel?.crew?.tim?.ship===(c.ship??'frigate')?6:4,'weather-'+zone.id+'-'+Math.floor(g.time/30),zone)
      }
    }
  }
  if(!g.weatherHint)g.weatherId=null
  drift(g.anomalies,p,g.time,dt)
  if(!g.remote){
    for(const e of g.enemies)drift(g.anomalies,e,g.time,dt)
    for(const d of c.loot)if(!d.inTransit&&Number.isFinite(d.vx))drift(g.anomalies,d,g.time,dt)
  }
}
function candidate(g,number){
  const p=g.player,rng=encounterRandom(g.campaign.seed,'SOS-'+number)
  for(let i=0;i<32;i++){
    const angle=rng()*Math.PI*2,d=60+rng()*65
    const o={x:p.x+Math.sin(angle)*d,z:p.z+Math.cos(angle)*d}
    if(Math.abs(o.x)>BOUNDS.x-22||Math.abs(o.z)>BOUNDS.z-22||g.inView?.(o))continue
    if(g.points.some(q=>distance(q,o)<(q.safe??q.r)+24)||g.obstacles(o,o,12).length)continue
    const edge={x:o.x+19,z:o.z}
    if(g.points.some(q=>['gate','station'].includes(q.type)&&distance(q,edge)<(q.safe??q.r)+23))continue
    return o
  }
}
export function callCheck(g){
  const l=g.campaign.life
  if(l.event||!l.next||g.time<l.next||g.remote)return
  if(g.signals?.active?.phase||g.campaign.recovery||g.lane||Object.values(g.campaign.quests?.cases??{}).some(q=>q.convoy&&q.status==='active')||
    g.campaign.extras?.contract?.kind==='escort'||g.groups.some(q=>['contact','chase'].includes(q.state)))return
  const roll=encounterRandom(g.campaign.seed,'event-'+l.roll)
  if(l.misses<3&&roll()>=.4){l.misses++;l.roll++;l.next=g.time+180;return}
  const o=candidate(g,l.number+1)
  if(!o){l.next=g.time+30;return}
  l.roll++;l.misses=0
  let kind=Math.floor(roll()*5)
  if(kind===l.last)kind=(kind+1)%5
  const [name,detail]=incidents[kind]
  l.last=kind
  const e=l.event=g.call={...o,id:'SOS'+(++l.number),type:'call',kind,name,detail,status:'offer',stage:0,
    boxes:0,elapsed:0,startedAt:g.time,deadline:g.time+150,sealed:roll()>.5,side:roll()>.5?'L':'R'}
  if(kind===3&&l.zones.filter(z=>z.until>g.time).length<2){
    const zone=phenomenon('A'+(1+l.number),1+l.number%3,o.x+19,o.z,'atlas',g.time+480)
    l.zones.push(zone);g.anomalies.push(zone)
  }
  g.say?.(12+kind,e.id,e)
  g.questChanged?.('Вызов · '+name,g.key?.('radio')+' · Эфир / 150 с')
}
function complete(g,points,message){
  const c=g.campaign,l=c.life,e=l.event
  if(!e)return
  const faction=incidents[e.kind][2]
  if(points)reputation(c,faction,points,e.id,message)
  if(e.kind===0&&points)l.flights[3].rescue={x:e.x,z:e.z}
  if((e.kind===1||e.kind===3)&&!points){
    l.flights[0].late=1;l.flights[0].delay=60
    c.industry.events.push({port:'B1',kind:'glass',percent:5,until:c.industry.period+1,name:'Задержка «Кромки»'})
  }
  log(l,e.name+' · '+message+(points?' · '+faction+' +'+points:''))
  g.notify?.(e.name,message)
  if(g.target===e){g.target=null;g.autopilot=null}
  l.event=g.call=null;l.next=g.time+180
  g.questChanged?.()
}
export function answerCall(g,action){
  const c=g.campaign,e=c.life.event
  if(!e||g.remote)return
  const [,detail,,points]=incidents[e.kind]
  if(action==='pass')return complete(g,0,'Вызов передан диспетчеру')
  if(e.status==='offer'){
    if(action!=='accept')return
    e.status='enroute';e.deadline=g.time+300;return 'Координаты получены'
  }
  if(surface(g.player,e).distance>8)return 'Подойдите на 160 м'
  if(e.kind===0&&e.elapsed>=3)return complete(g,points,'Капсула под защитой')
  if(e.kind===1&&e.boxes===2)return complete(g,points,'Пломбы приняты Лигой')
  if((e.kind===2||e.kind===3)&&e.stage<2){
    e.stage++
    if(e.stage<2){e.x+=16;e.z-=6;return 'Отклик записан · подойдите ко второму бую'}
    if(e.kind===3)return complete(g,points,'Каравану передан чистый проход')
    return 'Сверьте время двух лучей'
  }
  if(e.kind===2&&e.stage===2){
    if(action!==e.side)return 'Ложное отражение · проверьте другой луч'
    return complete(g,points,'Экспедиция на связи')
  }
  if(e.kind===4){
    if(e.sealed)return complete(g,points,'Катушка возвращена владельцу')
    if(freeSpace(c)<=0||g.mining.lock)return 'Освободите одно место в трюме'
    c.cargo.push(scrap('convoy-'+c.life.number,'cable',1,'B4'))
    return complete(g,0,'Получен кабель · 24 CR')
  }
  return detail
}
export function measure(g,z){
  if(Math.abs(surface(g.player,z).distance-z.r)>6)return 'Подойдите к кромке на 120 м'
  const a=heading(z,g.player)
  if(!z.samples.length){z.samples.push(a);return 'Первый замер · смените сторону'}
  if(z.samples.length===1&&Math.abs(turn(z.samples[0],a))>Math.PI/2)z.samples.push(a)
  if(z.samples.length<2)return 'Перейдите к противоположной кромке'
  if(!z.sent){g.reputation('B1',6,'zone-'+z.id,'Прогноз · '+z.name);z.sent=true}
  return 'Прогноз отправлен · следующий период '+(z.kind===3?8:12)+' с'
}
export function stepLife(g,dt,input){
  if(g.end||g.campaign.docked)return
  const l=g.campaign.life
  weatherStep(g,dt)
  if(l.escort?.until>g.time&&!g.remote){
    const p=g.player,a=p.angle
    moveShip(l.escort,{x:p.x+Math.sin(a)*9+Math.cos(a)*6,z:p.z+Math.cos(a)*9-Math.sin(a)*6},11*dt)
  }
  if(!g.nextTraffic||g.time>=g.nextTraffic){
    schedule(g,g.time-(g.lastTraffic??g.time-dt));g.lastTraffic=l.trafficTime=g.time;g.nextTraffic=g.time+.04
  }
  callCheck(g)
  const e=l.event
  if(!e)return
  if(e.status!=='working'&&e.deadline<=g.time)return complete(g,0,'Дежурный закрыл вызов')
  if(g.remote||e.status==='offer')return
  const near=surface(g.player,e).distance<=8
  if(near)e.status='working'
  if(e.kind===0)e.elapsed=near&&Math.hypot(g.player.vx,g.player.vz)<=.25?Math.min(3,e.elapsed+dt):0
  if(e.kind===1){
    if(near&&input.capture&&!g.mining.lock&&e.boxes<2&&freeSpace(g.campaign)>0){
      if((e.elapsed+=dt)>=1){e.elapsed=0;e.boxes++;g.questChanged?.('Пломба '+e.boxes+' / 2','Аварийный груз')}
      input.capture=false
    }else e.elapsed=0
  }
}
