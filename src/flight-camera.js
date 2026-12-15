import {clamp,turn} from './flight.js'

export const DEFAULT_VIEW={bearing:0,inclination:46,range:43.2}

// Use the same projected centre as the HUD arrows. The outer 4% of each
// axis counts as offscreen, with a gradual return to full tracking by 8%.
export function targetVisibility(view,target){
  const {w,h}=view,{x,y,behind}=view.project(target.x,target.z)
  if(behind)return 0
  const edge=Math.min(Math.min(x,w-x)/w,Math.min(y,h-y)/h)
  return clamp((edge-.04)/.04,0,1)
}

// Old saves can still contain a custom camera. Validate it without applying it.
export function validView(v){
  return v===undefined||!!v&&Number.isFinite(v.bearing)&&Number.isFinite(v.inclination)&&
    v.inclination>=15&&v.inclination<=79&&Number.isFinite(v.range)&&v.range>=10&&v.range<=53
}
export const snapshotView=v=>({bearing:v.bearing,inclination:v.inclination,range:v.range,
  shiftX:v.shiftX||0,shiftY:v.shiftY||0})

// Range is stored in frigate lengths. Scaling is applied exactly once,
// in the projection, including when boarding a different ship in the dock.
export function setFlightView(v,campaign){
  v.pilotView={...DEFAULT_VIEW}
  v.returning=null
  v.shiftX=v.shiftY=0
  Object.assign(v,campaign?.docked&&!v.reducedMotion?{bearing:-.55,inclination:35,range:13}:v.pilotView)
  v.targetRange=v.range
}

export function blendView(v,a,b,t,velocity={},duration=1){
  const k=t*t*(3-2*t),u=t*(1-t)**2*duration
  for(const key of ['bearing','inclination','range','shiftX','shiftY']){
    const x=a[key]??0,y=b[key]??0
    v[key]=x+(key==='bearing'?turn(x,y):y-x)*k+(velocity[key]??0)*u
  }
  v.targetRange=v.range
}

export function returnToFlight(v,velocity={}){
  const delta=Math.abs(turn(v.bearing,v.pilotView.bearing))
  v.returning={from:snapshotView(v),velocity,elapsed:0,duration:Math.max(.68,1.96*delta,
    .042*Math.abs(v.inclination-v.pilotView.inclination),1.2*Math.abs(Math.log(v.range/v.pilotView.range)))}
}

export function advanceReturn(v,dt){
  const r=v.returning
  if(!r)return
  const t=Math.min(1,(r.elapsed+=dt)/r.duration)
  blendView(v,r.from,v.pilotView,t,r.velocity,r.duration)
  if(t===1)v.returning=null
}
