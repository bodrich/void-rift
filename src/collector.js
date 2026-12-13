import {surface,distance,covers} from './flight.js'
import {obstructed,reach,tractorLock} from './salvage.js'

export const installedDrone=c=>c.industry?.drones.find(d=>d.ship===c.ship)
export const droneStages=['Летит','Забирает','Возвращается','Разгружает']
export function commandDrone(game,mode='once'){
  const g=game.mining,c=game.campaign
  if(!g||game.end||c.docked||!installedDrone(c))return false
  if(g.collect||g.lock?.drone||mode==='off'){
    if(g.lock?.drone)g.release(g.lock.drop)
    g.collect=null
    g.queued=null
    g.notify('Сборщик на борту')
    return true
  }
  if(!['once','auto'].includes(mode))return false
  g.collect=mode
  g.dronePoll=0
  g.reported=false
  return true
}
export function droneTargets(game){
  const p=game.player,g=game.mining,d=installedDrone(game.campaign)
  if(!d)return []
  return g.drops().filter(o=>!o.inTransit&&!o.taken&&!o.dumped&&!o.item.sealed&&!o.item.quest&&!o.item.locked&&
    !o.item.company&&!(o.expires<=game.time)&&
    (d.minerals&&o.item.type==='mineral'||d.scrap&&o.item.type==='scrap'&&o.seen&&o.slot!=null)&&
    reach(p,o)<=9&&!obstructed(game,p,o)).sort((a,b)=>reach(p,a)-reach(p,b)||a.id.localeCompare(b.id))
}
const invalid=(game,input)=>input.boost||game.player.overdrive||input.docking||game.campaign.docked||
  !!game.autopilot||Math.hypot(game.player.vx,game.player.vz)>2
export function launchDrone(g,input){
  const game=g.game,p=game.player
  if(!g.collect||g.lock||input.capture||game.questHold?.lock||game.time<g.dronePoll)return
  g.dronePoll=game.time+.24
  if(invalid(game,input)){
    if(!g.reported)g.notify('Сбор · до 40 м/с, без форсажа и автопилота')
    g.reported=true
    return
  }
  const candidates=droneTargets(game)
  const drop=g.queued?candidates.find(x=>x.id===g.queued):candidates.find(x=>x.item.volume<=g.free)
  if(g.queued&&!drop)g.queued=null
  if(!drop||drop.item.volume>g.free){
    if(!g.reported)g.notify(candidates.length?'Сбор · мало места':'Сбор · в радиусе 180 м нет доступного груза')
    g.reported=true
    if(g.collect==='once')g.collect=null
    return
  }
  g.queued=null
  g.reported=false
  const origin=surface(p,drop)
  const lock=g.lock=Object.assign(tractorLock(p,drop),{drone:true,stage:0,elapsed:0,
    position:{x:origin.x,y:.35,z:origin.z},seconds:2*origin.distance/3+.5})
  drop.safe={...lock.safe}
  drop.inTransit=true
  drop.y=.23
  drop.vx=drop.vz=0
  game.emit('capture',drop)
}
export function advanceDrone(g,dt,input){
  const l=g.lock,d=l.drop,game=g.game,p=game.player,pos=l.position
  if(invalid(game,input)||reach(p,d)>11||g.free<0||obstructed(game,p,d)||obstructed(game,pos,d)){
    commandDrone(game,'off')
    g.notify('Сбор прерван')
    return
  }
  if(input.capture&&!g.held)g.notify('Сначала отзовите сборщик')
  g.held=!!input.capture
  l.progress=Math.min(1,l.progress+dt/l.seconds)
  l.elapsed+=dt
  if(l.stage===1){
    if(l.elapsed>=.5-1e-8){l.stage=2;l.elapsed=0}
    return
  }
  if(l.stage===3){
    if(g.collect==='once'&&!g.queued)g.collect=null
    g.accept(l)
    return
  }
  const to=l.stage===0?d:surface(p,pos)
  const gap=distance(pos,to),t=gap>0?Math.min(1,dt*3/gap):1
  pos.x+=(to.x-pos.x)*t
  pos.z+=(to.z-pos.z)*t
  pos.y=.62+Math.sin(Math.PI*l.progress)*.22
  if(l.stage===2){
    Object.assign(d,{x:pos.x,z:pos.z,y:pos.y-.46})
    if(!covers(p,d,.55))d.safe={x:d.x,z:d.z}
  }
  if(t===1){l.stage++;l.elapsed=0}
}
