import {distance,heading,turn,integrate,clamp,surface,RADIUS} from './flight.js'
import {frames} from './patrol.js'
import {batteries,reloadRaider} from './patrol-combat.js'
import {HOSTILE_RANGE,rayLimit} from './arsenal.js'

// All manoeuvres go through the same engines, damaged jets and collisions
// as ordinary flight. The range is measured from the front of the hull.
export function flyEnemy(game,e,dt){
  const p=game.player,aim=surface(p,e),course=heading(e,aim)
  const d=aim.distance-e.extent*.7,gap=d-e.range,t=game.time,spin=e.spin
  reloadRaider(e,dt*(e.haste??1))
  let bearing=course,power=clamp(gap*.18,-.38,1),strafe=0
  switch(e.maneuver){
    case 'weave':
      strafe=Math.sin(t*1.42+e.phase)*.82
      break
    case 'rush':
      bearing=heading(e,{x:p.x+p.vx*.42,z:p.z+p.vz*.42})
      power=clamp(gap*.48,-.24,1)
      break
    case 'pass':
      // Commit to the crossing instead of turning on top of the target.
      if(d<e.range&&t>=(e.passReady??0)){
        e.passCourse=course+spin*.42
        e.passUntil=t+1.45
        e.passReady=t+5.4
      }
      if(t<e.passUntil)bearing=e.passCourse
      power=1
      break
    case 'orbit':
      strafe=spin*clamp(1-gap*.08,.18,1)
      break
    case 'kite':
      power=clamp(gap*.24,-.75,.9)
      strafe=spin*Math.cos(t*.62+e.phase)*.51
      break
    case 'broadside':
      if(gap<4&&Math.sin(t*.86+e.phase)>-.15){
        bearing+=spin*1.21
        power=.76
      }else strafe=spin*.36
      break
    case 'screen':{
      // Cross between a more valuable ship and the pilot when possible.
      const leader=game.enemies.find(o=>o.max>e.max&&o.hp)
      strafe=leader?clamp(-Math.sin(turn(course,heading(e,leader)))*1.6,-.65,.65):spin*.47
      break
    }
    case 'press':
      strafe=spin*.16
      break
  }
  // Pick a side of the nearest blocker and stay on that side until the
  // wings are clear. Flipping the turn at the centre pins a ship to a rock.
  let blocker,nearest=aim.distance
  const dx=Math.sin(course),dz=Math.cos(course)
  for(const rock of game.rocks){
    const x=rock.x-e.x,z=rock.z-e.z,along=x*dx+z*dz
    if(along<0||along>=nearest||Math.abs(x*dz-z*dx)>rock.r+e.r*.78)continue
    nearest=along
    blocker=rock
  }
  if(blocker){
    const toward=heading(e,blocker)
    if(e.detour!==blocker){
      e.avoid=Math.sign(turn(course,toward))||spin
      e.detourFrom=toward
    }else if(Math.abs(turn(e.detourFrom,toward))>Math.PI*.75){
      // A strafing pilot can circle the same rock at our angular speed.
      // After three eighths of a lap, turn back to meet them head-on.
      e.avoid*=-1
      e.detourFrom=toward
    }
    const reach=blocker.r+e.r+.8
    bearing=toward-e.avoid*(Math.asin(Math.min(1,reach/distance(e,blocker)))+.24)
    strafe=e.avoid*.42
    power=.85
  }
  e.detour=blocker
  if(Math.hypot(e.x,e.z)>RADIUS-4){
    bearing=Math.atan2(-e.x,-e.z)
    power=.85
  }
  const delta=turn(e.angle,bearing)
  const speed=frames[e.classId].speed/(e.kind==='heavy'?4.25:6.3)
  integrate(e,dt,power*speed*Math.max(.12,Math.cos(delta)),
    clamp(delta*1.65-e.omega*.39,-1,1),strafe,false,false)
  if(!e.gun)batteries(game,e,dt,aim)
}

// A salvo locks its paths in world space. The visible charging points,
// warning traces and subsequently released pulses all share those paths.
const tau=Math.PI*2
function armVolley(game,e){
  const p=game.player,aim=heading(e,p),dx=Math.sin(aim),dz=Math.cos(aim)
  const paths=[]
  function path(side,angle,offset=0,hot=false){
    const x=e.x+side*dz+offset*dx,z=e.z-side*dx+offset*dz
    const r=hot?.28:.15
    const {range}=rayLimit(game,{x,z},aim+angle,HOSTILE_RANGE,r*.4)
    if(range>.25)paths.push({x,z,angle:aim+angle,range,r,hot})
  }
  function fan(n,step,side=0,bias=0){
    for(let i=0;i<n;i++)path(side,bias+step*(i-(n-1)/2),e.extent*.33)
  }
  function ring(n,skip,shift=0){
    for(let i=0;i<n;i++){
      if(skip&&i%skip===skip-1)continue
      const a=(i+shift)*tau/n
      path(Math.sin(a)*2.4,a,Math.cos(a)*2.4)
    }
  }
  switch(e.pattern){
    case 'fork':fan(3,.32);break
    case 'fan':fan(5,.24);break
    case 'tracks':
      for(const i of [-1,0,1])path(i*4.6,0,1)
      break
    case 'cross':
      for(const side of [-1,1])fan(3,.21,side*3.2,-side*.27)
      break
    case 'split':
      for(const side of [-1,1])fan(3,.18,side*1.8,side*.29)
      break
    case 'ring':ring(14,0);break
    case 'wheel':ring(18,3,e.spin*.5);break
    case 'lattice':
      for(const side of [-1,1])for(const lane of [0,1,2,3])path(side*(1.5+3.7*lane),-side*.46,1)
      break
    case 'wall':
      for(const i of [-3,-2,-1,0,1,2,3])if(i!==e.spin)path(i*3.6,0,0,i===0)
      break
    case 'furnace':
      path(0,0,2,true)
      for(const side of [-1,1])fan(3,.27,side*2,side*.47)
      break
    case 'eclipse':ring(20,5);fan(4,.28,0,.14);break
    case 'nova':ring(24,4);for(const i of [-1,0,1])path(i*5.5,-i*.15,2,true);break
  }
  return {paths,start:game.time,duration:e.superboss?1.2:1,pattern:e.pattern}
}

function releaseVolley(game,e){
  for(const {x,z,r,angle,hot} of e.volley.paths){
    const speed=hot?12:17
    const shot={x,z,height:.46,r,angle,kind:hot?'plasma':'pulse',friend:false,shooter:e.id,
      vx:Math.sin(angle)*speed,vz:Math.cos(angle)*speed,age:0,time:game.time,life:HOSTILE_RANGE/speed,
      damage:hot?16:e.superboss?10:7,blast:0,color:hot?0xff7e35:0xff3357,shieldFactor:1}
    game.shots.push(shot)
    game.emit('muzzle',shot)
  }
  game.emit('hostile',e)
  e.volley=null
  e.nextVolley=(e.superboss?4.1:5.3)/(e.haste??1)
}

export function updateBoss(game,e,dt){
  const next=game.phases[0]
  if(next&&!e.disabled&&e.hp+e.shield<=(e.max+e.shieldMax)*next.at){
    game.phases.shift()
    const {at,support,shield,...change}=next
    Object.assign(e,change)
    e.spin*=-1
    e.volley=null
    e.nextVolley=.8
    if(support){
      game.spawn(support)
      game.emit('support',e)
    }else if(shield){
      // Phase batteries carry a fixed charge, independent of the much
      // larger starting field. Restoring it never discards a live shield.
      e.shield=Math.min(e.shieldMax,e.shield+e.shieldReserve*shield)
      game.emit('barrier',e)
    }else game.emit('surge',e)
  }
  if(e.disabled){
    e.volley=null
    e.nextVolley=Math.max(.8,e.nextVolley)
  }else if(e.volley){
    if(game.time>=e.volley.start+e.volley.duration)releaseVolley(game,e)
  }else if((e.nextVolley-=dt)<=0){
    e.volley=armVolley(game,e)
    game.emit('charge',e)
  }
}
