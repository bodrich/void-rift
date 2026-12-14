import * as T from 'three'
import {craftMetal} from './service-craft.js'
import {spans,vanes,blade,drum,membrane,rigging} from './signal-hulls.js'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {activeGate,arm,gapAngle,isOpen,polar,sectorAngle,signalPose,splitOffset,stonePositions,scanPath} from './signals.js'
import {heading,clamp} from './flight.js'
import {CHART_SCALE} from './sector.js'

const navy=0x3b455d,titan=0x8493ae,shell=0xe4d2b5,carbon=0x181629
const rose=0xff3865,gold=0xffa434,blue=0x4addff,green=0x5ffff0,violet=0xba6afa
const tau=Math.PI*2
// The original and all its reflections share geometry. All cues below use
// the simulation clock, so a frozen frame can be redrawn from any angle.
export class SignalScene extends T.Group{
  pen=new T.Object3D()
  tint=new T.Color()
  constructor(){
    super()
    const metal=new T.MeshStandardMaterial({metalness:.25,roughness:.59})
    // Spill from the powered gantries keeps the dark side legible against
    // space when the sun is behind the deck or artificial lights are off.
    metal.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * .46;')
    }
    const glass=new T.MeshBasicMaterial()
    const foil=new T.MeshBasicMaterial({transparent:true,opacity:.31,depthWrite:false,side:T.DoubleSide})
    const cube=new T.BoxGeometry()
    foil.forceSinglePass=true
    const batch=(geometry,material,capacity)=>{
      const m=new T.InstancedMesh(geometry,material,capacity)
      m.instanceMatrix.setUsage(T.DynamicDrawUsage)
      m.frustumCulled=false
      this.add(m)
      return m
    }
    this.frame=batch(new RoundedBoxGeometry(1,1,1,1,.067),metal,512)
    this.light=batch(cube,glass,640)
    this.sail=batch(membrane(),foil,16)
    this.masts=batch(rigging(),craftMetal,16)
    this.blades=spans.map(span=>batch(blade(span),craftMetal,3))
    this.drum=batch(drum(),craftMetal,2)
    this.crystal=batch(new T.IcosahedronGeometry(1,1),metal,12)
    this.barrier=batch(cube,new T.MeshBasicMaterial({transparent:true,opacity:.16,depthWrite:false}),128)
    this.visible=false
  }
  put(m,x,y,z,w,h,d,color,angle=0,roll=0,power=1){
    if(m.count===m.instanceMatrix.count){this.dropped++;return}
    const p=this.pen
    p.position.set(x,y,z)
    p.rotation.set(0,angle,roll,'YXZ')
    p.scale.set(w,h,d)
    p.updateMatrix()
    m.setMatrixAt(m.count,p.matrix)
    m.setColorAt(m.count++,this.tint.setHex(color).multiplyScalar(power))
  }
  arc(p,r,angle,length,n,color,height=0,width=.12,gain=1){
    for(let j=0;j<n;j++){
      const a=angle+length*((j+.5)/n-.5),q=polar(p,a,r)
      this.put(this.light,q.x,height,q.z,r*length/n*.89,width,width,color,a,0,gain)
    }
  }
  beacon(p,t,color){
    this.put(this.frame,p.x,.19,p.z,.61,1.9,.61,navy,t)
    this.put(this.light,p.x,.84,p.z,.23,3,.23,color,t,0,3.2)
    this.arc(p,1.1,t,tau,12,color,.63,.074,1.94)
    this.arc(p,2.5+.29*Math.sin(t*2),-t*.1,tau,21,color,-.43,.055)
  }
  gates(s){
    for(let i=0;i<3;i++){
      const angle=sectorAngle(s,i),q=polar(s,angle,s.radius)
      const current=i===(s.id===0?activeGate(s):s.sequence[s.step])
      const color=current?green:violet
      this.arc(s,s.radius,angle,1.04,16,color,-.4,current?.19:.08,current?2.84:.67)
      for(const sign of [-1,1]){
        const tip=polar(s,angle+sign*.47,s.radius)
        this.put(this.light,tip.x,.36,tip.z,.11,current?3:1,.15,color,angle,0,2)
      }
      const n=[4,3,2][i]
      if(n===2){
        for(const a of [-.36,.36])this.put(this.light,q.x+a,1,q.z,.16,.14,1.69,color,0,0,2)
      }else this.arc(q,.98,n===4?Math.PI/4:Math.PI,tau,n,color,1,.19,2)
    }
  }
  spinner(s,p,player){
    const a=s.phase===1?sectorAngle(s,activeGate(s)):gapAngle(s)
    this.put(this.crystal,p.x,.6,p.z,2.46,1.56,2.46,titan,a,a*.18)
    const color=isOpen(s,player)?green:rose
    const radius=s.phase===1?1:.724
    for(const [kind,offset] of vanes(s.phase)){
      this.put(this.blades[kind],p.x,0,p.z,radius,1,radius,0xffffff,a+offset)
    }
    this.arc(p,2.04,a,tau,24,color,1.72,.17,2.35)
    this.arc(p,1.31,-a,tau,16,titan,1.96,.17)
    this.put(this.light,p.x,2.36,p.z,1.13,.64,1.13,color,-a,Math.PI/4,3)
    if(s.entry)return
    if(s.phase===1)this.gates(s)
    else if(!s.window){
      const reversal=s.phase===3
      if(reversal&&s.clock<2){
        // Two counts on the solid shoulder. Never flash across the gap.
        const marks=s.clock<1?1:2
        const flash=this.reduced?1.4:1.2+1.8*Math.sin(Math.PI*(s.clock%1))**2
        for(const side of [-1,1])for(let i=0;i<marks;i++){
          const yaw=a+side*(1.37+.115*i),q=polar(s,yaw,s.radius*.71)
          this.put(this.light,q.x,.63,q.z,.31,.39,2.44,gold,yaw,0,flash)
        }
      }
      for(let j=0;j<(reversal?1:2);j++){
        const start=a+(reversal?Math.PI:Math.PI/2+j*Math.PI)
        this.arc(p,s.radius*.71,start,reversal?tau-2.56:Math.PI-1.42,26,rose,.37,.19,2)
      }
      this.arc(p,s.radius*.71,a,reversal?2.5:1.4,13,green,.34,.09,1.4)
      if(!reversal)this.arc(p,s.radius*.71,a+Math.PI,1.4,13,green,.34,.09,1.4)
    }
  }
  mason(s,p,player){
    const split=splitOffset(s),open=arm(s)
    this.put(this.frame,p.x,-.45,p.z,4.04,.79,3.88,titan)
    this.put(this.frame,p.x,.071,p.z,3.61,.34,3.47,carbon)
    if(s.phase===3){
      const opened=clamp((split-4)/2,0,1)
      for(const side of [-1,1]){
        this.put(this.frame,p.x+side*1.57,.47,p.z,.41,.54,3.69,shell)
        this.put(this.light,p.x+side*1.57,.76,p.z,.17,.05,2.76,
          isOpen(s,player)?green:gold,0,0,opened*1.6)
      }
      for(let i=-2;i<=2;i++)this.put(this.frame,p.x+i*.51,.28,p.z+1.13,.38,.23,.84,titan)
    }
    this.put(this.light,p.x,.34,p.z,2.43,.24,1.13,isOpen(s,player)?green:gold,0,0,2.49)
    for(const sign of [-1,1]){
      const x=p.x+split*sign,z=p.z
      this.put(this.drum,x-sign*2.07,.21,z,1,1,1,0xffffff,sign<0?Math.PI:0)
      // Covers meet over the recessed dais when the drum is locked.
      this.put(this.frame,x-sign*3.06,1.01,z,1.892,.52,5.61,navy)
      this.put(this.light,x-sign*3.74,1.294,z,.079,.058,4.83,blue,0,0,1.84)
      for(const side of [-1,1]){
        const rail=z+side*2.174
        this.put(this.frame,p.x+sign*split*.5,-.42,rail,split,.238,.312,titan)
        this.put(this.frame,p.x+sign*split*.267,-.42,rail,split*.542,.441,.469,navy)
        this.put(this.light,p.x+sign*split*.495,-.179,rail,.27,.071,.435,gold,0,0,1.72)
      }
      const weak=s.phase===1&&sign===open||s.window
      for(let i=-4;i<=4;i++){
        this.put(this.light,x,2.18,z+i*1.17,1.19,.17,.416,weak?green:rose,0,0,weak?2.65:1.18)
      }
      if(s.phase===1&&!weak||s.phase===2&&!s.window){
        this.put(this.barrier,x,2.95,z,4.96,.15,12.57,blue)
        this.arc({x,z},3,s.clock,tau,18,blue,3,.082,1.95)
      }
    }
    if(s.entry||s.phase!==2)return
    for(const [i,r] of stonePositions(s).entries()){
      this.put(this.crystal,r.x,.27,r.z,2.46,2.27,2.94,titan,i+s.clock*.13,i)
      this.arc(r,2.7,s.clock*.4,tau,11,green,.48,.088,1.68)
    }
    if(s.window)return
    const {length:d,angle,rock,shield}=scanPath(s,player),q=polar(s,angle,d*.5)
    if(rock)this.arc(rock,shield,heading(rock,s),Math.PI,21,green,.83,.14,1.9)
    this.put(this.light,q.x,.83,q.z,.098,.09,d,gold,angle,0,1.93)
    this.arc(s,s.clock%5/5*d,angle,.64,12,gold,.8,.17,2.24)
  }
  refrain(s,p,real){
    const color=real&&s.window?green:violet,phase=s.clock%3
    this.put(this.crystal,p.x,2.4,p.z,2.09,4.89,3.56,navy,0,.09)
    for(const sign of [-1,1]){
      this.put(this.frame,p.x+sign*1.03,2.42,p.z,.63,5.29,4.81,titan,0,sign*.14)
      for(let j=0;j<8;j++){
        const y=.67+j*.52,x=p.x+sign*(1.26-j*.062)
        this.put(this.frame,x,y,p.z+2.27,.87,.36,.74,j%2?navy:carbon)
        this.put(this.light,x,y,p.z+2.65,.61,.07,.072,j%3?color:blue,0,0,2.12)
      }
      for(const end of [-1,1]){
        const yaw=Math.atan2(sign,end)+.18*Math.sin(s.clock*.61)
        const y=2.41+.15*Math.sin(s.clock*.72+end)
        this.put(this.sail,p.x,y,p.z,1,1,1,color,yaw,0,1.74)
        this.put(this.masts,p.x,y,p.z,1,1,1,0xffffff,yaw)
      }
      const lit=real&&s.phase===3&&arm(s)===sign
      this.arc(p,4.07,sign*Math.PI/2,1.05,9,lit?green:color,.37,.19,lit?3:1.36)
    }
    for(let j=0;j<6;j++){
      const hot=Math.floor(phase*2)===(real?j:5-j)
      this.put(this.light,p.x,4.2+j*.47,p.z,2-j*.26,.13,.22,hot?green:violet,0,0,hot?4:1.42)
    }
    // Overlap contiguous links for the original. Reflections retain actual
    // holes, independent of bloom, camera distance or paused redraws.
    const width=this.trailWidth
    const x=i=>p.x+(this.reduced?0:.24*Math.sin(s.clock*2-i*.48))
    for(let i=0;i<10;i++){
      if(!real&&i%4>=2)continue
      const dx=x(i+1)-x(i)
      this.put(this.light,x(i)+dx*.5,1,p.z+3+i*.8,width*(1-i*.037),width*.66,
        Math.hypot(.8,dx)+.07,blue,Math.atan2(dx,.8),0,2.22-i*.115)
    }
  }
  update(game,view){
    const s=game.signals?.active
    this.visible=false
    this.dropped=0
    for(const m of this.children){m.count=0;m.visible=false}
    if(!game.sector||game.campaign?.system&&game.campaign.system!=='atlas')return
    this.reduced=!!view?.reducedMotion
    for(const g of game.groups){
      const point=g.watch?.rally??(g.watch?.order?.type==='pole'?g.watch.order:null)
      if(point)this.beacon(point,game.time,gold)
      for(const actor of g.members??[]){
        const arrival=actor.ticket?.aid
        const entered=arrival&&!arrival.returning?arrival.until-22*CHART_SCALE:g.tactics?.deployedAt
        const age=game.time-entered
        if(!(age>=0&&age<1.1)||!actor.hp||actor.disabled)continue
        const angle=Math.atan2(actor.vx,actor.vz),length=(1-age/1.1)*(this.reduced?1.4:4.3)
        const q=polar(actor,angle+Math.PI,actor.extent+length*.5)
        this.put(this.light,q.x,.22,q.z,.18,.16,length,arrival?gold:rose,angle,0,1.8*(1-age/1.1))
      }
      const e=g.outbound
      if(!e)continue
      this.arc(e,e.r*1.32,game.time,tau,14,green,1.43,.11,2.27)
      if(e.ticket?.tow){
        const angle=Math.atan2(e.vx,e.vz)
        for(const side of [-1,1]){
          const yaw=angle+side*.39,d=e.extent+1.8
          const q=polar(e,yaw,d),link=polar(e,yaw,d*.5)
          this.put(this.light,link.x,1.72,link.z,.042,.04,d,green,yaw,0,1.2)
          this.put(this.frame,q.x,1.72,q.z,.69,.45,.94,shell,yaw)
          this.put(this.light,q.x,1.97,q.z,.44,.12,.28,gold,yaw,0,1.65+.85*Math.sin(game.time*6))
        }
      }
    }
    if(s?.phase){
      const p=signalPose(s)
      const scale=view?.project?.(p.x,p.z)?.px??12
      this.trailWidth=clamp(1.6/scale,.235,.62)
      if(s.entry>0){
        const yaw=heading(p,s.start)
        const length=clamp(s.entry*2,0,this.reduced?2:9)
        const wake=polar(p,yaw,3+length/2)
        this.put(this.light,wake.x,.49,wake.z,.38,.19,length,blue,yaw,0,Math.min(s.entry*2,1.8))
      }
      if(s.id===0)this.spinner(s,p,game.player)
      if(s.id===1)this.mason(s,p,game.player)
      if(s.id===2){
        if(s.phase===2&&!s.window)this.gates(s)
        const copies=s.phase===1?3:s.phase===3?1:0
        for(let i=0;i<copies;i++)this.refrain(s,polar(p,s.clock*.19+i*tau/3,10.9),false)
        this.refrain(s,p,true)
      }
      if(game.boss?.flash)this.arc(p,4.61-s.elapsed%1,0,tau,28,gold,1.6,.16,game.boss.flash*14)
      if(!s.entry){
        this.arc(s,47+game.player.extent,0,tau,82,s.depart?rose:blue,-1,.092,s.depart?1.64:.28)
        if(s.cooldown<1.25)this.arc(p,6.5,s.clock,tau,32,rose,.19,.08,2.4-s.cooldown)
      }
    }else if(s)this.beacon(s,game.time,green)
    for(const m of this.children){
      m.visible=m.count>0
      if(!m.visible)continue
      this.visible=true
      m.instanceMatrix.needsUpdate=m.instanceColor.needsUpdate=true
    }
  }
}
