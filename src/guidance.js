import {clamp,distance,turn,heading,integrate,zones,ROCKS} from './flight.js'
import {START,BOUNDS} from './sector.js'
import {coupler,couplerDistance} from './fleet.js'
import {waypoint,risks,eta} from './course.js'
import {signalPoint} from './quest-signals.js'

export const onSegment=(a,b,q)=>clamp(((q.x-a.x)*(b.x-a.x)+(q.z-a.z)*(b.z-a.z))/(distance(a,b)**2||1),0,1)
const between=(a,b,t)=>({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t})
export function clearance(a,b,o){return distance(between(a,b,onSegment(a,b,o)),o)-o.r}
const at=(p,angle,d)=>({x:p.x+Math.sin(angle)*d,z:p.z+Math.cos(angle)*d})
const live=items=>items.filter(r=>r.hp>0).length/Math.max(1,items.length)
export function forecast(game,control,seconds=3){
  const p=game.player
  const range=seconds*Math.max(Math.hypot(p.vx,p.vz),12.2*p.loadout.engine.speed)+p.extent+3
  const obstacles=(game.sector?game.obstacles(p,p,range):ROCKS).filter(r=>distance(p,r)<range+r.r)
  if(!obstacles.length)return []
  // integrate mutates previous position and the six valve intensities.
  const clone={...p,previous:{},rcs:p.rcs.map(r=>({...r}))}
  const hits=new Map()
  let before=zones(clone)
  for(let t=0;t<seconds;){
    const dt=Math.min(1/30,.24/Math.max(1,Math.abs(clone.omega)*Math.sqrt(p.extent)),seconds-t)
    const boosting=control.boost&&!control.brake&&clone.boost>0&&live(p.engines)>0
    if(boosting)clone.boost-=dt
    game.driftAt?.(clone,game.time+t,dt)
    integrate(clone,dt,boosting?1:control.throttle||0,control.steer||0,control.strafe||0,control.brake,boosting)
    const after=zones(clone)
    for(const rock of obstacles){
      if(hits.has(rock)||distance(clone,rock)>p.extent+rock.r+1)continue
      for(let j=0;j<before.length;j++){
        const a=before[j],b=after[j]
        const u=onSegment(a,b,rock),spot=between(a,b,u)
        const gap=distance(spot,rock)
        if(gap>a.r+rock.r)continue
        const offset=(spot.x-clone.x)*Math.sin(clone.angle)+(spot.z-clone.z)*Math.cos(clone.angle)
        const time=t+dt*Math.max(0,u-Math.sqrt(Math.max(0,(a.r+rock.r)**2-gap**2))/(distance(a,b)||1))
        const label=rock.id?.startsWith('G1-')?'Обод':offset<-.45?'Корма':offset>.45?'Нос':'Борт'
        if(!hits.has(rock)||hits.get(rock).time>time)hits.set(rock,{rock,label,time,spot})
      }
    }
    before=after;t+=dt
  }
  return [...hits.values()].sort((a,b)=>a.time-b.time)
}
export function planRoute(game,o,via){
  const p=game.player
  const q=o.type==='gate'?{x:o.x-18,z:o.z}:o.type==='patrol'&&!o.approach?signalPoint(o.id):waypoint(o)
  const nodes=[p,...(via?[via]:[]),q]
  const report={via,distance:0,seconds:0,risk:new Set(),anomalies:[],q}
  for(let j=1;j<nodes.length;j++){
    const a=nodes[j-1],b=nodes[j]
    report.distance+=distance(a,b)
    report.seconds+=eta({...p,x:a.x,z:a.z,vx:0,vz:0},b)??0
    for(const danger of risks(a,b,game.points))report.risk.add(danger.id)
    for(const danger of game.anomalies??[])if(clearance(a,b,danger)<p.extent)report.anomalies.push(danger)
    for(const pin of game.pins??[])if(pin.kind==='danger'&&clearance(a,b,pin)<0)report.risk.add('По вашей заметке · '+pin.name)
  }
  return report
}
export function plans(game,o){
  const direct=planRoute(game,o),hazard=direct.anomalies[0]
  const options=[direct],p=game.player
  if(o.id==='Y5'||game.safe?.id==='B2'&&direct.risk.size)options.push(planRoute(game,o,START))
  if(hazard){
    for(const sign of [1,-1]){
      const via=at(hazard,heading(p,direct.q)+sign*Math.PI/2,hazard.r*1.55+p.extent+5)
      if(Math.abs(via.x)<BOUNDS.x&&Math.abs(via.z)<BOUNDS.z)options.push(planRoute(game,o,via))
    }
  }
  return options
}
export function disengage(g,reason){
  if(!g?.autopilot)return
  g.autopilot=null
  g.campaign.route=null
  if(reason)g.notify?.('Ручное управление',reason)
}
function steeringFault(p){
  const jets=p.rcs.filter(j=>j.hp>0)
  if(!jets.some(j=>j.dz))return 'Повреждены тормозные сопла'
  if(![-1,1].every(s=>jets.some(j=>!j.dz&&s*Math.sign(-j.z)*j.dx>0)))return 'Невозможен безопасный разворот'
}
export function engage(g,o,plan,allow=false){
  if(!o||g.campaign.docked||g.end||g.mining?.lock||g.questHold||g.groups.some(v=>v.state==='chase'))return 'Завершите манёвр, передачу или погоню'
  plan??=planRoute(g,o)
  if(plan.anomalies.length&&!allow)return 'Подтвердите вход в аномалию на карте'
  if(!g.player.loadout.engine.speed||!live(g.player.engines))return 'Нет рабочей тяги'
  const fault=steeringFault(g.player)
  if(fault)return fault
  g.autopilot={active:true,id:o.id,via:plan.via,goal:plan.q,next:0,sign:1}
  g.campaign.route=plan.via?{x:plan.via.x,z:plan.via.z}:null
  g.target=o
  return ''
}
function avoid(g,p,goal,state){
  const reach=Math.min(distance(p,goal),Math.max(16,p.extent*1.5+5))
  const angle=heading(p,goal),end=at(p,angle,reach)
  const rocks=g.obstacles(p,end,p.extent+8)
  const width=p.extent*.5+.55
  const obstacle=rocks.filter(r=>clearance(p,end,r)<width&&onSegment(p,end,r)>.02)
    .sort((a,b)=>distance(a,p)-distance(b,p))[0]
  if(!obstacle)return
  let best
  for(const sign of [state.sign,-state.sign]){
    const via=at(obstacle,angle+sign*Math.PI/2,width+obstacle.r+3)
    const d=distance(via,goal)
    if(rocks.some(r=>clearance(p,via,r)<width-.2&&onSegment(p,via,r)>.01))continue
    if(!best||d<best.d-.5)best={...via,sign,d}
  }
  if(best)state.sign=best.sign
  return best||{blocked:obstacle}
}
export function assist(g,input){
  const state=g.autopilot
  if(!state)return input
  if(input.throttle||input.steer||input.strafe||input.boost||input.brake){disengage(g,'Перехват пилотом');return input}
  const p=g.player,o=g.target
  if(!o||o.id!==state.id||g.groups.some(v=>v.state==='chase'||v.state==='contact')||!live(p.engines)){
    disengage(g,'Потеря курса, угроза или отказ двигателя');return input
  }
  const fault=steeringFault(p)
  if(fault){disengage(g,fault);return input}
  const speed=Math.hypot(p.vx,p.vz)
  const station=o.type==='station'
  if(state.via&&distance(state.via,p)<2){state.via=null;g.campaign.route=null}
  if(state.avoid&&distance(state.avoid,p)<2)state.avoid=null
  const goal=state.via||state.goal
  if(station&&!state.via&&distance(coupler(p),goal)<8&&speed<.5||!station&&!state.via&&distance(p,goal)<1.8&&speed<.45){
    disengage(g,station?'Причал рядом · запросите стыковку':'Точка достигнута');return input
  }
  if(g.time>=state.next){
    state.next=g.time+.18
    state.avoid??=avoid(g,p,goal,state)
  }
  if(state.avoid?.blocked){
    if(speed<.25)disengage(g,'Путь перекрыт · '+state.avoid.blocked.id)
    return {...input,brake:true}
  }
  const q=state.avoid||goal
  const terminal=station&&!state.via&&!state.avoid
  const d=distance(p,q)-(terminal?couplerDistance(p)+5:0)
  const angle=heading(p,q)
  const yaw=turn(p.angle,angle)
  const direction=clamp((yaw-p.omega*.26)*2.6/Math.max(.12,p.yawRate),-1,1)
  const lateral=p.vx*Math.cos(angle)-p.vz*Math.sin(angle)
  const brakeForce=8.3*(p.loadout.engine.brake??1)*p.acceleration*live(p.rcs.filter(r=>r.dz))
  const stopping=speed*speed/(2*Math.max(.1,brakeForce))+speed*.25
  const brake=Math.abs(yaw)>.24||Math.abs(lateral)>1.45||d<=stopping
  const control={...input,steer:Math.abs(yaw)<.004?0:direction,brake,
    throttle:brake?0:clamp(d/7,.09,1),strafe:0,primary:false,capture:false,fire:false,alt:false}
  return control
}
