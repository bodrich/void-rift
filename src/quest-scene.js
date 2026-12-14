import {craftBatch} from './civilian-hulls.js'
import {tripPosition} from './fleet-career.js'
import {gateTarget} from './quest-gate.js'
import {jobTarget,watchActor} from './quest-contracts.js'
import {frontierTarget} from './frontier.js'
import * as T from 'three'
import {inAtlas,signalPoint} from './quest-signals.js'
import {current,target} from './quests.js'
import {BY_ID,DOCK,START} from './sector.js'
import {distance} from './flight.js'

// Thin industrial panels and high-luminance glass share two batches even
// when a convoy, the memorial and reconstruction beacons overlap.
const cold=0x48eaff,gold=0xffb356,rose=0xff3284,steel=0x3f5871,ivory=0xc4dfec
const tau=Math.PI*2
// The gate opens in XY. Both trains start at the far (+X) shoe and
// converge at the console on -X. Navigation markers stay on the XZ deck.
export function addressLights(scene,gate,t){
  const paired=gate.address==='cinnabar'
  for(const sign of [-1,1])for(let i=0;i<34;i++){
    const u=(i+.5)/34,a=u*Math.PI*sign
    const phase=(t*.46-u+1)%1
    const signal=offset=>Math.exp(-Math.pow((phase-offset)/.046,2))
    const glow=.32+2.79*(signal(.106)+(paired?signal(.246):0))
    scene.box(BY_ID.G1.x+20.92*Math.cos(a),20.92*Math.sin(a),BY_ID.G1.z,
      .16,1.43,.39,paired?rose:cold,glow,0,a)
  }
}
export class QuestScene{
  craft=new Map()
  motion=new WeakMap()
  dropped=0
  constructor(scene){
    this.node=new T.Object3D()
    this.tint=new T.Color()
    this.group=new T.Group()
    const box=new T.BoxGeometry()
    this.hull=new T.InstancedMesh(box,new T.MeshStandardMaterial({metalness:.4,roughness:.53}),200)
    this.glass=new T.InstancedMesh(box,new T.MeshBasicMaterial(),240)
    this.hull.frustumCulled=this.glass.frustumCulled=false
    this.group.add(this.hull,this.glass)
    this.group.visible=false
    scene.add(this.group)
  }
  resetBatches(){
    this.dropped=0
    for(const m of this.group.children)m.count=0
  }
  clear(){
    this.resetBatches()
    this.group.visible=false
  }
  box(x,y,z,w,h,d,color,gain=0,angle=0,tilt=0){
    const batch=gain?this.glass:this.hull,n=this.node
    if(batch.count>=batch.instanceMatrix.count){this.dropped++;return}
    n.position.set(x,y,z);n.scale.set(w,h,d)
    n.rotation.set(0,angle,tilt,'YXZ')
    n.updateMatrix()
    batch.setMatrixAt(batch.count,n.matrix)
    batch.setColorAt(batch.count++,this.tint.setHex(color).multiplyScalar(gain||1))
  }
  place(kind,p,y,w=1,h=w,d=w,color=0xffffff,far=false){
    const key=kind+(far?'-far':'')
    let batch=this.craft.get(key)
    if(!batch){
      this.craft.set(key,batch=craftBatch(kind,far))
      this.group.add(batch)
    }
    if(batch.count>=batch.instanceMatrix.count){this.dropped++;return}
    const n=this.node
    n.position.set(p.x,y,p.z)
    n.scale.set(w,h,d)
    n.rotation.set(0,p.angle??0,0)
    n.updateMatrix()
    batch.setMatrixAt(batch.count,n.matrix)
    batch.setColorAt(batch.count++,this.tint.setHex(color))
  }
  // A render can repeat while paused. Reuse the last speed at the same
  // simulation time, then shut off the wake on the first stationary tick.
  moving(p,t){
    const prev=this.motion.get(p)
    if(prev?.time===t)return prev.moving
    const moving=!!prev&&Math.hypot(prev.x-p.x,prev.z-p.z)>.001
    this.motion.set(p,{time:t,x:p.x,z:p.z,moving})
    return moving
  }
  skiff(p,time,color,role='escort',moving=this.moving(p,time)){
    const {x,z,angle=0}=p,y=p.y??1.73+Math.cos(time*1.55+x)*.08
    this.place('skiff',p,y)
    if(role==='beacon'||role==='sensor')this.place(role,p,y)
    const s=Math.sin(angle),c=Math.cos(angle)
    this.box(x,y+(role==='beacon'?.718:.418),z,.168,.049,.109,color,role==='beacon'?1.96+Math.sin(time*5):1.6,angle)
    if(moving)for(const sign of [-1,1]){
      const q={x:x+c*sign*.57-s*.85,z:z-s*sign*.57-c*.85,angle}
      this.place('plume',q,y,.139,.139,.596,cold)
    }
  }
  marker(x,y,z,time,color){
    this.box(x,y,z,.22,.68,.22,steel)
    this.box(x,y+.32,z,.21,.08,.21,color,3)
    for(let i=0;i<8;i++){
      const a=i*tau/8+time*.25
      this.box(x+.59*Math.sin(a),y+.1,z+.59*Math.cos(a),.33,.035,.052,color,1.7,a)
    }
  }
  drawMission(g,c,t){
    const {row,step}=c,p=g.player
    for(const [i,actor] of (row.convoy?.actors??[]).entries())if(distance(p,actor)<120)
      this.skiff(actor,t,i?rose:cold)
    const q=target(g,c)
    if(!q||step.type==='archive'||distance(p,q)>120)return
    if(step.type==='capture'){
      const hold=g.questHold,lock=hold?.lock
      const d=lock?lock.drop:q,y=d.y??.22
      this.box(d.x,y,d.z,.65,.39,1,ivory,0,t*.36)
      for(const i of [-1,1])this.box(d.x+i*.25*Math.cos(t*.36),y,d.z-i*.25*Math.sin(t*.36),.096,.41,1.01,gold,1.76,t*.36)
    }else if(!g.campaign.docked)this.marker(q.x,-.8,q.z,t,gold)
    if(c.q.n===22&&row.choices.lights&&step.place==='G1'){
      const left=row.choices.lights==='left'
      for(const [i,z] of [8,0,-10].entries())this.marker(BY_ID.G1.x+(1-i)*(left?-6:6),1,BY_ID.G1.z+z,t,left?gold:cold)
    }
  }
  flush(){
    this.group.visible=false
    for(const mesh of this.group.children){
      mesh.visible=!!mesh.count
      if(mesh.visible){this.group.visible=true;mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true}
    }
  }
  update(g){
    const b=g.campaign?.quests
    if(!b)return this.clear()
    this.resetBatches()
    if(!inAtlas(g.campaign)){
      const m=g.campaign.frontier?.[g.campaign.system]?.mission,v=frontierTarget(g)
      if(v&&distance(g.player,v)<95)this.marker(v.x,1,v.z,g.time,gold)
      if(m?.actor&&distance(m.actor,g.player)<85)this.skiff(m.actor,g.time,cold,'sensor')
      return this.flush()
    }
    const t=g.time,p=g.player,c=current(g),cases=b.cases
    const done=id=>cases[id]?.status==='done'
    const choices=id=>cases[id]?.choices??{}
    const {ending,cup}=choices('Q024')
    for(const trip of g.campaign.personnel?.trips??[]){
      const o=tripPosition(trip)
      if(distance(o,p)<100)this.skiff(o,t,0xc793ff,'escort',o.state!=='Ожидает конвой'&&trip.elapsed>0)
    }
    const job=jobTarget(g),actor=g.campaign.extras?.contract?.actor
    if(job&&distance(job,p)<95)this.marker(job.x,.2,job.z,t,0xff9966)
    if(actor&&distance(actor,p)<100)this.skiff(actor,t,0xff9966)
    const gate=gateTarget(g)
    if(gate&&distance(gate.pos,p)<96)this.marker(gate.pos.x,1,gate.pos.z,t,0x78ffcc)
    if(gate?.index===14&&distance(p,BY_ID.G1)<110){
      addressLights(this,g.campaign.extras.gate,t)
    }
    if(c)this.drawMission(g,c,t)
    for(const site of g.points){
      if(site.type!=='patrol'&&site.type!=='gate')continue
      const q=signalPoint(site.id)
      if(distance(q,p)<90){
        this.marker(q.x,.5,q.z,t,cold)
        this.box(q.x,.1,q.z,.74,.2,.44,ivory)
        this.box(q.x,1.2,q.z,.049,1.5,.049,steel)
        this.box(q.x,2,q.z,.148,.148,.148,rose,2+Math.sin(5*t))
      }
    }
    if(distance(p,DOCK)<120){
      const {x,z}=DOCK
      if(done('Q001')&&cup!=='ada'){
        this.box(x+2,-.59,z+3.19,.09,.7,.08,steel)
        this.box(x+2,-.21,z+3.19,.27,.35,.27,ivory)
        this.box(x+2,-.08,z+3.19,.28,.06,.28,gold,2)
        this.box(x+2.17,-.2,z+3.19,.12,.17,.06,ivory)
      }
      if(done('Q024')&&ending==='open'){
        for(let i=0;i<9;i++){
          const phase=(t-(b.epilogue??0)+18)%9
          const u=x-4.8+i*.94
          this.box(u,-.74,z-3.22,.84,.49,.35,steel)
          this.box(u,-.48,z-3.22,.64,.05,.28,gold,phase*2>=i?2.96:.24)
        }
      }else if(done('Q024')&&ending==='quiet')this.marker(x-5,-.16,z-3.3,t,gold)
      if(done('Q033')){
        for(let i=0;i<15;i++)this.box(x+i%5*.2,-.63,z+3.37+Math.floor(i/5)*.19,.06,.27,.06,i===7?rose:cold,1.54)
      }
      if(choices('Q036').drone==='panel'||done('Q040')||done('Q020')&&!done('Q023')){
        const a=t*.29
        this.skiff({x:x+Math.cos(a)*8,z:z+Math.sin(a)*5,angle:Math.atan2(-8*Math.sin(a),5*Math.cos(a))},t,rose,'escort',true)
      }
    }
    if(done('Q024')&&ending==='watch'){
      const actor=watchActor(g)
      if(distance(actor,p)<100)this.skiff(actor,t,choices('Q022').lights==='left'?gold:cold,'sensor',true)
    }
    if(choices('Q034').lamp==='light'&&distance(p,START)<65)this.marker(START.x,-.6,START.z,t,gold)
    if(distance(p,BY_ID.B1)<100){
      const {x,z}=BY_ID.B1
      if(done('Q031'))for(let i=-3;i<=3;i++){
        const h=.39+.23*Math.cos(i*3.81)
        this.box(x+i*.26,-5.69+h*.5,z+3.35,.11,h,.13,0x75ffac,1.4,0,i*.07)
      }
      if(done('Q067'))for(let i=-3;i<=3;i++)for(let j=0;j<4;j++)
        this.box(x+i*.37,-6.3+j*.29,z-2.6,.34,.27,.13,(i+j)%2?gold:cold,1.25)
    }
    if(distance(p,BY_ID.B3)<110){
      const {x,z}=BY_ID.B3
      if(done('Q019'))for(let i=0;i<9;i++)
        this.box(x+6.72,-6.18+i*.19,z+1.2,i===8?.92:.67,.12,.13,i===8?gold:cold,1.5)
      if(choices('Q043').vent==='fast'&&done('Q043'))this.marker(x+5,-4,z-3,t,rose)
      if(done('Q061'))for(let i=0;i<6;i++)
        this.box(x-3,-5,z-1.5+i*.42,.64,.17,.2+(i%2)*.11,i%2?cold:ivory,i%2?1.8:0,t*.4)
      if(done('Q046'))for(let i=0;i<15;i++)if(choices('Q046').sunset==='band'||i%3)
        this.box(x-5+i*.75,-5,z-2,.68,.25,.2,gold,2.7)
      if(done('Q042'))for(let i=-7;i<=7;i++){
        const bird=choices('Q042').statue==='bird'
        this.box(x+i*.5,-4+(bird?Math.sin(Math.abs(i)*.5):i*.1),z+7,.52,.27,.42,ivory,0,0,bird?Math.sign(i)*.3:0)
      }
    }
    if(distance(p,BY_ID.B4)<100){
      const {x,z}=BY_ID.B4
      if(done('Q052')){
        this.box(x-5,-4,z+1,.78,.21,.8,ivory)
        this.box(x-5,-3.4,z+1,.11,1,.11,steel)
        this.box(x-5,-3.05,z+1,.88,.16,.21,rose,2.4,t*1.8,.41)
      }
      if(done('Q053'))for(const u of choices('Q053').heirs==='one'?[0]:[-1,1]){
        this.box(x+u,-4.5,z+5,1.43,.6,.71,steel)
        this.box(x+u,-4.1,z+5,1.37,.36,.62,gold,1.45)
      }
      if(done('Q054'))for(let i=0;i<2;i++){
        const a=t/(i?3:2),r=11+i*1.5
        this.skiff({x:x+Math.sin(a)*r,z:z+Math.cos(a)*r,y:1.7,angle:a+Math.PI/2},t,i?cold:gold,'escort',true)
      }
    }
    if(done('Q045')&&distance(p,BY_ID.P1)<95){
      const {x,z}=BY_ID.P1,side=choices('Q045').support==='left'?-1:1
      for(let i=-6;i<=6;i++){
        this.box(x+i,2.6,z,.94,.23,1.03,steel)
        this.box(x+i,2.76,z+side*.45,.74,.06,.11,i%2?gold:cold,1.6)
      }
      this.skiff({x:x-side*(8+7*Math.cos(t*.22)),y:3.32,z:z+side*.77+5*Math.sin(t*.22),angle:Math.atan2(side*7*Math.sin(t*.22),5*Math.cos(t*.22))},t,gold,'escort',true)
    }
    if(done('Q055')&&choices('Q055').beacon==='save'&&distance(p,BY_ID.B4)<100)this.marker(BY_ID.B4.x,-2,BY_ID.B4.z+14,t,gold)
    if(done('Q026')&&choices('Q026').exhibit==='mark'&&distance(p,BY_ID.Y1)<100)
      this.marker(BY_ID.Y1.x,-1.5,BY_ID.Y1.z-22,t,gold)
    if(done('Q069')&&distance(p,BY_ID.Y5)<78){
      const o=g.rocks.find(r=>r.id==='Y5-1')
      if(o)this.marker(o.x,-.5,o.z-2,t,cold)
    }
    for(const [id,x,z] of [['Q066',0,0],['Q071',0,choices('Q071').pointer==='north'?-23:23]]){
      const site=BY_ID[id==='Q066'?'Y2':'Y7']
      if(done(id)&&distance(p,site)<100)this.marker(site.x+x,-2,site.z+z,t,cold)
    }
    for(let i=1;i<=8;i++){
      const id='Q0'+(56+i),o=BY_ID['P'+i]
      if(distance(p,o)>90)continue
      const {x,z}=o,a=choices(id)
      if(!done(id)){
        const phase=(t+i*2.73)%9
        if(phase<1.15)this.box(x+.82,-2.34,z-.67,.32,.13,.18,gold,2.5*Math.sin(phase*Math.PI/1.15)**2)
        continue
      }
      // Lights are a persistent consequence of the chosen repair.
      if(i===1&&a.toy==='light'||i===4&&a.reply&&a.reply!=='wait'||i===6&&a.trace==='keep'){
        for(let j=-4;j<=4;j++)this.box(x+j*.38,-2.28,z-.67,.28,.13,.18,cold,1.56+.21*Math.cos(t-j*.56))
      }
      if(i===1&&a.toy==='light')this.box(x,-2,z,.3,.3,.6,gold,1.6+Math.sin(t*5))
      if(i===2)for(let j=0;j<14;j++)this.box(x+5.1+Math.cos(j),-2,z+Math.sin(j),.14,a.garden==='shade'?.2:.83,.13,0x51ff9a,1.6)
      if(i===3)for(let j=-2;j<=2;j++)this.box(x+j*1.1,-2,z+4,.21,.4,.21,gold,2)
      if(i===4)for(let j=0;j<7;j++)this.box(x-3+j,-4,z+3,.52,.08,a.reply==='wait'?.52:.16,rose,1.5+Math.sin(t+j))
      if(i===6&&a.trace==='keep')for(let j=0;j<60;j++){
        const angle=j*tau/60
        this.box(x+Math.cos(angle)*5,-2,z+Math.sin(angle*2)*2,.11,.11,.11,cold,1.8+Math.sin(3*t+angle))
      }
      if(i===7)for(let j=-5;j<=5;j++)this.box(x+j*.44,-3,z-7+Math.abs(j)*(a.relief==='home'?.34:-.34),.25,.12,.18,cold,2)
    }
    this.flush()
  }
}
