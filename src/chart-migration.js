import {BY_ID,CHART_SCALE,POINTS,START,WEATHER_CENTRES,chartPosition,portStation} from './sector.js'
import {distance} from './flight.js'
import {lanes} from './salvage.js'
import {localPoints} from './star-routes.js'

// Old saves use absolute coordinates. Move a local encounter as a unit so
// ships, ore and markers keep their offsets from the objects they belong to.
function move(p,centre){
  if(!Number.isFinite(p?.x)||!Number.isFinite(p.z))return
  if(!centre)return Object.assign(p,chartPosition(p.x,p.z))
  p.x+=centre.x-centre.x/CHART_SCALE
  p.z+=centre.z-centre.z/CHART_SCALE
}

export function migrateChart(c){
  const w=c?.world
  if(!w||w.chartScale!==undefined)return
  const atlas=[START,...POINTS,...Object.values(lanes),WEATHER_CENTRES.A1]
  const systems={
    atlas,
    solveig:[...localPoints('solveig'),WEATHER_CENTRES.SA1],
    cinnabar:[...localPoints('cinnabar'),WEATHER_CENTRES.KA1,WEATHER_CENTRES.KA2]
  }
  const signal=w.signals?.active
  if(signal){
    move(signal)
    move(signal.start,signal)
    atlas.push(signal)
  }
  // In open space retain the fractional chart position. Inside a patrol's
  // local range use the closest landmark in the corresponding system.
  function nearby(p,system='atlas'){
    if(!p)return
    const q=chartPosition(p.x,p.z)
    let best,limit=45*CHART_SCALE
    for(const o of systems[system]){
      const d=distance(q,o)
      if(d<limit){best=o;limit=d}
    }
    return best
  }
  const pilot=c.docked?portStation(c.port):nearby(w.player,c.system)
  move(w.player,pilot)
  move(c.route,nearby(c.route,c.system))
  for(const [system,pins] of Object.entries(c.marks??{})){
    for(const pin of pins)move(pin,nearby(pin,system))
  }
  for(const group of w.groups){
    const home=BY_ID[group.id],watch=group.watch
    for(const p of [...group.members,group.outbound,group.lastKnown,watch?.call,watch?.order,watch?.rally])move(p,home)
    for(const t of watch?.tickets??[]){
      move(t.aid,BY_ID[t.aid?.to])
      move(t.retreat,home)
      move(t.exit,home)
    }
  }
  for(const drop of c.scrap??[]){
    const source=drop.id.split('-')[1]
    const centre=source==='S1'?START:BY_ID[source]??lanes[source]
    move(drop,centre)
    move(drop.safe,centre)
  }
  for(const [system,state] of Object.entries({...c.worlds,[c.system??'atlas']:c})){
    for(const drop of state.loot??[]){
      const centre=nearby(drop,system)
      move(drop,centre)
      move(drop.safe,centre)
    }
  }
  const life=c.life
  for(const v of life?.flights??[]){move(v);move(v.via);move(v.rescue)}
  for(const z of life?.zones??[])move(z)
  move(life?.event)
  move(life?.escort,pilot)
  for(const row of Object.values(c.quests?.cases??{})){
    for(const proof of row.proofs)move(proof,nearby(proof))
    if(row.convoy){
      move(row.convoy.base,nearby(row.convoy.base))
      for(const actor of row.convoy.actors)move(actor,nearby(actor))
    }
  }
  const job=c.extras?.contract
  if(job){
    for(const p of job.waypoints)move(p,BY_ID[p.id])
    for(const p of job.proofs)move(p,nearby(p))
    move(job.actor,nearby(job.actor))
  }
  for(const [system,state] of Object.entries(c.frontier??{})){
    const actor=state.mission?.actor
    move(actor,nearby(actor,system))
  }
  w.chartScale=CHART_SCALE
}
