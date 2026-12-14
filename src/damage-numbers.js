import {clamp} from './flight.js'
import {box,overlaps,nearbySlot,pinLeader} from './hud-layout.js'

// An accent for a single hard hit, independent of equipment and burst totals.
const HEAVY_HIT=80
const ink='#070A18'
const shield={color:'#38F5FF',top:'#E5FEFF'}
const hull={color:'#FF398D',top:'#FFE1F1'}
const epsilon=1e-9

export const damageText=n=>String(Math.round(n)||'<1')
export function losses(hit){
  const parts=[]
  if(hit.absorbed>0)parts.push({amount:hit.absorbed,style:shield})
  if(hit.loss>0)parts.push({amount:hit.loss,style:hull,double:!!hit.heavy})
  return parts
}

// Both gauges use the same stencil, independent of the installed fonts.
export function lossSign(c,x,y,size,{style,double}){
  const r=size/2
  c.save()
  c.translate(x,y)
  c.lineJoin='round'
  c.beginPath()
  if(style===shield){
    c.moveTo(0,-r);c.lineTo(r,0);c.lineTo(0,r);c.lineTo(-r,0);c.closePath()
  }else{
    for(const center of double?[-.86,.86]:[0]){
      const u=center*r,w=double?.63*r:r
      c.moveTo(u-w,.61*r);c.lineTo(u-w*.48,-.61*r)
      c.lineTo(u+w,-.61*r);c.lineTo(u+w*.48,.61*r);c.closePath()
    }
  }
  const line=Math.max(1.7,size*.155)
  c.strokeStyle=ink;c.lineWidth=4+(style===shield?line:0);c.stroke()
  c.shadowBlur=3*c.getTransform().a;c.shadowColor=style.color
  if(style===shield){c.strokeStyle=style.color;c.lineWidth=line;c.stroke()}
  else{c.fillStyle=style.color;c.fill()}
  c.restore()
}

// The cut corners and diagonal strokes are drawn on a 32-unit cap height.
const lettering=[
  [26,'M6 0H23L26 3V26L20 32H3L0 29V6ZM9 7L8 8V24L9 25H17L18 24V8L17 7Z'],
  [15,'M0 6L8 0H15V32H6.5V9H0Z'],
  [25,'M0 5L5 0H22L25 3V14L21 18L8 22V25H25V32H0V20L4 16L17 12V7H8V10H0Z'],
  [25,'M0 0H22L25 3V12L21 16L25 19V27L20 32H0V25H16L17 24V20L16 19H6V13H16L17 12V7H0Z'],
  [27,'M0 13L11 0H19L8 14V17H16V10L24 4V17H27V24H24V32H16V24H0Z'],
  [25,'M0 0H25L23 7H8V12H22L25 15V27L20 32H0V25H16L17 24V19H0Z'],
  [26,'M6 0H26L23 7H10L8 9V12H23L26 15V27L21 32H3L0 29V6ZM8 19V25H17L18 24V19Z'],
  [25,'M0 0H25V8L14 32H5L17 7H0Z'],
  [26,'M5 0H23L26 3V12L22 16L26 19V27L21 32H3L0 29V20L4 16L0 13V5ZM8 6.5V13H18V6.5ZM8 19V25.5H18V19Z'],
  [26,'M5 0H23L26 3V26L20 32H0L3 25H16L18 23V20H3L0 17V5ZM9 7L8 8V13H18V7Z']
]

function outline(amount){
  const path=new Path2D()
  let width=0
  const value=Math.round(amount)
  // A fractional remainder on the last plate should never read as zero.
  if(!value){
    path.addPath(new Path2D('M19 5V12L8 16L19 20V27L0 19V13Z'))
    width=22
  }
  for(const n of String(value||1)){
    const [w,d]=lettering[n]
    path.addPath(new Path2D(d),new DOMMatrix().translate(width,0))
    width+=w+3.2
  }
  return {path,width:width-3.2}
}

function smooth(t){
  t=clamp(t,0,1)
  return t*t*(3-2*t)
}
// Keep one side for the whole burst. Adjacent rows can stack away from the
// ship, but a completely obstructed contact must skip this frame.
export function numberPosition(view,dial,cursor,{b,tag,visible,side,rise=0,width,height}){
  const {w,h}=view
  const top=tag&&tag.bottom<=b.top&&b.top-tag.bottom<60&&tag.right>b.left&&tag.left<b.right?tag.top:b.top
  const avoid=box(cursor.x,cursor.y,48,48)
  const sides=new Set([side,'top','left','right','bottom'])
  sides.delete(undefined)
  for(let row=0;row<3;row++){
    for(const edge of sides){
      const vertical=edge==='top'||edge==='bottom'
      const offset=9+row*(height+2)
      for(const shift of [0,-1,1,-2,2]){
        let x=b.x,y=b.y-rise
        if(vertical){
          x+=shift*(width*.52+3)
          y=(edge==='top'?top-offset-height/2:b.bottom+offset+height/2)-rise
        }else{
          x=edge==='left'?b.left-9-width/2:b.right+9+width/2
          y+=(shift+row)*(height+2)
        }
        if(vertical&&Math.abs(x-b.x)>(b.right-b.left)*.5+width*.5+5)continue
        const spot=box(x,y,width,height)
        if(spot.left<3||spot.top<3||spot.right>w-3||spot.bottom>h-dial.footer-3||
          overlaps(spot,b)||overlaps(spot,avoid)||tag&&overlaps(spot,tag)||
          visible.some(other=>overlaps(spot,other.b))||dial.occupied.some(r=>overlaps(spot,r)))continue
        spot.side=edge
        dial.occupied.push(spot)
        return spot
      }
    }
  }
}

export function rowAlpha(n){
  const fade=smooth((n.quiet-(n.heavy?1.5:1.25))/.3)
  return (1-fade)*smooth(n.age/.06)
}

export class DamageNumbers{
  items=[]
  clear(){this.items.length=0}

  hit({target,shot,absorbed=0,loss=0}){
    if(!shot.friend||target.kind==='player'||!(absorbed>0||loss>0))return
    const active=this.items.filter(n=>n.target===target&&!n.finished)
    let row=active.at(-1)
    if(!row||row.age>=.8-epsilon){
      if(active.length===3)this.items.splice(this.items.indexOf(active[0]),1)
      const anchor=target.boss?{x:shot.x,z:shot.z}:{x:target.x,z:target.z}
      row={target,anchor,age:0,absorbed:0,loss:0,heavy:false,side:row?.side,focus:row?.focus}
      this.items.push(row)
    }
    if(absorbed>0)row.absorbed+=absorbed
    if(loss>0)row.loss+=loss
    row.heavy||=loss>=HEAVY_HIT
    row.quiet=0
    row.shapes=null
    if(target.hp<=0){
      for(const n of [...active,row]){
        if(!target.boss)n.anchor={x:target.x,z:target.z}
        n.finished=true
      }
    }
    if(this.items.length>36){
      const expired=this.items.find(n=>n.offscreen)??this.items.find(n=>!n.focus)??this.items[0]
      this.items.splice(this.items.indexOf(expired),1)
    }
  }

  update(dt){
    for(let i=this.items.length-1;i>=0;i--){
      const n=this.items[i]
      n.age+=dt;n.quiet+=dt
      if(n.quiet>=(n.heavy?1.8:1.55)-epsilon)this.items.splice(i,1)
    }
  }

  draw(c,view,dial,visible,cursor){
    if(!this.items.length)return
    const base=clamp(Math.min(view.h*.029,view.w*.04),15,32)/1.5
    const focus=visible.find(o=>o.focus)?.e
    // Reserve current values first, and keep the selected contact in front.
    const rows=[...this.items].reverse().sort((a,b)=>Number(b.target===focus)-Number(a.target===focus))
    for(const n of rows){
      const {target,anchor,age}=n
      const contact=!n.finished&&!target.boss&&visible.find(item=>item.e===target)
      n.focus=target===focus
      n.offscreen=!contact
      let b=contact?.b
      if(!b){
        if(!n.finished&&!target.boss&&target.hp>0)continue
        const p=view.project(anchor.x,anchor.z)
        if(p.behind||p.x<0||p.x>view.w||p.y<0||p.y>view.h)continue
        n.offscreen=false
        const r=target.boss?9:clamp(p.px*(target.r??1),8,view.h*.13)
        b=box(p.x,p.y,r*2,r*2)
      }
      const parts=n.shapes??=losses(n).map(part=>{
        const shape=outline(part.amount)
        return {...part,shape,advance:(part.double?1.2:1)*(shape.width/32+(part.double?1.55:1.09))}
      })
      const width=parts.reduce((sum,p)=>sum+p.advance*base,0)+6*parts.length
      const height=base*(n.heavy?1.2:1)+6
      const rise=view.reducedMotion?0:4*smooth(age/.06)
      let spot=numberPosition(view,dial,cursor,{b,tag:contact?.tag,visible,side:n.side,rise,width,height})
      if(!spot&&n.focus){
        const reach=base*4.5
        spot=nearbySlot(dial,view.w,view.h,b,width,height,(x,y)=>{
          const dx=Math.max(0,b.left-x,x-b.right),dy=Math.max(0,b.top-y,y-b.bottom)
          if(dx*dx+dy*dy>reach*reach)return Infinity
          return (x-b.x)**2+(y-b.y)**2
        })
      }
      if(!spot)continue
      if(spot.side)n.side=spot.side
      c.save()
      c.globalAlpha=rowAlpha(n)
      if(!spot.side||Math.hypot(spot.x-b.x,spot.y-b.y)>Math.max(b.right-b.left,b.bottom-b.top)*.6+base*3.6)
        pinLeader(c,dial,view.w,view.h,b.x,b.y,spot.x,spot.y,'#d3f5ffad')
      let x=spot.left+3
      for(const part of parts){
        paint(c,part,x,spot.y,base*(part.double?1.2:1))
        x+=base*part.advance+6
      }
      c.restore()
    }
  }
}

function paint(c,part,x,y,height){
  const {shape,style,double}=part
  const sign=height*.76
  lossSign(c,x+sign*(double?.77:.5),y,sign,part)
  c.save()
  c.translate(x+height*(double?1.45:1),y-height/2)
  c.transform(height/32,0,-.13*height/32,height/32,0,0)
  c.lineJoin='round'
  c.lineWidth=4*32/height;c.strokeStyle=ink;c.stroke(shape.path)
  const gradient=c.createLinearGradient(0,0,0,32)
  gradient.addColorStop(0,style.top)
  gradient.addColorStop(.85,style.color)
  c.fillStyle=gradient;c.fill(shape.path,'evenodd')
  c.restore()
}
