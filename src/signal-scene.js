import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {activeGate,arm,gapAngle,isOpen,polar,sectorAngle,signalPose,splitOffset,stonePositions} from './signals.js'
import {distance,heading} from './flight.js'

const navy=0x3b455d,titan=0x8493ae,shell=0xe4d2b5,carbon=0x181629
const rose=0xff3865,gold=0xffa434,blue=0x4addff,green=0x5ffff0,violet=0xba6afa
const tau=Math.PI*2
// These four geometries are shared by the beacon, cue arcs, mirror
// ships and all three encounters. The simulation owns every cue's clock.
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
        '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * .32;')
    }
    const glass=new T.MeshBasicMaterial()
    const foil=new T.MeshBasicMaterial({transparent:true,opacity:.31,depthWrite:false,side:T.DoubleSide})
    const cube=new T.BoxGeometry()
    const sail=new T.OctahedronGeometry(1)
    const batch=(geometry,material,capacity)=>{
      const m=new T.InstancedMesh(geometry,material,capacity)
      m.instanceMatrix.setUsage(T.DynamicDrawUsage)
      m.frustumCulled=false
      this.add(m)
      return m
    }
    this.frame=batch(new RoundedBoxGeometry(1,1,1,1,.067),metal,512)
    this.light=batch(cube,glass,640)
    this.sail=batch(sail,foil,24)
    this.crystal=batch(new T.IcosahedronGeometry(1,1),metal,12)
    this.barrier=batch(cube,new T.MeshBasicMaterial({transparent:true,opacity:.16,depthWrite:false}),128)
    this.visible=false
  }
  put(m,x,y,z,w,h,d,color,angle=0,roll=0,power=1){
    if(m.count===m.instanceMatrix.count)return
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
    const a=s.phase===1?s.clock*.25:gapAngle(s)
    this.put(this.crystal,p.x,.6,p.z,2.46,1.56,2.46,titan,a,a*.18)
    const color=isOpen(s,player)?green:rose
    for(let j=0;j<3;j++){
      const start=a+tau*j/3+.8
      const n=s.phase===1?9:6
      for(let i=0;i<n;i++){
        const angle=start+i*.174,q=polar(p,angle,s.phase===1?5.4:3.73)
        this.put(this.frame,q.x,.31,q.z,.91,i%3?.78:1,.86,i%3?navy:shell,angle)
        this.put(this.light,q.x,.89,q.z,.73,.053,.094,i%3?gold:blue,angle,0,2.1)
        this.put(this.frame,q.x,-.43,q.z,.72,.51,.74,titan,angle)
        const louver=polar(p,angle,s.phase===1?5.86:4.19)
        this.put(this.frame,louver.x,.22,louver.z,.63,.47,.21,i%2?titan:carbon,angle)
        this.put(this.light,louver.x,.23,louver.z,.44,.058,.24,i%2?gold:blue,angle,0,2.6)
      }
      const axis=start+.52,q=polar(p,axis,2.75)
      this.put(this.frame,q.x,.57,q.z,1.11,1.09,s.phase===1?5.47:2.2,navy,axis)
      this.put(this.light,q.x,1.13,q.z,.11,.056,s.phase===1?5.1:2.21,gold,axis,0,2)
      for(const sign of [-1,1]){
        const rail=polar(q,axis+sign*Math.PI*.5,.47)
        this.put(this.frame,rail.x,1.1,rail.z,.21,.14,s.phase===1?4.48:2,titan,axis)
        for(let i=-2;i<=2;i++){
          const stud=polar(rail,axis,i*(s.phase===1?.78:.38))
          this.put(this.frame,stud.x,1.2,stud.z,.31,.15,.17,carbon,axis)
        }
      }
    }
    this.arc(p,2.04,a,tau,24,color,1.72,.17,2.35)
    this.arc(p,1.31,-a,tau,16,titan,1.96,.17)
    this.put(this.light,p.x,2,p.z,1.2,.64,1.2,color,-a,0,3)
    if(s.entry)return
    if(s.phase===1)this.gates(s)
    else if(!s.window){
      const reversal=s.phase===3
      if(reversal&&s.clock<2)this.arc(s,s.radius*(s.clock%1),0,tau,38,rose,.27,.19,2.3)
      for(let j=0;j<(reversal?1:2);j++){
        const start=a+(reversal?Math.PI:Math.PI/2+j*Math.PI)
        this.arc(p,s.radius*.71,start,reversal?tau-2.56:Math.PI-1.42,26,rose,.37,.19,2)
      }
      this.arc(p,s.radius*.71,a,reversal?2.5:1.4,13,green,.34,.09,1.4)
    }
  }
  mason(s,p,player){
    const split=splitOffset(s),open=arm(s)
    const bridge=Math.min(8,split*2)
    this.put(this.frame,p.x,.22,p.z,bridge,1.26,3.13,navy)
    this.put(this.frame,p.x,1,p.z,4.04,.67,3.71,titan)
    this.put(this.light,p.x,1.49,p.z,2.43,.24,1.13,s.phase===3?green:gold,0,0,2.49)
    for(const sign of [-1,1]){
      const x=p.x+split*sign,z=p.z
      this.put(this.frame,x,.13,z,3.64,1.93,11.9,navy)
      this.put(this.frame,x,1.27,z,2.47,.99,8.67,titan)
      this.put(this.frame,x,1.97,z+2.31,1.73,1.2,2.74,shell)
      this.put(this.light,x,2.54,z+2.37,1.43,.13,.79,blue,0,0,2)
      for(let i=-2;i<=2;i++){
        this.put(this.frame,x+i*.54,.25,z+5.99,.43,1.43,.32,titan)
        this.put(this.light,x+i*.54,.56,z+6.16,.27,.13,.07,gold,0,0,2.2)
        this.put(this.frame,x,1.75,z-2+i*.57,1.79,.29,.39,shell)
        this.put(this.light,x,1.91,z-2+i*.57,1.31,.07,.06,blue,0,0,1.65)
      }
      const weak=s.phase===1&&sign===open||s.window
      for(let i=-5;i<=5;i++){
        this.put(this.frame,x+sign*1.31,1.12,z+i,1.57,.84,.83,i%3?carbon:gold)
        this.put(this.light,x+sign*1.31,1.57,z+i,.75,.067,.12,weak?green:rose,0,0,2)
        this.put(this.frame,x-sign*1.51,.54,z+i,.82,.82,.45,shell,0,sign*.47)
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
    const d=distance(s,player),angle=heading(s,player),q=polar(s,angle,d*.5)
    this.put(this.light,q.x,.83,q.z,.098,.09,d,gold,angle,0,1.93)
    this.arc(s,Math.max(1,s.clock%5/5*d),angle,.64,12,gold,.8,.17,2.24)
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
        const y=2.01+Math.sin(s.clock*1.6+end)*.48,x=p.x+sign*3.13,z=p.z+end*2.42
        this.put(this.sail,x,y,z,2.53,4.9,.2,color,end*sign*.78,-sign*.39,2.28)
        this.put(this.frame,x,y,z,.14,8.4,.24,shell,end*sign*.78,-sign*.39)
        this.put(this.light,x,y,z,.099,8.67,.094,blue,end*sign*.78,-sign*.39,2.7)
      }
      const lit=real&&s.phase===3&&arm(s)===sign
      this.arc(p,4.07,sign*Math.PI/2,1.05,9,lit?green:color,.37,.19,lit?3:1.36)
    }
    for(let j=0;j<6;j++){
      const hot=Math.floor(phase*2)===(real?j:5-j)
      this.put(this.light,p.x,4.2+j*.47,p.z,2-j*.26,.13,.22,hot?green:violet,0,0,hot?4:1.42)
    }
    for(let i=0;i<20;i++){
      if(!real&&i%4>1)continue
      this.put(this.light,p.x+.31*Math.sin(s.clock*3-i*.27),1,p.z+2.6+i*.36,.24-i*.008,.11,.49,blue,0,0,2.1-i*.083)
    }
  }
  update(game){
    const s=game.signals?.active
    this.visible=false
    if(!game.sector||game.campaign?.system&&game.campaign.system!=='atlas')return
    for(const m of this.children)m.count=0
    for(const g of game.groups){
      const point=g.watch?.rally??(g.watch?.order?.type==='pole'?g.watch.order:null)
      if(point)this.beacon(point,game.time,gold)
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
