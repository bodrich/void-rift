import {t,seconds} from './i18n.js'
import {box,overlaps} from './hud-layout.js'
export {box,overlaps} from './hud-layout.js'
import {frames,roleNames,equipmentText} from './patrol.js'
import {Vector3} from 'three'
import {clamp,covers} from './flight.js'
import {command} from './watch.js'

// Frame the visible model, including bank and pitch. The physics radius is
// too short for the bow, and does not change when the camera is tilted.
export function hullBounds(mesh,camera,w,h){
  const geometry=mesh.geometry
  if(!geometry.boundingBox)geometry.computeBoundingBox()
  const {min,max}=geometry.boundingBox
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
  const v=new Vector3()
  for(let i=0;i<8;i++){
    v.set(i&1?max.x:min.x,i&2?max.y:min.y,i&4?max.z:min.z)
      .applyMatrix4(mesh.matrixWorld).project(camera)
    const x=(1+v.x)*w*.5,y=(1-v.y)*h*.5
    left=Math.min(left,x);right=Math.max(right,x)
    top=Math.min(top,y);bottom=Math.max(bottom,y)
  }
  return {left,top,right,bottom,x:(left+right)*.5,y:(top+bottom)*.5}
}

// A real mesh hit wins. The forgiving planar fallback must not select two
// ships just because the expanded collision areas overlap.
export function hoveredShip(aim,player,enemies){
  if(aim.target)return enemies.includes(aim.target)?aim.target:null
  const point={x:player.x+aim.ax,z:player.z+aim.az}
  let closest=null,range=Infinity
  for(const e of enemies){
    const d=Math.hypot(point.x-e.x,point.z-e.z)
    if(d<range&&covers(e,point,.66)){range=d;closest=e}
  }
  return closest
}
// Labels move, anchors stay on the ship. Prefer the previous position while
// it remains clear, so neighbouring labels don't swap every other frame.
export function placeLabel(anchor,width,height,w,h,taken,avoid,previous){
  const x=anchor.x,y=anchor.top-height/2-12
  const side=width/2+9
  const positions=[[x,y],[x,anchor.bottom+height/2+12],
    [anchor.left-side,anchor.y],[anchor.right+side,anchor.y],
    [x-side,y],[x+side,y],[x,y-height-5],[x,y-2*height-10]]
  let best,score=Infinity
  function tryAt(cx,cy,index){
    const candidate=box(clamp(cx,6+width/2,w-6-width/2),clamp(cy,5+height/2,h-5-height/2),width,height)
    if(taken.some(r=>overlaps(r,candidate)))return
    const collision=avoid.reduce((n,r)=>n+Number(overlaps(r,candidate)),0)
    const cost=collision*1000+Math.hypot(candidate.x-x,candidate.y-y)+index*2-(previous===index?17:0)
    if(cost<score){best={...candidate,index};score=cost}
  }
  positions.forEach(([cx,cy],index)=>tryAt(cx,cy,index))
  if(!best||score>=900){
    // A ship can pass behind the bottom readouts. Try both ends of the
    // obstructing text before drawing a leader across the player's hull.
    for(const obstacle of [...avoid,...taken]){
      if(obstacle.bottom<y-height||obstacle.top>anchor.bottom+height)continue
      for(const cx of [obstacle.left-side,obstacle.right+side]){
        tryAt(cx,y,8)
        tryAt(cx,anchor.y,9)
      }
    }
  }
  if(!best||score>=900){
    for(let cy=height/2+5;cy<h-height/2;cy+=height+2){
      for(const cx of [x,x-width-6,x+width+6,side,w-side])tryAt(cx,cy,10)
    }
  }
  return best
}

function edgeArrow(c,dx,dy,w,h,footer,occupied){
  const angle=Math.atan2(dy,dx)
  const ax=Math.cos(angle),ay=Math.sin(angle)
  const bottom=h-footer-13
  const d=Math.min((w/2-18)/Math.max(.001,Math.abs(ax)),(ay>0?bottom-h/2:h/2-18)/Math.max(.001,Math.abs(ay)))
  const x=w/2+d*ax,y=h/2+d*ay
  let spot
  for(const offset of [0,21,-21,42,-42,63,-63]){
    const b=box(clamp(x-offset*ay,14,w-14),clamp(y+offset*ax,14,bottom),19,19)
    if(!occupied.some(r=>overlaps(r,b))){spot=b;break}
  }
  if(!spot)return
  occupied.push(spot)
  c.save();c.translate(spot.x,spot.y);c.rotate(angle)
  c.beginPath();c.moveTo(-5,-6);c.lineTo(4,0);c.lineTo(-5,6)
  c.strokeStyle='#160e20';c.lineWidth=5;c.stroke()
  c.strokeStyle='#ffbd76';c.lineWidth=2.5;c.stroke()
  c.restore()
}

function brackets(c,b,color){
  c.beginPath()
  const length=clamp((b.right-b.left)*.16,7,16)
  for(const x of [-1,1])for(const y of [-1,1]){
    const cx=(x<0?b.left:b.right)+x*4,cy=(y<0?b.top:b.bottom)+y*4
    c.moveTo(cx-x*length,cy);c.lineTo(cx,cy);c.lineTo(cx,cy-y*length)
  }
  c.strokeStyle='#150c22cc';c.lineWidth=4;c.stroke()
  c.strokeStyle=color;c.lineWidth=1.8;c.stroke()
}

const labelHistory=new WeakMap()
export function drawContacts(c,view,game,cursor,aim,dial){
  const {w,h}=view,p=game.player,main=p.primaries?.find(g=>g.lockTarget&&g.lock>0)??p.primary
  const selected=hoveredShip(aim,p,game.enemies)
  const font=clamp(Math.round(h*.019),12,20)
  const occupied=[...(dial.occupied??[])],visible=[],controls=[]
  const obscured=[]
  const sign=dial.above?-1:1
  const avoid=[box(cursor.x,cursor.y,48,48),box(dial.x,dial.y,dial.size*.9,dial.size*.9)]
  // The fixed gauges are already covered by the measured footer.
  if(game.enemies.length||game.sector){
    for(const node of document.querySelectorAll('#progress,#commander,#combat button')){
      if(node.hidden)continue
      const r=node.getBoundingClientRect()
      if(r.width&&r.height)controls.push(box(r.x+r.width/2,r.y+r.height/2,r.width+14,r.height+12))
    }
    occupied.push(...controls,box(dial.x,dial.y+sign*dial.size*.215,dial.size*.97,dial.size*.56))
  }
  let banner
  const notice=document.getElementById('notice')
  if(notice.style.opacity==='1'){
    const rect=notice.getBoundingClientRect()
    banner=box(rect.left+rect.width/2,rect.top+rect.height/2,rect.width+10,rect.height+10)
    avoid.push(banner)
    controls.push(banner)
  }
  // The dial supplies a *suggested* clear region for ship labels. On a
  // small screen reserve the actual player mesh for damage readouts.
  dial.occupied=[...controls,...(dial.occupied??[])]
  if(view.hero?.visible)dial.occupied.push(hullBounds(view.hero,view.camera,w,h))
  for(const e of game.enemies){
    const mesh=view.enemies.get(e)
    const pixels=view.traffic?.visibleShips.get(e)?.pixels
    const {x,y,behind}=view.project(e.x,e.z)
    if(behind||x<6||x>w-6||y<6||y>h-6){
      if(game.sector&&Math.hypot(e.x-p.x,e.z-p.z)>31&&
         !['contact','chase'].includes(game.groupsById[e.group]?.state))continue
      const k=behind?-1:1
      const count=occupied.length
      edgeArrow(c,(x-dial.x)*k,(y-dial.y)*k,w,h,dial.footer,occupied)
      if(occupied.length>count)dial.occupied.push(occupied.at(-1))
      continue
    }
    if(!mesh&&!pixels)continue
    const r=pixels*.5
    const b=mesh?hullBounds(mesh,view.camera,w,h):{left:x-r,right:x+r,top:y-r,bottom:y+r,x,y}
    if(b.bottom>h-dial.footer)obscured.push(b)
    avoid.push(b)
    dial.occupied.push(box(b.x,b.y,b.right-b.left+12,b.bottom-b.top+12))
    const focus=e===selected,locking=main.lockTarget===e&&main.lock>0
    visible.push({e,b,focus,locking})
  }
  // Let the actual ship show through the readouts as it crosses them.
  // Keep unaffected controls at full contrast.
  const footer=document.getElementById('readouts')
  footer.style.maskImage=obscured.map(b=>
    'radial-gradient(ellipse '+Math.ceil((b.right-b.left)*.85)+'px '+Math.ceil((b.bottom-b.top)*.92)+
    'px at calc(50% + '+Math.round(b.x-w/2)+'px) '+Math.round(b.y-h+dial.footer)+'px,#000d 32%,#000)'
  ).join(',')
  visible.sort((a,b)=>Number(b.focus)-Number(a.focus))
  c.save()
  c.letterSpacing='.6px'
  c.font='650 '+font+'px "Golos Text Variable", sans-serif'
  c.textAlign='center'
  for(const contact of visible){
    const {e,b,focus,locking}=contact
    const heavy=e.kind==='heavy'
    const color=focus?'#ffed99':'#ffb875'
    if(locking){
      const radius=Math.max(b.right-b.left,b.bottom-b.top)*.57+7
      dial.occupied.push(box(b.x,b.y,2*radius+4,2*radius+4))
      c.beginPath();c.arc(b.x,b.y,radius,-Math.PI*.5,(main.lock*2-.5)*Math.PI)
      c.strokeStyle='#ffb967';c.lineWidth=2;c.stroke()
    }
    if(focus)brackets(c,b,color)
    const type=(frames[e.classId]?.name??(heavy?t.classes.destroyer:t.classes.frigate)).toUpperCase()
    const ticket=e.ticket,g=game.groupsById?.[e.group],watch=g?.watch
    const leader=g?.detected&&command[ticket?.commander]
    const action=watch?.offer&&watch.offer.id===e.id?t.hud.passage:ticket?.aid?t.hud.aid:
      g?.state==='chase'&&ticket?.retreat?t.hud.retreat:watch?.rally?t.hud.rally:''
    const reward=ticket?ticket.base+(leader?' + '+ticket.base/2:'')+' CR':''
    const order=leader?[leader.order,leader.hint,watch?.order?t.hud.active:watch?.ordered?t.hud.used:t.hud.available].join(' · '):''
    let details=''
    if(focus&&e.classId){
      const info=e.name?[type,game.room===game.waveCount?'':t.xp+' +'+e.xp,equipmentText(e)]:[e.group+' / '+roleNames[e.role],reward,order||equipmentText(e)]
      details=info.filter(Boolean).join(' · ')
    }
    if(e.boss&&!focus&&!locking&&!e.disabled)continue
    const label=e.disabled>0?t.hud.emp+' '+seconds(e.disabled).toUpperCase():[leader?'⌃⌃ '+leader.name:focus||heavy?e.name?.toUpperCase()??type:'',action].filter(Boolean).join(' · ')
    const labelHeight=label?font+6:0
    const detailSize=Math.max(10,Math.round(font*.78))
    let width=label?Math.ceil(c.measureText(label).width)+16:font*4,height=labelHeight+9
    if(details){
      c.save()
      c.font='500 '+detailSize+'px "IBM Plex Mono",monospace'
      width=Math.min(w-14,Math.max(width,Math.ceil(c.measureText(details).width)+20))
      height+=detailSize+9
      c.restore()
    }
    const tag=placeLabel(b,width,height,w,h-dial.footer-5,occupied,avoid,labelHistory.get(e))
    if(!tag)continue
    if(!focus&&!locking&&Math.hypot(p.x-e.x,p.z-e.z)>44&&
       Math.hypot(b.x-tag.x,b.y-tag.y)>Math.max(90,h*.14))continue
    labelHistory.set(e,tag.index)
    contact.tag=tag
    const {x,top,left}=tag
    const dx=tag.x-b.x,dy=tag.y-b.y
    const factor=Math.min(1,(b.right-b.left+8)/Math.max(.01,2*Math.abs(dx)),(b.bottom-b.top+8)/Math.max(.01,2*Math.abs(dy)))
    const ax=b.x+dx*factor,ay=b.y+dy*factor
    c.save()
    const lineBox={left:Math.min(ax,tag.x)-5,right:Math.max(ax,tag.x)+5,
      top:Math.min(ay,tag.y)-5,bottom:Math.max(ay,tag.y)+5}
    for(const r of banner?[...occupied,banner]:occupied){
      if(!overlaps(lineBox,r))continue
      c.beginPath()
      c.rect(0,0,w,h)
      c.rect(r.left,r.top,r.right-r.left,r.bottom-r.top)
      c.clip('evenodd')
    }
    c.beginPath();c.moveTo(ax,ay);c.lineTo(tag.x,tag.y)
    c.strokeStyle='#080717bb';c.lineWidth=3;c.stroke()
    c.strokeStyle=color;c.lineWidth=1;c.stroke()
    c.translate(ax,ay);c.rotate(Math.atan2(-dy,-dx))
    c.beginPath();c.moveTo(2,0);c.lineTo(-4,-5);c.lineTo(-4,5);c.closePath()
    c.strokeStyle='#0a0b1a';c.lineWidth=2;c.stroke()
    c.fillStyle=color;c.fill()
    c.restore()
    occupied.push(tag)
    dial.occupied.push(tag)
    const barTop=top+labelHeight
    if(label){
      c.fillStyle=focus?'#ffe998':'#080b20db'
      c.beginPath();c.moveTo(left+4,top);c.lineTo(tag.right,top)
      c.lineTo(tag.right-4,barTop);c.lineTo(left,barTop);c.fill()
      c.fillStyle=focus?'#191020':'#fff2df'
      c.fillText(label,Math.round(x),Math.round(top+font*.85+3))
    }
    if(details){
      c.save()
      c.font='500 '+detailSize+'px "IBM Plex Mono",monospace'
      c.fillStyle='#0b0d21f5'
      c.fillRect(left+3,barTop+6,width-6,detailSize+9)
      c.fillStyle='#ffdcac'
      c.fillText(details,Math.round(x),Math.round(barTop+detailSize+9),width-14)
      c.restore()
    }
    const length=width-8,unit=length/(e.max+e.shieldMax),hull=unit*e.hp
    c.fillStyle='#08091ce6';c.fillRect(left+3,barTop,length+2,7)
    c.fillStyle=color;c.fillRect(left+4,barTop+1,hull,5)
    c.fillStyle='#72e7ff';c.fillRect(left+4+hull,barTop+1,unit*e.shield,5)
  }
  c.restore()
  return {selected,visible}
}
