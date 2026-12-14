// A watch may know where a shot struck without knowing where the pilot is.
// Only observe() writes visual memory. Orders consume that memory or the
// trace, never a live reference to the pilot.
import {distance,heading,surface,turn} from './flight.js'
import {GATE,CHART_SCALE} from './sector.js'
import {frames,patrolPose} from './patrol.js'
import {freshContact,tickOrders,clearSegment} from './patrol-orders.js'
import {batteries,reloadRaider} from './patrol-combat.js'

const period=.2
const position=p=>({x:p.x,z:p.z})
const offset=(p,a,d)=>({x:p.x+Math.sin(a)*d,z:p.z+Math.cos(a)*d})
const radius=g=>g.type==='field'?g.r+38:45
const working=e=>e.engines.reduce((n,o)=>n+Number(o.hp>0),0)
const quiet=(game,g)=>game.safe||g.truceUntil||g.decoyUntil||g.id==='R8'&&distance(game.player,GATE)<=GATE.r
const leaving=(game,g)=>quiet(game,g)||distance(game.player,g)>radius(g)+game.player.extent||
  g.members.some(e=>distance(e,g)>radius(g)+e.extent)
const tutorial=g=>g.id==='R6'||g.id==='Y5'
const home=(game,g,e)=>patrolPose(g,e.index,game.time)
const free=(g,e)=>!e.disabled&&working(e)&&!e.ticket?.aid&&!g.watch?.offer&&
  !g.watch?.rally&&(!e.ticket?.retreat||g.state!=='chase')&&
  !(g.watch?.order&&(e.ticket?.commander||e.id===g.watch.order.target))
const active=(g,e)=>g.tactics.slots.find(s=>s.id===e.id)
const assigned=(g,job)=>g.tactics.slots.find(s=>s.job===job)
const actor=(g,id)=>g.members.find(e=>e.id===id)

export function newTactics(g){
  return {group:g.id,generation:g.generation,source:'patrol',slots:[],next:0,fireAt:0,openAt:0}
}
function place(g,e){
  const old=active(g,e)
  if(old)return old
  const slot={id:e.id,index:e.index,job:'route',side:e.spin,until:0}
  g.tactics.slots.push(slot)
  return slot
}
function release(s){
  s.job='route'
  delete s.gate
  delete s.warned
  delete s.lock
  delete s.fired
  delete s.goal
}
function clearPass(g){
  const t=g.tactics
  for(const s of t.slots)if(s.job!=='route')release(s)
  delete t.lane
  t.next=0
}

function sees(game,e,range){
  const p=game.player
  if(distance(e,p)>range+p.extent)return false
  const edge=surface(p,e)
  return edge.distance<=range&&!game.blocked(e,edge)
}
function observe(game,g,range){
  if(!g.members.some(e=>!e.ticket?.aid&&sees(game,e,range)))return false
  const p=game.player
  g.lastKnown=position(p)
  g.tactics.visual={vx:p.vx,vz:p.vz,extent:p.extent,time:game.time}
  g.farTime=0
  return true
}
function contact(game,g,source){
  const t=g.tactics
  if(!t.alarm){
    freshContact(game,g)
    g.reaction=.95
    g.farTime=0
  }
  g.state='contact'
  g.detected=true
  t.alarm=true
  t.source=source
  t.next=0
  game.emit('contact',g)
}
export function confirmContact(game,g){
  if(!leaving(game,g)&&observe(game,g,37.5))contact(game,g,'sight')
}
function returnToRoute(game,g){
  const t=g.tactics
  clearPass(g)
  g.state='return'
  if(t.trace&&game.time-t.lastHit<3&&t.evadeUntil===undefined){
    t.evadeUntil=game.time+3
    for(const e of g.members)place(g,e).inner=innerPoint(game,g,e)
  }
}
export function shotAlarm(game,g,e,shot,direct){
  if(!g.members.length||quiet(game,g)||g.watch?.offer)return
  const t=g.tactics,time=game.time
  t.lastHit=time
  if(!t.trace||time-t.trace.time>=.5-1e-8){
    const v=Math.hypot(shot.vx,shot.vz)
    const dir=direct&&shot.kind!=='missile'&&shot.kind!=='swarm'&&v>0&&Number.isFinite(v)
    t.trace={id:e.id,x:shot.x??e.x,z:shot.z??e.z,time}
    if(dir)t.trace.angle=Math.atan2(-shot.vx,-shot.vz)
    t.next=0
  }
  g.detected=true
  if(leaving(game,g)||g.state==='return'){
    if(!t.alarm){t.source='trace';t.alarm=true;g.reaction=.95}
    returnToRoute(game,g)
    return
  }
  // A trace alone cannot restart a lost pursuit. During the field search
  // only updateWatch's ordinary visual check may authorise reacquisition.
  if(g.state==='search'&&t.alarm)return
  if(g.state==='patrol'||g.state==='search'){
    if(!t.visual)g.lastKnown=null
    observe(game,g,37.5)
    contact(game,g,'trace')
  }
}

export function updateWatch(game,g,dt){
  const p=game.player,t=g.tactics,field=g.type==='field'
  const outside=leaving(game,g)
  const silent=g.id==='R6'&&surface(p,g).distance>17||g.id==='Y5'&&p.z<=g.z+2
  const range=field?15:g.type==='ruin'?10:26
  if(g.state==='patrol'&&!outside&&!silent){
    if(observe(game,g,range))contact(game,g,'sight')
    else if(field&&game.mining?.contact?.rock.field===g.id&&
      g.members.some(e=>distance(e,game.mining.contact.rock)<24)){
      t.source='drill'
      g.state='search';g.reaction=5;g.lastKnown=position(game.mining.contact.rock);g.detected=true
      game.emit('search',g)
    }
  }else if(g.state==='return'&&!outside&&!silent&&observe(game,g,range)){
    contact(game,g,'sight')
  }
  if(g.state==='contact'||g.state==='chase'){
    const visible=!outside&&observe(game,g,37.5)
    if(!visible)g.farTime+=dt
    if(outside)returnToRoute(game,g)
    else if(g.farTime>=3-1e-8){
      if(field&&t.visual&&g.lastKnown){
        clearPass(g)
        g.state='search';g.reaction=4
        game.emit('search',g)
      }else returnToRoute(game,g)
    }else if(g.state==='contact'){
      g.reaction=Math.max(0,g.reaction-dt)
      if(!g.reaction&&visible)g.state='chase'
    }
  }else if(g.state==='search'){
    if(outside||(g.reaction=Math.max(0,g.reaction-dt))===0)returnToRoute(game,g)
    else if(!silent&&observe(game,g,17)){
      if(t.alarm)g.reaction=0
      contact(game,g,'sight')
    }
  }
  tickOrders(game,g,dt)
  if(quiet(game,g)||g.watch?.offer)clearPass(g)
}

// On the border the entire formation peels away once. Occupy separate arcs,
// favouring cover and the side furthest from the incoming shot.
function exposure(trace,q){
  if(trace.angle===undefined)return distance(q,trace)
  return Math.abs((q.x-trace.x)*Math.cos(trace.angle)-(q.z-trace.z)*Math.sin(trace.angle))
}
function innerPoint(game,g,e){
  const trace=g.tactics.trace
  let best=-Infinity,goal
  for(const k of [0,1,-1,2,-2]){
    const q=patrolPose(g,e.index,game.time+1.2+k*.6)
    q.x+=(g.x-q.x)*.19
    q.z+=(g.z-q.z)*.19
    const score=exposure(trace,q)*1.5-distance(e,q)+(game.blocked(trace,q)?10:0)
    if(score>best&&clearSegment(game,e,q,e.r)){goal=position(q);best=score}
  }
  return goal??position(home(game,g,e))
}
function examine(game,g,e){
  const trace=g.tactics.trace
  if(trace.angle===undefined)return position(home(game,g,e))
  const ahead=offset(trace,trace.angle,18)
  // Test both shoulders of the nearest occluder before approaching the line.
  for(const o of game.obstacles(trace,ahead,3).sort((a,b)=>distance(a,trace)-distance(b,trace))){
    if(!game.blocked(trace,ahead))break
    for(const side of [e.spin,-e.spin]){
      const q=offset(o,trace.angle+side*Math.PI/2,o.r+e.extent+1)
      if(clearSegment(game,e,q,e.r)&&!game.blocked(q,offset(q,trace.angle,12)))return q
    }
  }
  return offset(offset(trace,trace.angle,10),trace.angle+e.spin*Math.PI/2,e.extent+2)
}
function response(game,g,e,slot){
  const t=g.tactics,trace=t.trace
  if(!trace||game.time-t.lastHit>=5||trace.angle===undefined)return
  if(slot.traceTime===trace.time)return slot.dodge
  // Use the more open side, even when a repeat strikes the same hull.
  const a=trace.angle+Math.PI/2
  const sign=Math.sign(Math.sin(e.angle-a+Math.PI/2))||slot.side
  slot.traceTime=trace.time
  for(const side of [sign,-sign]){
    const goal=offset(e,a,side*8)
    if(clearSegment(game,e,goal,e.r)){slot.dodge=goal;return goal}
  }
  delete slot.dodge
}
function travelTime(e,point){
  const spec=frames[e.classId],live=working(e)/e.engines.length
  const speed=spec.speed*live
  const angle=Math.abs(turn(e.angle,heading(e,point)))
  const accel=(e.kind==='heavy'?3.59:8.29)*live
  const v=Math.max(0,Math.hypot(e.vx,e.vz)*Math.cos(angle))
  const ramp=Math.max(0,(speed-v)/accel)
  const d=distance(e,point)
  const along=d<ramp*(speed+v)/2?(Math.sqrt(v*v+2*accel*d)-v)/accel:
    ramp+(d-ramp*(speed+v)/2)/speed
  return along+angle/spec.turn
}
function meeting(g,e){
  const v=g.tactics.visual,p=g.lastKnown
  const horizon=Math.min(1,travelTime(e,p))
  return {x:p.x+v.vx*horizon,z:p.z+v.vz*horizon}
}
function nominate(game,g,crew,job,point){
  const t=g.tactics
  const scored=[]
  for(const e of crew){
    const s=active(g,e)
    if(s.job!=='route'||s.until>game.time||!free(g,e)||e.role==='hauler'||
      e.role==='courier'&&crew.length===1||e.id===t.trace?.id&&game.time-t.lastHit<5)continue
    const attack=job!=='cover'
    if(attack&&e.classId!=='scout'||!sees(game,e,37.5))continue
    if(g.id==='R7'&&attack){
      const hauler=g.members.find(o=>o.role==='hauler')
      if(hauler&&distance(point,hauler)>20)continue
    }
    const fit=attack?['recon','interceptor'].includes(e.role):e.turrets.some(o=>o.hp>0)
    const delta=turn(e.angle,heading(e,point))
    const spin=Math.max(0,-e.omega*Math.sign(delta))
    scored.push({e,score:travelTime(e,point)+(fit?0:8)+(s.wait?1.5:0)+spin*.43+Math.abs(delta)*.94})
  }
  scored.sort((a,b)=>a.score-b.score||a.e.index-b.e.index)
  const e=scored[0]?.e
  if(!e)return
  const s=active(g,e)
  s.job=job
  s.warned=game.time
  s.until=game.time+scored[0].score+3.2
  return s
}
function assign(game,g,crew){
  const t=g.tactics,now=game.time
  if(g.state!=='contact'&&g.state!=='chase'){clearPass(g);return}
  for(const s of t.slots){
    if(s.job==='route')continue
    const e=actor(g,s.id)
    if(!e||!free(g,e)||s.job!=='exit'&&(!t.visual||g.farTime||!sees(game,e,37.5))||
      s.job!=='exit'&&s.id===t.trace?.id&&now-t.lastHit<5||
      s.job==='exit'&&now>=s.until){
      if(t.lane?.id===s.id)delete t.lane
      release(s)
      t.next=0
    }
  }
  if(g.farTime||!t.visual||now<t.next-1e-8)return
  t.next=now+period
  const lane=t.lane
  if(lane){
    const e=actor(g,lane.id),s=active(g,e)
    const d=distance(e,lane)
    if(s.job==='exit'){
      // Entry stays closed until the stern, not merely the centre, leaves.
      if(d>lane.r+e.extent){delete t.lane;t.openAt=now+.25}
      else{lane.out=now+.25;s.until=now+1.8}
    }else if(g.state==='chase'&&(s.fired||now>=s.warned+2.3)&&
      (d<=lane.r||s.lock&&now>=s.lock.until)){
      s.job='exit'
      s.goal=offset(lane,lane.bearing,10)
      s.until=now+1.8
      lane.out=now+e.extent/frames[e.classId].speed
    }else if(now>s.until||s.wait>=1.2){
      release(s);s.until=now+1.5
      delete t.lane
    }
  }
  if(!t.lane&&now>=t.openAt){
    const s=assigned(g,'wing')??nominate(game,g,crew,'lead',g.lastKnown)
    if(s){
      const e=actor(g,s.id),p=meeting(g,e)
      s.job='lead';s.warned=now;delete s.fired
      const approach=heading(e,p),axis=heading(g,p)
      s.side=Math.sign(Math.sin(approach-axis))||e.spin
      // Offset by the projected pilot radius on the attack side. The other
      // half-plane remains available to a pilot breaking away from the pass.
      const bearing=axis+s.side*Math.PI/2
      const q=offset(p,bearing,-(t.visual.extent+e.extent+1.3))
      const eta=travelTime(e,q)
      s.until=now+eta+3.2
      t.lane={...q,id:s.id,bearing:heading(e,q),side:bearing,r:e.extent+1.1,
        in:now+eta,out:now+eta+e.extent/frames[e.classId].speed}
    }
  }
  const s=assigned(g,'lead')
  if(s){
    const e=actor(g,s.id),lane=t.lane
    if(!s.lock){
      const p=meeting(g,e)
      const goal=offset(p,lane.side,-(t.visual.extent+e.extent+1.3))
      Object.assign(lane,goal)
      const left=distance(e,goal)/frames[e.classId].speed
      lane.in=now+left
      lane.out=lane.in+(lane.r+e.extent)/frames[e.classId].speed
      if(left<1.1)s.lock={...goal,until:now+.7}
    }
    s.goal=position(s.lock??lane)
  }
  if(!tutorial(g)){
    if(s&&!assigned(g,'wing'))nominate(game,g,crew,'wing',s.goal)
    if(!assigned(g,'cover'))nominate(game,g,crew,'cover',g.lastKnown)
  }
}

// Distribute a common order over concentric arcs. Using the original
// angular intervals preserves space for asymmetrical wings and absent ships.
function spread(g,e,goal){
  const phase=i=>g.route.slots?.[i]??2*Math.PI*i/g.total
  const hurt=g.tactics.slots.find(s=>s.id===g.tactics.trace?.id&&s.dodge)
  // Rotate the rally as a unit so its first recipient doesn't turn back
  // into the shot. This keeps the complete set of angular intervals.
  const axis=hurt?heading(goal,hurt.dodge)-phase(hurt.index):g.route.angle
  return offset(goal,axis+phase(e.index),g.route.b+(e.index%2)*3)
}
function instruction(game,g,e,s){
  const w=g.watch,t=g.tactics,now=game.time,r=home(game,g,e),ticket=e.ticket
  const speed=frames[e.classId].speed
  const order=(mode,point,priority=0,pace=speed)=>({e,g,s,mode,point,priority,speed:pace,side:s.side,until:s.until})
  const route=()=>order('home',r,e.role==='hauler'?6:1)
  if(e.disabled||!working(e)&&!ticket?.tow)return order('drift',e,9,0)
  if(e.neutral)return order(ticket.tow?'tow':'seek',ticket.exit??e,7,3.4)
  if(ticket?.aid){
    const a=ticket.aid,to=game.groupsById[a.to]
    if(!to||to.state!=='chase'||to.generation!==a.generation||now>=a.until||quiet(game,g)||quiet(game,to)||
      distance(e,g)>radius(g)*CHART_SCALE-1||g.state!=='patrol'||e.hp<=e.max*.35)a.returning=true
    return a.returning?route():order('seek',a,4)
  }
  if(w?.offer?.id===e.id)return order('brake',e,7,0)
  if(g.state==='return'){
    if(!quiet(game,g)&&t.lastHit!==undefined&&now-t.lastHit<3){
      if(s.inner&&now<t.evadeUntil&&distance(e,s.inner)>1)return order('seek',s.inner,3,speed*.75)
      if(exposure(t.trace,r)<e.extent+2)return order('seek',innerPoint(game,g,e),3,speed*.75)
    }
    return route()
  }
  if(g.state==='patrol')return route()
  if(g.state==='search')return order('seek',spread(g,e,g.lastKnown),2,speed*.8)
  if(g.state==='chase'){
    if(ticket?.retreat)return order('seek',ticket.retreat,7)
    if(w?.rally)return order('seek',spread(g,e,w.rally),2)
    if(w?.order?.type==='relay'){
      if(ticket?.commander){
        const hauler=g.members.find(o=>o.role==='hauler')
        if(hauler)return order('seek',offset(hauler,hauler.angle+Math.PI/2,e.extent+hauler.extent+2),4)
      }
      if(e.id===w.order.target)return order('seek',w.order,4)
    }
  }
  if(e.role==='hauler')return route()
  if(e.id===t.trace?.id){
    const goal=response(game,g,e,s)
    if(goal)return order('seek',goal,4)
  }
  if(!t.visual&&t.trace){
    if(e.id===t.scout)return order('seek',s.probe,4)
    return order('seek',innerPoint(game,g,e),1,speed*.6)
  }
  if(g.members.length===1&&e.role==='courier'&&g.lastKnown)
    return order('seek',distance(e,g)>28?g:offset(e,heading(g.lastKnown,e),12),4)
  if(s.job==='lead'||s.job==='exit'){
    const entered=t.lane?.id===s.id&&distance(e,t.lane)<t.lane.r+e.extent
    const pass=order('pass',s.goal,entered?10:5)
    if(s.job==='lead'&&!g.farTime){
      const v=t.visual,p=g.lastKnown,lead=Math.min(1,distance(e,p)/30)
      pass.aim={x:p.x+(v.vx-e.vx)*lead,z:p.z+(v.vz-e.vz)*lead}
    }
    return pass
  }
  if(s.job==='wing'&&t.lane){
    const lane=t.lane
    const q=offset(lane,lane.side,-(e.extent+lane.r+5))
    return order('seek',q,3,speed*.65)
  }
  return route()
}
export function intentions(game,g,dt,plans){
  const crew=g.members.slice().sort((a,b)=>a.index-b.index),t=g.tactics
  for(const e of crew)place(g,e)
  if(g.state==='contact'&&!t.visual&&t.trace&&game.time>=t.next-1e-8){
    const scout=crew.filter(e=>e.classId==='scout'&&free(g,e)&&e.id!==t.trace.id)
      .sort((a,b)=>distance(a,t.trace)-distance(b,t.trace)||a.index-b.index)[0]
    t.scout=scout?.id
    if(scout)active(g,scout).probe=examine(game,g,scout)
    t.next=game.time+period
  }
  assign(game,g,crew)
  for(const e of g.outbound?[...crew,g.outbound]:crew){
    const s=place(g,e)
    const plan=instruction(game,g,e,s)
    plan.visible=!quiet(game,g)&&sees(game,e,g.state==='patrol'?26:37.5)
    plans.push(plan)
  }
}
export function afterFlight(game,plan,dt){
  const {e,g,s}=plan,t=g.tactics
  if(e.ticket?.aid?.returning&&plan.arrived)delete e.ticket.aid
  e.flash=Math.max(0,e.flash-dt)
  for(const turret of e.turrets)turret.angle=e.angle+turret.yaw
  if(e.disabled){delete e.warning;delete e.aimReadyAt;e.disabled=Math.max(0,e.disabled-dt);return}
  reloadRaider(e,dt)
  const sight=['lead','cover'].includes(s.job)&&free(g,e)&&!quiet(game,g)&&!g.farTime&&
    sees(game,e,37.5)
  if(s.job==='lead'&&sight){
    e.warning={side:s.side,start:s.warned}
  }else delete e.warning
  // Only these two jobs may advertise a pending attack on the HUD.
  if(sight&&g.state==='chase')e.aimReadyAt=Math.max(s.warned+.7,s.fired?0:t.fireAt)
  else delete e.aimReadyAt
  const allowed=sight&&g.state==='chase'&&!e.gun&&game.time>=s.warned+.7&&
    (s.fired||game.time>=t.fireAt)
  if(!allowed&&!e.ports.some(o=>o.duration))return
  if(batteries(game,e,dt,allowed?surface(game.player,e):null)&&!s.fired){
    t.fireAt=game.time+.45
    s.fired=true
  }
}
export function watchReady(game,g){
  if(g.state!=='return'||game.time-g.tactics.lastHit<3)return
  if(g.members.every(e=>!e.disabled&&!e.ticket?.aid&&!g.watch?.offer&&active(g,e)?.arrived)){
    g.state='patrol'
    g.lastKnown=null
    g.tactics=newTactics(g)
  }
}

// Observations, lane ownership and deadlines survive a save. Trajectories
// are deliberately excluded and are built again from the restored poses.
export function validTactics(g){
  const t=g.tactics
  if(t===undefined)return true
  const finite=Number.isFinite
  const time=n=>finite(n)&&n>=0
  const point=p=>finite(p?.x)&&finite(p?.z)
  const side=n=>n===1||n===-1
  const belongs=id=>g.roster.some((_,i)=>id===g.id+'-'+g.generation+'-'+(i+1))
  if(!g.roster||t?.group!==g.id||t.generation!==g.generation||
    !['patrol','trace','drill','sight'].includes(t.source)||![t.next,t.fireAt,t.openAt].every(time)||
    !Array.isArray(t.slots)||t.slots.length>g.roster.length||
    new Set(t.slots.map(s=>s?.id)).size!==t.slots.length||
    t.alarm!==undefined&&typeof t.alarm!=='boolean'||t.scout!==undefined&&!belongs(t.scout)||
    t.visual!==undefined&&(!point(g.lastKnown)||!finite(t.visual?.vx)||!finite(t.visual.vz)||!time(t.visual.extent)||!time(t.visual.time))||
    t.trace===undefined&&(t.lastHit!==undefined||t.evadeUntil!==undefined||t.scout!==undefined)||
    t.trace!==undefined&&(!point(t.trace)||!belongs(t.trace.id)||!time(t.trace.time)||
      t.trace.angle!==undefined&&!finite(t.trace.angle)||!time(t.lastHit)||t.lastHit<t.trace.time)||
    t.evadeUntil!==undefined&&!time(t.evadeUntil)||t.deployedAt!==undefined&&!time(t.deployedAt))return false
  for(const job of ['lead','wing','cover'])if(t.slots.filter(s=>s?.job===job).length>1)return false
  const lane=t.lane
  if(lane!==undefined&&(!point(lane)||!finite(lane.bearing)||!finite(lane.side)||!time(lane.r)||
    !time(lane.in)||!time(lane.out)||!t.slots.some(s=>s?.id===lane.id&&['lead','exit'].includes(s.job))))return false
  return t.slots.every(s=>s&&Number.isSafeInteger(s.index)&&s.index>=0&&s.index<g.roster.length&&
    s.id===g.id+'-'+g.generation+'-'+(s.index+1)&&
    (g.members.some(e=>e?.id===s.id)||g.outbound?.id===s.id)&&
    ['route','lead','wing','cover','exit'].includes(s.job)&&side(s.side)&&time(s.until)&&
    (s.avoid===undefined||side(s.avoid))&&(s.job!=='lead'||s.id===lane?.id)&&
    (s.id!==t.scout||point(s.probe))&&
    (s.gate===undefined||point(s.gate)&&finite(s.gate.angle)&&side(s.gate.side)&&s.gate.job===s.job&&
      time(s.gate.after)&&time(s.gate.until)&&Number.isSafeInteger(s.gate.slot)&&s.gate.slot>=0&&
      ['home','seek','pass'].includes(s.gate.mode))&&
    (s.job==='route'||time(s.warned))&&(!['lead','exit'].includes(s.job)||point(s.goal))&&
    (s.lock===undefined||point(s.lock)&&time(s.lock.until))&&
    ['dodge','goal','probe','inner'].every(k=>s[k]===undefined||point(s[k]))&&
    ['hold','wait','clear','traceTime','warned'].every(k=>s[k]===undefined||time(s[k]))&&
    ['arrived','fired'].every(k=>s[k]===undefined||typeof s[k]==='boolean'))
}
