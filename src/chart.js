import './chart.css'
import {legend,waypoint,title,lengthText,eta,risks,riskRadius} from './course.js'
import {coupler} from './fleet.js'
import {chartLabels} from './chart-labels.js'
import {BOUNDS,START} from './sector.js'
import {clamp,distance} from './flight.js'
import {surveyed} from './mining.js'
import {patrolSummary} from './patrol.js'
import {bulletins,constellation} from './quest-bulletins.js'
import {Journal,interact,questHUD} from './quest-ui.js'
import {initQuests,current,target,available,countQuests} from './quests.js'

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
  constructor(change,exit,save=()=>{}){
    this.change=change
    const root=this.root=document.createElement('dialog')
    root.id='chart'
    root.setAttribute('aria-label','Карта сектора Атлас')
    root.innerHTML=`
      <header><div><small>НАВИГАЦИЯ &nbsp; / &nbsp; 01</small><h2>Атлас</h2></div>
      <div id="chart-tools"><button id="fit">Весь сектор</button><button id="locate">К кораблю</button>
        <button id="minus" aria-label="Отдалить">−</button><button id="plus" aria-label="Приблизить">+</button></div></header>
      <div id="plate"><svg id="plot" aria-label="Карта, север сверху"></svg></div>
      <div id="chart-nav"><button id="show-journal">Журнал</button>
        <button id="chart-close">В полёт &nbsp;<kbd>M</kbd></button></div>
      <aside>
        <div id="layers"></div>
        <div id="contact-info"><div id="nearby"></div>
          <small id="target-id"></small><h3 id="target-name"></h3><output id="metrics"></output>
          <p id="detail-text"></p><p id="risk"></p>
          <button id="local-quests"></button>
          <button class="wide" id="set-course">Взять курс</button>
          <button id="unmark">Снять метку</button>
          <p id="bulletins"></p>
        </div>
      </aside>`
    document.body.append(root)
    const $=selector=>root.querySelector(selector)
    const plot=this.plot=$('#plot')
    this.$=$
    this.journal=new Journal(this,exit,save)
    $('#show-journal').onclick=()=>this.journal.show(this.game.campaign.quests.tracked)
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
    const finds=document.createElement('button')
    finds.innerHTML='<svg viewBox="-12 -12 24 24"><path d="M0 -8L8 0L0 8L-8 0ZM-3 0L0 3L3 0L0 -3Z" fill-rule="evenodd"/></svg>Находки'
    finds.style.setProperty('--ink','#79ffeb')
    finds.setAttribute('aria-pressed','true')
    finds.onclick=()=>{
      this.hideScrap=!this.hideScrap
      finds.setAttribute('aria-pressed',!this.hideScrap)
      this.render()
    }
    $('#layers').append(finds)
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
    root.oncancel=e=>{e.preventDefault();if(this.journal.root.hidden)exit();else this.journal.close()}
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
      this.review=this.hideScrap=false
      for(const b of this.$('#layers').children)b.setAttribute('aria-pressed',b!==this.$('#layers').lastElementChild)
    }
    this.game=g
    initQuests(g)
    this.$('#chart-close').innerHTML=(g.campaign.docked?'Назад':'В полёт')+' &nbsp;<kbd>M</kbd>'
    this.root.showModal()
    this.$('aside').scrollTop=0
    this.card(g.target)
    this.render()
  }
  close(){
    this.drag=null
    this.root.close()
    this.journal.root.hidden=true
    this.root.classList.remove('q-mode')
  }
  interact(...args){return interact(this,...args)}
  hud(...args){questHUD(...args)}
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
    if(this.selected!==o)this.$('aside').scrollTop=0
    this.selected=o
    const g=this.game,p=g.player,$=this.$
    const range=v=>lengthText(distance(waypoint(v),v.id==='B2'?coupler(p):p))
    const group=$('#nearby')
    group.replaceChildren()
    if(list.length>1)for(const v of list){
      const b=document.createElement('button')
      b.textContent=v.id+' · '+range(v)
      b.onclick=()=>{this.card(v,list);this.render()}
      group.append(b)
    }
    const q=o&&waypoint(o),time=q&&p.loadout.engine?eta(p,q):null
    const hazard=q?risks(p,q,g.points):[]
    $('#target-id').textContent=o?o.id+'   /   '+legend[o.type][0]:'КУРС ВРУЧНУЮ'
    $('#target-id').style.color=o?legend[o.type][1]:''
    $('#target-name').textContent=o?title(o):'Выберите цель'
    $('#detail-text').textContent=o?description(o,g):'Нажмите на знак, чтобы узнать расстояние и проложить курс. Колесо меняет масштаб, перетаскивание сдвигает карту.'
    const patrol=patrolSummary(g.groupsById?.[o?.id])
    $('#risk').textContent=[patrol,hazard.length?'Риск перехвата · '+hazard.map(r=>r.id).join(' / '):''].filter(Boolean).join('\n')
    const b=g.campaign.quests,rows=available(b)
    $('#bulletins').textContent=o?bulletins(b,o.id):''
    $('#show-journal').textContent='Журнал · '+countQuests(b)+'/73'
    const ids=o?rows.filter(q=>q.source===o.id||q.route.match(/[BPYRG]\d+/g)?.includes(o.id)||current(g,q.id)?.step.place===o.id).map(q=>q.id):[]
    $('#local-quests').hidden=!ids.length
    $('#local-quests').textContent='Дела здесь · '+ids.length
    $('#local-quests').onclick=()=>this.journal.show(ids.includes(b.tracked)?b.tracked:null,'local',{ids})
    $('#metrics').textContent=o?range(o)+'   /   '+(time==null?'Развернитесь':'≈ '+Math.ceil(time)+' с'):''
    $('#set-course').hidden=!o
    $('#unmark').hidden=!g.target
  }
  render(){
    const {plot,game:g}=this
    const w=plot.clientWidth,h=plot.clientHeight
    if(!w||!h)return
    const p=g.player
    const u=this.unit=Math.max(.01,Math.min((w-44)/BOUNDS.x,(h-42)/BOUNDS.z)*this.scale/2)
    this.cx=clamp(this.cx,-BOUNDS.x,BOUNDS.x)
    this.cz=clamp(this.cz,-BOUNDS.z,BOUNDS.z)
    const X=x=>w/2+(x-this.cx)*u,Y=z=>h/2+(z-this.cz)*u
    const path=(a,b,color,dash='')=>'<path d="M'+X(a.x)+' '+Y(a.z)+'L'+X(b.x)+' '+Y(b.z)+'" stroke="'+color+'" stroke-dasharray="'+dash+'"/>'
    const ring=(o,r,c)=>'<circle cx="'+X(o.x)+'" cy="'+Y(o.z)+'" r="'+r+'" fill="'+c+'12" stroke="'+c+'54" stroke-dasharray="3 3"/>'
    const points=g.points.filter(o=>o===g.target||this.filters.has(o.type)&&
      (!this.review||o.visited||g.campaign.surveyTime?.[o.id]!=null))
    if(this.selected&&!points.includes(this.selected))this.card(g.target)
    const {selected}=this
    const grid=u*(this.scale>3?10:50)
    let s=`<defs><pattern id="grid" width="${grid}" height="${grid}" x="${X(0)}" y="${Y(0)}" patternUnits="userSpaceOnUse">
      <path d="M0 ${grid}V0H${grid}" fill="none" stroke="#63caff3a"/><circle r="1.8" fill="#8cedff99"/></pattern></defs>
      <rect width="100%" height="100%" fill="url(#grid)"/>
      <rect x="${X(-BOUNDS.x)}" y="${Y(-BOUNDS.z)}" width="${2*BOUNDS.x*u}" height="${2*BOUNDS.z*u}" fill="#13396633" stroke="#74e2ff8c"/>`
    for(const o of points){
      const color=legend[o.type][1]
      const radius=g.groupsById?.[o.id]&&riskRadius(o)
      if(radius)s+=ring(o,radius*u,legend.patrol[1])
      if(o.type==='station'||o.type==='field')s+=ring(o,(o.safe||o.r)*u,color)
      if(o.type==='field'&&this.scale>3)for(const rock of g.rocks){
        if(rock.field===o.id&&g.campaign.scanned?.[rock.id])s+=ring(rock,Math.max(2,rock.r*u),g.campaign.veins[rock.id]?'#ffdd57':'#92b8ce')
      }
    }
    const cases=g.campaign.quests.cases
    if(cases.Q065?.choices.origin==='yes'){
      const o=g.groupsById.Y1
      s+=path({x:o.x-20,z:-BOUNDS.z},o,'#ffdfb2','4 6')
    }
    if(cases.Q003?.status==='done')s+=path(g.points.find(o=>o.id==='P3'),g.points.find(o=>o.id==='P8'),'#da91ff88','3 8')
    for(const id of ['Q037','Q051','Q068']){
      const row=cases[id]
      if(row?.status!=='done'||id==='Q051'&&row.choices.collector!=='barter')continue
      const records=row.proofs.filter(r=>['escort','race','visit'].includes(r.type))
      for(let i=1;i<records.length;i++)s+=path(records[i-1],records[i],'#70ffdf90','3 6')
    }
    const finds=this.hideScrap?[]:(g.campaign.scrap??[]).filter(item=>item.seen&&!item.taken)
    for(const item of finds){
      s+='<g transform="translate('+X(item.x)+' '+Y(item.z)+')"><title>'+item.item.name+' · '+lengthText(distance(item,p))+'</title>'+
        '<path d="M0 -5L5 0L0 5L-5 0Z" fill="#062033" stroke="#79ffeb" stroke-width="2"/></g>'
    }
    if(g.target)s+=path(p,waypoint(g.target),'#70fbff','6 4')
    if(selected&&selected!==g.target)s+=path(p,waypoint(selected),'#fffd','2 5')
    const task=current(g),cached=task?.step.type==='archive'&&task.book.contacts.includes(task.step.place)
    const dest=task&&!cached&&target(g,task)
    if(dest){
      s+=path(p,dest,'#ffcf7c','8 5')
      for(const actor of task.row.convoy?.actors??[])s+=ring(actor,6,'#ffcf7c')
    }
    const size=clamp(u*1.21,.54,1.28),font=clamp(u*13,10,Math.max(12,Math.min(20,h*.018)))
    plot.style.setProperty('--label-size',font+'px')
    const radius=clamp(u*16,7,13)
    this.locations=points.map(o=>({o,x:X(o.x),y:Y(o.z),r:o===selected||o===g.target?15:radius}))
    const reserved=[...this.locations,{x:X(p.x),y:Y(p.z),r:10},{x:24,y:h-23,r:22}]
    for(const item of finds)reserved.push({x:X(item.x),y:Y(item.z),r:6})
    if(dest)reserved.push({x:X(dest.x),y:Y(dest.z),r:18})
    const label=chartLabels(w,h,font,reserved)
    let names=dest?label(X(dest.x),Y(dest.z),19,task.q.id,'#ffcf7c'):''
    for(const {x,y,o,r} of this.locations){
      const [_,color,d]=legend[o.type]
      const base=o.id==='B2',active=g.target===o||o===selected
      const frame=g.target===o?'#70fbff':'white'
      names+=(base&&label(x,y,r+1,'B2 БАЗА',active?'white':color))||label(x,y,r+1,o.id,active?'white':color)
      s+=`<g transform="translate(${x} ${y})" tabindex="0" role="button" data-id="${o.id}" aria-label="${o.id} · ${title(o)}" style="color:${color}">
        <circle r="${radius}" fill="#030a20" opacity=".72"/><path d="${d}" transform="scale(${size})" fill="${o.state==='cleared'||o.type==='gate'?'none':color}" stroke="${color}" stroke-width=".95"/>
        ${base?'<path fill="none" d="M-9 -10H-13V10H-9" stroke="white" stroke-width="2"/>':''}
        ${active?'<path d="M-14 -7V-14H-7M7 -14H14V-7M14 7V14H7M-7 14H-14V7" stroke="'+frame+'" stroke-width="2" fill="none"/>':''}
        ${o.opened?'<path d="M-5 0L-1 5L6 -5" fill="none" stroke="white" stroke-width="2"/>':''}
        <title>${o.id} · ${title(o)}</title></g>`
    }
    s+=names+label(X(START.x),Y(START.z),12,'S1','#aacbe5')
    if(cases.Q028?.status==='done'){
      const o=g.groupsById.R2
      s+=label(X(o.x),Y(o.z),radius+1,constellation[cases.Q028.choices.stars],'#ffdfb2')
    }
    if(cases.Q034?.choices.lamp==='radar')s+=label(X(START.x),Y(START.z),12,'Курьер','#ffdfa8')
    if(this.scale>5)for(const item of finds)s+=label(X(item.x),Y(item.z),7,item.item.name,'#79ffeb')
    if(dest){
      s+='<g transform="translate('+X(dest.x)+' '+Y(dest.z)+')" pointer-events="none">'+
        '<path d="M-18 0L0 -18L18 0L0 18Z" stroke="#ffcf7c" fill="none" stroke-width="1.7"/></g>'
    }
    const a=180-p.angle*180/Math.PI
    s+=path(p,{x:p.x+p.vx*4/u,z:p.z+p.vz*4/u},'#b4eeff')
    s+=`<g transform="translate(${X(p.x)} ${Y(p.z)}) rotate(${a})"><path d="M0 -27V0" stroke="white" stroke-dasharray="2 3"/><path d="M0 -10L6 6L0 3L-6 6Z" fill="white" stroke="#04213d" stroke-width="1.5"/></g>
      <g transform="translate(14 ${h-18})"><path stroke="#8deaff" d="M0 -4V0H${grid}V-4" fill="none"/><text y="-8" fill="#bde7ff">${this.scale>3?'200 м':'1 км'}</text></g>`
    plot.innerHTML=s
  }
}
