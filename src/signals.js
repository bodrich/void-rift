import {distance,heading,turn,clamp,surface} from './flight.js'
import {chartPosition} from './sector.js'
import {postFinance} from './finance.js'
import {inAtlas,signalPoint} from './quest-signals.js'

export const dossiers=[
  {id:0,name:'Прядильщик',reward:900,hp:440,threshold:.35,level:'II · маневрирование',theme:'Виток',
    hints:['Пройдите через два подсвеченных створа.','Держитесь в разрыве между дугами. Ядро откроется на 5 с.','После двух вспышек вращение меняется. Ведите огонь через широкий разрыв.']},
  {id:1,name:'Каменщик',reward:1300,hp:620,threshold:.30,level:'III · укрытие',theme:'Пуск цеха',
    hints:['Дождитесь перехода щита. Пробейте половину открытой секции.','Спрячьтесь за глыбой от луча сканера. Щит отключится на 6 с.','Между разошедшимися секциями атакуйте платформу.']},
  {id:2,name:'Рефрен',reward:1800,hp:740,threshold:.25,level:'IV · наблюдение',theme:'Обратный хор',
    hints:['Два попадания в корабль с непрерывным следом рассеют отражения.','Пройдите три сектора по порядку. Корпус откроется на 8 с.','Найдите непрерывный след. Стреляйте в подсвеченный борт.']}
]
const clearings=[[-178,-108],[-130,92],[38,84],[-114,-120]].map(([x,z],index)=>({...chartPosition(x,z),index}))
export const newSignals=()=>({won:[],attempts:[0,0,0],active:null})
const point=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.z)
const count=n=>Number.isSafeInteger(n)&&n>=0
const span=(v,max)=>Number.isFinite(v)&&v>=0&&v<=max
export function validSignals(log){
  if(log===undefined)return true
  if(!Array.isArray(log?.won)||log.won.length>3||!log.won.every((n,i)=>n===dossiers[i].reward)||
    !Array.isArray(log.attempts)||log.attempts.length!==3||!log.attempts.every(count))return false
  const s=log.active
  if(!s)return s===null
  const spot=clearings[s.index]
  if(!count(s.id)||s.id>2||s.id>log.won.length||s.practice!==(s.id<log.won.length)||
    !spot||s.x!==spot.x||s.z!==spot.z)return false
  if(s.phase===0)return true
  return [1,2,3].includes(s.phase)&&s.attempt===log.attempts[s.id]&&s.attempt>0&&
    span(s.hp,dossiers[s.id].hp)&&s.hp>0&&span(s.elapsed,1e9)&&span(s.clock,1e9)&&span(s.depart,8)&&
    span(s.window,8)&&span(s.entry,6)&&span(s.radius,48)&&span(s.step,3)&&count(s.step)&&
    span(s.guard,1)&&span(s.cooldown,6)&&point(s.start)&&Number.isFinite(s.angle)&&
    Array.isArray(s.sides)&&s.sides.length===2&&s.sides.every(x=>span(x,1))&&
    Array.isArray(s.sequence)&&s.sequence.length===3&&s.sequence.every(n=>[0,1,2].includes(n))
}
export const hasAccess=c=>!!(c.signalAccess||c.docked&&(c.port??'B2')==='B2'||c.quests?.cases?.Q024?.status==='done')
export function openArea(game,spot){
  return game.points.every(o=>distance(o,spot)>(o.route?Math.max(28,o.route.a+o.route.offset):o.safe??o.r)+42&&
    (!game.questActive?.(o.id)||distance(signalPoint(o.id)??o,spot)>60))&&
    game.rocks.every(r=>distance(r,spot)>46+r.r)&&!game.groups.some(g=>g.members.some(e=>distance(e,spot)<40+e.extent))
}
export function selectSignal(game,id){
  const log=game.signals
  if(!hasAccess(game.campaign)||!inAtlas(game.campaign)||log.active?.phase||!dossiers[id]||id>log.won.length)return false
  const list=clearings.slice(id).concat(clearings.slice(0,id))
  const spot=list.find(o=>openArea(game,o))
  if(!spot)return false
  log.active={...spot,id,practice:id<log.won.length,phase:0}
  return true
}
export function canSummon(game){
  const s=game.signals.active
  return !!s&&!s.phase&&!game.campaign.docked&&!game.end&&inAtlas(game.campaign)&&
    distance(game.player,s)<11+game.player.extent&&!game.groups.some(g=>['contact','chase'].includes(g.state))
}
const TAU=2*Math.PI
export const polar=(s,a,r)=>({x:s.x+Math.sin(a)*r,z:s.z+Math.cos(a)*r})
export const sectorGlyphs=['◇','△','Ⅱ']
export function summon(game){
  if(!canSummon(game))return false
  const s=game.signals.active
  if(!openArea(game,s)){selectSignal(game,s.id);return false}
  const attempt=++game.signals.attempts[s.id]
  const angle=heading(s,game.player)||Math.PI
  let start
  // Entry always begins out of frame, even with a wide capital camera.
  for(let r=54;r<=2000&&!start;r*=1.6){
    for(let i=0;i<12;i++){
      const q=polar(s,angle+Math.PI+i*TAU/12,r)
      if(!game.inView?.({...q,extent:15})){start=q;break}
    }
  }
  Object.assign(s,{attempt,start:start??polar(s,angle,2000),phase:1,elapsed:0,clock:0,angle,
    cooldown:4,entry:6,hp:dossiers[s.id].hp,guard:0,radius:Math.min(42,12+game.player.extent*.85),
    sides:[1,1],step:0,sequence:[attempt%3,(attempt+2)%3,(attempt+1)%3],depart:0,window:0})
  game.emit('tactical',{title:dossiers[s.id].name,detail:'Приближается · '+dossiers[s.id].theme})
  return true
}
export function withdraw(game,won=false){
  const log=game.signals,s=log.active
  if(!s)return
  const spec=dossiers[s.id]
  if(won&&!s.practice&&log.won.length===s.id){
    log.won.push(spec.reward)
    postFinance(game.campaign,spec.reward,'Крупный сигнал · '+spec.name,{category:'Бой',ref:'atlas/signal/'+s.id,port:'B2'})
  }
  if(game.boss){
    game.boss.hp=0
    game.targets=game.targets.filter(e=>!e.boss)
    game.enemies=game.enemies.filter(e=>!e.boss)
    game.boss=null
  }
  game.shots=game.shots.filter(b=>!b.signal)
  game.traces?.cancelSignal()
  log.active=null
  game.emit('tactical',{title:won?'Сигнал погашен':'Связь прекращена',
    detail:spec.name+(won?(s.practice?' · Учебная запись':' · +'+spec.reward+' CR'):' · Выплат нет')})
}
export function signalPose(s){
  const t=(s.entry/6)**3
  return {x:s.x+(s.start.x-s.x)*t,z:s.z+(s.start.z-s.z)*t}
}
export const splitOffset=s=>s.phase===3?4+16*clamp(s.clock/2,0,1):4
export const arm=s=>s.id===1?s.clock<2?0:Math.floor((s.clock-2)/7)%2?1:-1:
  Math.floor(s.clock/6)%2?1:-1
export const sectorAngle=(s,i)=>s.angle+TAU*i/3
export const activeGate=s=>(Math.floor(s.clock/10)+s.step)%3
export function gapAngle(s){
  if(s.phase===2)return s.angle+s.clock*TAU/18
  return s.angle-Math.max(0,s.clock-2)*TAU/24
}
export const isOpen=(s,p)=>!!s.window||s.id===1&&s.phase===3&&s.clock>=2||
  s.id===0&&s.phase===3&&s.clock>=2&&Math.abs(turn(gapAngle(s),heading(s,p)))<1.28
export const stonePositions=s=>[0,1,2].map(i=>polar(s,sectorAngle(s,i),s.radius*.69))

// The scanner and its visible strip must use the same angular aperture.
export function scanPath(s,p){
  const d=distance(s,p),angle=heading(s,p)
  const shield=s.radius*.69*Math.sin(.29)
  if(d>s.radius*.65)for(const rock of stonePositions(s)){
    const offset=turn(heading(s,rock),angle)
    if(Math.abs(offset)>=.29)continue
    const side=s.radius*.69*Math.sin(offset)
    const reach=s.radius*.69*Math.cos(offset)-Math.sqrt(Math.max(0,shield**2-side**2))
    return {angle,length:Math.min(d,reach),rock,shield}
  }
  return {angle,length:d}
}

function nextPhase(game,s){
  s.phase++
  s.clock=s.window=s.step=0
  s.guard=1
  s.lastGate=null
  game.emit('tactical',{title:dossiers[s.id].name+' · '+s.phase+'/3',detail:dossiers[s.id].hints[s.phase-1]})
}
function readGate(game,s){
  const p=game.player,d=distance(s,p),ring=Math.abs(d-s.radius)<Math.max(4,s.radius*.31)
  const gate=ring?[0,1,2].find(i=>Math.abs(turn(sectorAngle(s,i),heading(s,p)))<.54):undefined
  if(gate===undefined){s.lastGate=null;return}
  if(gate===s.lastGate||s.window)return
  s.lastGate=gate
  if(s.id===0){
    if(gate===activeGate(s)&&++s.step===2)nextPhase(game,s)
  }else if(gate===s.sequence[s.step]){
    if(++s.step===3){s.window=8;s.step=0}
  }else s.step=gate===s.sequence[0]?1:0
}
function updateShield(game,s,dt){
  const p=game.player
  s.window=Math.max(0,s.window-dt)
  if(s.id===0&&s.phase===1||s.id===2&&s.phase===2)readGate(game,s)
  if(s.phase!==2||s.window)return
  if(s.id===0){
    const offset=Math.abs(turn(gapAngle(s),heading(s,p)))
    if(offset<.71||offset>Math.PI-.71)s.aligned=true
    if(Math.floor((s.clock-dt)/18)!==Math.floor(s.clock/18)){
      if(s.aligned)s.window=5
      s.aligned=false
    }
  }
  if(s.id===1&&s.clock%5<dt&&scanPath(s,p).rock)s.window=6
}
function volley(game,s,e){
  const wave=s.id===2?3:s.id===1?5:3
  const a=heading(s,game.player)
  for(let i=0;i<wave;i++){
    const theta=a+(i-(wave-1)/2)*.245
    game.shots.push({...polar(e,theta,3),vx:Math.sin(theta)*10,vz:Math.cos(theta)*10,height:.53,
      color:[0xff7759,0xffac42,0xd851ff][s.id],r:.18,kind:'pulse',life:5,age:0,
      signal:true,friend:false,damage:s.practice?0:3+s.id+s.phase})
  }
  s.cooldown=4.6-s.id*.52-s.phase*.31
}
export function tickSignal(game,dt){
  const s=game.signals.active,p=game.player
  if(!s?.phase)return
  if(game.end||game.campaign.docked||!inAtlas(game.campaign)){withdraw(game);return}
  s.elapsed+=dt
  s.depart=distance(s,p)>47+p.extent?s.depart+dt:0
  if(s.depart>=8){withdraw(game);return}
  s.entry=Math.max(0,s.entry-dt)
  if(s.entry)return
  s.clock+=dt
  s.guard=Math.max(0,s.guard-dt)
  updateShield(game,s,dt)
  if(!game.boss){
    game.boss={boss:true,kind:'heavy',id:'signal-'+s.id+'-'+s.attempt,angle:0,scale:1,r:4,extent:7,hp:s.hp,
      max:dossiers[s.id].hp,shield:0,shieldMax:1,gun:99,turrets:[],parts:[],mass:5000,inertia:50000,
      omega:0,pitch:0,bank:0,vx:0,vz:0,disabled:0,flash:0,sections:[[0,4.4]]}
    game.targets.push(game.boss)
  }
  const e=game.boss
  Object.assign(e,{x:s.x,z:s.z,vx:0,vz:0,angle:0,omega:0,hp:s.hp,flash:Math.max(0,e.flash-dt)})
  if(s.id===1){
    const split=splitOffset(s)
    e.extent=split+8
    e.sections=[-1,1].flatMap(sign=>[-4,0,4].map(z=>[z,2.43,split*sign]))
    if(s.phase===3)e.sections.push([0,2.78])
  }
  game.enemies.push(e)
  s.cooldown-=dt
  if(s.cooldown<=0)volley(game,s,e)
}

export function hitSignal(game,e,shot,direct=true){
  const s=game.signals.active
  if(e!==game.boss||!s||s.guard>0||s.entry||!direct||!(shot.damage>0))return false
  const side=Math.sign(shot.x-s.x),spec=dossiers[s.id]
  let amount=shot.damage*(shot.hullBonus??1)
  const phase=s.phase
  if(s.id===2&&phase===1){
    if(++s.step===2)nextPhase(game,s)
    amount=0
  }else if(s.id===1&&phase===1){
    if(!arm(s)||side!==arm(s))return false
    const index=side===1?1:0
    amount=Math.min(amount,Math.max(0,(s.sides[index]-.5)*spec.hp*.5))
    s.sides[index]-=amount*2/spec.hp
    if(s.sides[index]<=.500001)nextPhase(game,s)
  }else if(s.id===2&&phase===3){
    if(side!==arm(s))return false
  }else if(!isOpen(s,game.player)||s.id===1&&phase===3&&distance(s,shot)>4.5)return false
  if(phase===2){
    amount=Math.min(amount,Math.max(0,s.hp-spec.hp*spec.threshold))
    if(s.hp-amount<=spec.hp*spec.threshold+.00001)nextPhase(game,s)
  }
  amount=Math.min(amount,s.hp)
  e.hp=s.hp-=amount
  e.flash=.19
  const eventId=++game.impactId,time=game.time
  game.emit('spark',{...shot,surface:'signal',signalId:e.id,time,eventId})
  if(amount>0)game.emit('signalImpact',{shot,target:e,loss:amount,time,eventId})
  if(!s.hp){
    game.emit('blast',{...e,height:.4,r:5,kind:'plasma'})
    withdraw(game,true)
  }
  return true
}
export function signalObjective(s,p){
  if(!s?.phase)return 'Подойдите к маяку'
  if(s.depart)return 'Покидаете район · '+Math.ceil(8-s.depart)+' с до разрыва связи'
  if(s.entry)return 'Приближение · '+Math.ceil(s.entry)+' с'
  if(s.window)return 'Ядро открыто · '+s.window.toFixed(1)+' с'
  if(s.id===0){
    if(s.phase===1)return 'Пройдите створ '+sectorGlyphs[activeGate(s)]+' · '+s.step+'/2'
    if(s.phase===2)return (s.aligned?'Разрыв пойман':'Войдите в разрыв')+' · '+Math.ceil(18-s.clock%18)+' с до оборота'
    return s.clock<2?'Смена вращения · '+(s.clock<1?'Ⅰ':'Ⅱ'):isOpen(s,p)?'Ядро открыто':'Войдите в широкий разрыв'
  }
  if(s.id===1){
    if(s.phase===1)return !arm(s)?'Ждите переноса щита':'Подсвеченная секция · '+Math.round(s.sides[arm(s)>0?1:0]*100)+'% → 50%'
    return s.phase===2?'Глыба между вами и лучом · сканирование через '+Math.ceil(5-s.clock%5)+' с':'Платформа в разрыве'
  }
  if(s.phase===1)return 'Непрерывный след · попадания '+s.step+'/2'
  if(s.phase===2)return s.sequence.map((n,i)=>i<s.step?'✓':sectorGlyphs[n]).join('   →   ')
  return 'Непрерывный след · Подсвеченный борт'
}
