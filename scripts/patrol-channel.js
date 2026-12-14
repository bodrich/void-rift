// Reproducible two-ship bottleneck. The rest of R2 stays in the saved
// roster, outside the isolated test lane. Physics, steering and persistence
// are the production ones, not position tracks.
import {SectorBattle,validateWorld} from '../src/simulation.js'
import {getLoadout} from '../src/inventory.js'
import {flyFormation} from '../src/patrol-spacing.js'
import {distance,zones} from '../src/flight.js'

export function channel(game,{reverse=false,reloadAt}={}){
  const group=()=>game.groupsById.R2
  const team=()=>group().members.slice(1,3)
  const g=group(),dt=1/120
  const rocks=[-1,1].map(sign=>({kind:'rock',x:g.x+sign*5,z:g.z+8,r:2.6}))
  g.tactics.slots=team().map((e,i)=>{
    const side=i?1:-1
    Object.assign(e,{x:g.x+side*3.5,z:g.z,angle:-side*.33,vx:-side,vz:3.3,omega:0})
    return {id:e.id,index:e.index,job:'route',side,until:0}
  })
  const entries=[],waiting=[],transit=[],poses=[]
  let closest=Infinity
  for(let k=0;k<1200&&entries.length<2;k++){
    if(k===reloadAt){
      game.snapshot()
      const saved=JSON.parse(JSON.stringify(game.campaign))
      if(!validateWorld(saved.world))throw new Error('Invalid snapshot during crossing')
      game=new SectorBattle(()=>{},getLoadout(saved),saved)
    }
    game.time+=dt
    const a=group(),crew=team()
    game.obstacles=()=>rocks
    const plans=crew.map((e,i)=>({
      e,g:a,s:a.tactics.slots[i],mode:'seek',speed:6,priority:i?2:4,side:i?1:-1,
      point:{x:a.x,z:a.z+19}
    }))
    flyFormation(game,reverse?plans.reverse():plans,dt)
    const shapes=crew.map(zones)
    for(const p of shapes[0])for(const q of shapes[1])closest=Math.min(closest,distance(p,q)-p.r-q.r)
    for(const [i,e] of crew.entries()){
      for(const p of shapes[i])for(const rock of rocks)closest=Math.min(closest,distance(p,rock)-p.r-rock.r)
      if(e.z>=a.z+8&&!entries.some(o=>o.id===e.id))entries.push({id:e.id,tick:k+1})
      const s=a.tactics.slots[i]
      if(s.wait)waiting[i]=(waiting[i]??0)+1
      if(k===219)transit.push(structuredClone(s))
    }
    game.enemies=crew
    game.separate()
    if(k%60===59)poses.push(crew.map(e=>[e.x,e.z,e.angle,e.vx,e.vz]))
  }
  return {entries,waiting,transit,poses,closest}
}
