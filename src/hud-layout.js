export function overlaps(a,b){
  return a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom
}
export function box(x,y,width,height){
  return {left:x-width/2,right:x+width/2,top:y-height/2,bottom:y+height/2,x,y}
}

// Move the short label and its symbol together. Prefer the projected
// position, then the closest free side of any obstructing instrument.
export function placePin(dial,w,h,x,y,width,height){
  const occupied=dial.occupied
  const original=box(x,y,width,height)
  if(!occupied)return original
  if(!occupied.some(b=>overlaps(original,b))){
    occupied.push(original)
    return original
  }
  const candidates=[]
  for(const obstacle of occupied){
    for(const u of [obstacle.left-width/2-3,obstacle.right+width/2+3])candidates.push(box(u,y,width,height))
    for(const v of [obstacle.top-height/2-3,obstacle.bottom+height/2+3])candidates.push(box(x,v,width,height))
  }
  const cost=p=>Math.hypot(p.x-x,p.y-y)
  // Never move an offscreen bearing across the pilot to the opposite side.
  const point=candidates.filter(p=>(p.x-dial.x)*(x-dial.x)+(p.y-dial.y)*(y-dial.y)>=0&&
    p.left>=0&&p.right<=w&&p.top>=0&&p.bottom<=h-dial.footer&&
    !occupied.some(b=>overlaps(p,b))).sort((a,b)=>cost(a)-cost(b))[0]??original
  occupied.push(point)
  return point
}

// A shifted tag must still point to the real pickup or waypoint. Don't
// paint its connector across the very readouts that displaced the tag.
export function pinLeader(ctx,dial,w,h,x,y,u,v,color){
  if(!dial.occupied||Math.hypot(x-u,y-v)<.5)return
  ctx.save()
  for(const r of dial.occupied){
    if(Math.min(x,u)>r.right||Math.max(x,u)<r.left||Math.min(y,v)>r.bottom||Math.max(y,v)<r.top)continue
    ctx.beginPath()
    ctx.rect(0,0,w,h)
    ctx.rect(r.left,r.top,r.right-r.left,r.bottom-r.top)
    ctx.clip('evenodd')
  }
  ctx.beginPath()
  ctx.moveTo(x,y)
  ctx.lineTo(u,v)
  ctx.strokeStyle=color
  ctx.lineWidth=1
  ctx.stroke()
  ctx.restore()
}

// When the standard positions are full, slide a readout flush with the
// obstacles that bound the local free space. Never fall back to an overlap.
export function nearbySlot(layout,w,h,origin,width,height,penalty){
  const dx=width/2+2,dy=height/2+2
  const xs=[origin.x],ys=[origin.y]
  for(const r of layout.occupied){
    xs.push(r.left-dx,r.right+dx)
    ys.push(r.top-dy,r.bottom+dy)
  }
  let best,cost=Infinity
  for(const x of xs){
    if(x<dx||x>w-dx)continue
    for(const y of ys){
      if(y<dy||y>h-layout.footer-dy)continue
      const next=penalty(x,y)
      if(!(next<cost))continue
      const candidate=box(x,y,width,height)
      if(layout.occupied.some(b=>overlaps(b,candidate)))continue
      best=candidate;cost=next
    }
  }
  if(best)layout.occupied.push(best)
  return best
}
