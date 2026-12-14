import {box} from './hud-layout.js'
import {drawContacts} from './contacts.js'
import {DamageNumbers} from './damage-numbers.js'
import {RADIUS,RUSH_DURATION} from './flight.js'
import { partAt } from './systems.js'
import {FIELD_RADIUS} from './perks.js'
import {muzzle} from './traverse.js'
import {rayLimit} from './arsenal.js'
const TAU=Math.PI*2
const cyan='#37dfff', pink='#ff274a'
const bitmaps=new Map()
function halo(color) {
  if(bitmaps.has(color)) return bitmaps.get(color)
  const c=document.createElement('canvas')
  c.width=c.height=160
  const g=c.getContext('2d')
  const h=g.createRadialGradient(80,80,0,80,80,80)
  for(const [p,a] of [[0,'ff'],[.085,'c2'],[.21,'7a'],[.39,'34'],[.65,'0f'],[1,'00']]) h.addColorStop(p,color+a)
  g.fillStyle=h
  g.fillRect(0,0,160,160)
  bitmaps.set(color,c)
  return c
}
function dot(c,x,y,w,col,opacity=1,h=w) {
  c.globalAlpha=opacity
  c.drawImage(halo(col),x-w,y-h,w*2,h*2)
  c.globalAlpha=1
}
function line(c,x,y,dx,dy,col,width,opacity=1) {
  c.globalAlpha=opacity
  c.strokeStyle=col;c.lineWidth=width
  c.beginPath();c.moveTo(x,y);c.lineTo(x+dx,y+dy);c.stroke()
  c.globalAlpha=1
}
function ring(c,x,y,r,col,width,opacity=1,h=r) {
  c.strokeStyle=col;c.lineWidth=width;c.globalAlpha=opacity
  c.beginPath();c.ellipse(x,y,r,h,0,0,TAU);c.stroke()
  c.globalAlpha=1
}

// Project the actual firing lanes onto the arena. The end of a lane is
// clipped against the same asteroid that will stop the pulse.
function drawVolley(c,game,project,near){
  const salvo=game.flagship?.volley
  if(!salvo||!game.flagship.hp||game.end)return
  const u=(game.time-salvo.start)/salvo.duration
  c.save()
  for(const {x,z,angle,range,hot} of salvo.paths){
    const dx=Math.sin(angle)*range,dz=Math.cos(angle)*range
    let a=project(x,z,.46),b=project(x+dx,z+dz,.46)
    // A lane can cross the player even when one end is behind the camera.
    const hiddenOrigin=a.depth<near
    if(hiddenOrigin&&b.depth<near)continue
    if(hiddenOrigin||b.depth<near){
      const t=(near-a.depth)/(b.depth-a.depth)
      const edge=project(x+dx*t,z+dz*t,.46)
      if(hiddenOrigin)a=edge
      else b=edge
    }
    const tint=hot?'#ff993d':'#ff435f'
    c.setLineDash([7,6])
    line(c,a.x,a.y,b.x-a.x,b.y-a.y,tint,hot?2:1.3,.25+.45*u)
    c.setLineDash([])
    if(hiddenOrigin)continue
    const r=Math.max(4,a.px*(hot?.47:.29))
    dot(c,a.x,a.y,r*(1.5+u),tint,.7+u*.3)
    ring(c,a.x,a.y,r*(1.65-u),tint,1.3,.9)
  }
  c.restore()
}

// Let the two navigation lights trail aft while the damage bonus lasts,
// including the coast after the pilot releases boost.
function drawRush(c,p,project,{hero,reducedMotion}){
  const fade=Math.min(1,(RUSH_DURATION-p.rushTime)/.14,p.rushTime/.45)
  const speed=reducedMotion?0:Math.min(1,Math.hypot(p.vx,p.vz)/12)
  const length=1.2+4.6*speed
  for(const tip of hero.userData.wingtips??[]){
    const point=(dx,dz)=>{
      const v=tip.clone()
      v.x+=dx
      v.z+=dz
      v.applyMatrix4(hero.matrixWorld)
      return project(v.x,v.z,v.y)
    }
    const side=Math.sign(tip.x)*speed
    const a=point(0,0),mid=point(side*.92,length*.4)
    const b=point(side*1.1-p.omega*speed,length)
    if(a.behind||mid.behind||b.behind)continue
    const size=a.px*p.scale
    const light=c.createLinearGradient(a.x,a.y,b.x,b.y)
    light.addColorStop(0,'#fff2c9')
    light.addColorStop(.34,'#ffc570a0')
    light.addColorStop(1,'#ff903800')
    dot(c,a.x,a.y,size*1.12,'#ffac52',.35*fade)
    c.beginPath()
    c.moveTo(a.x,a.y)
    c.quadraticCurveTo(mid.x,mid.y,b.x,b.y)
    c.strokeStyle=light
    c.lineWidth=size*.46
    c.globalAlpha=.11*fade
    c.stroke()
    c.lineWidth=Math.max(1,size*.12)
    c.globalAlpha=.56*fade
    c.stroke()
  }
}

function drawPerks(c,game,project,view){
  const p=game.player,{perks}=p.loadout
  if(!perks?.size||game.end)return
  c.save()
  if(perks.has('field')){
    c.beginPath()
    for(let i=0;i<=96;i++){
      const a=i*TAU/96
      const q=project(p.x+FIELD_RADIUS*Math.sin(a),p.z+FIELD_RADIUS*Math.cos(a),.1)
      if(i)c.lineTo(q.x,q.y)
      else c.moveTo(q.x,q.y)
    }
    c.fillStyle='#695fff0b'
    c.fill()
    c.strokeStyle='#ad93ff75'
    c.lineWidth=1.5
    c.setLineDash([7,7])
    c.stroke()
    c.setLineDash([])
  }
  if(perks.has('reflect')){
    for(const t of p.turrets){
      if(!t.hp||t.blocked)continue
      const origin=muzzle(p,t),item=p.loadout.turrets[t.index]
      if(item.kind==='missile')continue
      const {range,blocker}=rayLimit(game,origin,origin.angle,item.speed*(item.kind==='laser'?1.38:1.48),.04)
      if(!blocker)continue
      const dx=Math.sin(origin.angle),dz=Math.cos(origin.angle)
      const x=origin.x+dx*range,z=origin.z+dz*range
      const nx=(x-blocker.x)/(blocker.r+.04),nz=(z-blocker.z)/(blocker.r+.04)
      const k=2*(nx*dx+nz*dz)
      const a=project(x,z,.5),b=project(x+3*(dx-k*nx),z+3*(dz-k*nz),.5)
      if(a.behind||b.behind)continue
      dot(c,a.x,a.y,9,'#74ffc5')
      line(c,a.x,a.y,b.x-a.x,b.y-a.y,'#74ffc5',1.5,.7)
    }
  }
  if(perks.has('wings')){
    for(const b of game.shots){
      if(!b.bend)continue
      const dir=Math.atan2(b.vx,b.vz),radius=Math.hypot(b.vx,b.vz)/b.bend
      let last=project(b.x,b.z,b.height)
      for(let i=1;i<=12;i++){
        const angle=dir-b.bend*Math.min(b.age,.24)*i/12
        const q=project(b.x+radius*(Math.cos(dir)-Math.cos(angle)),b.z+radius*(Math.sin(angle)-Math.sin(dir)),b.height)
        if(!last.behind&&!q.behind)line(c,q.x,q.y,last.x-q.x,last.y-q.y,'#ffe893',3,(13-i)/15)
        last=q
      }
    }
  }
  for(const {from,to,electric,until} of game.links??[]){
    const a=project(from.x,from.z,.7),b=project(to.x,to.z,.7)
    if(a.behind||b.behind)continue
    const dx=b.x-a.x,dy=b.y-a.y
    const color=electric?'#6acbff':'#ffbc72'
    c.beginPath()
    c.moveTo(a.x,a.y)
    for(let i=1;i<10;i++){
      const jitter=electric ? .036*Math.sin(i*13.7+until*8) : 0
      c.lineTo(a.x+dx*i/10-dy*jitter,a.y+dy*i/10+dx*jitter)
    }
    c.lineTo(b.x,b.y)
    c.strokeStyle=color
    c.globalAlpha=(until-game.time)/.16
    c.lineWidth=2
    c.stroke()
    c.globalAlpha*=.23
    c.lineWidth=7
    c.stroke()
  }
  for(const e of game.enemies){
    if(!(e.burnUntil>game.time||e.coldUntil>game.time))continue
    const q=project(e.x,e.z,.6)
    if(q.behind)continue
    const r=q.px*(e.r+.35)
    if(e.coldUntil>game.time)ring(c,q.x,q.y,r,'#82eaff',2,.78,r*.78)
    if(e.burnUntil>game.time)dot(c,q.x,q.y,r*1.45,'#ff701c',.78)
  }
  if(p.rushTime>0&&p.hp>0)drawRush(c,p,project,view)
  if(p.glideTime>0){
    const q=project(p.x,p.z,.4)
    ring(c,q.x,q.y,q.px*3.2,'#72ffbc',2,.5,q.px*2.4)
  }
  c.restore()
}
export class Effects {
  canvas=document.querySelector('#effects')
  ctx=this.canvas.getContext('2d')
  recoil={x:0,z:0,vx:0,vz:0}
  numbers=new DamageNumbers()
  stun=0
  marker=0
  hideUI=false
  constructor(view){
    this.view=view
    this.resize()
  }
  resize(){
    const dpr=Math.min(devicePixelRatio,1.65)
    this.canvas.width=innerWidth*dpr
    this.canvas.height=innerHeight*dpr
    this.ctx.setTransform(dpr,0,0,dpr,0,0)
  }
  clear(){
    this.ctx.clearRect(0,0,innerWidth,innerHeight)
    Object.assign(this.recoil,{x:0,z:0,vx:0,vz:0})
    this.numbers.clear()
    this.stun=0
    this.marker=0
  }
  impulse(x,z,power){
    const d=Math.hypot(x,z)
    this.recoil.vx+=power*(d>.01?x/d:.62)
    this.recoil.vz+=power*(d>.01?z/d:.78)
    const s=this.recoil,m=Math.max(1,Math.hypot(s.vx,s.vz)/14)
    s.vx/=m;s.vz/=m
  }
  emit(event,pos){
    if(event==='impact'||event==='signalImpact')this.numbers.hit(pos)
    switch(event){
      case 'muzzle':
        if(pos.friend){
          const power={rail:8.63,plasma:7.61,grenade:4.55,emp:3.22,flak:.183,swarm:.116,gatling:.274}
          this.impulse(-pos.vx,-pos.vz,power[pos.kind]??.692)
        }
        break
      case 'impact':
        if(pos.target.kind==='player'){
          if(this.stun<=0&&Number.isFinite(pos.direction)){
            this.impulse(-Math.sin(pos.direction),-Math.cos(pos.direction),pos.broken?7.1:5.9)
            this.stun=.12
          }
          break
        }
        if(this.marker>.12&&!pos.broken&&pos.target.hp>0)break
        this.accent=pos.target.hp<=0?'#ff6349':pos.broken?'#ebb4ff':pos.absorbed?'#75ebff':'#ffcd8d'
        this.marker=this.duration=pos.broken||pos.target.hp<=0?.224:.131
        break
      case 'collision':
        if(!pos.pilot)break
        this.impulse(this.view.center.x-pos.x,this.view.center.z-pos.z,5.1)
        break
      case 'blast':case 'explosion':{
        const x=this.view.center.x-pos.x,z=this.view.center.z-pos.z
        const k=13/(7+Math.hypot(x,z))
        this.impulse(x,z,(event==='blast'?(pos.blast<=2.6?1.33:6.97):13.71)*Math.min(1.11,k))
        break
      }
    }
  }
  shake(enabled){
    if(!enabled||this.view.reducedMotion)return {x:0,z:0}
    const {x,z}=this.recoil
    const limit=Math.min(1,.37/Math.max(.001,Math.hypot(x,z)))
    return {x:x*limit,z:z*limit}
  }
  update(dt){
    // The camera rig takes a directional impulse and returns to rest on
    // simulation substeps. Repeated draws of a paused frame stay aligned.
    const s=this.recoil
    s.vx-=(s.x*1310+s.vx*24.2)*dt
    s.vz-=(s.z*1230+s.vz*23.4)*dt
    s.x+=s.vx*dt
    s.z+=s.vz*dt
    this.stun=Math.max(0,this.stun-dt)
    this.marker=Math.max(0,this.marker-dt)
    this.numbers.update(dt)
  }
  draw(game,cursor,dial,autopilot=false){
    const c=this.ctx
    const {w,h}=this.view
    const p=game.player
    const project=(x,z,y=0)=>this.view.project(x,z,y)
    const center=project(p.x,p.z),px=center.x,py=center.y
    c.clearRect(0,0,w,h)
    c.globalCompositeOperation='lighter'
    c.lineCap='round'
    if(game.gate){
      // Keep the direction readable even if the portal is off camera or
      // behind the gauges. Leave the aperture and the bow unobstructed.
      const q=project(game.gate.x,game.gate.z)
      const a=Math.atan2(q.y-py,q.x-px)+(q.behind?Math.PI:0)
      const span=Math.min(center.px*5.3,Math.hypot(q.x-px,q.y-py)*.54)
      c.save()
      c.globalCompositeOperation='source-over'
      c.translate(px,py)
      c.rotate(a)
      c.shadowColor='#016bdb'
      c.shadowBlur=7
      for(const d of [-1,1]){
        line(c,span,0,-9,d*8,'#8fffff',2.8)
        line(c,span-9,0,-8,d*7,'#49eaff',2,.7)
      }
      c.restore()
      return
    }
    drawVolley(c,game,project,this.view.camera.near)
    drawPerks(c,game,project,this.view)
    for(const e of game.enemies) {
      if(e.group==='Y6'&&!this.view.reducedMotion){
        // A broken wake of crystal dust points back along the actual
        // velocity, visible even while the hull is hidden behind a rock.
        const speed=Math.hypot(e.vx,e.vz)
        for(let i=0;speed>.45&&i<18;i++){
          const age=(game.time*.41+i*.618)%1
          const d=age*1.8+e.extent/speed
          const spread=Math.sin(i*7.39)*(1.1+age*1.7)/speed
          const dust=project(e.x-e.vx*d+e.vz*spread,e.z-e.vz*d-e.vx*spread,.31+.46*Math.sin(i))
          if(!dust.behind)dot(c,dust.x,dust.y,Math.max(2.1,dust.px*.21),'#ffbd81',.55*Math.sin(age*Math.PI))
        }
      }
      if(e.disabled>0||e.gun>=.79)continue
      const group=e.classId&&game.groupsById[e.group]
      if(group&&(group.state!=='chase'||group.tactics&&e.aimReadyAt===undefined))continue
      const ship=this.view.enemies.get(e)
      for(const mount of e.turrets){
        if(!mount.hp||!ship)continue
        const remaining=e.classId?Math.max(e.gun,mount.cooldown,(e.aimReadyAt??0)-game.time):e.gun
        if(remaining>=.79)continue
        const m=ship.userData.mounts[mount.index].matrixWorld.elements
        const {x,y,px:s,behind}=project(m[12],m[14],m[13]+.14)
        if(behind)continue
        const a=1-remaining/.79
        dot(c,x,y,(.82+a*.89)*s,pink,a*.78)
        dot(c,x,y,1.86*s,pink,a,s*.097)
      }
    }
    if(p.hp>0&&p.flash){
      // Paint the edge facing the incoming contact. Leave the centre and
      // the opposite side clear even when several shield hits overlap.
      const source=project(p.x+Math.sin(p.impact),p.z+Math.cos(p.impact))
      const dx=source.x-px,dy=source.y-py
      const k=.52/Math.max(.001,Math.abs(dx)/w,Math.abs(dy)/h)
      const x=w*.5+dx*k,y=h*.5+dy*k
      const edge=c.createRadialGradient(x,y,0,x,y,Math.min(h*.609,w*.428))
      const col=p.shield>0?'#'+p.loadout.shield.color.toString(16).padStart(6,'0'):pink
      edge.addColorStop(0,col+'68')
      edge.addColorStop(.37,col+'1c')
      edge.addColorStop(1,col+'00')
      c.globalAlpha=p.flash*3.64
      c.fillStyle=edge;c.fillRect(0,0,w,h)
      c.globalAlpha=1
    }
    c.globalCompositeOperation='source-over'
    if(this.hideUI||autopilot)return
    const speed=Math.hypot(p.vx,p.vz)
    if(speed>.41){
      const bearing=project(p.x+p.vx,p.z+p.vz)
      const a=Math.atan2(bearing.y-py,bearing.x-px)
      c.save();c.translate(px,py);c.rotate(a)
      const offset=center.px*7.11*p.scale
      for(const d of [-1,1])line(c,offset,0,-7,d*6,cyan,1.5,.91)
      c.restore()
    }
    if(!game.sector&&Math.hypot(p.x,p.z)>RADIUS-6){
      c.fillStyle='#ffbc67';c.font='650 13px "Golos Text Variable", sans-serif';c.textAlign='center'
      c.fillText('ГРАНИЦА СЕКТОРА',w*.5,h*.13)
    }
    const aim=this.view.pick||this.view.aim(cursor,p)
    const main=p.primary.empty?p.primaries[1]:p.primary
    // Small bore-sight ticks show the nose direction independently of
    // turret tracking, including with the camera rolled around the ship.
    const bore=project(p.x+Math.sin(p.angle)*8.75*p.scale,p.z+Math.cos(p.angle)*8.75*p.scale,.39*p.scale)
    if(!bore.behind&&p.hp>0){
      const arc=Math.atan2(bore.y-py,bore.x-px)
      c.save();c.translate(bore.x,bore.y);c.rotate(arc)
      const color=main?.overheated?'#ff7655':main?.cooldown?'#ffbc67':'#d6fbff'
      for(const side of [-1,1]){
        line(c,1,side*2,-5,side*4,color,1.36,.84)
        line(c,-7,side*8,-3,side*2,color,1,.56)
      }
      c.restore()
    }
    const x=cursor.x,y=cursor.y
    dial.occupied=[box(x,y,48,48)]
    c.shadowColor='#092244';c.shadowBlur=3
    if(aim.target?.hp>0&&!aim.target.shield){
      const part=partAt(aim.target,aim.local)
      if(part){
        const label={turret:'ТУРЕЛЬ',engine:'ДВИГАТЕЛЬ',rcs:'МАНЕВРОВЫЙ'}[part.type]
        const ratio=part.hp/part.max
        c.font='650 12px "Golos Text Variable", sans-serif';c.textAlign='left'
        const text=label+' '+Math.ceil(ratio*100)+'%'
        const width=c.measureText(text).width
        const left=x+width+38<w?x+24:x-width-24
        const baseline=y+44<h?y+27:y-24
        dial.occupied.push(box(left+width/2,baseline-1,width+8,20))
        c.strokeStyle='#030918';c.lineWidth=3.5;c.strokeText(text,left,baseline)
        c.fillStyle=ratio>.38?'#ffe6ae':'#ff9d81'
        c.fillText(text,left,baseline)
        line(c,left,baseline+5,width,0,'#080d1b',3)
        line(c,left,baseline+5,width*ratio,0,c.fillStyle,1.6)
      }
    }
    c.shadowBlur=0
    const {selected:lock,visible}=drawContacts(c,this.view,game,cursor,aim,dial)
    dial.contacts=visible
    const col=lock?'#ffed99':'#c2fbff'
    c.shadowBlur=3
    if(main&&(main.charge||main.lock||main.heavy&&main.cooldown)){
      const fill=main.charge||main.lock||1-main.cooldown/main.cycle
      const start=-Math.PI*.5
      c.beginPath()
      c.arc(x,y,20,start,start+fill*TAU)
      c.strokeStyle=main.charge||main.lock?'#fff1af':'#ffa86c'
      c.lineWidth=main.charge?3:1.65
      c.stroke()
    }
    // The moving drill guide has its own ring. Keep just the beam's point
    // of impact visible inside it, even against a white-hot vein.
    const hover=this.view.miningView?.hover
    if(game.mining?.contact||!aim.target&&(hover?.lootId||p.loadout.drill&&hover?.rockId)){
      ring(c,x,y,3,'#031226',3)
      ring(c,x,y,1.8,'#edffff',2.3)
      c.shadowBlur=0
      return
    }
    ring(c,x,y,12,col,1.45,.83)
    ring(c,x,y,1.4,col,2.4)
    for(let i=0;i<4;i++){
      const a=i*TAU/4,dx=Math.cos(a),dy=Math.sin(a)
      line(c,x+9*dx,y+9*dy,8*dx,8*dy,col,1.5)
      if(this.marker){
        const t=this.marker/this.duration
        const gap=10.7-4.8*t,len=t*(this.duration>.2?9.1:6.3)
        line(c,x+gap*(dx-dy),y+gap*(dx+dy),len*(dx-dy),len*(dx+dy),this.accent,2.3,Math.sqrt(t))
      }
    }
    c.shadowBlur=0
  }
}
