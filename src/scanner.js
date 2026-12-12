import {ROCKS} from './battle.js'
import {legend,waypoint} from './course.js'
import {distance} from './flight.js'

const NS='http://www.w3.org/2000/svg'
const pip=(name,attrs)=>{
  const node=document.createElementNS(NS,name)
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value)
  return node
}
const enemy='M0 -4L3.5 3.5 0 2-3.5 3.5Z'
const diamond='M0 -3L3 0L0 3L-3 0Z'
const frame='M-4 -1V-4H-1 M1 -4H4V-1 M4 1V4H1 M-1 4H-4V1'

// Stable SVG instances are recycled by contact ID as the ship moves.
export class Scanner {
  needle=document.getElementById('nose')
  contacts=document.getElementById('contacts')
  active=new Map()
  pool=[]
  constructor(){
    this.vector=this.contacts.appendChild(pip('path',{stroke:'white',opacity:.79,'stroke-width':.84}))
    this.course=this.contacts.appendChild(pip('path',{stroke:'white',fill:'none',d:frame,'stroke-width':1.38}))
  }
  draw(game,bearing){
    const p=game.player,cos=Math.cos(bearing),sin=Math.sin(bearing)
    const heading=angle=>180-(angle-bearing)*180/Math.PI
    const project=(x,z,k)=>[(x*cos-z*sin)*k,(z*cos+x*sin)*k]
    const place=(o,rotation=0)=>{
      const k=35/Math.max(31,distance(p,o)),[x,y]=project(o.x-p.x,o.z-p.z,k)
      return 'translate('+x+' '+y+') rotate('+rotation+')'
    }
    const seen=new Set()
    const show=(id,o,d,color,angle=0,scale=1,edge=false)=>{
      if(!edge&&distance(p,o)>31)return
      seen.add(id)
      let dot=this.active.get(id)
      if(!dot){
        dot=this.pool.pop()||pip('path',{'stroke-width':.42,stroke:'#071128'})
        this.contacts.insertBefore(dot,this.course)
        this.active.set(id,dot)
      }
      dot.setAttribute('fill',color)
      dot.setAttribute('d',d)
      dot.setAttribute('transform',place(o,angle)+' scale('+scale+')')
    }
    this.needle.setAttribute('transform','rotate('+heading(p.angle)+')')
    this.needle.setAttribute('fill',p.shield>0?'#92f7ff':'#ffc07f')
    this.vector.setAttribute('d','M0 0L'+project(p.vx,p.vz,2.28).join(' '))
    const rocks=game.sector?game.obstacles(p,p,31):ROCKS
    for(const r of rocks)show(r,r,'M-1 0A1 1 0 1 0 1 0A1 1 0 1 0 -1 0','#96b1c8',0,Math.max(1.22,r.r*35/31))
    if(game.sector){
      for(const o of game.points){
        if(o.type==='patrol'||(o.type==='ruin'&&distance(p,o)>22.5))continue
        const [,color,d]=legend[o.type]
        show(o.id,waypoint(o),d,color,0,.55)
        if(o.opened||o.visited)show('cache'+o.id,o.cache,diamond,o.opened?'#9ca5bf':'#ee95ff')
      }
      for(const o of game.campaign.loot){
        const ore=o.item.type==='mineral'
        show(o.id,o,ore?diamond:'M-2 -2H2V2H-2Z',ore?'#ffdc72':'#98ffcb')
      }
    }
    for(const e of game.enemies){
      const threat=!game.sector||['contact','chase'].includes(game.groupsById[e.group].state)
      show(e.id||e,e,enemy,'#ff5c7d',heading(e.angle),1,threat)
    }
    this.course.setAttribute('display',game.target?'inline':'none')
    if(game.target)this.course.setAttribute('transform',place(waypoint(game.target)))
    for(const [id,dot] of this.active)if(!seen.has(id)){
      this.active.delete(id);dot.remove();this.pool.push(dot)
    }
  }
}
