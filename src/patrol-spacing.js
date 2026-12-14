// Select commands against a common pre-move snapshot. Neither the pilot
// nor a ship denied passage is ever translated by the traffic controller.
import {integrate,heading,distance,turn,clamp,jetsAt,zones} from './flight.js'
import {patrolPose,frames} from './patrol.js'
import {tow} from './patrol-orders.js'
import {BOUNDS} from './sector.js'

const step=.1,margin=.6,release=.9
const joined=(e,q)=>distance(e,q)<.095&&Math.abs(turn(e.angle,q.angle))<Math.PI/60&&
  Math.hypot(e.vx-q.vx,e.vz-q.vz)<.15
const speed=e=>Math.hypot(e.vx,e.vz)
const idOrder=(a,b)=>a.e.group<b.e.group?-1:a.e.group>b.e.group?1:a.e.index-b.e.index

// Rendezvous with a moving slot. The same law runs on a scratch body in the
// sweep and on the real ship. Close to the slot, turn to its tangent.
export function steerHome(e,goal,dt){
  const working=e.engineFraction??e.engines.filter(o=>o.hp>0).length/3
  if(!working){integrate(e,dt,0,0,0,false,false);return false}
  const x=goal.x-e.x,z=goal.z-e.z
  const d=Math.hypot(x,z),rate=Math.min(3,5.3/Math.max(.01,d))
  const vx=goal.vx+x*rate,vz=goal.vz+z*rate
  const gain=1-Math.exp(-(d<1?15:5)*dt*working)
  e.vx+=(vx-e.vx)*gain
  e.vz+=(vz-e.vz)*gain
  const limit=(frames[e.classId]?.turn??1.6)*dt
  const face=d<1&&goal.angle!==undefined?goal.angle:Math.atan2(e.vx,e.vz)
  const rotation=clamp(turn(e.angle,face),-limit,limit)
  e.angle+=rotation
  if(!e.forecast)jetsAt(e,dt,rotation/limit)
  e.x+=e.vx*dt;e.z+=e.vz*dt
  e.omega*=1-gain;e.bank*=1-gain
  e.thrust=.38
  return goal.angle===undefined?d<.095:joined(e,goal)
}
function fly(e,p,dt,time,choice){
  if(!choice&&p.gate){passGate(e,p,dt);return}
  if(!choice&&p.mode==='home'){
    const q=patrolPose(p.g,e.index,time)
    if(p.onRoute){
      const delta=turn(e.angle,q.angle)
      Object.assign(e,q)
      e.omega=delta/dt
      jetsAt(e,dt,clamp(e.omega,-1,1))
      e.bank+=(e.omega*.15-e.bank)*(1-Math.exp(-dt*3.6))
      return
    }
    steerHome(e,q,dt)
    return
  }
  if(p.mode==='tow'&&!choice){tow(e,p.point,dt);return}
  if(p.mode==='drift'){integrate(e,dt,0,0,0,false,false);return}
  if(choice==='coast'||choice==='brake'||p.mode==='brake'){
    const steer=p.aim?clamp(turn(e.angle,heading(e,p.aim))*3.2-e.omega*.23,-1,1):0
    integrate(e,dt,0,steer,0,choice!=='coast',false)
    return
  }
  const dodge=typeof choice==='number'
  const d=distance(e,p.point),angle=dodge?p.e.angle+choice*1.15:heading(e,p.point)
  const delta=turn(e.angle,angle),cap=e.kind==='heavy'?4.25:6.3
  const tracking=!dodge&&p.aim
  const steer=tracking?clamp(turn(e.angle,heading(e,p.aim))*3.2-e.omega*.23,-1,1):
    clamp(delta*1.7-e.omega*.39,-1,1)
  const approach=p.mode==='pass'||dodge?1:clamp((d-1)*.34,0,1)
  const power=approach*(p.speed/cap)*Math.max(tracking?-.27:0,Math.cos(delta))*(dodge?.58:1)
  const lateral=dodge?-choice:-Math.sin(delta)*(tracking?1:.49)*approach
  integrate(e,dt,power,steer,lateral,!dodge&&p.mode!=='pass'&&d<1.15,false)
}

// A pair of rocks can trap two ships even when the centre of the gap is
// clear. Only invoke this local detour after a sustained failure to advance.
function findGate(p){
  const {e,point}=p
  const walls=p.near.filter(o=>o.path?.e.kind==='rock').map(o=>o.path.e)
  const course=heading(e,point)
  let closest=Infinity,result
  for(const [i,a] of walls.entries())for(let j=i+1;j<walls.length;j++){
    const b=walls[j],d=distance(a,b),half=(d-a.r-b.r)*.5
    if(half<e.r+margin||half>e.extent*2+margin)continue
    const u=(b.x-a.x)/d,v=(b.z-a.z)/d
    const x=a.x+u*(a.r+half),z=a.z+v*(a.r+half)
    const dot=Math.cos(course)*u-Math.sin(course)*v
    if(Math.abs(dot)<.71)continue
    const angle=Math.atan2(-v*Math.sign(dot),u*Math.sign(dot))
    const dx=x-e.x,dz=z-e.z,along=dx*Math.sin(angle)+dz*Math.cos(angle)
    const across=dz*Math.sin(angle)-dx*Math.cos(angle)
    if(along<0||along>12||along>=closest||Math.abs(across)>half+e.extent+1||
      (point.x-x)*Math.sin(angle)+(point.z-z)*Math.cos(angle)<0)continue
    result={x,z,angle,side:Math.sign(across)||p.side,until:p.time+10,mode:p.mode,job:p.s.job,after:0,slot:0}
    closest=along
  }
  return result
}
function queueGates(plans,time){
  const claimed=[]
  for(const p of plans){
    const {e,s}=p
    let gate=s.gate
    if(gate){
      const forward=(e.x-gate.x)*Math.sin(gate.angle)+(e.z-gate.z)*Math.cos(gate.angle)
      const goal=(p.point.x-gate.x)*Math.sin(gate.angle)+(p.point.z-gate.z)*Math.cos(gate.angle)
      if(time>=gate.until||gate.mode!==p.mode||gate.job!==s.job||goal<0||p.onRoute||forward>e.extent+margin){
        delete s.gate
        continue
      }
    }else{
      if(!(s.wait>=1.2)||speed(e)>2||p.onRoute||!['home','seek','pass'].includes(p.mode))continue
      gate=findGate(p)
      if(!gate)continue
      s.gate=gate
    }
    // Maintain precedence until the full stern has cleared. A waiting
    // ship loses its delay only a quarter second after the last sample.
    const previous=claimed.filter(q=>distance(q,gate)<.1)
    if(previous.length){
      gate.slot=1+previous.filter(q=>q.slot&&q.side===gate.side).length
      gate.after=time+.25
    }else if(time>=gate.after)gate.slot=0
    claimed.push(gate)
    p.gate=gate
  }
}
function passGate(e,p,dt){
  const q=p.gate,dx=q.x-e.x,dz=q.z-e.z
  const x=Math.sin(q.angle),z=Math.cos(q.angle)
  const ahead=dx*x+dz*z,across=dx*z-dz*x
  const cap=e.kind==='heavy'?4.25:6.3,pace=Math.min(cap,p.speed)
  // Turn the bow onto the throat axis first. Delayed ships back out to
  // distinct offsets. The sweep still vets this command against all hulls.
  const lateral=clamp((across+q.side*(q.slot?e.extent+1.55:0))*1.5,-2.4,2.4)
  const forward=q.slot?clamp(ahead-(e.extent+3.3)*q.slot,-2.1,1.4):
    Math.min(pace,Math.max(.6,pace*(1-Math.abs(across)*1.5)))
  const a=turn(e.angle,q.angle),c=Math.cos(a),s=Math.sin(a)
  integrate(e,dt,clamp((forward*c-lateral*s)/cap,-1,1),clamp(a*2.1-e.omega*.4,-1,1),
    clamp(-(forward*s+lateral*c)/(cap*.62),-1,1),false,false)
}
function stopTime(e){
  const speedNow=speed(e)
  if(!speedNow)return 0
  const axial=e.vx*Math.sin(e.angle)+e.vz*Math.cos(e.angle)
  const working=e.engines.filter(o=>o.hp>0).length/e.engines.length
  const brake=axial<0?8.3*working:8.3
  const lateral=e.rcs.some(o=>o.hp>0)?7.9*(e.kind==='heavy'?.68:1.57):0
  return speedNow/(Math.min(brake,lateral)||.01)
}
function sample(body){
  return {x:body.x,z:body.z,angle:body.angle??0}
}
function project(plan,choice){
  const {e,time,horizon}=plan
  const points=[sample(e)]
  if(!choice&&plan.onRoute){
    for(let i=1;i<=Math.ceil(horizon/step);i++)points.push(patrolPose(plan.g,e.index,time+i*step))
    return {points,e,choice}
  }
  const q={forecast:true,x:e.x,z:e.z,vx:e.vx,vz:e.vz,angle:e.angle,omega:e.omega,bank:e.bank,
    index:e.index,classId:e.classId,kind:e.kind,rcs:e.rcs,bounds:e.bounds,disabled:e.disabled,
    yawRate:e.yawRate,strafeRate:e.strafeRate,acceleration:e.acceleration,loadout:e.loadout,
    intactJets:e.rcs.every(o=>o.hp>0),engineFraction:e.engines.filter(o=>o.hp>0).length/e.engines.length}
  // Subdivide a sharp turn or a curved braking arc before projecting the
  // outer sections. No predicted jet output escapes the scratch body.
  const rate=frames[e.classId].turn
  for(let i=1;i<=Math.ceil(horizon/step);i++){
    let n=1
    const yaw=Math.max(Math.abs(q.omega),plan.mode==='home'&&!plan.onRoute?rate:0)
    while((yaw+rate*2*step)*step/n>Math.PI/36||speed(q)*yaw*(step/n)**2>.08)n*=2
    for(let j=1;j<=n;j++)fly(q,plan,step/n,time+(i-1+j/n)*step,choice)
    points.push(sample(q))
  }
  return {points,e,choice}
}
function straight(e,horizon){
  const points=[sample(e)]
  for(let i=1;i<=Math.ceil(horizon/step);i++)points.push({
    x:e.x+e.vx*i*step,z:e.z+e.vz*i*step,angle:e.angle+e.omega*i*step})
  return {points,e}
}
function hull(body,pose){
  if(body.kind==='rock')return [body]
  if(!pose.zones)pose.zones=zones({x:pose.x,z:pose.z,angle:pose.angle,kind:body.kind,sections:body.sections})
  return pose.zones
}
function nearestSquared(a,b,c,d){
  const x=a.x-c.x,z=a.z-c.z
  const vx=b.x-d.x-x,vz=b.z-d.z-z
  const t=clamp(-(x*vx+z*vz)/(vx*vx+vz*vz||1),0,1)
  return (x+t*vx)**2+(z+t*vz)**2
}
const midpoint=(a,b)=>a===b?a:({x:(a.x+b.x)/2,z:(a.z+b.z)/2,angle:a.angle+turn(a.angle,b.angle)/2})

// The nose radius is a poor bound for two long ships passing broadside.
// Tabulate support of the complete set of circles in local space. Linear
// interpolation can miss the crest of a sinusoid by at most M*h²/8, where
// M is bounded by extent. Inflate by that amount, never shrink a section.
const supports=new WeakMap(),bin=2*Math.PI/32
function reach(body,angle){
  if(!body.sections)return body.extent??body.r
  let widths=supports.get(body.sections)
  if(!widths){
    widths=new Float64Array(32)
    for(let i=0;i<32;i++){
      const s=Math.sin(i*bin),c=Math.cos(i*bin)
      for(const [z,r,x=0] of body.sections)widths[i]=Math.max(widths[i],c*z-s*x+r)
      widths[i]+=body.extent*bin**2/8
    }
    supports.set(body.sections,widths)
  }
  const u=angle/bin,i=Math.floor(u)
  return widths[i&31]+(widths[(i+1)&31]-widths[i&31])*(u-i)
}
function sweep(a,b,c,d,A,B,limit){
  const arcA=Math.abs(turn(a.angle,b.angle)),arcB=c===d?0:Math.abs(turn(c.angle,d.angle))
  if(arcA>Math.PI/36||arcB>Math.PI/36){
    const x=midpoint(a,b),y=midpoint(c,d)
    return Math.min(sweep(a,x,c,y,A,B,limit),sweep(x,b,y,d,A,B,limit))
  }
  // Maximum deviation of the rotating section centres from their chords.
  const pad=((A.extent??0)*arcA**2+(B.extent??0)*arcB**2)/8+.025
  const axis=Math.atan2(c.x-a.x,c.z-a.z),x=Math.sin(axis),z=Math.cos(axis)
  const a0=reach(A,axis-a.angle),a1=reach(A,axis-b.angle)
  const b0=reach(B,axis+Math.PI-c.angle),b1=reach(B,axis+Math.PI-d.angle)
  if((c.x-a.x)*x+(c.z-a.z)*z>limit+pad+a0+b0&&
     (d.x-b.x)*x+(d.z-b.z)*z>limit+pad+a1+b1)return limit
  const aa=hull(A,a),bb=hull(A,b),cc=hull(B,c),dd=hull(B,d)
  // Only sections on the two facing edges can actually close this gap.
  // Cull a section only if both endpoints of its swept chord lie outside.
  const candidates=[]
  for(let j=0;j<cc.length;j++){
    const edge=limit+pad+cc[j].r
    if((cc[j].x-a.x)*x+(cc[j].z-a.z)*z<=edge+a0||
       (dd[j].x-b.x)*x+(dd[j].z-b.z)*z<=edge+a1)candidates.push(j)
  }
  if(!candidates.length)return limit
  let gap=limit
  const radius=(B.extent??B.r)+limit+pad
  for(let i=0;i<aa.length;i++){
    const edge=gap+pad+aa[i].r
    if((c.x-aa[i].x)*x+(c.z-aa[i].z)*z>edge+b0&&
       (d.x-bb[i].x)*x+(d.z-bb[i].z)*z>edge+b1)continue
    if(nearestSquared(aa[i],bb[i],c,d)>(radius+aa[i].r)**2)continue
    for(const j of candidates){
      const r=aa[i].r+cc[j].r+pad
      const reach=r+gap
      const x=aa[i].x-cc[j].x,z=aa[i].z-cc[j].z
      if(x>reach&&bb[i].x-dd[j].x>reach||x< -reach&&bb[i].x-dd[j].x< -reach||
        z>reach&&bb[i].z-dd[j].z>reach||z< -reach&&bb[i].z-dd[j].z< -reach)continue
      const d2=nearestSquared(aa[i],bb[i],cc[j],dd[j])
      if(d2<(r+gap)**2)gap=Math.min(gap,Math.sqrt(d2)-r)
    }
  }
  return gap
}
function clearance(path,other,limit){
  const A=path.e,B=other.e
  const known=path.gaps?.get(other)??other.gaps?.get(path)
  if(known!==undefined&&(known!==margin||limit<=margin))return Math.min(limit,known)
  let gap=limit>margin?release:margin,close=false
  const radius=A.extent+(B.extent??B.r)+gap+.05
  const own=path.points,near=other.points
  for(let i=1;i<own.length;i++){
    const a=own[i-1],b=own[i],c=near?near[i-1]:B,d=near?near[i]:B
    if(nearestSquared(a,b,c,d)>=radius*radius)continue
    close=true
    gap=Math.min(gap,sweep(a,b,c,d,A,B,gap))
  }
  if(close)(path.gaps??=new Map()).set(other,gap)
  return Math.min(limit,gap)
}
function check(p,path,limit){
  let gap=limit
  if(p.edge)for(const q of path.points){
    gap=Math.min(gap,BOUNDS.x-Math.abs(q.x)-p.e.extent,BOUNDS.z-Math.abs(q.z)-p.e.extent)
  }
  for(const other of p.near){
    if(!path.choice&&p.onRoute&&other.onRoute&&p.g===other.g&&!other.path.choice)continue
    gap=Math.min(gap,clearance(path,other.path,gap))
  }
  return gap
}
function choose(p,dt,force=false){
  const s=p.s,limit=s.wait&&!p.gate?release:margin
  const direct=p.direct
  const gap=check(p,direct,limit)
  if(!force){
    if(gap>=limit)s.clear=(s.clear??0)+dt
    else s.clear=0
  }
  if(p.mode==='drift'||gap>=limit&&(p.gate||!s.wait||s.clear>=.3)){
    p.path=direct
    return
  }
  const side=s.avoid??p.side
  const choices=p.gate?['brake','coast',side,-side]:s.wait>=1.2?[side,-side,'brake','coast']:['coast','brake',side,-side]
  let best=-Infinity,selected=direct
  for(const choice of choices){
    if(choice===-side&&s.hold>p.time&&best>=.1)continue
    const path=project(p,choice),room=check(p,path,margin)
    if(room>best){best=room;selected=path}
    if(room>=margin)break
  }
  p.path=gap>best+.02?direct:selected
}

export function separateCourses(game,plans,dt){
  if(!plans.length)return
  const time=game.time
  let horizon=1.5
  for(const p of plans){
    p.time=time
    const stop=stopTime(p.e)
    if(p.s.gate?.slot===0)p.priority=10
    if(stop>5)p.priority=11
    horizon=Math.max(horizon,Math.min(5,stop+.2))
    p.near=[]
  }
  // Waiting breaks ties only within a priority class. The same IDs win
  // when the spatial index or member list is walked in reverse order.
  plans.sort((a,b)=>b.priority-a.priority||(b.s.wait??0)-(a.s.wait??0)||idOrder(a,b))
  let player
  for(const [i,p] of plans.entries()){
    p.rank=i
    p.horizon=horizon
    const e=p.e
    const reach=e.extent+1+horizon*Math.max(speed(e),p.speed,6)
    p.edge=Math.abs(e.x)+reach>BOUNDS.x||Math.abs(e.z)+reach>BOUNDS.z
    for(const o of game.obstacles(e,e,reach,true)){
      if(distance(e,o)<reach+o.r)p.near.push({path:{e:o}})
    }
    if(p.visible&&distance(e,game.player)<reach+game.player.extent+speed(game.player)*horizon){
      player??=straight(game.player,horizon)
      p.near.push({path:player})
    }
    for(const q of plans){
      if(q===p||distance(e,q.e)>reach+q.e.extent+horizon*Math.max(speed(q.e),q.speed,6))continue
      p.near.push(q)
    }
  }
  queueGates(plans,time)
  for(const p of plans)p.direct=p.path=project(p,null)
  // Decide lower priority first, then allow the privileged ship to brake
  // too if the other party has no safe manoeuvre left.
  for(let i=plans.length-1;i>=0;i--){
    const p=plans[i],all=p.near
    p.near=all.filter(q=>!q.g||q.path!==q.direct||q.rank<i)
    choose(p,dt)
    p.near=all
  }
  for(const p of plans)if(check(p,p.path,margin)<margin)choose(p,dt,true)
}

export function flyFormation(game,plans,dt){
  const time=game.time
  for(const p of plans)p.onRoute=p.mode==='home'&&joined(p.e,patrolPose(p.g,p.e.index,time-dt))
  game.separateCourses(game,plans,dt)
  for(const p of plans){
    const {e,s}=p,choice=p.path?.choice
    p.yielded=!!choice
    if(choice){
      s.wait=(s.wait??0)+dt
      if(typeof choice==='number'&&choice!==s.avoid){s.avoid=choice;s.hold=time+.6}
    }else{s.wait=0;s.clear=0}
    if(e.bounds){
      const last=e.previous??={}
      last.x=e.x;last.z=e.z
    }
    fly(e,p,dt,time,choice)
    s.arrived=p.arrived=p.mode==='home'&&joined(e,p.point)
  }
}
