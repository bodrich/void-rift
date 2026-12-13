import {clamp,distance} from './flight.js'
import {box,overlaps,pinLeader} from './hud-layout.js'
import {placeLabel} from './contacts.js'
import {reach} from './salvage.js'
import {MINERALS} from './cargo.js'
import {sectionYield} from './mining.js'

const tau=Math.PI*2
const ink='#020819',white='#ecf6ff',gold='#ffdc84'
export const cyan='#78f8ff',warning='#ff936e'
export const metres=d=>Math.round(d*20)+' м'

export function sweetSpot(p,r,time){
  const size=clamp(r*.23,6,18)
  return {x:p.x+r*.48*Math.cos(time*1.55),y:p.y+r*.39*Math.sin(time*2.04+.5),size}
}

// A dark hairline keeps the instruments legible over glowing ore and beam sparks.
function stroke(ctx,color,width){
  ctx.strokeStyle='#020819c9'
  ctx.lineWidth=width+2
  ctx.stroke()
  ctx.strokeStyle=color
  ctx.lineWidth=width
  ctx.stroke()
}

export function bracket(ctx,p,r,color,selected){
  const length=Math.min(r*.52,selected?16:7)
  const cut=selected?Math.min(5,length*.45):0
  ctx.save()
  ctx.translate(p.x,p.y)
  ctx.beginPath()
  for(let i=0;i<4;i++){
    ctx.moveTo(r-length,-r)
    ctx.lineTo(r-cut,-r)
    ctx.lineTo(r,-r+cut)
    ctx.lineTo(r,-r+length)
    ctx.rotate(Math.PI/2)
  }
  stroke(ctx,color,selected?1.6:1)
  ctx.restore()
}

export function progressRing(ctx,p,r,progress){
  const start=-Math.PI/2
  ctx.beginPath()
  ctx.arc(p.x,p.y,r,0,tau)
  ctx.strokeStyle='#041022ce'
  ctx.lineWidth=5
  ctx.stroke()
  ctx.strokeStyle='#bbecff59'
  ctx.lineWidth=1
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(p.x,p.y,r,start,start+tau*progress)
  ctx.strokeStyle=cyan
  ctx.lineWidth=3
  ctx.stroke()
}

function focus(ctx,q,precise){
  ctx.beginPath()
  ctx.arc(q.x,q.y,q.size,0,tau)
  ctx.fillStyle=precise?'#3efbfa48':'#ffcc551c'
  ctx.fill()
  // The four separated segments close into one circle on a precise hit.
  if(!precise){
    ctx.beginPath()
    for(let i=0;i<4;i++){
      const a=i*tau/4+.24
      ctx.moveTo(q.x+q.size*Math.cos(a),q.y+q.size*Math.sin(a))
      ctx.arc(q.x,q.y,q.size,a,(i+1)*tau/4-.24)
    }
  }
  stroke(ctx,precise?cyan:gold,precise?1.8:1.3)
}

export class MiningHUD {
  constructor(ctx,view,dial){
    this.ctx=ctx
    this.view=view
    this.dial=dial
    this.size=clamp(Math.round(Math.min(view.h*.017,view.w*.024)),12,18)
    this.titleFont='500 '+(this.size+1)+'px "VR Shift","Unbounded",sans-serif'
    this.font='500 '+this.size+'px "IBM Plex Mono",monospace'
    ctx.shadowColor=ink
    ctx.shadowBlur=3
    ctx.lineJoin='round'
    ctx.lineCap='round'
    ctx.textBaseline='middle'
  }
  text(value,x,y,color,font=this.font,align='center'){
    const c=this.ctx
    c.font=font
    c.textAlign=align
    c.strokeStyle='#020819d9'
    c.lineWidth=2.5
    c.strokeText(value,x,y)
    c.fillStyle=color
    c.fillText(value,x,y)
  }
  width(text,font=this.font){
    this.ctx.font=font
    return this.ctx.measureText(text).width
  }
  // Anchor labels to the projected frame, never to the moving mouse. Try the
  // other edges before letting a caption cover the target or the flight HUD.
  position(pos,r,width,height,below=false){
    const {dial,view:{w,h}}=this
    const bottom=h-dial.footer
    const anchor=box(pos.x,pos.y,2*r,2*r)
    const x=clamp(pos.x,width/2+6,w-width/2-6)
    const y=pos.y+(below?1:-1)*(r+height/2+6)
    let tag=box(x,y,width,height)
    // A tool aimed at close range can enter the pilot's wide contact-label
    // exclusion zone. Reserve the hull itself, not the empty space around it.
    const avoid=dial.occupied.map(b=>b.x===dial.x&&b.y===dial.y?
      box(dial.x,dial.y,dial.size*.54,dial.size*.54):b)
    if(tag.top<5||tag.bottom>bottom-5||avoid.some(b=>overlaps(b,tag))){
      tag=placeLabel(anchor,width,height,w,bottom,[anchor],avoid)??tag
    }
    dial.occupied.push(tag)
    if(Math.abs(tag.x-pos.x)>width/2||Math.abs(tag.y-pos.y)>r+height/2+16){
      const dx=tag.x-pos.x,dy=tag.y-pos.y,k=r/Math.max(Math.abs(dx),Math.abs(dy))
      pinLeader(this.ctx,dial,w,h,pos.x+dx*k,pos.y+dy*k,tag.x,tag.y,'#b9e5ff9c')
    }
    return tag
  }
  title(pos,r,name,tint,range='',detail='',action=null){
    const title=name.toUpperCase()
    const width=this.width(title,this.titleFont)+(range?this.width(range)+12:0)
    const line=this.size+6
    const height=line*(1+Number(!!detail)+Number(!!action))
    const {x,y}=this.position(pos,r,Math.max(width,this.width(detail),action?.width??0)+10,height,!!action)
    const top=y-(height-line)/2
    this.text(title,x-width/2,top,tint,this.titleFont,'left')
    if(range)this.text(range,x+width/2,top,'#c7e3f5',this.font,'right')
    if(detail)this.text(detail,x,top+line,white)
    if(action)action.draw(x,y+(height-line)/2)
  }
  action(message,key='',color=white){
    const cap=key?'['+key+']':''
    const width=this.width(message)+(cap?this.width(cap)+7:0)
    return {width,draw:(x,y)=>{
      if(cap)this.text(cap,x-width/2,y,cyan,this.font,'left')
      this.text(message,x+width/2,y,color,this.font,'right')
    }}
  }
  cue(pos,r,message,key='',color=white){
    const action=this.action(message,key,color)
    const {x,y}=this.position(pos,r,action.width+10,this.size+7,true)
    action.draw(x,y)
  }
  heat(pos,r,level,overheated){
    const c=this.ctx,step=this.size*.58
    const {x,y}=this.position(pos,r,step*14,20,true)
    const hot=overheated||level>=.8
    const color=hot?warning:gold
    c.save()
    c.translate(x-3.25*step,y)
    c.scale(step/7,step/7)
    // Heat waves and slanted divisions echo the ship's segmented gauges.
    c.beginPath()
    for(let i=-19;i<=-9;i+=5){
      c.moveTo(i,5)
      c.bezierCurveTo(i+4,1,i-4,-1,i,-5)
    }
    stroke(c,color,1.5)
    c.transform(1,0,-.28,1,0,0)
    c.beginPath()
    for(let i=0;i<10;i++)c.rect(7*i-2.4,-3.5,4.8,7)
    c.strokeStyle=ink
    c.lineWidth=1.5
    c.stroke()
    c.fillStyle='#60728a'
    c.fill()
    c.clip()
    c.fillStyle=color
    c.fillRect(-3.5,-4,70*level,8)
    c.restore()
  }
  vein(game,hover){
    const {ctx:c,view}=this
    const {mining:m,player:p,campaign}=game
    const rock=m.rocks.get(hover.rockId),vein=m.vein(rock.id)
    const pos=view.project(rock.x,rock.z),size=rock.r*pos.px
    const r=Math.max(24,size*1.14)
    const range=metres(distance(p,hover.hit))
    const scan=vein?.temporary&&!vein.scanned
    const status=m.obstruction(rock,hover.hit)
    const ore=vein&&MINERALS[vein.kind]
    const tint=scan||!vein?white:ore.color
    bracket(c,pos,r,status&&vein&&!scan?warning:tint,true)
    this.frame=box(pos.x,pos.y,2*r,2*r)
    this.dial.occupied.push(this.frame)
    const preview=vein?.scanned&&vein.sections&&!m.contact&&!vein.progress&&status!=='Перегрев'
    const detail=preview?vein.sections+(vein.sections===1?' секция':' секции')+'    '+ore.price+' CR/ед.':''
    this.title(pos,r,scan?'Скол':ore?.name??'Астероид',tint,range,detail)
    if(!vein||scan){
      if(!vein&&campaign.scanned[rock.id])this.cue(pos,r,'Ценной жилы нет')
      else this.cue(pos,r,'Осмотреть',game.key('alt'))
      return
    }
    if(status){
      let message=status
      if(status==='Вне дальности'){
        const gap=reach(p,hover.hit)-p.loadout.drill.range
        message=vein.scanned&&p.ship==='prototype-imprint'&&!game.blocked(p,rock,rock.id)?
          'Подлетите ещё на '+metres(gap):'Подлетите ближе'
      }
      if(vein.renewAt&&campaign.personnel?.skills.includes('survey3')){
        message='Восстановление через '+Math.max(0,Math.ceil(vein.renewAt-game.time))+' с'
      }
      if(status==='Перегрев')this.heat(pos,r,m.heat,true)
      this.cue(pos,r+(status==='Перегрев'?22:0),message,'',warning)
      return
    }
    const q=sweetSpot(pos,size,game.time)
    focus(c,q,hover.precise)
    const quantity=vein.progress?sectionYield(vein.precise,vein.progress):hover.precise?3:2
    if(vein.progress){
      // The guide moves even when the beam misses it. Only the beam's actual
      // point of contact owns the progress ring until the pilot releases it.
      const hit=m.contact?.hit
      const center=hit?view.project(hit.x,hit.z,hit.y):q
      const radius=Math.max(15,q.size+7)
      progressRing(c,center,radius,vein.progress)
      if(quantity===3){
        const dx=radius*.85+this.size
        const side=center.x+dx+this.size>view.w?-1:1
        this.text('+1',center.x+side*dx,Math.max(this.size,center.y-radius*.8),gold,this.titleFont)
      }
    }
    const gauge=m.contact||m.heat>0
    if(gauge)this.heat(pos,r,m.heat,false)
    const bottom=r+(gauge?22:0)
    if(m.free<quantity)this.cue(pos,bottom,m.free?'Руда не поместится в трюм':'Трюм полон','',warning)
    else if(!m.contact){
      if(!vein.scanned&&!vein.progress)this.cue(pos,bottom,'Осмотреть',game.key('alt'))
      else this.cue(pos,bottom,vein.progress?'Продолжить':'Бурить',game.key('fire'))
    }
  }
}
