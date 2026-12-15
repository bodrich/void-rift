import {t} from './i18n.js'
import {shipSpec} from './fleet.js'
import {defaultLoadout} from './equipment.js'
import {systems,restore,partAt} from './systems.js'
import {fitTurrets,stow} from './traverse.js'
import {RADIUS,ROCKS,distance,heading,clamp,turn,intercept,resolve,integrate,pilotDrive,toLocal} from './flight.js'
import {primaryState,primary,aimAt,turrets,hostileFire,guide} from './arsenal.js'
import {Afterglow,rocket,sampleTrail} from './afterglow.js'
import {reflectShot} from './perk-effects.js'

export {MOUNTS} from './systems.js'
export {RADIUS,ROCKS,covers,resolve,turn,integrate} from './flight.js'
export {AEGIS_CAPACITY as SHIELD} from './equipment.js'
export const BOOST=3.5, HULL=180
function wave(size,heavy){
  return Array.from({length:size},(_,i)=>{
    const bearing=Math.PI+.65+i*2*Math.PI/size
    const radius=17+(i%3)*5
    return [i<heavy?'heavy':'scout',Math.sin(bearing)*radius,Math.cos(bearing)*radius]
  })
}
export const WAVES=[wave(12,0),wave(14,2),wave(15,4)]
export const WAVE_SIZE=Math.max(...WAVES.map(w=>w.length))

export function waveCount(count){
  if(count===null)return WAVES.length
  if(!Number.isSafeInteger(count)||count<0)throw new RangeError(t.errors.count)
  return Math.ceil(count/WAVE_SIZE)
}

// Enemy shields take four fifths of the existing durability budget. Round
// only the hull so the two pools still add up to the exact wave total.
export function enemyDefense(total){
  const hp=Math.round(total/5),shield=total-hp
  return {hp,max:hp,shield,shieldMax:shield}
}

export function hull(kind,x,z,angle,loadout){
  const spec=kind==='player'&&shipSpec(loadout)
  const [scale,r,mass,hp]=spec?[.505*spec.scale,1.33*spec.scale,spec.mass,spec.hp]:kind==='heavy'?[.619,1.49,4,360]:[.459,.94,1.2,148]
  return fitTurrets({kind,scale,x,z,angle,r,mass,inertia:mass*(kind==='scout'?1.32:3.75)*(spec?spec.scale**2:1),hp,max:hp,
    vx:0,vz:0,omega:0,bank:0,pitch:0,gun:0,flash:0,thrust:0,lateral:0,torque:0,
    shield:0,sinceHit:0,burns:[],...systems(kind,scale,angle,loadout)},loadout)
}

export function pilotHull(loadout,x,z,angle){
  const boost=loadout.engine.boost??BOOST
  const spec=shipSpec(loadout)
  const primaries=[loadout.gun,loadout.gun2].filter(Boolean).map(gun=>primaryState(gun,loadout.perks))
  // Angular acceleration and top speed scale together, preserving the
  // 0.562 s ramp to cruise yaw of the unmodified engine.
  const yawRate=spec.key==='frigate'?1:Math.PI/1.09/(spec.turn-1.09/(2*1.94))
  return Object.assign(hull('player',x,z,angle,loadout),{
    ship:spec.key,extent:3.6*spec.scale,sections:spec.sections?.map(section=>section.map(n=>n*spec.scale)),
    yawRate,strafeRate:spec.lateral,acceleration:spec.thrust,
    loadout,primaries,primary:primaries[0],boost,boostMax:boost,overdrive:false,
    shield:loadout.shield.capacity,shieldMax:loadout.shield.capacity
  })
}

function scar(e,shot,direct,shielded,time){
  let point=toLocal(e,shot)
  let spread=shot.impactSpread
  if(direct&&!shielded&&shot.target===e&&shot.local){
    const {x,y,z}=shot.local
    point={x,y:y??.38,z}
    spread=shot.local.part?.11:.16
  }else if(direct&&!shielded&&shot.r){
    // At first contact the centre of an unguided projectile still lies one
    // radius outside the plate. Use its leading edge for subsystem damage.
    const speed=Math.hypot(shot.vx,shot.vz)
    if(speed>0){
      const advance=(shot.r+.025)/speed
      point=toLocal(e,{x:shot.x+shot.vx*advance,z:shot.z+shot.vz*advance})
    }
  }
  if(direct&&!shielded&&spread){
    const angle=Math.random()*Math.PI*2,radius=spread*(shot.spreadFactor??1)*Math.sqrt(Math.random())
    point.x+=radius*Math.sin(angle)
    point.z+=radius*Math.cos(angle)
  }
  // Scale the area of the burn with the energy of the hit. Splash singes
  // the paint and plasma spreads out over a wider patch of plating.
  const size=Math.min(1.42,.23+.085*Math.sqrt(shot.damage))
  const radius=size*(direct?1:.62)*(shot.kind==='plasma'?1.24:1)
  const mark={...point,radius,when:time}
  e.burns.push(mark)
  if(e.burns.length>6)e.burns.shift()
  return mark
}

function fieldContact(shot){
  // The shield disperses a pulse across the bubble. On the breaking hit
  // the overflow scorches a random panel without targeting a subsystem.
  const a=Math.random()*Math.PI*2
  return {...shot,scatter:{x:Math.cos(a),y:Math.random()*1.2,z:Math.sin(a)},
    lane:['side','deck','far'][Math.floor(Math.random()*3)],spread:Math.random()*2-1}
}

export class Battle {
  enemies=[]
  shots=[]
  beams=[]
  traces=new Afterglow()
  impactId=0
  time=0
  wave=0
  between=0
  kills=0
  end=''
  resultTime=0
  constructor(emit=()=>{},free=false,loadout=defaultLoadout(),enemyCount=null){
    this.emit=emit
    this.free=free||enemyCount===0
    this.waveCount=waveCount(enemyCount)
    this.enemyCount=enemyCount
    this.player=pilotHull(loadout,0,4,2.59)
    if(!this.free)this.nextWave()
  }
  nextWave() {
    const p=this.player
    this.wave++
    this.between=0
    // Build only the current formation, even for a very large exercise.
    let formation=WAVES[this.wave-1]
    if(this.enemyCount!==null){
      const size=Math.min(WAVE_SIZE,this.enemyCount-(this.wave-1)*WAVE_SIZE)
      formation=wave(size,Math.floor(size/5))
    }
    for(const [i,[kind,dx,dz]] of formation.entries()){
      let x,z
      for(let attempt=0;attempt<120;attempt++){
        const a=attempt*.58
        const scale=1+Math.floor(attempt/40)*.26
        x=p.x+(dx*Math.cos(a)-dz*Math.sin(a))*scale
        z=p.z+(dz*Math.cos(a)+dx*Math.sin(a))*scale
        if(Math.hypot(x,z)<RADIUS-1 &&
           this.enemies.every(e=>distance(e,{x,z})>5)&&
           ROCKS.every(r=>distance(r,{x,z})>r.r+2.28))break
      }
      const e=hull(kind,x,z,heading({x,z},p))
      const total=e.max*1.5+(kind==='heavy'?65:20)
      // Stagger first volleys while the whole formation closes in.
      Object.assign(e,enemyDefense(total),{gun:2.74+i*4.5,spin:i%2===0?1:-1,phase:i*2.17,burst:0,
        vx:Math.sin(e.angle)*1.7,vz:Math.cos(e.angle)*1.7})
      this.enemies.push(e)
      this.emit('spawn',e)
    }
    this.emit('wave',p,this.wave)
  }
  step(dt,input={}){
    if(dt<=0)return
    // Only a rail discharge leaves a short-lived ion trail between steps.
    for(const beam of this.beams)beam.age+=dt
    this.beams=this.beams.filter(beam=>beam.kind==='rail'&&beam.age<.16)
    if(this.end){this.resultTime+=dt;return}
    this.time+=dt
    if(!input.docking)this.pilot(dt,input)
    else for(const jet of this.player.rcs??[])jet.power=0
    this.enemies=this.enemies.filter(e=>e.hp>0)
    this.attackAll(dt)
    this.separate()
    for(const b of this.shots)this.projectile(b,dt)
    this.shots=this.shots.filter(b=>b.life>0)
    this.enemies=this.enemies.filter(e=>e.hp>0)
    if(this.player.hp<=0)this.end='lost'
    else if(!this.free&&!this.sector&&!this.enemies.length)this.onClear(dt)
    if(this.end){
      this.shots.length=this.beams.length=0
      this.traces.clear()
      this.emit(this.end,this.player)
    }else this.traces.advance(this.time,this.beams)
  }
  onClear(dt){
    if(this.wave===this.waveCount)this.end='won'
    else if(!this.between){
      this.between=4.8
      this.emit('clear',this.player)
    }else if((this.between-=dt)<=0)this.nextWave()
  }
  pilot(dt,input){
    const p=this.player
    p.flash=Math.max(0,p.flash-dt)
    restore(p,dt)
    const wasActive=p.overdrive
    pilotDrive(p,dt,input)
    if(p.overdrive&&!wasActive)this.emit('boost',p)
    if(this.sector)input=this.restrict(input)
    const aim=aimAt(this,input)
    turrets(this,dt,input,aim)
    primary(this,dt,input,aim)
  }
  attackAll(dt){
    for(const e of this.enemies)this.attack(e,dt)
  }
  attack(e,dt){
    const p=this.player
    e.flash=Math.max(0,e.flash-dt)
    if(e.disabled){
      e.disabled=Math.max(0,e.disabled-dt)
      integrate(e,dt,0,0,0,false,false)
      for(const t of e.turrets)t.angle=e.angle+t.yaw
      return
    }
    e.gun=Math.max(0,e.gun-dt)
    const heavy=e.kind==='heavy',d=distance(p,e)
    const a=heading(e,p)
    const side=e.spin*clamp(1.45-(d-(heavy?12:9))*.16,.06,2.72)
    let course=a+side+.24*Math.sin(this.time*.63+e.phase)
    for(const r of this.obstacles(e,e,8)){
      const gap=distance(e,r)-r.r-e.r
      if(gap<3.6 && Math.cos(heading(e,r)-e.angle)>.35){
        course=heading(e,r)+e.spin*1.83
        break
      }
    }
    if(!e.bounds&&Math.hypot(e.x,e.z)>RADIUS-5)course=Math.atan2(-e.x,-e.z)
    const delta=turn(e.angle,course)
    const power=clamp(d/17,.39,1)*Math.max(.29,Math.cos(delta))
    integrate(e,dt,power,clamp(delta*1.3-e.omega*.24,-1,1),0,false,false)
    const time=Math.max(0,d-1)/(heavy?13.1:14)
    const goal={x:p.x+p.vx*.21-e.vx*time,z:p.z+p.vz*.21-e.vz*time}
    hostileFire(this,e,dt,goal)
  }
  obstacles(){return ROCKS}
  scrapeTimes=new WeakMap()
  separate(){
    const all=[this.player,...this.enemies,...(this.departing??[])]
    const pair=(a,b)=>{
      const point=resolve(a,b,contact=>{
        if(this.time-(this.scrapeTimes.get(a)??-1)<.09)return
        this.scrapeTimes.set(a,this.time)
        this.emit('scrape',contact)
      })
      if(point)this.emit('collision',{...point,pilot:a===this.player||b===this.player})
    }
    for(const [i,a] of all.entries()){
      for(let j=i+1;j<all.length;j++)pair(a,all[j])
      for(const b of this.obstacles(a.previous||a,a,a.extent??3.4))pair(a,b)
    }
  }
  damage(e,b,direct=true){
    if(e.hp<=0)return
    const emp=b.kind==='emp',factor=(b.shieldFactor??1)*(b.shieldBonus??1)*(e.loadout?.shield.protection??1)
    const absorbed=emp?e.shield:Math.min(e.shield,b.damage*factor)
    const loss=Math.min(e.hp,(emp?b.damage:Math.max(0,b.damage-absorbed/factor))*(b.hullBonus??1))
    if(emp){
      e.disabled=2.8
      e.vx*=.28;e.vz*=.28;e.omega*=.24
    }
    e.shield-=absorbed
    e.hp=Math.max(0,e.hp-loss)
    e.sinceHit=0
    e.flash=.19
    e.impact=heading(e,b)
    const shot=absorbed?fieldContact(b):b
    let mark
    if(loss>1e-7){
      mark=scar(e,shot,direct,absorbed,this.time+(absorbed?.035:0))
      const fixture=shot.target===e&&shot.local?.part
      const part=direct&&!absorbed&&partAt(e,fixture?shot.local:mark)
      if(part){
        part.hp=Math.max(0,part.hp-loss)
        if(!part.hp){
          this.emit('module',{target:e,part,time:this.time})
          if(part.type==='turret')stow(e,part)
        }
      }
    }
    if(e===this.player)this.emit(absorbed?'shield':'damage',e)
    const direction=b.vx||b.vz?Math.atan2(-b.vx,-b.vz):distance(e,b)>1e-6?e.impact:undefined
    this.emit('impact',{shot,target:e,absorbed,loss,direction,broken:absorbed>0&&!e.shield,
      direct,mark,time:this.time,eventId:++this.impactId})
    if(e.hp<=0){
      if(e!==this.player)this.kills++
      this.emit('explosion',e)
    }
  }
  projectile(b,dt){
    if(b.life<=0)return
    const remaining=b.life,interval=Math.min(dt,remaining)
    b.lifetime??=(b.age??0)+remaining
    if(rocket(b.kind))sampleTrail(b)
    if(b.kind==='missile'||b.kind==='swarm')guide(b,dt,this.targetVisibility)
    const speed=Math.hypot(b.vx,b.vz)
    const dx=speed?b.vx/speed:0,dz=speed?b.vz/speed:1
    const range=speed*interval
    // Include the closed endpoint despite accumulated integration roundoff.
    const limit=range+1e-9
    let first=Infinity,target,stone
    const end={x:b.x+dx*range,z:b.z+dz*range}
    for(const rock of this.obstacles(b,end,b.r,true)){
      const hit=intercept(b,dx,dz,rock,b.r*.4,limit)
      if(hit<first){first=hit;stone=rock}
    }
    const ships=b.friend?(this.targets??this.enemies):[this.player]
    for(const e of ships){
      if(e.hp<=0||e===b.ignore)continue
      const hit=intercept(b,dx,dz,e,b.r,limit)
      if(hit<first){target=e;first=hit;stone=undefined}
    }
    const travelled=Math.min(first,range)
    b.x+=dx*travelled;b.z+=dz*travelled
    if(b.course||b.departure!==undefined)b.travel=(b.travel||0)+travelled
    if(b.departure!==undefined){
      // Clear the deck along the bore, then settle onto the combat plane.
      const t=clamp((b.travel-2.7)/3,0,1)
      const h=b.departure+b.travel*b.slope
      const height=h+(.41-h)*t*t*(3-2*t)
      b.vy=(height-b.height)/dt
      b.height=height
    }
    b.life=Math.max(0,remaining-dt)
    b.age=(b.age??0)+interval
    if(rocket(b.kind))sampleTrail(b)
    if(first===Infinity){
      if(b.life<=1e-12){
        b.life=0
        // The current step can still visit a last volley after withdrawal
        // has replaced the shot list. Do not resurrect its cleared traces.
        if(!b.signal||this.signals?.active)this.traces.miss(b,this.time-dt+remaining,this.player)
      }
      return
    }
    if(stone&&!stone.safe&&b.friend&&b.mount!=null&&!b.reflected&&this.player.loadout.perks?.has('reflect')){
      const spark={...b,time:this.time,surface:'rock',rock:stone,eventId:++this.impactId}
      if(reflectShot(b,stone)){
        this.emit('spark',spark)
        return
      }
    }
    b.life=0
    if(stone?.safe)return
    if(b.focusRange)b.damage*=1+.35*Math.min(1,b.travel/b.focusRange)
    const blast=b.blast??(b.kind==='plasma'?5.3:0)
    if(stone||blast){
      const point={...b,time:this.time,eventId:++this.impactId}
      if(stone)Object.assign(point,{surface:'rock',rock:stone,rockId:stone.id??stone.x+'/'+stone.z})
      else if(target)point.surface='ship'
      this.emit(blast?'blast':'spark',point)
    }
    for(const e of ships){
      if(e.hp<=0||(e!==target&&(!blast||distance(e,b)>blast)))continue
      this.damage(e,b,e===target)
    }
  }
}
