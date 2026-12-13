import './chart.css'
import {atPin,pinShape} from './markers.js'
import {MarkerPanel} from './marker-ui.js'
import {plans,planRoute,engage} from './guidance.js'
import {btn,esc} from './console.js'
import {mountQuestLayer,questCard,questLayer} from './quest-map.js'
import {systemName} from './save-vault.js'
import {legend,waypoint,title,lengthText,eta,risks,riskRadius} from './course.js'
import {coupler} from './fleet.js'
import {chartLabels,separateTraffic} from './chart-labels.js'
import {BOUNDS,CHART_SCALE,START} from './sector.js'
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
      const age=g.campaign.surveyTime?.[o.asset??o.id]
      const data=surveyed(g.campaign,o.asset??o.id)
      return 'Ø '+lengthText(o.r*2)+(age==null?' · Нет данных о составе':' · Осмотр '+Math.floor((g.time-age)/60)+' мин назад')+
        data.map(v=>'\n'+v.id+' · '+v.name+' · '+v.sections+' секц. · '+v.price+' CR/ед.').join('')
    }
    case 'patrol':return o.state==='cleared'?'Зачищено':'Зона патрулирования · Возможен бой'
    case 'station':return (o.id==='B2'?'База · Ангар и торговля':'Станция · Безопасная зона')+
      '\nДо 200 м от маяка снизьте скорость до 40 м/с и нажмите '+g.key('interact')+'.\n'+(g.portInfo?.(o.id)||'')
    case 'pin':return o.note+(o.source?'\n'+o.source+' · '+Math.floor(o.seenAt/60)+' мин · '+(o.missing?'Не найдено':'Последний осмотр'):'')
    case 'weather':{
      const t=g.time+30
      const forecast=['К центру',t%12<3?'Пауза связи':'На связи','Видимость 600 м',Math.floor(t/8)%2?'Снос ←':'Снос →']
      return o.description+' · через 30 с · '+(o.until&&o.until<=t?'Рассеется':forecast[o.kind])
    }
    case 'civilian':return 'Следует к '+o.to+' · '+o.status
    case 'call':return o.detail
    case 'gate':return 'По оси проёма · переход только по запросу. Журнал → Врата.'
  }
}

export class Chart {
  scale=1
  cx=0
  cz=0
  filters=new Set(Object.keys(legend))
  constructor(change,exit,save=()=>{}){
    this.change=change
    this.exit=exit
    this.markers=new MarkerPanel(this,save)
    const root=this.root=document.createElement('dialog')
    root.id='chart'
    root.setAttribute('aria-label','Карта сектора Атлас')
    root.innerHTML=`
      <header><div><small>НАВИГАЦИЯ &nbsp; / &nbsp; 01</small><h2>Атлас</h2></div>
      <div id="chart-tools"><button id="fit">Весь сектор</button><button id="locate">К кораблю</button>
        <button id="minus" aria-label="Отдалить">−</button><button id="plus" aria-label="Приблизить">+</button></div></header>
      <div id="plate"><svg id="plot" tabindex="0" aria-label="Карта, север сверху"></svg></div>
      <div id="chart-nav"><button id="show-journal">Журнал</button>
        <button id="chart-close">В полёт &nbsp;<kbd>M</kbd></button></div>
      <aside>
        <div id="chart-actions"><button id="bookmarks">Метки</button><button id="calls">Эфир</button><button id="threats">Сигналы</button></div>
        <div id="layers"></div>
        <div id="contact-info"><div id="nearby"></div>
          <small id="target-id"></small><h3 id="target-name"></h3><output id="metrics"></output>
          <p id="detail-text"></p><p id="risk"></p>
          <button id="local-quests"></button>
          <button class="wide" id="set-course">Взять курс</button>
          <div class="nav-extra"></div><button id="unmark">Снять метку</button>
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
      b.dataset.layer=key;b.innerHTML=icon(key)+label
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
    this.seen=seen
    mountQuestLayer(this)
    $('#bookmarks').onclick=()=>this.markers.list()
    $('#calls').onclick=()=>this.game.radioPanel()
    $('#threats').onclick=()=>this.game.showSignals()
    $('.nav-extra').onclick=e=>{
      const action=e.target.closest('button')?.dataset.cmd
      if(action)this.navigate(action)
    }
    $('#chart-close').onclick=exit
    root.oncancel=e=>{e.preventDefault();if(this.pickPin){this.pickPin=null;this.card(this.game.target);this.render()}else if(this.journal.root.hidden)exit();else this.journal.close()}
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
      if(this.pickPin){
        this.markers.edit({...this.pickPin,...atPin({x:this.cx,z:this.cz},(e.clientX-b.left-b.width/2)/this.unit,(e.clientY-b.top-b.height/2)/this.unit)})
        this.pickPin=null;return
      }
      const gap=a=>Math.hypot(a.x-e.clientX+b.left,a.y-e.clientY+b.top)
      const direct=this.locations.find(a=>a.o.id===drag.id)
      const nearby=this.locations.filter(a=>gap(a)<22||a===direct).sort((a,b)=>gap(a)-gap(b))
      this.card(nearby[0]?.o,nearby.map(v=>v.o))
      this.render()
    }
    plot.onkeydown=e=>{
      if(this.pickPin){
        const delta={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.code]
        if(delta){e.preventDefault();Object.assign(this.pickPin,atPin(this.pickPin.x!=null?this.pickPin:this.game.player,...delta));this.render()}
        if(e.code==='Enter'){
          e.preventDefault();this.markers.edit(this.pickPin.x!=null?this.pickPin:atPin(this.game.player));this.pickPin=null
        }
        return
      }
      const node=e.target.closest('[data-id]')
      if(node&&['Enter',' '].includes(e.key)){
        e.preventDefault()
        this.card(this.locations.find(p=>p.o.id===node.dataset.id)?.o);this.render()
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
      this.review=this.hideScrap=this.hideQuests=false
      for(const b of this.$('#layers').children)b.setAttribute('aria-pressed',b!==this.seen)
    }
    this.game=g
    this.$('h2').textContent=systemName(g.campaign.system)
    this.root.setAttribute('aria-label','Карта · '+systemName(g.campaign.system))
    this.$('#threats').hidden=!!g.remote
    initQuests(g)
    this.$('#chart-close').innerHTML=(g.campaign.docked?'Назад':'В полёт')+' &nbsp;<kbd>'+esc(g.key('map'))+'</kbd>'
    this.root.showModal()
    this.$('aside').scrollTop=0
    this.card(g.target)
    this.render()
  }
  close(){
    this.pickPin=null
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
    this.scale=clamp(mult*factor,1,14*CHART_SCALE)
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
    const b=g.campaign.quests
    $('#bulletins').textContent=o?bulletins(b,o.id):''
    $('#show-journal').textContent='Журнал · '+countQuests(b)+'/73'
    questCard(this,o)
    this.routes=o?plans(g,o):[]
    let actions=''
    if(o&&!g.campaign.docked){
      this.routes.forEach((route,i)=>{
        const risk=[...route.risk,...route.anomalies.map(v=>v.name)].map(esc)
        const label=route.via?(route.via.id?'Через '+route.via.id:'Обход '+i):'Прямой курс'
        actions+=`<small>${label} · ${lengthText(route.distance)} · ${Math.ceil(route.seconds)} с${risk.length?' · ⚠ '+risk.join(' / '):''}</small>`+
          btn('auto:'+i,'Лететь автоматически','main')
      })
      actions+='<small>Отключить · '+esc(g.key('stop'))+' / ручная тяга</small>'
    }
    if(o?.type==='pin')actions+=btn('edit','Изменить метку')+(g.target&&g.target!==o?btn('via','Лететь через точку'):'')
    else if(o)actions+=btn('mark','Запомнить объект')
    if(o?.type==='station'||o?.id==='Y5')actions=btn('market',g.remote?'Местные рейсы':'Терминал · цены и маршруты')+actions
    if(['weather','civilian','call'].includes(o?.type))actions=btn('radio','Связаться')+actions
    $('.nav-extra').innerHTML=actions
    $('#metrics').textContent=o?range(o)+'   /   '+(time==null?'Развернитесь':'≈ '+Math.ceil(time)+' с'):''
    $('#set-course').hidden=!o
    $('#unmark').hidden=!g.target
  }
  navigate(action){
    const [cmd,index]=action.split(':')
    const o=this.selected,g=this.game
    if(!o)return
    if(cmd==='cancel')return this.card(o)
    if(cmd==='mark')return this.markers.edit({...atPin(o),name:title(o),source:o.id,kind:'note'})
    if(cmd==='edit')return this.markers.edit(o)
    if(cmd==='market')return g.terminal(o.id)
    if(cmd==='radio')return g.radioPanel(o)
    const dest=cmd==='via'?g.target:o
    const plan=cmd==='via'?planRoute(g,dest,o):this.routes[index]
    if(!plan)return
    if(plan.anomalies.length&&cmd!=='allow'){
      this.routes.push(plan);this.pendingDest=dest
      this.$('.nav-extra').innerHTML='<small>На пути аномалия. Прямой проход может вызвать снос или помехи.</small>'+btn('allow:'+(this.routes.length-1),'Подтвердить вход','danger')+btn('cancel','Назад')
      return
    }
    const err=engage(g,cmd==='allow'?this.pendingDest:dest,plan,cmd==='allow')
    if(err){this.$('#risk').textContent=err;return}
    this.exit()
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
    const points=[...g.points,...g.pins,...g.civilians,...g.anomalies,...(g.call?[g.call]:[])].filter(o=>o.id===g.target?.id||this.filters.has(o.type)&&
      (!this.review||!['field','ruin'].includes(o.type)||o.visited||g.campaign.surveyTime?.[o.id]!=null))
    if(g.target&&!points.includes(g.target)){const ix=points.findIndex(o=>o.id===g.target.id);if(ix!==-1)points[ix]=g.target;else points.push(g.target)}
    if(this.selected&&!points.includes(this.selected))this.card(g.target)
    const {selected}=this
    const gridUnits=this.scale>3*CHART_SCALE?10:this.scale>3?50:50*CHART_SCALE
    const grid=u*gridUnits
    let s=`<defs><pattern id="grid" width="${grid}" height="${grid}" x="${X(0)}" y="${Y(0)}" patternUnits="userSpaceOnUse">
      <path d="M0 ${grid}V0H${grid}" fill="none" stroke="#63caff3a"/><circle r="1.8" fill="#8cedff99"/></pattern></defs>
      <rect width="100%" height="100%" fill="url(#grid)"/>
      <rect x="${X(-BOUNDS.x)}" y="${Y(-BOUNDS.z)}" width="${2*BOUNDS.x*u}" height="${2*BOUNDS.z*u}" fill="#13396633" stroke="#74e2ff8c"/>`
    for(const o of points){
      const color=legend[o.type][1]
      if(o.type==='weather'||o.type==='pin'&&o.r)s+=ring(o,o.r*u,color)
      if(o.type==='civilian'&&o.dest)s+=path(o,o.dest,color,'2 6')
      const radius=g.groupsById?.[o.id]&&riskRadius(o)
      if(radius)s+=ring(o,radius*u,legend.patrol[1])
      if(o.type==='station'||o.type==='field')s+=ring(o,(o.safe||o.r)*u,color)
      if(o.type==='field'&&this.scale>3)for(const rock of g.rocks){
        if(rock.field===(o.asset??o.id)&&g.campaign.scanned?.[rock.id])s+=ring(rock,Math.max(2,rock.r*u),g.campaign.veins[rock.id]?'#ffdd57':'#92b8ce')
      }
    }
    const cases=g.remote?{}:g.campaign.quests.cases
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
    const finds=this.hideScrap||g.remote?[]:(g.campaign.scrap??[]).filter(item=>item.seen&&!item.taken)
    for(const item of finds){
      s+='<g transform="translate('+X(item.x)+' '+Y(item.z)+')"><title>'+item.item.name+' · '+lengthText(distance(item,p))+'</title>'+
        '<path d="M0 -5L5 0L0 5L-5 0Z" fill="#062033" stroke="#79ffeb" stroke-width="2"/></g>'
    }
    if(g.target){
      const via=g.autopilot?.via||g.campaign.route
      if(via)s+=path(p,via,'#70fbff','6 4')
      s+=path(via||p,waypoint(g.target),'#70fbff','6 4')
    }
    if(selected&&selected!==g.target)s+=path(p,waypoint(selected),'#fffd','2 5')
    const task=g.remote?null:current(g),cached=task?.step.type==='archive'&&task.book.contacts.includes(task.step.place)
    const dest=task&&!cached&&target(g,task)
    if(dest){
      s+=path(p,dest,'#ffcf7c','8 5')
      for(const actor of task.row.convoy?.actors??[])s+=ring(actor,6,'#ffcf7c')
    }
    const symbolUnit=u*CHART_SCALE
    const size=clamp(symbolUnit*1.21,.54,1.28),font=clamp(symbolUnit*13,10,Math.max(12,Math.min(20,h*.018)))
    plot.style.setProperty('--label-size',font+'px')
    const radius=clamp(symbolUnit*16,7,13)
    this.locations=points.map(o=>({o,x:X(o.x),y:Y(o.z),r:o===selected||o===g.target?15:radius}))
    separateTraffic(this.locations,w,h)
    for(const {origin,x,y} of this.locations)if(origin)s+=`<path d="M${origin.x} ${origin.y}L${x} ${y}" stroke="#a9dfff" stroke-dasharray="2 2" opacity=".7"/>`
    const reserved=[...this.locations,{x:X(p.x),y:Y(p.z),r:10},{x:24,y:h-23,r:22}]
    for(const item of finds)reserved.push({x:X(item.x),y:Y(item.z),r:6})
    if(dest)reserved.push({x:X(dest.x),y:Y(dest.z),r:18})
    const label=chartLabels(w,h,font,reserved)
    let names=dest?label(X(dest.x),Y(dest.z),19,task.q.id,'#ffcf7c'):''
    for(const {x,y,o,r} of this.locations){
      const [_,color,shape]=legend[o.type],d=pinShape[o.kind]??shape
      const base=o.id==='B2',active=g.target===o||o===selected
      const frame=g.target===o?'#70fbff':'white'
      names+=(base&&label(x,y,r+1,'B2 БАЗА',active?'white':color))||label(x,y,r+1,o.id,active?'white':color)
      s+=`<g transform="translate(${x} ${y})" tabindex="0" role="button" data-id="${o.id}" aria-label="${o.id} · ${esc(title(o))}" style="color:${color}">
        <circle r="${radius}" fill="#030a20" opacity=".72"/><path d="${d}" transform="scale(${size})" fill="${o.state==='cleared'||o.type==='gate'?'none':color}" stroke="${color}" stroke-width=".95"/>
        ${base?'<path fill="none" d="M-9 -10H-13V10H-9" stroke="white" stroke-width="2"/>':''}
        ${active?'<path d="M-14 -7V-14H-7M7 -14H14V-7M14 7V14H7M-7 14H-14V7" stroke="'+frame+'" stroke-width="2" fill="none"/>':''}
        ${o.opened?'<path d="M-5 0L-1 5L6 -5" fill="none" stroke="white" stroke-width="2"/>':''}
        <title>${o.id} · ${esc(title(o))}</title></g>`
    }
    s+=names+(g.remote?'':label(X(START.x),Y(START.z),12,'S1','#aacbe5'))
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
      <g transform="translate(14 ${h-18})"><path stroke="#8deaff" d="M0 -4V0H${grid}V-4" fill="none"/><text y="-8" fill="#bde7ff">${gridUnits<50?gridUnits*20+' м':gridUnits/50+' км'}</text></g>`
    if(this.pickPin)s+=ring(this.pickPin.x!=null?this.pickPin:p,10,'#bcffdd')
    s+=questLayer(this,{X,Y,path,ring})
    plot.innerHTML=s
  }
}
