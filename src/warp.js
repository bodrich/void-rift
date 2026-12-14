import {RADIUS,clamp,distance,heading,pilotDrive,turn} from './flight.js'

export const APERTURE=4.6
export const OPEN_TIME=1.08
export const ENTRY_TIME=1.06
export const EXIT_TIME=1.72
export const SEAL_TIME=.97
const hidden=4.1
const ahead=(p,a,d)=>({x:p.x+Math.sin(a)*d,z:p.z+Math.cos(a)*d})

// Prefer a straight flight from the last kill. Near the perimeter or a
// cluster of rocks, try the two sides of the bow and shorter approaches.
export function departureGate(p,rocks){
  let best,score=Infinity
  for(const length of [13,11,15,9]){
    for(let i=0;i<48;i++){
      const a=p.angle+Math.ceil(i/2)*(i%2?1:-1)*Math.PI/24
      const dx=Math.sin(a),dz=Math.cos(a),q=ahead(p,a,length)
      let rim=RADIUS-Math.hypot(q.x,q.z),lane=Infinity
      for(const r of rocks){
        rim=Math.min(rim,distance(r,q)-r.r)
        const d=clamp((r.x-p.x)*dx+(r.z-p.z)*dz,0,length)
        lane=Math.min(lane,Math.hypot(p.x+dx*d-r.x,p.z+dz*d-r.z)-r.r)
      }
      const cost=Math.abs(a-p.angle)+Math.abs(length-13)*.16+Math.max(0,dz)*.75+
        Math.max(0,6-rim)*20+Math.max(0,2.1-lane)*4
      if(cost<score){score=cost;best=q}
    }
  }
  const angle=heading(p,best)
  // Target bearing for the entry shot once the ship reaches the ring.
  const bearing=Math.abs(angle)<.95?angle*.55:-Math.sign(angle)*Math.min(.74,(Math.PI-Math.abs(angle))*.55)
  return {...best,angle,bearing,phase:'approach',time:0}
}

// The destination fleet is already in place. Keep the entire launch path
// behind the normal spawn point and clear of asteroids and ships.
export function arrivalGate(p,rocks,enemies){
  let best,score=-Infinity
  const bodies=[...rocks,...enemies]
  for(const travel of [8.4,7.6,6.8])for(const yaw of [2.24,2.38,2.1,2.52,1.96])for(const angle of [yaw,-yaw]){
    const q=ahead(p,angle,-travel),dx=Math.sin(angle),dz=Math.cos(angle)
    let gap=Infinity
    // An upright ring projects to a segment across the flight path.
    for(const body of bodies){
      const x=body.x-q.x,z=body.z-q.z
      const along=x*dx+z*dz,side=Math.abs(x*dz-z*dx)
      const radius=body.kind==='rock'?body.r:body.extent??3.3
      gap=Math.min(gap,Math.hypot(along,Math.max(0,side-APERTURE*1.18))-radius,
        Math.hypot(along-clamp(along,0,travel),side)-radius-p.extent)
    }
    const rank=Math.min(gap,1.25)-Math.abs(yaw-2.24)*.36+travel*.08
    if(rank>score){score=rank;best={...q,angle,travel}}
  }
  p.angle=best.angle
  Object.assign(p,ahead(best,p.angle,-hidden))
  for(const mount of p.turrets)mount.angle=p.angle+mount.yaw
  return {...best,phase:'exit',time:0,offset:-hidden}
}

export function stepGate(game,dt,input){
  const {gate:g,player:p}=game
  game.time+=dt
  g.time+=dt
  if(g.phase==='approach'){
    const boosting=p.overdrive
    pilotDrive(p,dt,input)
    if(p.overdrive&&!boosting)game.emit('boost',p)
    game.separate()
    g.angle=heading(p,g)
    const from=distance(p,g)
    if(from>APERTURE)return
    Object.assign(g,{phase:'entry',time:0,from,yaw:p.angle})
    p.overdrive=false
    p.omega=p.torque=p.lateral=0
    for(const jet of p.rcs)jet.power=0
    game.emit('warp',g)
  }
  if(g.phase==='entry'){
    const u=Math.min(1,g.time/ENTRY_TIME)
    const align=Math.min(1,u*2.7),span=g.from+hidden
    p.angle=g.yaw+turn(g.yaw,g.angle)*align*align*(3-2*align)
    // Both sides cross the same upright plane. Signed distance is positive
    // on the visible side of the throat, negative inside the tunnel.
    g.offset=g.from-span*u*(.77+.23*u)
    Object.assign(p,ahead(g,g.angle,-g.offset))
    const speed=span*(.77+.46*u)/ENTRY_TIME
    p.vx=Math.sin(g.angle)*speed
    p.vz=Math.cos(g.angle)*speed
    p.bank*=Math.exp(-6*dt)
    p.pitch*=Math.exp(-8*dt)
    p.flame=(1+u)*clamp(g.offset+2.9,0,1)
    p.emission=clamp(g.offset+2.9,0,1)
    if(u===1){
      g.phase='crossed'
      delete game.run.gate
    }
  }else if(g.phase==='exit'){
    // The stern clears the aperture before the ring starts to collapse.
    // Carry some forward momentum into combat, even with the throttle idle.
    const u=Math.min(1,g.time/EXIT_TIME)
    g.offset=(g.travel+hidden)*(.72*(1-(1-u)**3)+.28*u)-hidden
    Object.assign(p,ahead(g,g.angle,g.offset))
    p.emission=clamp(g.offset-2.7,0,1)*(1-u)
    p.flame=2.1*p.emission
    const speed=(g.travel+hidden)*(2.16*(1-u)**2+.28)/EXIT_TIME
    p.vx=Math.sin(p.angle)*speed
    p.vz=Math.cos(p.angle)*speed
    if(g.time-dt<SEAL_TIME&&g.time>=SEAL_TIME)game.emit('seal',g)
    if(g.time>=EXIT_TIME)game.gate=null
  }
}
