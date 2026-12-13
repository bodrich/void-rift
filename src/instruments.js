import {turn,clamp} from './flight.js'
import {placePin,pinLeader} from './hud-layout.js'
import {forecast} from './guidance.js'

export class Instruments{
  pulses=[]
  hazards=[]
  seen=new WeakSet()
  constructor(alarm){this.alarm=alarm}
  reset(){
    this.pulses=[];this.hazards=[]
    this.next=0;this.urgent=false;this.misses=0
  }
  impact(event){
    if(this.seen.has(event)||!event.absorbed&&!event.loss)return
    this.seen.add(event)
    const {time,direction,loss,absorbed,direct}=event
    let pulse=this.pulses.find(x=>time-x.time<=.25&&Number.isFinite(direction)&&Math.abs(turn(x.direction,direction))<=Math.PI/6)
    if(!pulse){
      pulse={direction,loss:0,absorbed:0,direct}
      this.pulses.push(pulse)
    }
    pulse.loss+=loss;pulse.absorbed+=absorbed;pulse.time=time
    this.pulses=this.pulses.filter(x=>time-x.time<1.1).sort((a,b)=>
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
        ctx.moveTo(x-9,y+3);ctx.lineTo(x-4,y-8);ctx.lineTo(x+6,y-7);ctx.lineTo(x+9,y+5);ctx.lineTo(x-3,y+8);ctx.closePath()
      }else{
        const angle=Math.atan2(a.y-y,a.x-x)
        ctx.arc(x,y,Math.max(9,rock.r*pos.px),angle-.7,angle+.7)
      }
      ctx.setLineDash(urgent?[]:[5,4]);ctx.stroke()
      if(!index){
        const text=label+' · '+time.toFixed(1).replace('.',',')+' с'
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
      if(age>=1.1||!intensity)continue
      ctx.globalAlpha=Math.min(1,(1.1-age)/.4)*intensity/100
      const d=hit.direction-view.bearing,unknown=!Number.isFinite(d)
      const angle=unknown?0:Math.atan2(Math.cos(d)*Math.sin(view.inclination*Math.PI/180),Math.sin(d))
      const radius=clamp(layout.size*.34,36,Math.min(w,h)*.25)
      const color=hit.loss?'#ff4d76':'#51faff'
      ctx.save()
      ctx.translate(center.x,center.y);ctx.rotate(angle)
      ctx.fillStyle=ctx.strokeStyle=color;ctx.lineWidth=2.5
      ctx.beginPath();ctx.arc(0,0,radius,unknown?0:-.21,unknown?Math.PI*2:.21);ctx.stroke()
      if(!unknown){
        ctx.beginPath()
        if(hit.direct){ctx.moveTo(radius+12,0);ctx.lineTo(radius+3,-4);ctx.lineTo(radius+3,4);ctx.closePath();ctx.fill()}
        else{ctx.arc(radius+7,0,4,.3,5.98);ctx.stroke()}
        if(w>620&&h>420){
          const text=[hit.absorbed?'◇ '+Math.round(hit.absorbed):'',hit.loss?'▰ '+Math.round(hit.loss):''].filter(Boolean).join(' · ')
          ctx.translate(radius+43,0);ctx.rotate(-angle);ctx.fillText(text,0,5)
        }
      }
      ctx.restore()
    }
    ctx.restore()
  }
}
