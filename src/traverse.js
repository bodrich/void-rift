import {deckProfile,turretProfile} from './clearance.js'
import {clamp,heading,turn} from './flight.js'

// Positive yaw swings to port in model space (-Z forward). Aft uses one
// continuous interval around +π so it can never take a shortcut via zero.
const arcs={
  player:[[-77,145],[-145,77],[66,294]],
  scout:[[-143,143]],
  heavy:[[-84,152],[-152,84]]
}
const degree=Math.PI/180,limit=25*degree
const tables=new WeakMap()
const approach=(x,y,step)=>x+clamp(y-x,-step,step)

// Lower edge of an elevated cylindrical band at horizontal distance d:
// h = axis + d*tan(elevation) - r/cos(elevation). Invert it to find
// the minimum safe inclination of the cradle over each patch of plating.
function rise(d,gap,r){
  if(gap>=r)return 0
  if(d*Math.sin(limit)+gap*Math.cos(limit)<r)return Infinity
  return Math.asin(r/Math.hypot(d,gap))-Math.atan2(gap,d)
}

function clearance(deck,t,yaw){
  const c=Math.cos(yaw),s=Math.sin(yaw)
  let needed=0
  for(const b of t.rig.barrels){
    const start=b.start-t.rig.recoil,end=Math.hypot(b.end,b.r)
    for(let d=start;d<=end+.02;d+=.04){
      for(let x=b.x-b.width;x<=b.x+b.width+.02;x+=.04){
        const px=t.x-d*s+x*c,pz=t.z-d*c-x*s
        const top=deck.height(px,pz)
        const gap=t.axis-top-.034
        if(gap>=b.r)continue
        if(deck.bridge(px,pz)&&top>1.24)return Infinity
        needed=Math.max(needed,rise(d,gap,b.r))
      }
    }
  }
  return needed
}

// Stop at the first impassable obstruction on either side of the stowed
// position. The envelope raises the barrels *before* reaching a low obstacle,
// so a fast drag cannot drive them through it while elevation catches up.
function stops(deck,t,kind){
  let cache=tables.get(deck)
  if(!cache)tables.set(deck,cache=new Map())
  const key=[t.index,t.x,t.y,t.z].join('/')
  if(cache.get(key)?.rig===t.rig)return cache.get(key)
  const aft=t.index>=2&&!t.x
  const arc=t.index>=2?(t.x<0?0:1):t.index
  const [left,right]=aft?arcs.player[2]:arcs[kind][arc],home=aft?180:0
  const lift=new Float64Array(right-left+1)
  let lo=home,hi=home
  for(const step of [-1,1]){
    for(let i=home;i>=left&&i<=right;i+=step){
      const angle=clearance(deck,t,i*degree)
      if(angle>limit)break
      lift[i-left]=angle
      lo=Math.min(lo,i);hi=Math.max(hi,i)
    }
  }
  for(let i=lo-left+1;i<=hi-left;i++)lift[i]=Math.max(lift[i],lift[i-1]-.65*degree)
  for(let i=hi-left-1;i>=lo-left;i--)lift[i]=Math.max(lift[i],lift[i+1]-.65*degree)
  // Expand by one sample before interpolation. Between adjacent samples
  // the result covers both end heights and preserves the servo slope bound.
  const envelope=lift.map((value,i)=>Math.max(value,lift[i-1]||0,lift[i+1]||0))
  const result={rig:t.rig,minYaw:lo*degree,maxYaw:hi*degree,home:home*degree,
    liftAt(yaw){
      const i=clamp(yaw/degree-left,lo-left,hi-left)
      const j=Math.floor(i)
      return envelope[j]+(envelope[Math.ceil(i)]-envelope[j])*(i-j)
    }}
  cache.set(key,result)
  return result
}

export function fitTurrets(body,loadout){
  const deck=deckProfile(body.kind,loadout)
  for(const t of body.turrets){
    if(t.empty){t.blockReason='empty';continue}
    t.rig=turretProfile(body.kind,loadout?.turrets[t.index])
    t.axis=t.y+t.rig.trunnion
    t.deck=deck
    Object.assign(t,stops(deck,t,body.kind))
    t.yaw=t.home
    t.angle=body.angle+t.yaw
    t.elevation=t.liftAt(t.yaw)
    t.port=0
    t.tracking=false
    t.blocked=false
    t.blockReason=''
  }
  return body
}

// Match the render's YXZ transform. Model -Z is forward and bank precedes
// pitch. Both the launch position and the initial climb follow the hull.
function rotate(body,x,y,z){
  const cb=Math.cos(body.bank),sb=Math.sin(body.bank)
  const cp=Math.cos(body.pitch),sp=Math.sin(body.pitch)
  const c=Math.cos(body.angle),s=Math.sin(body.angle)
  const right=cb*x-sb*y,up=sb*x+cb*y,aft=sp*up+cp*z
  return {x:-c*right-s*aft,y:cp*up-sp*z,z:s*right-c*aft}
}
function position(body,x,y,z){
  const p=rotate(body,x,y,z)
  return {x:body.x+p.x*body.scale,height:p.y*body.scale,z:body.z+p.z*body.scale}
}
function localPort(t,index=t.port){
  const port=t.rig.ports[index]
  const ce=Math.cos(t.elevation),se=Math.sin(t.elevation)
  const c=Math.cos(t.yaw),s=Math.sin(t.yaw)
  const depth=port.z+t.kick*t.rig.recoil
  const z=port.y*se+depth*ce
  return {x:t.x+port.x*c+z*s,y:t.axis+port.y*ce-depth*se,z:t.z+z*c-port.x*s}
}

export function muzzle(body,t,spread=0,index=t.port){
  const m=localPort(t,index)
  const ce=Math.cos(t.elevation),yaw=t.yaw+spread
  const dir=rotate(body,-Math.sin(yaw)*ce,Math.sin(t.elevation),-Math.cos(yaw)*ce)
  return {...position(body,m.x,m.y,m.z),angle:Math.atan2(dir.x,dir.z),
    slope:dir.y/Math.hypot(dir.x,dir.z),mount:t.index,port:index}
}

// Envelope of a turret projected towards the ship's centreline. The two
// forward cradles can converge over the generators, but never interpenetrate.
function inward(t,yaw){
  const c=Math.abs(Math.cos(yaw)),s=Math.sign(t.x)*Math.sin(yaw)
  let reach=t.rig.radius
  if(s>0)for(const b of t.rig.barrels){
    reach=Math.max(reach,c*(Math.abs(b.x)+b.width)+s*Math.hypot(b.end,b.r))
  }
  return reach
}
function clashes(body,t,yaw){
  const other=body.turrets[t.index>2?t.index+(t.x<0?1:-1):1-t.index]
  if(!other?.hp||!t.x)return false
  const span=Math.abs(t.x-other.x)
  return inward(t,yaw)+inward(other,other.yaw)>span-.04
}

function obstructs(t,x,y,z,radius){
  const dx=x-t.x,dz=z-t.z
  if(y<t.y+t.rig.height+radius&&dx*dx+dz*dz<(t.rig.radius+radius)**2)return true
  const c=Math.cos(t.yaw),s=Math.sin(t.yaw)
  const across=dx*c-dz*s,forward=-dx*s-dz*c,up=y-t.axis
  const ce=Math.cos(t.elevation),se=Math.sin(t.elevation)
  const d=forward*ce+up*se+t.kick*t.rig.recoil,h=up*ce-forward*se
  for(const b of t.rig.barrels){
    if(d>=b.start-radius&&d<=b.end+radius&&
       Math.abs(across-b.x)<=b.width+radius&&Math.abs(h)<=b.r+radius)return true
  }
  return false
}

// Start at the selected bore, not at the pivot. Check the whole path as
// far as the silhouette. The deck is static, the adjacent barrels are not.
function sight(body,t,spread=0){
  const m=localPort(t)
  const s=Math.sin(t.yaw+spread),c=Math.cos(t.yaw+spread)
  const slope=Math.tan(t.elevation),port=t.rig.ports[t.port]
  const radius=.045
  let lift=0
  for(let i=0;i<10;i+=.055){
    const x=m.x-i*s,z=m.z-i*c,y=m.y+i*slope
    if(Math.abs(x)>4||Math.abs(z)>8)break
    const top=t.deck.height(x,z,radius)
    if(t.deck.bridge(x,z,radius)&&top>1.24)return {reason:'hull',lift:0}
    if(top>t.axis+port.y-radius){
      const d=(t.x-x)*s+(t.z-z)*c
      const need=rise(d,t.axis-top-radius,-port.y)
      if(need>limit)return {reason:'hull',lift:0}
      lift=Math.max(lift,need)
    }
    for(const other of body.turrets){
      if(other!==t&&other.hp>0&&obstructs(other,x,y,z,radius))return {reason:'turret',lift:0}
    }
  }
  // Leave a small reserve for allowed dispersion. Only the underlying
  // clearance angle, not the reserve, determines whether the bore is safe.
  return {reason:lift>t.elevation+1e-6?'hull':'',lift:lift?Math.min(limit,lift+.006):0}
}

function status(t,reason){
  t.blockReason=reason
  t.blocked=!!reason
}

export function stow(body,t){
  if(t.empty)return
  t.yaw=t.home
  t.angle=body.angle+t.yaw
  t.elevation=t.liftAt(t.yaw)
  t.kick=0
  t.parked=undefined
  t.extraLift=0
  t.tracking=false
  status(t,'broken')
}

// Steer in the unwrapped local interval, even when the shorter route goes
// through a stop. The final exponential approach eases into each limit.
export function track(body,t,dt,point,rate){
  if(!t.hp){stow(body,t);return}
  t.kick=Math.max(0,t.kick-dt*6.7)
  const pivot=position(body,t.x,t.axis,t.z)
  const mid=(t.minYaw+t.maxYaw)*.5
  const desired=mid+turn(body.angle+mid,heading(pivot,point))
  let target=clamp(desired,t.minYaw,t.maxYaw)
  // Keep the previous stop while the sight jitters around the opposite
  // bearing. Otherwise a one-pixel motion could command a full return sweep.
  if(target!==desired){
    if(Math.abs(desired-mid)>Math.PI-8*degree){
      target=t.parked??(t.yaw<=mid?t.minYaw:t.maxYaw)
    }
    t.parked=target
  }else t.parked=undefined
  const delta=target-t.yaw
  const room=delta>0?t.maxYaw-t.yaw:t.yaw-t.minYaw
  const step=Math.min(rate*dt,Math.max(.00001,room*(1-Math.exp(-26*dt))))
  const next=approach(t.yaw,target,step)
  const blocked=clashes(body,t,next)
  if(!blocked)t.yaw=next
  t.angle=body.angle+t.yaw
  const lift=t.liftAt(t.yaw)
  if(Math.abs(delta)>.05)t.extraLift=0
  t.elevation=Math.max(lift,approach(t.elevation,Math.max(lift,t.extraLift||0),dt*2.45))
  t.tracking=Math.abs(t.yaw-desired)>.024
  status(t,target!==desired?'arc':blocked?'turret':'')
}

export function ready(body,t,spread=0,allowTracking=false){
  // Under manual fire, a stop limits traverse, not the trigger. Keep the
  // current barrel direction and still check the deck and adjacent turrets.
  const atStop=allowTracking&&t.blockReason==='arc'
  if(!t.hp||(t.blocked&&!atStop)||(t.tracking&&!allowTracking))return false
  const line=sight(body,t,spread)
  t.extraLift=line.lift
  if(!atStop||line.reason)status(t,line.reason)
  return !line.reason
}

export function discharge(t){
  t.kick=1
  t.port=(t.port+1)%t.rig.ports.length
  t.extraLift=0
}
