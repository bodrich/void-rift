import {clamp,distance,coast} from './flight.js'
import {BOUNDS,DOCK} from './sector.js'
import {placePin,pinLeader} from './hud-layout.js'

export const legend={
  station:['Станции','#60caff','M0 -8L7 -4V4L0 8L-7 4V-4Z'],
  patrol:['Патрули','#ff546f','M-8 -4L0 -9L8 -4V-1L0 -6L-8 -1ZM-8 1L0 -4L8 1V4L0 -1L-8 4ZM-8 6L0 1L8 6V9L0 4L-8 9Z'],
  field:['Астероиды','#ffcf53','M-8 -5L-4 -8L0 -6L-1 -1L-6 0ZM2 -2L6 -4L9 0L7 4L3 3ZM-5 3L-1 1L2 6L-3 9L-6 7Z'],
  ruin:['Сигналы','#d88bff','M-9 0L-2 -7V-3L-5 0L-2 3V7ZM9 0L2 -7V-3L5 0L2 3V7Z'],
  pin:['Мои метки','#90fece','M-6 7V-8H7L4 -4L7 0H-4V7Z'],
  civilian:['Гражданские','#8edbff','M-7 5L0 -8L7 5L0 2Z'],
  weather:['Среда','#e592ff','M0 -8L8 0L0 8L-8 0ZM-4 0H4'],
  call:['Вызовы','#ffae76','M-8 -5H8V5H-4L-8 8Z'],
  gate:['Варп-врата','#61ffac','M0 -9A9 9 0 1 1 0 9A9 9 0 1 1 0 -9ZM0 -6A6 6 0 1 1 0 6A6 6 0 1 1 0 -6Z']
}
export const waypoint=o=>o.id==='B2'?DOCK:o.approach||o
export const title=o=>o.type==='ruin'&&!o.visited?'Неизвестный сигнал':o.name
export const lengthText=d=>d<50?Math.round(d*20)+' м':(d/50).toFixed(2).replace('.',',')+' км'

// One-dimensional, stop-to-stop estimate. A short leg peaks before the
// speed limit. A boost may expire during acceleration or during cruise.
function leg(d,v,cap,a,b){
  if(d<=v*v/(2*b))return v/b
  const peak=Math.min(cap,Math.sqrt((2*d+v*v/a)/(1/a+1/b)))
  const cruise=d-(peak*peak-v*v)/(2*a)-peak*peak/(2*b)
  return (peak-v)/a+Math.max(0,cruise)/peak+peak/b
}
export function eta(p,q){
  let d=distance(p,q)
  if(d<.1)return 0
  let v=((q.x-p.x)*p.vx+(q.z-p.z)*p.vz)/d
  if(v<-.36)return null
  const e=p.loadout.engine
  const share=p.engines.filter(t=>t.hp>0).length/Math.max(1,p.engines.length)
  if(!share||!e.speed)return null
  v=Math.max(0,v)
  const drive=(p.acceleration??1)*e.thrust*share
  const brakes=p.rcs?.filter(jet=>jet.dz)
  const live=brakes?.length?brakes.filter(jet=>jet.hp>0).length/brakes.length:1
  const cap=7.55*e.speed,a=5.28*drive,b=8.3*(e.brake??1)*(p.acceleration??1)*live
  if(!b||!a)return null
  let time=0
  if(p.overdrive&&p.boost>0){
    const max=12.2*e.speed,acc=11.5*drive
    const up=Math.min(p.boost,Math.max(0,(max-v)/acc))
    const speed=v+up*acc
    const used=up*(speed+v)/2+(p.boost-up)*speed
    if(used+speed*speed/(2*b)>=d)return leg(d,v,max,acc,b)
    time=p.boost;d-=used;v=speed
  }
  // Follow the same passive curve until a full stop requires active braking.
  // Integrate the long constant-deceleration segment in one operation.
  while(v>cap){
    if(d<=v*v/(2*b))return time+v/b
    const dt=Math.max(1/60,Math.min((v-cap)/(2.3*e.speed)-1/3,(d-v*v/(2*b))/v))
    const next=coast(v,e.speed,dt,true)
    time+=dt;d-=(v+next)*dt/2;v=next
  }
  return time+leg(d,v,cap,a,b)
}
export function riskRadius(o){
  if(o.state==='cleared'||o.state==='pending'||o.truceUntil||o.decoyUntil)return 0
  return o.type==='patrol'?35:o.type==='field'?o.r+12:o.type==='ruin'?22.5:0
}
export function risks(p,q,points){
  const dx=q.x-p.x,dz=q.z-p.z
  return points.filter(o=>{
    const r=riskRadius(o)
    if(!r)return false
    let low=0,high=1
    if(o.id==='Y5'){
      const edge=o.z+2
      if(p.z<=edge&&q.z<=edge)return false
      if(p.z<=edge)low=(edge-p.z)/dz
      if(q.z<=edge)high=(edge-p.z)/dz
    }
    const u=clamp(((o.x-p.x)*dx+(o.z-p.z)*dz)/(dx*dx+dz*dz||1),low,high)
    const z=p.z+dz*u
    return Math.hypot(p.x+dx*u-o.x,z-o.z)<r
  })
}
export function boundary(p){
  const x=BOUNDS.x-Math.abs(p.x),z=BOUNDS.z-Math.abs(p.z)
  const back=[z<15&&(p.z>0?'север':'юг'),x<15&&(p.x>0?'запад':'восток')].filter(Boolean)
  return back.length?'Граница · '+lengthText(Math.max(0,Math.min(x,z)))+' · На '+back.join('-'):''
}
export function mark(view,game,ctx,layout){
  const o=game.target
  if(!o)return
  const q=waypoint(o),p=view.project(q.x,q.z)
  const {w,h}=view
  const k=p.behind?-1:1
  const x=k*(p.x-layout.x),y=k*(p.y-layout.y)
  const pad=Math.min(105,h*.19)
  const r=Math.min(1,(x>0?w-layout.x-30:layout.x-30)/Math.max(.01,Math.abs(x)),
    (y>0?h-layout.y-layout.footer-28:layout.y-pad)/Math.max(.01,Math.abs(y)))
  if(distance(game.player,q)<3.6)return
  ctx.save()
  const offset=y<0?8:-8
  const tx=layout.x+x*r,ty=layout.y+y*r
  const tag=placePin(layout,w,h,tx,ty+offset,36,52)
  if(r===1&&!p.behind)pinLeader(ctx,layout,w,h,tx,ty,tag.x,tag.y-offset,legend[o.type][1])
  ctx.translate(tag.x,tag.y-offset)
  ctx.lineWidth=2
  ctx.shadowColor='#000';ctx.shadowBlur=4
  ctx.strokeStyle=ctx.fillStyle=legend[o.type][1]
  if(r<1||p.behind){
    ctx.rotate(Math.atan2(y,x))
    ctx.beginPath();ctx.moveTo(11,0);ctx.lineTo(-6,9);ctx.lineTo(-2,0);ctx.lineTo(-6,-9);ctx.fill()
    ctx.rotate(-Math.atan2(y,x))
  }else{
    for(let i=0;i<4;i++){
      ctx.beginPath();ctx.moveTo(8,-16);ctx.lineTo(16,-16);ctx.lineTo(16,-8);ctx.stroke()
      ctx.rotate(Math.PI/2)
    }
  }
  ctx.font='bold 12px "IBM Plex Mono", monospace';ctx.textAlign='center'
  ctx.fillText(o.id,0,y<0?28:-21)
  ctx.restore()
}
