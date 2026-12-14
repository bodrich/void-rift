import {command,createWatch} from './watch.js'
import {BOUNDS,CHART_SCALE,GATE,STATIONS,encounterRandom} from './sector.js'
import {patrolPose} from './patrol.js'
import {raiderAttack} from './patrol-combat.js'
import {claimReward} from './economy.js'
import {scrap,cargoUsed} from './cargo.js'
import {shipSpec} from './fleet.js'
import {heading,distance,integrate,turn,clamp,intercept,surface,covers} from './flight.js'

const keyPoint=o=>({x:o.x,z:o.z})
const range=g=>g.type==='field'?g.r+38:45
// Reinforcements travel between locations. A patrol's own chase stays local.
const aidRange=g=>range(g)*CHART_SCALE
const restricted=g=>!g||g.truceUntil||g.decoyUntil||!g.members.length
const live=e=>e.engines.some(j=>j.hp>0)
const crew=(g,id)=>g.members.find(e=>e.id===id)
const alert=(game,title,detail='')=>game.emit('tactical',{title,detail})
const gap=(a,b)=>distance(a,b)-a.extent-b.extent
const badAid=g=>['Y5','Y6','R6','R8'].includes(g.id)||restricted(g)||!g.watch||g.watch.offer

export function clearSegment(game,a,b,r){
  const length=distance(a,b)
  if(!length)return true
  const dx=(b.x-a.x)/length,dz=(b.z-a.z)/length
  const blocked=o=>intercept(a,dx,dz,{...o,kind:'rock',r:o.safe??o.r},r,length)<Infinity
  return Math.abs(b.x)+r<BOUNDS.x&&Math.abs(b.z)+r<BOUNDS.z&&
    !game.obstacles(a,b,r).some(blocked)&&!STATIONS.some(blocked)&&!blocked(GATE)
}
export function returnPoint(game,g,e,avoid=false){
  let best=Infinity,destination
  const period=Math.PI*2/Math.abs(g.route.rate)
  for(let i=0;i<20;i++){
    const p=patrolPose(g,e.index,game.time+period*i/20)
    const danger=g.tactics?g.lastKnown??g.tactics.trace:game.player
    const value=distance(e,p)-(avoid&&danger?distance(danger,p)*1.27:0)
    if(value<best&&clearSegment(game,e,p,e.extent)){
      best=value
      destination=keyPoint(p)
    }
  }
  return destination
}
function seek(e,goal,dt){
  const delta=turn(e.angle,heading(e,goal))
  const power=live(e)?clamp((distance(e,goal)-1)*.29,0,1)*Math.max(0,Math.cos(delta)):0
  integrate(e,dt,power,clamp(delta*1.5-e.omega*.34,-1,1),0,distance(e,goal)<1,false)
}
export function freshContact(game,g){
  if(g.roster&&!g.watch){
    g.watch=createWatch(game.campaign,g,true)
    for(const e of g.members)e.ticket=g.watch.tickets[e.index]
  }
  if(g.watch)g.watch.rallied=false
}
export function finishMember(game,g,e){
  g.members=g.members.filter(v=>v!==e)
  game.targets=game.targets.filter(v=>v!==e)
  e.last=!g.members.length
  if(g.tactics){
    const t=g.tactics
    t.slots=t.slots.filter(s=>s.id!==e.id)
    t.next=0
    if(t.scout===e.id)delete t.scout
    if(t.lane?.id===e.id)delete t.lane
  }
  if(e.ticket)e.ticket.result=e.neutral?'passage':'destroyed'
  if(!e.last)return
  g.state='cleared'
  g.next=0
  if(g.watch){
    for(const k of ['offer','order','call','rally'])delete g.watch[k]
  }
  const random=encounterRandom(game.campaign.seed,g.id+'-'+g.generation+'-respawn')
  g.respawnAt=game.time+900+Math.floor(random()*601)
}
function available(game,g,e){
  return e?.hp>0&&e.role!=='hauler'&&!e.escort&&!e.quest&&!e.civilian&&!e.ticket?.aid&&
    !game.safe&&!restricted(g)&&e.ticket?.yield&&g.members.length===1
}
export function requestPassage(game,g,e){
  const w=g.watch
  if(!w||w.offered||e.hp>e.max*.2||!available(game,g,e))return
  const credits=e.ticket.base*.4,count=Math.ceil(credits/24)
  const service=STATIONS.reduce((a,b)=>distance(a,e)<distance(b,e)?a:b).id
  w.offered=true
  delete w.call
  w.offer={id:e.id,credits,count,time:6,service}
  alert(game,g.id+' · Запрос прохода',credits+' CR или кабель ×'+count)
}
export const freeSpace=game=>shipSpec(game.campaign).capacity-cargoUsed(game.campaign)-(game.mining?.reserved??0)
export const pendingOffer=game=>game?.groups?.find(g=>g.watch?.offer)
export function settle(game,id,choice){
  const g=game.groups.find(row=>row.watch?.offer?.id===id)
  if(!g||game.end||!['free','cargo','credits','decline'].includes(choice))return false
  const w=g.watch,offer=w.offer,e=crew(g,id)
  if(choice==='decline'){
    delete w.offer
    alert(game,g.id+' · Переговоры окончены','Снова ведёт огонь')
    return true
  }
  if(!available(game,g,e)||offer.time<=0||game.player.hp<=0||choice==='cargo'&&freeSpace(game)<offer.count)return false
  const t=e.ticket
  Object.assign(t,{choice,service:offer.service,voluntary:choice==='free',result:'passage'})
  const receipt=claimReward(game.campaign,'passage',e)
  if(!receipt){t.result='active';return false}
  if(choice==='cargo')game.campaign.cargo.push(scrap('passage-'+id,'cable',offer.count,id))
  e.neutral=true
  finishMember(game,g,e)
  g.outbound=e
  game.enemies=game.enemies.filter(o=>o!==e)
  for(const gun of game.player.primaries)if(gun.lockTarget===e){gun.lockTarget=null;gun.lock=0}
  for(const shot of game.shots){
    if(shot.target===e)shot.target=null
    if(shot.guidance?.target===e)shot.guidance.target=null
  }
  alert(game,'Согласован проход',choice==='cargo'?'В трюме кабель ×'+offer.count:receipt.amount?'+'+receipt.amount+' CR':'Без оплаты')
  return true
}

// Neutral ships remain visible but are removed from all target and salvo
// lists. Only a second new, explicit attack against that hull breaks terms.
export function outbound(game,g,dt,input,fresh){
  const e=g.outbound,t=e.ticket
  if(fresh&&covers(e,{x:game.player.x+(input.ax||0),z:game.player.z+(input.az||0)})){
    if(t.warned>game.time){
      t.breach=true
      alert(game,'Проход нарушен',t.service+' · Доверие −8')
    }else{
      t.warned=game.time+3
      alert(game,'Согласован проход','Повторная атака нарушит договор · '+t.service+' −8')
    }
  }
  const edge=distance(e,g)>range(g)+e.extent
  if((edge||t.breach)&&!t.accounted){
    t.accounted=true
    if(t.breach||t.voluntary)game.reputation?.(t.service,t.breach?-8:2,'passage/atlas/'+e.id+'/'+t.service,
      t.breach?'Нарушение договора':'Свободный проход')
  }
  if(edge&&!game.inView?.(e)){
    if(g.tactics)g.tactics.slots=g.tactics.slots.filter(s=>s.id!==e.id)
    delete g.outbound
    return
  }
  if(!t.exit||distance(e,t.exit)<3){
    const origin=g.tactics?g:game.player
    let best=-Infinity
    for(let i=0;i<24;i++){
      const angle=heading(origin,e)+i*Math.PI/12
      const q={x:e.x+Math.sin(angle)*22,z:e.z+Math.cos(angle)*22}
      const score=distance(q,origin)+distance(q,g)*.74
      if(score>best&&clearSegment(game,e,q,e.r)){best=score;t.exit=q}
    }
  }
  if(!t.exit)return
  if(live(e)){if(!g.tactics)seek(e,t.exit,dt);return}
  // A disabled neutral can accept a passage too. Two external recovery
  // drones take up the load along the checked corridor. No engines heal.
  if(!t.tow){
    t.tow=true
    alert(game,'Буксировка · '+e.id,'Сопровождение выведет корабль из района')
  }
  if(!g.tactics)tow(e,t.exit,dt)
}
export function tow(e,goal,dt){
  const d=Math.max(.01,distance(e,goal)),gain=1-Math.exp(-dt*2.1)
  e.vx+=((goal.x-e.x)*3.4/d-e.vx)*gain
  e.vz+=((goal.z-e.z)*3.4/d-e.vz)*gain
  e.x+=e.vx*dt;e.z+=e.vz*dt
  e.thrust=e.omega=0
  e.bank*=1-gain;e.pitch*=1-gain
  if(!e.forecast)for(const jet of e.rcs)jet.power=0
}
function help(game,g){
  if(badAid(g)||game.groups.some(o=>o.watch?.call||o.members.some(e=>e.ticket?.aid)))return
  let best=Infinity,result
  for(const other of game.groups){
    if(other===g||badAid(other)||other.state!=='patrol'||other.members.length<2||
      other.faction!==g.faction||game.questActive?.(other.id)||
      distance(other,g)>aidRange(other)+aidRange(g)||distance(other,g.lastKnown)>aidRange(other))continue
    for(const e of other.members){
      if(e.role==='hauler'||e.ticket.commander||e.ticket.aid||e.escort||e.quest||e.disabled||
        e.hp<e.max*.35||!live(e)||!clearSegment(game,e,g.lastKnown,e.r))continue
      const d=distance(e,g.lastKnown)
      if(d<best){best=d;result={id:e.id,from:other.id,time:2,...keyPoint(g.lastKnown)}}
    }
  }
  return result
}
function signal(game,g,dt){
  const w=g.watch
  if(!w.called&&g.total>1&&g.members.length*2<=g.total&&!badAid(g)&&g.lastKnown&&!g.farTime){
    const call=help(game,g)
    w.called=true
    if(!call){alert(game,g.id+' · Нет ответа');return}
    w.call=call
    alert(game,g.id+' вызывает помощь',call.from+' · 2 с')
  }
  const call=w.call
  if(!call)return
  const other=game.groupsById[call.from],helper=other&&crew(other,call.id)
  if(g.farTime||badAid(g)||!helper||badAid(other)||other.members.length<2||other.state!=='patrol'||
    !live(helper)||helper.disabled||!clearSegment(game,helper,call,helper.r)){
    delete w.call
    return
  }
  if((call.time-=dt)>0)return
  delete w.call
  helper.ticket.aid={to:g.id,generation:g.generation,...keyPoint(call),until:game.time+22*CHART_SCALE}
  alert(game,helper.id+' · Поддержка',g.id)
}
function assist(game,g,e,dt){
  const t=e.ticket,aid=t.aid,dest=game.groupsById[aid.to]
  if(!dest||game.safe||restricted(g)||restricted(dest)||dest.state!=='chase'||
    dest.generation!==aid.generation||game.time>=aid.until||distance(e,g)>aidRange(g)-1||
    g.state!=='patrol'||e.hp<=.35*e.max)aid.returning=true
  if(aid.returning){
    const q=patrolPose(g,e.index,game.time)
    game.steerHome(e,q,dt)
    if(distance(e,q)<.15)delete t.aid
    return
  }
  const p=surface(game.player,e)
  if(p.distance<26&&!game.blocked(e,p)&&distance(g,p)<aidRange(g))raiderAttack(game,g,e,dt)
  else seek(e,aid,dt)
}
function regroup(game,g,goal){
  const w=g.watch
  w.rallied=true
  w.rally={...keyPoint(goal),time:4}
  alert(game,g.id+' · Сбор','Внешняя дуга свободна')
}
function issue(game,g,dt){
  const w=g.watch,leader=g.members.find(e=>e.ticket.commander)
  if(!leader||leader.disabled||g.members.length<2){delete w.order;return}
  const type=leader.ticket.commander
  if(!w.ordered){
    const ally=g.members.filter(e=>e!==leader&&(!e.disabled&&
      (type==='brace'?e.shield<e.shieldMax&&distance(e,leader)<=12.5&&leader.shield>0:
        type==='relay'?e.role==='escort':!w.rallied))).sort((a,b)=>distance(leader,a)-distance(leader,b))[0]
    if(!ally)return
    const carrier=g.members.find(e=>e.role==='hauler')
    const arc=type==='relay'&&returnPoint(game,g,ally,true)
    if(type==='relay'&&(!carrier||!arc||!clearSegment(game,leader,carrier,leader.r)||
      g.members.some(o=>o!==ally&&distance(o,arc)<o.extent+ally.extent)))return
    w.ordered=true
    w.order={type,target:ally.id,time:type==='relay'?5:2,...keyPoint(arc||leader)}
    alert(game,command[type].name+' · '+command[type].order,command[type].hint)
  }
  const o=w.order
  if(!o)return
  const ally=crew(g,o.target)
  if(!ally||type==='brace'&&(distance(leader,ally)>12.5||game.blocked(leader,ally))){delete w.order;return}
  if((o.time-=dt)>0)return
  delete w.order
  if(type==='brace'){
    const transfer=Math.min(20,leader.shield,ally.shieldMax-ally.shield)
    leader.shield-=transfer
    ally.shield+=transfer
    alert(game,'Скоба · Передача щита',ally.id+' +'+Math.round(transfer))
  }else if(type==='pole'&&!w.rallied)regroup(game,g,o)
}
export function cancelOrders(g){
  if(!g.watch)return
  for(const key of ['call','order','rally','offer'])delete g.watch[key]
  for(const t of g.watch.tickets){
    delete t.retreat
    if(t.aid)t.aid.returning=true
  }
}
export function tickOrders(game,g,dt){
  const w=g.watch
  if(!w)return
  if(game.safe||restricted(g)){cancelOrders(g);return}
  if(w.offer){
    w.offer.time-=dt
    if(w.offer.time<=0)settle(game,w.offer.id,'decline')
    return
  }
  if(g.state!=='chase'){
    delete w.call;delete w.rally;delete w.order
    return
  }
  // Some restored battles start in pursuit without a previous observation.
  if(g.tactics&&!g.lastKnown&&!g.farTime&&g.members.some(e=>{
    const edge=surface(game.player,e)
    return !e.ticket?.aid&&edge.distance<=37.5&&!game.blocked(e,edge)
  }))g.lastKnown=keyPoint(game.player)
  for(const e of g.members){
    const t=e.ticket
    if(t.aid||t.retreat&&t.retreat.until>game.time)continue
    const reason=e.hp<=.35*e.max?'Корпус':e.engines.filter(j=>j.hp>0).length<=1?'Тяга':''
    if(!reason)continue
    const goal=returnPoint(game,g,e,true)
    t.retreat={...(goal??keyPoint(e)),reason,until:game.time+6}
  }
  signal(game,g,dt)
  issue(game,g,dt)
  if(g.members.length<2||w.order)return
  const spread=Math.max(...g.members.flatMap((a,i)=>g.members.slice(i+1).map(b=>gap(a,b))))
  if(w.rally){
    if((w.rally.time-=dt)<=0||spread<=10){
      delete w.rally
      if(g.farTime&&(!g.tactics||g.farTime>=3)){
        g.state=g.type==='field'?'search':'return'
        g.reaction=4
      }
    }
  }else if(!w.rallied&&spread>22.5&&g.members.length<g.total){
    const q=returnPoint(game,g,g.members[0])
    if(q)regroup(game,g,q)
  }
}
export function orderedFlight(game,g,e,dt){
  const t=e.ticket,w=g.watch
  if(!t||!w)return false
  if(t.aid){assist(game,g,e,dt);return true}
  if(w.offer?.id===e.id){integrate(e,dt,0,0,0,true,false);return true}
  if(g.state!=='chase')return false
  let goal=t.retreat??w.rally
  if(w.order?.type==='relay'){
    if(t.commander)goal=g.members.find(o=>o.role==='hauler')
    else if(e.id===w.order.target)goal=w.order
  }
  if(!goal)return false
  seek(e,goal,dt)
  return true
}
