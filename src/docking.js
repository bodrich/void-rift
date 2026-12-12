import {blendView,snapshotView,DEFAULT_VIEW} from './flight-camera.js'
import {berth,coupler} from './fleet.js'
import {DOCK} from './sector.js'
import {distance,turn} from './flight.js'
import {lengthText} from './course.js'

export function approach(game){
  const p=game.player,node=coupler(p),d=distance(node,DOCK)
  if(d>10)return null
  const hint=Math.hypot(p.vx,p.vz)>2?'Снизьте скорость до 40 м/с':
    game.blocked(node,DOCK)?'Подойдите со стороны огней':''
  return {allowed:!hint,text:'Атлас · '+lengthText(d)+' · '+(hint||'G — запросить стыковку')}
}

// Hermite motion preserves the incident velocity. The tug has a high
// transfer arc that clears all obstacles, including the crown of G1.
export class Manoeuvre{
  elapsed=0
  constructor(game,mode,view){
    const {x,z,angle,vx,vz}=game.player
    this.start={x,z,angle,vx,vz}
    const dock=berth(game.player)
    this.end=mode==='out'?{x:dock.x-10.8,z:dock.z}:dock
    this.mode=mode
    // A loaded tug should not turn a wreck into an express freight service.
    const d=distance(game.player,DOCK)
    const transfer=game.campaign.cargo.length?d/7.55+3.4:d/52
    this.duration=mode==='rescue'?Math.max(5,transfer):mode==='out'?3.1:3.4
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
    p.angle=s.angle+turn(s.angle,out?-Math.PI/2:Math.PI/2)*k
    p.pitch=p.bank=p.omega=p.lateral=p.torque=0
    p.thrust=out?Math.sin(Math.PI*t):0
    p.overdrive=false
    game.gates=out?1-k:k
    if(tug)game.towHeight=42*Math.sin(t*Math.PI)**2
    const prev=snapshotView(view)
    blendView(view,this.camera,this.target,t)
    if(tug&&!view.reducedMotion)view.targetRange=view.range+=24*Math.sin(t*Math.PI)**2
    this.velocity={}
    if(dt)for(const key of ['bearing','inclination','range'])this.velocity[key]=(view[key]-prev[key])/dt
    if(t===1){p.vx=p.vz=0;return true}
    return false
  }
}
