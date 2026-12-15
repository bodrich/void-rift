import {t,seconds} from './i18n.js'
import {turn,clamp} from './flight.js'
import {damageText,losses,lossSign} from './damage-numbers.js'
import {box,overlaps,placePin,pinLeader,nearbySlot} from './hud-layout.js'
import {forecast} from './guidance.js'

export class Instruments{
  pulses=[]
  hazards=[]
  seen=new WeakSet()
  constructor(alarm){this.alarm=alarm}
  reset(){
    this.seen=new WeakSet()
    this.pulses=[];this.hazards=[]
    this.next=0;this.urgent=false;this.misses=0
  }
  impact(event){
    if(this.seen.has(event)||!(event.absorbed>0||event.loss>0))return
    this.seen.add(event)
    const {time,direction,loss,absorbed,direct}=event
    let pulse=this.pulses.find(x=>time-x.time<=.25+1e-9&&Number.isFinite(direction)&&Number.isFinite(x.direction)&&Math.abs(turn(x.direction,direction))<=Math.PI/6+1e-9)
    if(!pulse){
      pulse={direction,loss:0,absorbed:0,direct}
      this.pulses.push(pulse)
    }
    if(loss>0)pulse.loss+=loss
    if(absorbed>0)pulse.absorbed+=absorbed
    pulse.time=time
    pulse.direct||=direct
    this.pulses=this.pulses.filter(x=>time-x.time<1.6-1e-9).sort((a,b)=>
      Number(b.loss>0)-Number(a.loss>0)||b.loss+b.absorbed-a.loss-a.absorbed||b.time-a.time).slice(0,3)
    this.next=0
  }
  predict(g,i){
    const key=[i.steer,i.throttle,i.brake,i.boost,i.strafe,g.player.ship].join(',')
    if(g.time<this.next&&key===this.key)return
    this.key=key;this.next=g.time+.09
    const hits=forecast(g,i)
    if(hits.length){this.misses=0;this.hazards=hits}
    else if(++this.misses>=2)this.hazards=[]
    if(!this.hazards.length)this.urgent=false
    if(hits[0]?.time<=1&&!this.urgent){this.alarm();this.urgent=true}
  }
  draw(g,view,ctx,layout,intensity){
    const {w,h}=view
    const project=o=>view.project(o.x,o.z)
    const center=project(g.player)
    ctx.save()
    ctx.shadowBlur=4;ctx.shadowColor='#030617'
    ctx.font='bold '+clamp(w/98,11,17)+'px "IBM Plex Mono",monospace'
    ctx.textAlign='center'
    for(const [index,{rock,spot,label,time}] of this.hazards.entries()){
      const pos=project(rock),a=project(spot),urgent=time<=1
      ctx.strokeStyle=ctx.fillStyle=urgent?'#ff9167':'#ffdd81'
      const x=clamp(pos.x,28,w-28),y=clamp(pos.y,85,h-layout.footer-20)
      ctx.lineWidth=urgent?3:2;ctx.beginPath()
      if(x!==pos.x||y!==pos.y||pos.behind){
        layout.occupied.push(box(x,y,24,24))
        ctx.moveTo(x-9,y+3);ctx.lineTo(x-4,y-8);ctx.lineTo(x+6,y-7);ctx.lineTo(x+9,y+5);ctx.lineTo(x-3,y+8);ctx.closePath()
      }else{
        const angle=Math.atan2(a.y-y,a.x-x)
        const r=Math.max(9,rock.r*pos.px)
        for(let i=-2;i<=2;i++){
          const a=angle+i*.3
          layout.occupied.push(box(x+r*Math.cos(a),y+r*Math.sin(a),r*.33+5,r*.33+5))
        }
        ctx.arc(x,y,r,angle-.7,angle+.7)
      }
      ctx.setLineDash(urgent?[]:[5,4]);ctx.stroke()
      if(!index){
        const text=t.hud.hazard[label]+' · '+seconds(time)
        const width=Math.ceil(ctx.measureText(text).width)+16
        const tag=placePin(layout,w,h,clamp(x,width/2+3,w-width/2-3),clamp(y-20,17,h-layout.footer-15),width,24)
        const tone=ctx.fillStyle
        pinLeader(ctx,layout,w,h,x,y,tag.x,tag.y,tone)
        ctx.fillStyle='#070e24e8'
        ctx.fillRect(tag.left,tag.top,width,24)
        ctx.fillStyle=tone
        ctx.fillRect(tag.left,tag.top,2,24)
        ctx.fillText(text,tag.x,tag.y+4)
      }
    }
    ctx.setLineDash([])
    for(const hit of this.pulses){
      const age=g.time-hit.time
      if(age>=1.6-1e-9||!intensity)continue
      ctx.globalAlpha=Math.min(1,(1.6-age)/.3)*intensity/100
      const d=hit.direction-view.bearing,unknown=!Number.isFinite(hit.direction)
      const angle=unknown?0:Math.atan2(Math.cos(d)*Math.sin(view.inclination*Math.PI/180),Math.sin(d))
      const radius=clamp(layout.size*.34,36,Math.min(w,h)*.25)
      const color=hit.loss?'#FF398D':'#38F5FF'
      ctx.save()
      ctx.translate(center.x,center.y);ctx.rotate(angle)
      ctx.fillStyle=ctx.strokeStyle=color;ctx.lineWidth=2.5
      ctx.beginPath();ctx.arc(0,0,radius,unknown?0:-.21,unknown?Math.PI*2:.21);ctx.stroke()
      if(!unknown){
        ctx.beginPath()
        if(hit.direct){ctx.moveTo(radius+12,0);ctx.lineTo(radius+3,-4);ctx.lineTo(radius+3,4);ctx.closePath();ctx.fill()}
        else{ctx.arc(radius+7,0,4,.3,5.98);ctx.stroke()}
      }
      ctx.restore()
      if(!unknown)incoming(ctx,view,layout,center,radius,angle,hit)
    }
    ctx.restore()
  }
}

// Only the type and amount slide round the rim. The direction itself never
// shifts, even if all nearby space is taken by contacts and warnings.
function incoming(c,{w,h},layout,center,radius,angle,hit){
  const compact=w<=620||h<=420
  const size=compact?12:clamp(w/85,13,19)
  c.font='bold '+size+'px "IBM Plex Mono",monospace'
  c.textAlign='left';c.textBaseline='middle'
  c.lineJoin='round';c.shadowBlur=0
  const parts=losses(hit).map(part=>{
    const text=damageText(part.amount)
    return {...part,text,width:size+4+c.measureText(text).width}
  })
  const mixed=parts.length>1
  const modes=compact&&mixed?['stack','line','sign']:['line',...(mixed?['stack']:[]),'sign']
  for(const mode of modes){
    const width=mode==='stack'?Math.max(...parts.map(p=>p.width))+6:
      parts.reduce((n,p)=>n+(mode==='sign'?size:p.width)+6,0)
    const height=mode==='stack'?size*2+10:size+6
    for(const delta of [0,.18,-.18,.36,-.36,.54,-.54,.72,-.72,.9,-.9,null]){
      const a=angle+delta,dx=Math.cos(a),dy=Math.sin(a)
      const d=Math.max(radius+16,layout.size*.45)+Math.abs(dx)*width/2+Math.abs(dy)*height/2
      let spot=box(center.x+d*dx,center.y+d*dy,width,height)
      if(delta===null){
        spot=nearbySlot(layout,w,h,spot,width,height,(x,y)=>{
          const distance=Math.hypot(x-center.x,y-center.y)
          if(distance<radius+12||distance>d+size*2.4||
            (x-center.x)*dx+(y-center.y)*dy<distance*.51)return Infinity
          return (x-spot.x)**2+(y-spot.y)**2
        })
        if(!spot)continue
      }else{
        if(spot.left<2||spot.right>w-2||spot.top<2||spot.bottom>h-layout.footer-2||
        layout.occupied.some(r=>overlaps(r,spot)))continue
        layout.occupied.push(spot)
      }
      let x=spot.left+3
      for(const [i,part] of parts.entries()){
        const y=spot.y+(mode==='stack'?(i-.5)*(size+4):0)
        lossSign(c,x+size/2,y,size*.86,part)
        if(mode!=='sign'){
          const fill=c.createLinearGradient(0,y-size*.42,0,y+size*.42)
          fill.addColorStop(0,part.style.top);fill.addColorStop(1,part.style.color)
          c.lineWidth=4;c.strokeStyle='#070A18';c.fillStyle=fill
          c.strokeText(part.text,x+size+4,y)
          c.fillText(part.text,x+size+4,y)
        }
        if(mode!=='stack')x+=(mode==='sign'?size:part.width)+6
      }
      return
    }
  }
}
