// A shared input tape for the two builds. Runs without a DOM or imports so
// the original browser capture and the Node simulations use the same setup.
export function railReplay(game,guns,mode='straight'){
  const g=game.groupsById.R2,p=game.player
  const target=g.members.find(e=>e.classId==='frigate')
  if(!target)throw Error('R2 has no frigate')
  // On the discharge tick the player moves first. Sample the actual orbit
  // at the end of tick 53, before any pilot input or alert.
  const route=g.route
  const pose=e=>{
    const a=route.angle,f=route.phase+53/120*route.rate
    const t=f-.9*Math.sin(f)+route.slots[e.index]
    const across=route.a*Math.sin(t),along=route.b*Math.cos(t)+route.offset
    return {x:g.x+across*Math.cos(a)+along*Math.sin(a),z:g.z-across*Math.sin(a)+along*Math.cos(a)}
  }
  const d=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
  const q=pose(target),others=g.members.filter(e=>e!==target).map(pose)
  let best=-Infinity,start
  for(let i=0;i<360;i++){
    const bearing=i*Math.PI/180,x=Math.sin(bearing),z=Math.cos(bearing)
    const r=35+7.32*p.scale
    const pos={x:q.x+x*r,z:q.z+z*r,angle:bearing+Math.PI}
    if(d(pos,g)>45+p.extent-1)continue
    const clear=Math.min(...others.map(o=>d(o,pos)))
    const cross=Math.min(...others.map(o=>Math.abs((o.x-q.x)*z-(o.z-q.z)*x)))
    const score=Math.min(32,clear)*2+Math.min(cross,4)
    if(score>best){best=score;start={...pos,bearing}}
  }
  const {x,z,angle,bearing}=start
  Object.assign(p,{x,z,angle,vx:0,vz:0,omega:0})
  p.primary=guns.primaryState({kind:'rail',heavy:true})
  p.primaries=[p.primary]
  game.populate()
  let leader
  const controls=t=>{
    const step=Math.round(t*120)
    const primary=step<54||step>=522&&step<576
    const input={primary,fire:false,alt:false}
    if(step<54||mode==='straight')return input
    leader??=g.members.find(e=>e.warning)
    const aim=(mode==='lead'||mode==='break')&&leader?leader:target
    const yaw=Math.atan2(aim.x-p.x,aim.z-p.z)-p.angle
    input.steer=Math.max(-1,Math.min(1,4.65*Math.atan2(Math.sin(yaw),Math.cos(yaw))-p.omega*.54))
    if(mode==='lead'&&leader&&step>=137&&step<294){
      input.strafe=Math.sign((leader.x-p.x)*Math.cos(p.angle)-(leader.z-p.z)*Math.sin(p.angle))
    }
    if(mode==='break'&&step<400)input.strafe=-1
    return input
  }
  return {controls,bearing,target}
}
