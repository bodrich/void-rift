import {ConsolePanel,btn,esc} from './console.js'
import {ROCKS} from './battle.js'
import {legend,waypoint} from './course.js'
import {distance,fromLocal} from './flight.js'
import {coupler,hasCoupler} from './fleet.js'
import {DOCK} from './sector.js'
import {patrolSummary} from './patrol.js'
import {patrolWarning} from './patrol-alert.js'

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
    const rocks=game.sector?game.obstacles(p,p,radius):ROCKS
    if(layer('stones'))for(const r of rocks)show(r,r,'M-1 0A1 1 0 1 0 1 0A1 1 0 1 0 -1 0','#96b1c8',0,Math.max(1.22,r.r*35/radius))
    const reports=[]
    if(game.sector){
      if(hasCoupler(p)){
        if(!game.remote&&distance(p,DOCK)<radius+25){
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
        if(danger||layer('guards')&&g.detected&&distance(p,g)<sensors+g.r){
          const alert=danger&&patrolWarning(game,g,angle)
          reports.push(alert?g.id+' · '+alert+' · '+g.members.length:patrolSummary(g))
        }
        if(g.id==='Y5'&&layer('guards')){
          // Dotted southern perimeter, in the same chart frame as the AI.
          for(let i=-3;i<=3;i++){
            show('guard'+i,{x:g.x+i*4,z:g.z+2},'M-1 0H1L0 1.8Z','#ff9d64',bearing*180/Math.PI)
          }
        }
      }
      if(layer('marks'))for(const o of game.pins??[])show(o.id,o,legend.pin[2],legend.pin[1],0,.49)
      if(this.lastGame!==game){this.lastGame=game;this.echoes=new Map()}
      if(layer('peace'))for(const o of game.civilians??[]){
        if(distance(p,o)<=sensors){
          show(o.id,o,enemy,'#99e7ff',heading(o.angle),.8)
          this.echoes.set(o.id,{x:o.x,z:o.z,time:game.time})
        }else if(game.blind){
          const old=this.echoes.get(o.id)
          if(old&&game.time-old.time<=3.1&&distance(p,old)<=radius){
            show(o.id,old,diamond,'#8993aa')
            reports.push(o.id+' · '+Math.ceil(game.time-old.time)+' с назад')
          }
        }
      }
      if(game.call)show('call',game.call,legend.call[2],legend.call[1],0,.5,true)
      if(layer('cargo')&&!game.remote)for(const o of game.campaign.scrap??[]){
        if(!o.taken&&distance(p,o)<=sensors)show(o.id,o,'M-3 -3H-1V-2H-2V2H-1V3H-3ZM3 -3H1V-2H2V2H1V3H3Z','#77ffe0')
      }
      if(layer('places'))for(const o of game.points){
        if(o.type==='patrol'||(o.type==='ruin'&&distance(p,o)>22.5+(p.extent??0)))continue
        const [,color,d]=legend[o.type]
        show(o.id,waypoint(o),d,color,0,.55)
        if(o.opened||o.visited)show('cache'+o.id,o.cache,diamond,o.opened?'#9ca5bf':'#ee95ff')
      }
      for(const o of game.campaign.loot){
        const ore=o.item.type==='mineral'
        if(!layer(ore?'ore':'cargo')||distance(p,o)>sensors)continue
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
      const threat=!game.sector||e.boss||['contact','chase','search'].includes(group?.state)
      if(!threat&&(!layer('guards')||!group.detected||distance(p,e)>sensors+e.r+4))continue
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

const layers={stones:'Камни',peace:'Мирные борта',guards:'Дозоры',cargo:'Груз',ore:'Минералы',places:'Ориентиры',marks:'Мои метки'}
const presets={all:[],mining:['guards','peace','marks'],travel:['stones','cargo','ore','peace']}
export class RadarPanel extends ConsolePanel{
  constructor(scanner,settings,save){
    super('Радар','ТЕЛЕМЕТРИЯ  /  HUD')
    Object.assign(this,{scanner,settings,save})
  }
  draw(){
    const s=this.settings
    this.render(`<div class="columns"><div id="scanner-sample"></div><div>${Object.entries(layers).map(([key,label])=>`<label><input type="checkbox" data-layer="${key}" ${s[key]===false?'':'checked'}>${esc(label)}</label>`).join('')}</div></div>`,
      btn('radar',s.north?'Север сверху':'По камере')+btn('narrow','−')+btn('wide','+')+btn('mining','Добыча')+btn('travel','Перелёт')+btn('all','Все'),'',
      'Радиус · '+Math.round(this.scanner.radius*20)+' м · активные угрозы всегда видны')
    const sample=this.scanner.contacts.closest('svg').cloneNode(true)
    for(const e of [sample,...sample.querySelectorAll('[id]')])e.removeAttribute('id')
    sample.style.width='min(100%,30vh)'
    this.$('#scanner-sample').append(sample)
    this.page.onchange=e=>{s[e.target.dataset.layer]=e.target.checked;this.save();this.draw()}
  }
  act(id){
    if(id==='back')return this.close()
    const s=this.settings
    if(id==='radar')s.north=!s.north
    if(id==='narrow'||id==='wide')s.factor=Math.min(2,Math.max(.5,(s.factor||1)*(id==='narrow'?.5:2)))
    if(presets[id])for(const layer of Object.keys(layers))s[layer]=!presets[id].includes(layer)
    this.save();if(this.open)this.draw()
  }
}
