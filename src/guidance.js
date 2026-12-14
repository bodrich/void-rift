import {clamp,distance,pilotDrive,zones} from './flight.js'
export const onSegment=(a,b,q)=>clamp(((q.x-a.x)*(b.x-a.x)+(q.z-a.z)*(b.z-a.z))/(distance(a,b)**2||1),0,1)
const between=(a,b,t)=>({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t})
export function clearance(a,b,o){return distance(between(a,b,onSegment(a,b,o)),o)-o.r}
const at=(p,angle,d)=>({x:p.x+Math.sin(angle)*d,z:p.z+Math.cos(angle)*d})
const live=items=>items.filter(r=>r.hp>0).length/Math.max(1,items.length)
export function forecast(game,control,seconds=3){
  const p=game.player
  const range=seconds*Math.max(Math.hypot(p.vx,p.vz),12.2*p.loadout.engine.speed)+p.extent+3
  const obstacles=game.obstacles(p,p,range).filter(r=>distance(p,r)<range+r.r)
  if(!obstacles.length)return []
  // integrate mutates previous position and the six valve intensities.
  const clone={...p,previous:{},rcs:p.rcs.map(r=>({...r}))}
  const hits=new Map()
  let before=zones(clone)
  for(let t=0;t<seconds;){
    const dt=Math.min(1/30,.24/Math.max(1,Math.abs(clone.omega)*Math.sqrt(p.extent)),seconds-t)
    game.driftAt?.(clone,game.time+t,dt)
    pilotDrive(clone,dt,control)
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
