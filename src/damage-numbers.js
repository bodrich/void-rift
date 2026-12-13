import {clamp} from './flight.js'
import {box,overlaps} from './hud-layout.js'

// An accent for a single hard hit, independent of equipment and burst totals.
const HEAVY_HIT=80
const shield={color:'#55f5ff',top:'#bdfbff',bottom:'#1ebdff',edge:'#308a90',size:.92,life:.925}
const hull={color:'#eeff47',top:'#f9ffb7',bottom:'#ffcd30',edge:'#858f28',size:1,life:.925}
const heavy={color:'#ff338c',top:'#ffe0ed',bottom:'#ff338c',edge:'#8f1c4e',size:1.55,life:1.235}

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
const ease=t=>1-(1-Math.min(1,t))**3

// Stay close to the contact. At the top of the screen fan out sideways
// before using the space below the target. Keep later HUD pins clear too.
export function numberPosition(view,dial,cursor,{b,tag,visible,dx,rise,width,height}){
  const {w,h}=view
  const above=tag&&tag.bottom<=b.top&&b.top-tag.bottom<60&&tag.right>b.left&&tag.left<b.right
  const top=above?tag.top:b.top
  const x=b.x+dx,y=top-height*.5-8-rise
  const side=dx<0?-1:1
  const low=b.bottom+height*.5+9+rise*.35
  const reticle=box(cursor.x,cursor.y,40,40)
  let best,score=Infinity
  const positions=[[x,y],[x,y-height],[x+side*width,y],[x-side*width,y],
    [b.right+width*.55,b.y-rise],[b.left-width*.55,b.y-rise],[x,low],[x,low+height]]
  if(above)positions.push([tag.left-width/2-5,y],[tag.right+width/2+5,y],
    [b.x,tag.bottom+height/2+4],[b.left-width*.55,b.y],[b.right+width*.55,b.y])
  for(const [cx,cy] of positions){
    const spot=box(clamp(cx,width/2+5,w-width/2-5),clamp(cy,height/2+5,h-dial.footer-height/2-5),width,height)
    let cost=Math.hypot(spot.x-x,spot.y-y)
    if(overlaps(spot,b)||overlaps(spot,reticle))cost+=400
    if(visible.some(other=>other.b!==b&&overlaps(spot,other.b)))cost+=240
    for(const rect of dial.occupied)if(overlaps(spot,rect))cost+=600
    if(cost<score){best=spot;score=cost}
    if(!cost)break
  }
  dial.occupied.push(best)
  return best
}

export class DamageNumbers{
  items=[]
  clear(){this.items.length=0}

  hit({target,shot,absorbed,loss}){
    if(!shot.friend||target.kind==='player')return
    if(absorbed>1e-7)this.add(target,shot,absorbed,shield)
    if(loss>1e-7)this.add(target,shot,loss,loss>=HEAVY_HIT?heavy:hull)
  }

  add(target,shot,amount,style){
    // Sum rapid ticks before rounding. The window starts on the first hit,
    // so sustained fire still produces a sequence of distinct numbers.
    const active=this.items.filter(n=>n.target===target)
    const burst=active.find(n=>n.style===style&&n.age<.145)
    if(burst){
      burst.amount+=amount
      burst.shape=null
      return
    }
    if(active.length===3)this.items.splice(this.items.indexOf(active.shift()),1)
    const lane=[0,-1,1].find(i=>active.every(n=>n.lane!==i))
    if(this.items.length===36)this.items.shift()
    // A split signal can be struck far away from the centre of its hull.
    const anchor=target.boss?{x:shot.x,z:shot.z}:target
    this.items.push({target,anchor,amount,style,lane,age:0})
  }

  update(dt){
    for(let i=this.items.length-1;i>=0;i--){
      const n=this.items[i]
      n.age+=dt
      if(n.age>=n.style.life)this.items.splice(i,1)
    }
  }

  draw(c,view,dial,visible,cursor){
    if(!this.items.length)return
    const base=clamp(Math.min(view.h*.032,view.w*.046),16,34)
    const dpr=c.getTransform().a
    for(const n of this.items){
      const {target,anchor,age,style,lane}=n
      const contact=visible.find(item=>item.e===target)
      let b=contact?.b
      if(!b){
        // Keep the finishing hit alive after the mesh returns to its pool.
        if(target.hp>0&&!target.boss)continue
        const p=view.project(anchor.x,anchor.z)
        if(p.behind||p.x<0||p.x>view.w||p.y<0||p.y>view.h)continue
        const r=clamp(p.px*(target.r??1),8,view.h*.13)
        b=box(p.x,p.y,r*2,r*2)
      }
      const shape=n.shape??=outline(n.amount)
      const u=age/style.life,reduced=view.reducedMotion
      const fade=smooth((u-.692)/.308),rise=reduced?0:ease(u/.225)
      const height=base*style.size
      const dx=lane*base*(reduced?2.5:1.7+rise*.85+u*.6)
      const dy=reduced?0:base*(rise*.8+u*1.6+.5*fade)
      const location=numberPosition(view,dial,cursor,{b,tag:contact?.tag,visible,dx,rise:dy,
        width:(shape.width+14)*height/32+5,height:height*1.31+5})
      paint(c,shape,style,location,height,u,fade,reduced,dpr)
    }
  }
}

function paint(c,{path,width},style,spot,height,u,fade,reduced,dpr){
  const large=style===heavy
  const bounce=u<.085?.43+.77*ease(u/.085):1+.2*Math.exp(-(u-.085)*16)*Math.cos((u-.085)*22)
  const scale=height/32*(reduced?1:bounce*(1-.19*fade))
  const split=reduced?0:1-smooth(u/.138)
  c.save()
  c.translate(spot.x,spot.y)
  c.scale(scale,scale)
  c.globalAlpha=(1-fade)*smooth(u/.035)
  c.rotate(large?-.063:-.036)
  c.transform(1,0,-.234,1,0,0)
  c.translate(-width*.5,-16)
  c.lineJoin='round'

  function ink(x,y,fill,stroke,line){
    c.save();c.translate(x,y)
    if(line){c.lineWidth=line;c.strokeStyle=stroke;c.stroke(path)}
    c.fillStyle=fill;c.fill(path,'evenodd');c.restore()
  }
  c.shadowColor=style.color+'aa'
  c.shadowBlur=8.4*dpr*scale
  ink(0,1.1,'#0a071d','#08081b',large?3.1:3.7)
  c.shadowBlur=0
  if(split){
    c.save();c.globalAlpha*=.89*split
    ink(-6*split,-.75,'#00faff')
    ink(6*split,1,'#ff1262')
    c.restore()
  }
  ink(0,2.05,style.edge)
  const gradient=c.createLinearGradient(0,0,0,32)
  gradient.addColorStop(0,style.top)
  gradient.addColorStop(.62,style.color)
  gradient.addColorStop(1,style.bottom)
  ink(0,0,gradient,style.top,.65)
  if(!reduced&&u<.215){
    c.save();c.globalAlpha*=.91*(1-smooth((u-.045)/.17))
    ink(0,0,'#ffffff');c.restore()
  }
  if(large){
    c.fillStyle=style.color
    c.fillRect(-10,22,19,1.35);c.fillRect(width-8,8,16,1.1)
    c.fillRect(-1,35,17,1.4);c.fillRect(18,35,3,1.4)
  }
  if(!reduced&&(split>.025||fade>.09)){
    for(const y of [8,21,26]){
      c.save();c.beginPath();c.rect(-24,y,width+48,1.35+split*1.58);c.clip()
      ink((split*6+fade*10)*(y===21?-1:1),0,y===8?'#edffff':style.color)
      c.restore()
    }
  }
  c.restore()
}
