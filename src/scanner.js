import {ROCKS} from './battle.js'
import {legend,waypoint} from './course.js'
import {distance,fromLocal} from './flight.js'
import {coupler} from './fleet.js'
import {DOCK} from './sector.js'
import {patrolSummary} from './patrol.js'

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
    this.report=document.createElement('output')
    this.report.id='guard-report'
    this.report.hidden=true
    this.report.setAttribute('aria-label','Состав дозора')
    this.contacts.closest('#instruments').append(this.report)
    this.vector=this.contacts.appendChild(pip('path',{stroke:'white',opacity:.79,'stroke-width':.84}))
    this.course=this.contacts.appendChild(pip('path',{stroke:'white',fill:'none',d:frame,'stroke-width':1.38}))
  }
  draw(game,bearing){
    const p=game.player,cos=Math.cos(bearing),sin=Math.sin(bearing)
    const radius=Math.max(31,(p.extent??0)+15)
    const heading=angle=>180-(angle-bearing)*180/Math.PI
    const project=(x,z,k)=>[(x*cos-z*sin)*k,(z*cos+x*sin)*k]
    const place=(o,rotation=0)=>{
      const k=35/Math.max(radius,distance(p,o)),[x,y]=project(o.x-p.x,o.z-p.z,k)
      return 'translate('+x+' '+y+') rotate('+rotation+')'
    }
    const seen=new Set()
    const show=(id,o,d,color,angle=0,scale=1,edge=false)=>{
      if(!edge&&distance(p,o)>radius)return
      seen.add(id)
      let dot=this.active.get(id)
      if(!dot){
        dot=this.pool.pop()||pip('path',{'stroke-width':.42,stroke:'#071128','fill-rule':'evenodd'})
        this.contacts.insertBefore(dot,this.course)
        this.active.set(id,dot)
      }
      dot.setAttribute('fill',color)
      dot.setAttribute('d',d)
      dot.setAttribute('transform',place(o,angle)+' scale('+scale+')')
    }
    const size=35*p.scale/radius
    this.needle.setAttribute('d',size>1.9?'M0 -6.91 2.74 -4 2.85 4.96 1.02 5.61 0 4.74 -1.02 5.61 -2.85 4.96 -2.74 -4Z':'M0 -8 5.2 5 0 3 -5.2 5Z')
    this.needle.setAttribute('vector-effect','non-scaling-stroke')
    this.needle.setAttribute('transform','rotate('+heading(p.angle)+') scale('+(size>1.9?size:1)+')')
    this.needle.setAttribute('fill-opacity',size>1.9?.61:1)
    this.needle.setAttribute('fill',p.shield>0?'#92f7ff':'#ffc07f')
    this.vector.setAttribute('d','M0 0L'+project(p.vx,p.vz,2.28).join(' '))
    const rocks=game.sector?game.obstacles(p,p,radius):ROCKS
    for(const r of rocks)show(r,r,'M-1 0A1 1 0 1 0 1 0A1 1 0 1 0 -1 0','#96b1c8',0,Math.max(1.22,r.r*35/radius))
    const reports=[]
    if(game.sector){
      if(p.scale>1.5){
        if(distance(p,DOCK)<radius+25){
          const node=coupler(p)
          show('coupler',node,diamond,'#ffec75')
          reports.push('Узел B2 · '+Math.round(distance(node,DOCK)*20)+' м')
        }
        const rim=rocks.filter(o=>o.id.startsWith('G1-'))
        if(rim.length){
          const stern=fromLocal(p,{x:0,z:5.63})
          const clearance=Math.min(...rim.map(o=>distance(stern,o)-o.r))
          reports.push('Корма → обод · '+Math.max(0,Math.floor(clearance*20))+' м')
          show('stern',stern,'M-3 -1H3V1H-3Z','#ffe7af',heading(p.angle))
        }
      }
      for(const g of game.groups){
        if(!g.near||!g.members.length)continue
        const danger=['contact','chase','search'].includes(g.state)
        if(g.type==='field'&&distance(p,g)<radius+g.r||danger||
          g.members.some(e=>distance(e,p)<radius+e.r+4))reports.push(patrolSummary(g))
        if(g.id==='Y5'){
          // Dotted southern perimeter, in the same chart frame as the AI.
          for(let i=-3;i<=3;i++){
            show('guard'+i,{x:g.x+i*4,z:g.z+2},'M-1 0H1L0 1.8Z','#ff9d64',bearing*180/Math.PI)
          }
        }
      }
      for(const o of game.campaign.scrap??[]){
        if(!o.taken)show(o.id,o,'M-3 -3H-1V-2H-2V2H-1V3H-3ZM3 -3H1V-2H2V2H1V3H3Z','#77ffe0')
      }
      for(const o of game.points){
        if(o.type==='patrol'||(o.type==='ruin'&&distance(p,o)>22.5+(p.extent??0)))continue
        const [,color,d]=legend[o.type]
        show(o.id,waypoint(o),d,color,0,.55)
        if(o.opened||o.visited)show('cache'+o.id,o.cache,diamond,o.opened?'#9ca5bf':'#ee95ff')
      }
      for(const o of game.campaign.loot){
        const ore=o.item.type==='mineral'
        show(o.id,o,ore?diamond:'M-2 -2H2V2H-2Z',ore?'#ffdc72':'#98ffcb')
      }
    }
    const summary=reports.join('\n')
    if(this.report.textContent!==summary){
      this.report.hidden=!summary
      this.report.textContent=summary
    }
    for(const e of game.enemies){
      const group=game.groupsById?.[e.group]
      const threat=!game.sector||['contact','chase','search'].includes(group.state)
      const color=group?.truceUntil?'#a5dde3':group?.state==='search'?'#ffac42':'#ff5c7d'
      const angle=Math.hypot(e.vx,e.vz)>.35?Math.atan2(e.vx,e.vz):e.angle
      const shape=e.classId==='cruiser'?enemy+'M-4 4H4V5H-4Z':enemy
      show(e.id||e,e,shape,color,heading(angle),e.kind==='heavy'?1.09:.85,threat||group?.detected&&distance(e,p)<radius+e.r+4)
    }
    this.course.setAttribute('display',game.target?'inline':'none')
    if(game.target)this.course.setAttribute('transform',place(waypoint(game.target)))
    for(const [id,dot] of this.active)if(!seen.has(id)){
      this.active.delete(id);dot.remove();this.pool.push(dot)
    }
  }
}
