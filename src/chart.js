import './chart.css'
import {legend,waypoint,title,lengthText,eta,risks} from './course.js'
import {BOUNDS,START} from './sector.js'
import {clamp,distance} from './flight.js'
import {surveyed} from './mining.js'

const icon=type=>'<svg viewBox="-12 -12 24 24"><path d="'+legend[type][2]+'"/></svg>'
function description(o,g){
  switch(o.type){
    case 'ruin':return (o.opened?'Тайник открыт':o.visited?'Осмотрено':o.seen?'Обнаружено':'Источник не опознан')+
      (o.visited?' · '+o.hint:' · Осмотрите объект с расстояния до 180 м.')
    case 'field':{
      const age=g.campaign.surveyTime?.[o.id]
      const data=surveyed(g.campaign,o.id)
      return 'Ø '+lengthText(o.r*2)+(age==null?' · Нет данных о составе':' · Осмотр '+Math.floor((g.time-age)/60)+' мин назад')+
        data.map(v=>'\n'+v.id+' · '+v.name+' · '+v.sections+' секц. · '+v.price+' CR/ед.').join('')
    }
    case 'patrol':return o.state==='cleared'?'Зачищено':'Зона патрулирования · Возможен бой'
    case 'station':return o.id==='B2'?'База · Ангар и торговля\nПодойдите с запада. До 200 м от маяка снизьте скорость до 40 м/с и нажмите G.':'Станция · Безопасная зона\nСтыковка недоступна'
    case 'gate':return 'Неактивны · Свободный пролёт'
  }
}

export class Chart {
  scale=1
  cx=0
  cz=0
  filters=new Set(Object.keys(legend))
  constructor(change,exit){
    this.change=change
    const root=this.root=document.createElement('dialog')
    root.id='chart'
    root.setAttribute('aria-label','Карта сектора Атлас')
    root.innerHTML=`
      <header><small>НАВИГАЦИЯ &nbsp; / &nbsp; 01</small><h2>Атлас</h2></header>
      <div id="plate"><svg id="plot" aria-label="Карта, север сверху"></svg></div>
      <div id="chart-tools"><button id="fit">Весь сектор</button><button id="locate">К кораблю</button>
        <button id="minus" aria-label="Отдалить">−</button><button id="plus" aria-label="Приблизить">+</button></div>
      <aside><button id="chart-close">В полёт &nbsp;<kbd>M</kbd></button>
        <div id="layers"></div>
        <div id="contact-info"><div id="nearby"></div>
          <small id="target-id"></small><h3 id="target-name"></h3><output id="metrics"></output>
          <p id="detail-text"></p><p id="risk"></p>
          <button class="wide" id="set-course">Взять курс</button>
          <button id="unmark">Снять метку</button>
        </div>
      </aside>`
    document.body.append(root)
    const $=selector=>root.querySelector(selector)
    const plot=this.plot=$('#plot')
    this.$=$
    for(const [key,[label,color]] of Object.entries(legend)){
      const b=document.createElement('button')
      b.innerHTML=icon(key)+label
      b.style.setProperty('--ink',color)
      b.setAttribute('aria-pressed','true')
      b.onclick=()=>{
        if(this.filters.has(key))this.filters.delete(key)
        else this.filters.add(key)
        b.setAttribute('aria-pressed',this.filters.has(key))
        this.render()
      }
      $('#layers').append(b)
    }
    const seen=document.createElement('button')
    seen.innerHTML=icon('ruin')+'Осмотрено'
    seen.style.setProperty('--ink','#baffee')
    seen.title='Показывать только разведанные поля и осмотренные сигналы'
    seen.setAttribute('aria-pressed','false')
    seen.onclick=()=>{
      this.review=!this.review
      seen.setAttribute('aria-pressed',!!this.review)
      this.render()
    }
    $('#layers').append(seen)
    $('#chart-close').onclick=exit
    root.oncancel=e=>{e.preventDefault();exit()}
    $('#fit').onclick=()=>{this.scale=1;this.cx=this.cz=0;this.render()}
    $('#locate').onclick=()=>{
      this.cx=this.game.player.x;this.cz=this.game.player.z
      this.scale=Math.max(this.scale,2.75);this.render()
    }
    $('#minus').onclick=()=>this.zoom(.76)
    $('#plus').onclick=()=>this.zoom(1.36)
    $('#set-course').onclick=()=>{this.change(this.selected);exit()}
    $('#unmark').onclick=()=>{this.change(null);this.card(null);this.render()}
    root.oncontextmenu=e=>{e.preventDefault();this.card(null);this.render()}
    plot.onwheel=e=>{e.preventDefault();this.zoom(Math.exp(-e.deltaY*.0014),e.clientX,e.clientY)}
    plot.onpointerdown=e=>{
      if(e.button!==0)return
      plot.setPointerCapture(e.pointerId)
      this.drag={id:e.target.closest("[data-id]")?.dataset.id,x:e.clientX,y:e.clientY,cx:this.cx,cz:this.cz}
    }
    plot.onpointermove=e=>{
      const d=this.drag
      if(!d)return
      const dx=e.clientX-d.x,dz=e.clientY-d.y
      if(Math.hypot(dx,dz)<4&&!d.moved)return
      d.moved=true
      this.cx=d.cx-dx/this.unit;this.cz=d.cz-dz/this.unit
      this.render()
    }
    plot.onpointercancel=()=>this.drag=null
    plot.onpointerup=e=>{
      const drag=this.drag
      this.drag=null
      if(!drag||drag.moved)return
      const b=plot.getBoundingClientRect()
      const gap=a=>Math.hypot(a.x-e.clientX+b.left,a.y-e.clientY+b.top)
      const direct=this.locations.find(a=>a.o.id===drag.id)
      const nearby=this.locations.filter(a=>gap(a)<22||a===direct).sort((a,b)=>gap(a)-gap(b))
      this.card(nearby[0]?.o,nearby.map(v=>v.o))
      this.render()
    }
    plot.onkeydown=e=>{
      const node=e.target.closest('[data-id]')
      if(node&&['Enter',' '].includes(e.key)){
        e.preventDefault()
        this.card(this.game.points.find(p=>p.id===node.dataset.id));this.render()
        $('#set-course').focus()
      }
    }
    plot.onfocusin=e=>{
      const v=this.locations.find(a=>a.o.id===e.target.dataset.id)
      if(v&&(v.x<10||v.y<10||v.x>plot.clientWidth-10||v.y>plot.clientHeight-10)){
        this.cx=v.o.x;this.cz=v.o.z;this.render()
        plot.querySelector('[data-id="'+v.o.id+'"]').focus()
      }
    }
    new ResizeObserver(()=>{if(root.open)this.render()}).observe(plot)
  }
  get open(){return this.root.open}
  show(g){
    if(g!==this.game){
      this.scale=1;this.cx=this.cz=0
      this.filters=new Set(Object.keys(legend))
      this.review=false
      for(const b of this.$('#layers').children)b.setAttribute('aria-pressed',b!==this.$('#layers').lastElementChild)
    }
    this.game=g
    this.root.showModal()
    this.card(g.target)
    this.render()
  }
  close(){this.drag=null;this.root.close()}
  zoom(factor,x,y){
    const b=this.plot.getBoundingClientRect()
    const mult=this.scale
    this.scale=clamp(mult*factor,1,14)
    if(x!=null){
      this.cx+=(x-b.left-b.width/2)*(1-mult/this.scale)/this.unit
      this.cz+=(y-b.top-b.height/2)*(1-mult/this.scale)/this.unit
    }
    this.render()
  }
  card(o,list=[]){
    this.selected=o
    const g=this.game,p=g.player,$=this.$
    const group=$('#nearby')
    group.replaceChildren()
    if(list.length>1)for(const v of list){
      const b=document.createElement('button')
      b.textContent=v.id+' · '+lengthText(distance(waypoint(v),p))
      b.onclick=()=>{this.card(v,list);this.render()}
      group.append(b)
    }
    const q=o&&waypoint(o),time=q&&eta(p,q)
    const hazard=q?risks(p,q,g.points):[]
    $('#target-id').textContent=o?o.id+'   /   '+legend[o.type][0]:'КУРС ВРУЧНУЮ'
    $('#target-id').style.color=o?legend[o.type][1]:''
    $('#target-name').textContent=o?title(o):'Выберите цель'
    $('#detail-text').textContent=o?description(o,g):'Нажмите на знак, чтобы узнать расстояние и проложить курс. Колесо меняет масштаб, перетаскивание сдвигает карту.'
    $('#risk').textContent=hazard.length?'Риск перехвата · '+hazard.map(r=>r.id).join(' / '):''
    $('#metrics').textContent=o?lengthText(distance(p,q))+'   /   '+(time==null?'Развернитесь':'≈ '+Math.ceil(time)+' с'):''
    $('#set-course').hidden=!o
    $('#unmark').hidden=!g.target
  }
  render(){
    const {plot,game:g,selected}=this
    const w=plot.clientWidth,h=plot.clientHeight
    if(!w||!h)return
    const p=g.player
    const u=this.unit=Math.min((w-44)/BOUNDS.x,(h-42)/BOUNDS.z)*this.scale/2
    this.cx=clamp(this.cx,-BOUNDS.x,BOUNDS.x)
    this.cz=clamp(this.cz,-BOUNDS.z,BOUNDS.z)
    const X=x=>w/2+(x-this.cx)*u,Y=z=>h/2+(z-this.cz)*u
    const path=(a,b,color,dash='')=>'<path d="M'+X(a.x)+' '+Y(a.z)+'L'+X(b.x)+' '+Y(b.z)+'" stroke="'+color+'" stroke-dasharray="'+dash+'"/>'
    const ring=(o,r,c)=>'<circle cx="'+X(o.x)+'" cy="'+Y(o.z)+'" r="'+r+'" fill="'+c+'12" stroke="'+c+'54" stroke-dasharray="3 3"/>'
    const points=g.points.filter(o=>o===g.target||this.filters.has(o.type)&&
      (!this.review||o.visited||g.campaign.surveyTime?.[o.id]!=null))
    const grid=u*(this.scale>3?10:50)
    let s=`<defs><pattern id="grid" width="${grid}" height="${grid}" x="${X(0)}" y="${Y(0)}" patternUnits="userSpaceOnUse">
      <path d="M0 ${grid}V0H${grid}" fill="none" stroke="#63caff3a"/><circle r="1.8" fill="#8cedff99"/></pattern></defs>
      <rect width="100%" height="100%" fill="url(#grid)"/>
      <rect x="${X(-BOUNDS.x)}" y="${Y(-BOUNDS.z)}" width="${2*BOUNDS.x*u}" height="${2*BOUNDS.z*u}" fill="#13396633" stroke="#74e2ff8c"/>
      <text x="${X(START.x)-18}" y="${Y(START.z)+4}" text-anchor="end" fill="#aacbe5">S1</text>`
    for(const o of points){
      const color=legend[o.type][1]
      if(o.type==='patrol'&&o.state!=='cleared')s+=ring(o,35*u,color)
      if(o.type==='station'||o.type==='field')s+=ring(o,(o.safe||o.r)*u,color)
      if(o.type==='field'&&this.scale>3)for(const rock of g.rocks){
        if(rock.field===o.id&&g.campaign.scanned?.[rock.id])s+=ring(rock,Math.max(2,rock.r*u),g.campaign.veins[rock.id]?'#ffdd57':'#92b8ce')
      }
    }
    if(g.target)s+=path(p,waypoint(g.target),'#70fbff','6 4')
    if(selected&&selected!==g.target)s+=path(p,waypoint(selected),'#fffd','2 5')
    const size=clamp(u*1.21,.63,1.28)
    this.locations=points.map(o=>({o,x:X(o.x),y:Y(o.z)}))
    for(const {x,y,o} of this.locations){
      const [_,color,d]=legend[o.type]
      const base=o.id==='B2',active=g.target===o||o===selected
      const label=o.id+(base?'  БАЗА':'')
      s+=`<g transform="translate(${x} ${y})" tabindex="0" role="button" data-id="${o.id}" aria-label="${o.id} · ${title(o)}" style="color:${color}">
        <circle r="13" fill="#030a20" opacity=".72"/><path d="${d}" transform="scale(${size})" fill="${o.state==='cleared'||o.type==='gate'?'none':color}" stroke="${color}" stroke-width=".95"/>
        ${base?'<path fill="none" d="M-9 -10H-13V10H-9" stroke="white" stroke-width="2"/>':''}
        ${active?'<path d="M-14 -7V-14H-7M7 -14H14V-7M14 7V14H7M-7 14H-14V7" stroke="white" stroke-width="2" fill="none"/>':''}
        ${o.opened?'<path d="M-5 0L-1 5L6 -5" fill="none" stroke="white" stroke-width="2"/>':''}
        <text x="${o.id==='B4'?-15:15}" text-anchor="${o.id==='B4'?'end':'start'}" y="4" fill="${active?'white':color}">${label}</text></g>`
    }
    const a=180-p.angle*180/Math.PI
    s+=path(p,{x:p.x+p.vx*4/u,z:p.z+p.vz*4/u},'#b4eeff')
    s+=`<g transform="translate(${X(p.x)} ${Y(p.z)}) rotate(${a})"><path d="M0 -27V0" stroke="white" stroke-dasharray="2 3"/><path d="M0 -10L6 6L0 3L-6 6Z" fill="white" stroke="#04213d" stroke-width="1.5"/></g>
      <g transform="translate(14 ${h-18})"><path stroke="#8deaff" d="M0 -4V0H${grid}V-4" fill="none"/><text y="-8" fill="#bde7ff">${this.scale>3?'200 м':'1 км'}</text></g>`
    plot.innerHTML=s
  }
}
