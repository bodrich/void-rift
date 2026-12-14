import {railDrop} from './port-routes.js'
import {particles,setCloud} from './anomaly-field.js'
import {inFrame} from './traffic.js'
import {QuestScene} from './quest-scene.js'
import {distance} from './flight.js'
import {portAxis} from './sector.js'

const steel=0x26334b,gunmetal=0x425574,ice=0x5dfaff,gold=0xffbc5c,pink=0xff487c
const hulls=['clipper','miner','surveyor','tug']
const drives=[[1.12,-3.328,.39],[.964,-2.53,.378],[0,-2.08,.302],[1.216,-2.344,.653]]
export class CivilianScene extends QuestScene{
  constructor(parent){
    super(parent)
    this.dust=Array.from({length:3},particles)
    for(const p of this.dust){parent.add(p);p.visible=false}
  }
  clear(){
    super.clear()
    for(const cloud of this.dust)cloud.visible=false
  }
  arrival(v,t,started,y,tail=1,color=ice){
    const age=t-started
    if(!(age>=0&&age<1.25))return
    const a=v.angle??0,scale=1-age/1.25
    const length=scale*(this.reduced?1.22:4.3)
    const gap=tail+length*.5
    this.box(v.x-Math.sin(a)*gap,y,v.z-Math.cos(a)*gap,.097,.091,length,color,scale*2.1,a)
  }
  convoy(v,t,i,far=false){
    const angle=v.angle,y=1.75+.088*Math.sin(t*1.3+i),s=Math.sin(angle),c=Math.cos(angle)
    const pos=(x,z)=>({x:v.x+c*x+s*z,z:v.z-s*x+c*z,angle})
    const moving=!(v.wait||v.hold||v.delay||v.status==='Уступает створ'||v.status==='Укрытие · задержка')
    const scale=i===3?4.81:1
    this.place(hulls[i],v,y,scale,scale,scale,0xffffff,far)
    if(i===0){
      for(const sign of [-1,1]){
        const q=pos(sign*3.32,-2.19+.18*Math.sin(t+sign))
        this.skiff(q,t,ice,'escort',moving)
        const lamp=pos(sign*3.83,-2.39+.18*Math.sin(t+sign))
        const phase=(t*.81+(sign===1?.5:0))%1
        const gain=this.reduced?1.7:1+1.65*Math.exp(-((phase-.28)**2)/.009)
        this.box(lamp.x,y+.37,lamp.z,far?.28:.127,.11,far?.57:.34,ice,gain,angle)
        if(moving)this.arrival(q,t,v.departedAt,y)
      }
      for(let k=0;k<6;k++){
        const q=pos(k%2?.709:-.709,1.3-1.3*Math.floor(k/2))
        if(!far)this.place('cradle',q,y)
        if(k<v.load)this.place('crate',q,y,1,1,1,v.kind==='optics'?0xaf9cff:0xff9247)
      }
    }
    if(i===1)for(let k=0;k<v.load;k++)
      this.place('lid',pos(k%2?1.083:-1.083,k<2?-.162:-1.27),y)
    if(moving)this.arrival(v,t,v.departedAt,y,-drives[i][1]*scale)
    if(moving&&!far){
      const [x,z,r]=drives[i]
      for(const sign of x?[-1,1]:[0])
        this.place('plume',pos(x*sign,z),y,r,r,r*(4.31+.15*Math.cos(t*9+sign)),ice)
    }
  }
  update(g,camera,planes,height=globalThis.innerHeight??720,reduced=false){
    const t=g.time,p=g.player,c=g.campaign,l=c.life
    this.reduced=reduced
    this.resetBatches()
    let n=0
    for(const z of g.anomalies??[]){
      const d=camera?Math.min(distance(p,z),distance(camera.position,z)):distance(p,z)
      if(d>145||n===3)continue
      const cargo=z.kind===0&&c.loot?.find(o=>!o.taken&&!o.inTransit&&distance(o,z)<z.r)
      setCloud(this.dust[n++],z,t,cargo||p,d>62,reduced)
    }
    for(;n<this.dust.length;n++)this.dust[n].visible=false
    const iceWorld=c.system==='solveig'
    if(g.remote){
      for(const o of g.points)if(o.type==='station'&&distance(p,o)<125){
        const axis=portAxis(o.id),a=Math.atan2(axis.x,axis.z)
        for(let j=0;j<6;j++)for(const sign of [-1,1]){
          const along=5+j*2.9,across=sign*(4+j*.1)
          const x=o.x-axis.x*along-axis.z*across,z=o.z-axis.z*along+axis.x*across
          // Follow the pier's downward curve outside the coupler, so even a
          // turning dreadnought clears the top of the local approach posts.
          const y=-2.08-railDrop(along+.93)
          this.box(x,y-.86,z,.27,1.66,.39,steel,0,a)
          this.box(x,y-.42,z,.14,iceWorld?.1:.99,iceWorld?1.54:.16,iceWorld?gold:0xfff9ef,1.24+.6*Math.sin(t*3+j),a)
          this.box(x,y-1.42,z,.13,.12,2.54,iceWorld?ice:0xff5729,1.36,a)
        }
      }
    }else if(l){
      l.flights.forEach((v,i)=>{
        if(planes&&!inFrame(planes,{x:v.x,y:1.75,z:v.z,r:5.4}))return
        const pixels=camera?height*camera.projectionMatrix.elements[5]*(i===0?3.4:2.5)/
          Math.hypot(camera.position.x-v.x,camera.position.y-1.75,camera.position.z-v.z):Infinity
        if(pixels>.66)this.convoy(v,t,i,pixels<12)
      })
      if(l.escort?.until>t){
        this.skiff(l.escort,t,0x9afaca)
        this.arrival(l.escort,t,l.escort.until-60,1.75)
      }
      const e=g.call
      if(e&&distance(e,p)<135){
        this.marker(e.x,-.66,e.z,t,gold)
        this.arrival(e,t,e.startedAt,1.74,1,gold)
        if(e.kind===0)this.skiff(e,t,pink,'beacon',false)
        if(e.kind===1){
          this.skiff({...e,x:e.x+3,angle:1.34},t,gold,'beacon',false)
          for(let j=e.boxes;j<2;j++){
            const x=e.x-1.34-j,y=.42+.23*Math.cos(t*1.35+j)
            this.box(x,y,e.z,.74,.54,.93,gunmetal,0,.3)
            this.box(x,y+.28,e.z,.17,.04,.95,gold,2,.3)
            if(j===e.boxes&&e.elapsed){
              const a=Math.atan2(p.x-x,p.z-e.z)
              this.box((p.x+x)/2,.12,(p.z+e.z)/2,.05,.038,Math.hypot(p.x-x,p.z-e.z),ice,2.14,a)
            }
          }
        }
      }
    }
    this.flush()
  }
}
