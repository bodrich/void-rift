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
  draw(game,angle,settings={}){
    const bearing=settings.north?0:angle
    const p=game.player,cos=Math.cos(bearing),sin=Math.sin(bearing)
    const base=Math.max(31,(p.extent??0)+15)
    const radius=this.radius=Math.max((p.extent??0)+5,base*(settings.factor??1))
    const layer=k=>settings[k]!==false
    const sensors=game.blind||game.fog?Math.min(30,base):base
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
    show('compass',{x:p.x,z:p.z},'M-2 -37L0 -41L2 -37Z',settings.north?'#ffba6d':'#d5fcff',(bearing-(settings.north?angle:0))*180/Math.PI)
    const size=35*p.scale/radius
    this.needle.setAttribute('d',size>1.9?'M0 -6.91 2.74 -4 2.85 4.96 1.02 5.61 0 4.74 -1.02 5.61 -2.85 4.96 -2.74 -4Z':'M0 -8 5.2 5 0 3 -5.2 5Z')
    this.needle.setAttribute('vector-effect','non-scaling-stroke')
    this.needle.setAttribute('transform','rotate('+heading(p.angle)+') scale('+(size>1.9?size:1)+')')
    this.needle.setAttribute('fill-opacity',size>1.9?.61:1)
    this.needle.setAttribute('fill',p.shield>0?'#92f7ff':'#ffc07f')
    this.vector.setAttribute('d','M0 0L'+project(p.vx,p.vz,2.28).join(' '))
    const rocks=game.obstacles(p,p,radius)
    if(layer('stones'))for(const r of rocks)show(r,r,'M-1 0A1 1 0 1 0 1 0A1 1 0 1 0 -1 0','#96b1c8',0,Math.max(1.22,r.r*35/radius))
    if(game.gate)show('gate',game.gate,'M-5 0A5 5 0 1 0 5 0A5 5 0 1 0 -5 0M-3 0A3 3 0 1 0 3 0A3 3 0 1 0 -3 0','#75ffff',0,1,true)
    for(const e of game.enemies){
      const group=game.groupsById?.[e.group]
      const threat=!game.sector||e.boss||['contact','chase','search'].includes(group?.state)
      if(!threat&&(!layer('guards')||!group.detected||distance(p,e)>sensors+e.r+4))continue
      const color=group?.truceUntil?'#a5dde3':group?.state==='search'?'#ffac42':'#ff5c7d'
      const angle=Math.hypot(e.vx,e.vz)>.35?Math.atan2(e.vx,e.vz):e.angle
      const shape=e.classId==='cruiser'?enemy+'M-4 4H4V5H-4Z':enemy
      show(e.id||e,e,shape,color,heading(angle),e.kind==='heavy'?1.09:.85,threat||group?.detected&&distance(e,p)<radius+e.r+4)
    }
    this.course.setAttribute('display',game.target?'inline':'none')
    for(const [id,dot] of this.active)if(!seen.has(id)){
      this.active.delete(id);dot.remove();this.pool.push(dot)
    }
  }
}
