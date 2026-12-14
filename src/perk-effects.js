import {distance} from './flight.js'
import {FIELD_RADIUS} from './perks.js'

// Secondary hits still go through normal shield, death and scoring rules.
// They never feed another split, ricochet, arc or burn.
function hit(game,target,damage,color){
  game.damage(target,{x:target.x,z:target.z,vx:0,vz:0,height:.45,kind:'pulse',color,
    damage,friend:true,secondary:true,time:game.time},false)
}

function neighbour(game,origin,range){
  let closest
  for(const e of game.enemies){
    if(e===origin||!e.hp)continue
    const d=distance(origin,e)
    if(d<=range&&!game.blocked(origin,e)){closest=e;range=d}
  }
  return closest
}

function jump(game,origin,range,damage,electric,shieldDamage=damage){
  const target=neighbour(game,origin,range)
  const color=electric?0x83ddff:0xffbc72
  if(target){
    game.links.push({from:origin,to:target,electric,until:game.time+.16})
    hit(game,target,damage,color)
  }else if(origin.shield>0){
    // The single-target bonus can only consume the remaining shield.
    hit(game,origin,Math.min(origin.shield,shieldDamage),color)
  }
}

export function impulse(game,origin,angle,damage,color,ignore){
  const shot={kind:'pulse',friend:true,shooter:'player',secondary:true,
    x:origin.x,z:origin.z,height:origin.height??.41,r:.12,damage,color,ignore,
    vx:Math.sin(angle)*43,vz:Math.cos(angle)*43,life:.62,age:0,time:game.time}
  game.shots.push(shot)
  return shot
}

export function onHit(game,e,b,hullHit,shieldHit){
  const {perks,power}=game.player.loadout,now=game.time
  if(perks.has('thermal')&&hullHit&&e.hp){
    // Refresh duration without postponing a tick under continuous fire.
    e.burnTick??=now+1
    e.burnUntil=now+3
  }
  if(b.course){
    if(perks.has('cryo')&&now>=(e.cryoReady??0)){
      e.coldUntil=now+2
      e.cryoReady=now+5
    }
    if(perks.has('heavy')&&e.kind==='scout'){
      const k=Math.min(1.4,b.damage*.035)/(Math.hypot(b.vx,b.vz)||1)
      e.vx+=k*b.vx
      e.vz+=k*b.vz
    }
  }
  if(b.mount!=null){
    if(perks.has('split')&&hullHit){
      const angle=Math.atan2(b.vx,b.vz)
      for(const spread of [-.32,0,.32])impulse(game,b,angle+spread,b.damage*.2,0xffcd70,e)
    }
    if(perks.has('ricochet'))jump(game,e,9,b.damage*.5,false,shieldHit*.15)
  }
  if(perks.has('chain')&&shieldHit&&now>=(game.arcReady??0)){
    game.arcReady=now+.7
    jump(game,e,12,16*power,true)
  }
}

export function updateStatus(game,e){
  const now=game.time
  if(e.burnUntil){
    while(e.hp&&e.burnTick<=Math.min(now,e.burnUntil)+1e-8){
      hit(game,e,5*game.player.loadout.power,0xff732b)
      e.burnTick++
    }
    if(now>=e.burnUntil)e.burnTick=e.burnUntil=undefined
  }
  const field=game.player.loadout.perks.has('field')&&distance(e,game.player)<=FIELD_RADIUS
  const speed=e.coldUntil>now?(game.flagship===e ? .8 : .65):field ? .85 : 1
  if(speed<(e.motionFactor??1)){
    const k=speed/(e.motionFactor??1)
    e.vx*=k
    e.vz*=k
  }
  e.motionFactor=speed
}

export function reflectShot(b,rock){
  const d=distance(b,rock)||1,nx=(b.x-rock.x)/d,nz=(b.z-rock.z)/d
  const dot=b.vx*nx+b.vz*nz
  if(dot>=0)return false
  b.vx-=2*dot*nx
  b.vz-=2*dot*nz
  b.angle=Math.atan2(b.vx,b.vz)
  b.x=rock.x+nx*(rock.r+b.r*.4+.001)
  b.z=rock.z+nz*(rock.r+b.r*.4+.001)
  b.damage*=.7
  b.reflected=true
  b.target=b.guidance=b.local=undefined
  return true
}
