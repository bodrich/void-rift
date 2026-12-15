import {t} from './i18n.js'
import {Battle,hull,enemyDefense,ROCKS,RADIUS} from './battle.js'
import {distance,heading,intercept} from './flight.js'
import {configureRaider} from './patrol-combat.js'
import {frames} from './patrol.js'
import {encounterRandom} from './sector.js'
import {bossLoot,chapterLoot,resolveLoadout} from './equipment.js'
import {applyPerks,offer,FIELD_RADIUS} from './perks.js'
import {onHit,updateStatus} from './perk-effects.js'
import {departureGate,arrivalGate,stepGate} from './warp.js'
import {CHAPTERS,ROOMS,GUARD_INTERVAL,bossAt,isBoss,isGuard} from './chapter-fleets.js'
import {flyEnemy,updateBoss} from './chapter-tactics.js'
export {CHAPTERS,ROOMS,GUARD_INTERVAL,isGuard,isBoss,bossAt} from './chapter-fleets.js'
export {PERKS,level,offer} from './perks.js'

export const VECTOR={key:'frigate',get name(){return t.vector}}
export const MAX_LEVEL=CHAPTERS[0].levels.length

export function equipment(profile,run=null){
  const gear=resolveLoadout(profile.fit)
  gear.ship=VECTOR.key
  if(run)applyPerks(gear,run)
  return gear
}

export const newRun=(chapter,seed=Math.floor(Math.random()*2**31))=>({
  chapter,seed,room:1,picks:[],earned:0,kills:0,xp:0,health:1,loot:[],pending:false
})
// The pilot stays in the cleared arena until crossing the gate.
export const currentRoom=run=>run.gate&&!run.pending?run.room-1:run.room
// Keep the credit budget of a full chapter across the shorter route.
export const reward=(index,room)=>room===ROOMS?CHAPTERS[index].finalReward:
  (60+index*22+room*4)*(isGuard(room)?2.5:1)
export function runLevel({chapter,xp}){
  const thresholds=CHAPTERS[chapter].levels
  let level=0
  while(level<thresholds.length&&xp>=thresholds[level])level++
  return level
}

export function levelProgress(run,liveXP=0){
  const level=runLevel(run),thresholds=CHAPTERS[run.chapter].levels
  if(level===MAX_LEVEL)return {level,current:0,needed:0}
  const base=thresholds[level-1]??0,needed=thresholds[level]-base
  return {level,current:Math.min(needed,run.xp+liveXP-base),needed}
}

// The reconnaissance screen and the live wave use the very same loadout.
export function chapterShip(spec,room){
  const frame=frames[spec.classId]
  const e=configureRaider(hull(frame.kind,0,0,0),spec)
  const boss=!!spec.phases
  const base=boss?spec.hp*2:Math.round(spec.hp*3*(1+.009*(room-1)))
  return {...e,...enemyDefense(base+spec.shield),boss,superboss:boss&&room===ROOMS,
    shieldReserve:spec.shield,get name(){return spec.name},
    xp:spec.xp,maneuver:spec.maneuver,range:spec.range}
}

export function choose(run,key){
  if(!run?.pending||run.room>=ROOMS||!offer(run).includes(key))return false
  run.picks.push(key)
  run.room++
  run.pending=false
  delete run.noGun
  return true
}

// Bank only the permanent rewards. A gate, skill choice or results panel
// must never pay out twice, even if the last point of energy was spent.
export function settle(profile,battle){
  const r=profile.run
  if(!r||battle.run!==r||r.pending||r.gate||battle.room!==r.room||!battle.end)return 0
  const lost=battle.end==='lost',won=battle.end==='won',before=runLevel(r)
  if(!lost&&battle.end!==(r.room===ROOMS?'won':'cleared'))return 0
  r.kills+=battle.kills
  r.xp+=battle.xp
  const cr=lost?battle.kills*4:reward(r.chapter,r.room)
  r.earned+=cr
  profile.credits+=cr
  profile.kills+=battle.kills
  profile.best[r.chapter]=Math.max(profile.best[r.chapter],r.room-Number(lost))
  if(won){
    profile.cleared=Math.max(profile.cleared,r.chapter+1)
    profile.chapter=Math.min(CHAPTERS.length-1,r.chapter+1)
    battle.loot=chapterLoot(profile.fit,encounterRandom(r.seed,'loot/'+r.chapter))
    r.loot.push(...battle.loot)
  }
  if(lost||won)profile.run=null
  else{
    const {x,z,angle,hp,max}=battle.player
    r.gate={x,z,angle}
    const boss=isGuard(r.room)
    r.health=Math.min(1,hp/max+(boss?.22:.065))
    r.pending=runLevel(r)>before||boss
    if(boss){
      const item=bossLoot(profile.fit,r.room,encounterRandom(r.seed,'boss/'+r.chapter+'/'+r.room))
      if(item)r.loot.push({...item,wave:r.room})
    }
    if(!r.pending)r.room++
    else if(!profile.fit.installed.gun)r.noGun=true
  }
  return cr
}

// Leave a runway for the five capital ships. Flanking cover is close
// enough to break line of sight without hiding the opening manoeuvre.
const approach=[[-16,-9],[17,-14],[10,15],[-11,17],[-7,-30],[15,5],[-20,6],[7,-28],[-32,-16],
  [-25,26],[25,20],[28,-25],[39,-7],[0,37],[-12,-38],[30,32],[-40,16]]
function rocksFor(chapter,room){
  const opening=isBoss(room)
  const a=opening?.12*Math.sin(room+chapter):(room-1)*.87+chapter*2.16,s=Math.sin(a),c=Math.cos(a)
  return ROCKS.map((rock,i)=>{
    const [x,z]=opening?approach[i]:[rock.x,rock.z]
    return {kind:'rock',x:c*x-s*z,z:s*x+c*z,r:rock.r*(chapter===1?1.14:1)}
  })
}

export class ChapterBattle extends Battle{
  get leaderName(){return this.flagship?.name}
  groupsById={}
  links=[]
  serial=0
  xp=0
  constructor(profile,emit,arriving=false){
    const run=profile.run
    if(!run||run.pending)throw Error(t.errors.perk)
    super(emit,true,equipment(profile,run))
    this.free=false
    this.run=run
    this.room=currentRoom(run)
    this.wave=this.room
    this.waveCount=ROOMS
    this.map=CHAPTERS[run.chapter]
    this.incomingDamage=this.map.incomingDamage[Math.floor((this.room-1)/GUARD_INTERVAL)]
    this.system=this.map.system
    this.rocks=rocksFor(run.chapter,this.room)
    this.random=encounterRandom(run.seed,'arena/'+run.room)
    const p=this.player
    p.max=Math.round(p.max*p.loadout.hullFactor)
    p.hp=Math.ceil(p.max*run.health)
    if(run.gate){
      Object.assign(p,run.gate)
      for(const mount of p.turrets)mount.angle=p.angle+mount.yaw
      this.gate=departureGate(p,this.rocks)
    }else{
      this.spawn(this.map.rooms[this.room-1])
      if(arriving)this.gate=arrivalGate(p,this.rocks,this.enemies)
    }
  }
  step(dt,input={}){
    if(this.gate){
      if(dt>0)stepGate(this,dt,input)
    }else super.step(dt,input)
  }
  obstacles(){return this.rocks}
  blocked(a,b){
    const d=distance(a,b)
    return d>0&&this.rocks.some(r=>intercept(a,(b.x-a.x)/d,(b.z-a.z)/d,r,0,d)<Infinity)
  }
  place(e,angle){
    const p=this.player
    // Reinforcements can arrive at the rim. Widen the search from the
    // chosen bearing until the whole ship fits, including swept wings.
    for(let j=0;j<240;j++){
      const bearing=angle+j*2.4
      const d=e.boss?18:14+this.random()*5+Math.floor(j/48)*5
      e.x=p.x+d*Math.sin(bearing)
      e.z=p.z+d*Math.cos(bearing)
      if(Math.hypot(e.x,e.z)>RADIUS-e.extent)continue
      if(this.rocks.some(r=>distance(r,e)<r.r+e.extent))continue
      if(this.enemies.every(o=>distance(e,o)>e.extent+o.extent+.4))break
    }
    e.angle=heading(e,p)
    for(const t of e.turrets)t.angle=e.angle+t.yaw
  }
  spawn(formation){
    const chapter=this.run.chapter
    const spread=Math.min(5.1,1.45+this.room*.084+chapter*.42)
    for(const [i,code] of [...formation].entries()){
      const boss=code==='B',spec=boss?bossAt(this.map,this.room):this.map.fleet[code]
      const e=chapterShip(spec,this.room)
      const id=++this.serial
      Object.assign(e,{id:'R'+this.room+'-'+id,group:'wave-'+this.room,spin:id%2?1:-1,
        phase:this.random()*Math.PI*2,gun:1.65+i*.72})
      this.place(e,Math.PI+(i-(formation.length-1)/2)*spread/formation.length)
      if(boss){
        this.flagship=e
        this.phases=spec.phases.slice()
        e.pattern=spec.pattern
        e.nextVolley=2.5
      }
      this.enemies.push(e)
      this.emit('spawn',e)
    }
  }
  attack(e,dt){
    updateStatus(this,e)
    if(!e.hp)return
    if(e.disabled)return super.attack(e,dt)
    e.flash=Math.max(0,e.flash-dt)
    flyEnemy(this,e,dt)
  }
  attackAll(dt){
    if(this.links.length)this.links=this.links.filter(link=>link.until>this.time)
    super.attackAll(dt)
    if(this.flagship?.hp>0)updateBoss(this,this.flagship,dt)
  }
  projectile(b,dt){
    if(b.bend){
      // Sweep the two light wings outward and back toward the flight axis.
      const angle=Math.atan2(b.vx,b.vz)+dt*b.bend
      const speed=Math.hypot(b.vx,b.vz)
      b.vx=Math.sin(angle)*speed
      b.vz=Math.cos(angle)*speed
    }
    const slow=!b.friend&&this.player.loadout.perks.has('field')&&distance(this.player,b)<=FIELD_RADIUS
    super.projectile(b,slow?dt*.7:dt)
  }
  damage(e,shot,direct=true){
    if(!e.hp)return
    if(e===this.player)shot={...shot,damage:shot.damage*this.incomingDamage}
    const {hp,shield}=e
    super.damage(e,shot,direct)
    if(e===this.player)return
    if(!e.hp)this.xp+=e.xp
    if(shot.friend&&direct&&!shot.secondary)onHit(this,e,shot,hp>e.hp,shield-e.shield)
  }
  onClear(){this.end=this.room===ROOMS?'won':'cleared'}
}
