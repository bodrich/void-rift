import {box} from './hud-layout.js'
import {drawContacts} from './contacts.js'
import {DamageNumbers} from './damage-numbers.js'
import { RADIUS } from './battle.js'
import { partAt } from './systems.js'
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
      c.fillStyle='#ffbc67';c.font='500 12px "VR Shift"';c.textAlign='center'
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
        c.font='500 11px "VR Shift"';c.textAlign='left'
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
