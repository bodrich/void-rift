import {blendView,snapshotView,DEFAULT_VIEW} from './flight-camera.js'
import {berth,coupler,hasCoupler,shipSpec} from './fleet.js'
import {portBeacon,portAxis,portStation,rescuePort,localStation} from './sector.js'
import {depart,land} from './finance.js'
import {towEstimate} from './economy.js'
import {cargoUsed} from './cargo.js'
export {portBeacon}
import {distance,turn,feedDrive} from './flight.js'
import {lengthText} from './course.js'

export function systemDocks(c={}){
  return c.system==='solveig'?['SB1','SB2']:c.system==='cinnabar'?['KB1','KB2']:['B1','B2','B3','B4']
}
export function approach(game){
  const p=game.player,node=coupler(p)
  for(const id of systemDocks(game.campaign)){
    const dock=portBeacon(id),d=distance(node,dock)
    if(d>10.5)continue
    const speed=Math.hypot(p.vx,p.vz),axis=portAxis(id),name=game.locations?.get(localStation(id))?.name??(id.length===3?id:portStation(id).name)
    const target=berth(p,id)
    const hint=d>10+1e-8?'Подойдите на 200 м':speed>2?'Снизьте скорость до 40 м/с':
      game.blocked?.(node,dock)?'Подойдите со стороны огней':
      hasCoupler(p)&&game.blocked?.(p,target)?'Нет места за кормой · к створу ↗':''
    return {id,allowed:!hint,distance:d,speed,axis,
      text:name+' · '+lengthText(d)+' · '+Math.ceil(speed*20)+' м/с · '+(hint||'G — запросить стыковку')}
  }
  return null
}
const condition=p=>({hp:Math.round(p.hp),rcs:(p.rcs??[]).map(x=>Math.round(x.hp))})
export function dockService(game){
  const c=game.campaign,p=game.player,i=c.industry
  const full=['B2','B3'].includes(c.port)
  for(const x of [...(p.engines??[]),...(p.rcs??[])])x.hp=full?x.max:Math.max(x.hp,Math.ceil(.5*x.max))
  p.disabled=0
  game.lane=null
  game.dockPort=localStation(c.port)
  if(i){
    i.service={before:game.inbound??condition(p),after:condition(p)}
    i.visited[c.port]=true
    land(c)
  }
  game.inbound=null
}
export function launchIndustry(game){
  const c=game.campaign
  if(!c.installed.engine||cargoUsed(c)>shipSpec(c).capacity)return false
  if(c.industry){
    depart(c)
    for(const x of c.cargo)if(x.type==='trade'&&!x.shipped){
      x.shipped=true
      x.flight=c.finance.flight
    }
  }
  return true
}

// Hermite motion preserves the incident velocity. The tug has a high
// transfer arc that clears all obstacles, including the crown of G1.
export class Manoeuvre{
  elapsed=0
  constructor(game,mode,view){
    const {x,z,angle,vx,vz}=game.player
    this.start={x,z,angle,vx,vz}
    const c=game.campaign??{}
    const port=mode==='rescue'?rescuePort(c):mode==='in'?approach(game)?.id??'B2':c.port??'B2'
    const dock=berth(game.player,port),axis=portAxis(port)
    this.port=port
    this.angle=Math.atan2(axis.x,axis.z)
    this.end=mode==='out'?{x:dock.x-axis.x*10.8,z:dock.z-axis.z*10.8}:dock
    game.dockPort=localStation(port)
    game.lane={port,mode,from:this.start,to:this.end,radius:game.player.extent??4}
    if(mode!=='out')game.inbound=condition(game.player)
    this.mode=mode
    this.duration=mode==='rescue'?(c.recovery?.duration??towEstimate(c,game.player,view)):mode==='out'?3.1:3.4
    this.camera=snapshotView(view)
    this.target=mode==='out'?(view.pilotView??DEFAULT_VIEW):
      view.reducedMotion?{...this.camera,range:13}:{bearing:-.55,inclination:35,range:13}
    this.duration=Math.max(this.duration,1.65*Math.abs(turn(view.bearing,this.target.bearing)))
    view.returning=null
  }
  step(game,dt,view){
    const p=game.player,s=this.start,q=this.end
    const t=Math.min(1,(this.elapsed+=dt)/this.duration)
    const k=t*t*(3-2*t),u=t*(1-t)**2*this.duration
    const out=this.mode==='out',tug=this.mode==='rescue'
    const moving=tug?0:u
    const x=s.x+(q.x-s.x)*k+s.vx*moving
    const z=s.z+(q.z-s.z)*k+s.vz*moving
    p.vx=dt?(x-p.x)/dt:0;p.vz=dt?(z-p.z)/dt:0
    p.x=x;p.z=z
    p.angle=s.angle+turn(s.angle,this.angle-(out?Math.PI:0))*k
    p.pitch=p.bank=p.omega=p.lateral=p.torque=0
    p.thrust=out?Math.sin(Math.PI*t):0
    p.overdrive=false
    feedDrive(p,dt,p.thrust,0,false,!out||t===1)
    game.gates=out?1-k:k
    if(tug)game.towHeight=42*Math.sin(t*Math.PI)**2
    const prev=snapshotView(view)
    blendView(view,this.camera,this.target,t)
    if(tug&&!view.reducedMotion)view.targetRange=view.range+=24*Math.sin(t*Math.PI)**2
    this.velocity={}
    if(dt)for(const key of ['bearing','inclination','range'])this.velocity[key]=(view[key]-prev[key])/dt
    if(t===1){
      p.vx=p.vz=0
      game.lane=null
      if(out)game.dockPort=null
      else if(game.campaign)game.campaign.port=this.port
      return true
    }
    return false
  }
}
