import {postAction,postscript,aftermath} from './quest-postscript.js'
import {gateTarget,epilogue,chapter} from './quest-gate.js'
import {jobTarget,jobs} from './quest-contracts.js'
import {frontierTarget} from './frontier.js'
import {careerTabs,careerPage,careerAction} from './fleet-journal.js'
import './quest.css'
import {ARCHIVES} from './puzzles.js'
import {projection} from './quest-projection.js'
import {inAtlas,dockId,localOffers,signalLabel,signalPoint,withinSignal} from './quest-signals.js'
import {QUESTS,QUEST_BY_ID} from './quest-catalog.js'
import {accept,available,command,countQuests,current,defer,neededSpace,
  RECEIVER_RANGE,requirement,stash,stepsFor,submit,target} from './quests.js'
import {distance} from './flight.js'
import {lengthText,risks} from './course.js'
import {patrolSummary} from './patrol.js'
import {approach} from './docking.js'
import {placePin,pinLeader} from './hud-layout.js'

const statuses={active:'В работе',paused:'Отложено',done:'Завершено',new:'Доступно'}
const status=(b,q)=>b.cases[q.id]?.status??'new'
const dossier=q=>q.n<=24?['Девятый голос','Цена тишины','Право на имя'][Math.floor((q.n-1)/8)]:q.n<=56?'Станции':q.n<=64?'Архивы':'Старатели'
const choices=(book,id)=>book.cases[id]?.choices??{}
const closeEnough=(g,c)=>{
  const s=c?.step
  return s?.place&&!['capture','hold'].includes(s.type)&&
    (s.type!=='archive'||c.book.contacts.includes(s.place))&&!requirement(g,c)
}
const action=(name,title,style='')=>'<button data-q="'+name+'" class="'+style+'">'+title+'</button>'
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const text=(s,proof)=>{
  if(s.type==='choice')return s.options[proof.value]
  if(s.type==='test')return s.items[proof.value]
  if(s.type==='order')return [...proof.value].map(k=>s.items[k]).join(' → ')
  if(s.type==='align')return proof.value+' '+s.unit
  return s.label
}

function reply(q,b){
  const a=choices(b,q.id)
  const proof=choices(b,'Q010').record==='extract'?'Рута выступила лично':'Совет принял запись Руты'
  const witness=choices(b,'Q008').trust==='ada'?'Ада подтвердила коды мест':'Мира сверила восемь подписей'
  const ending=choices(b,'Q024').ending
  switch(q.n){
    case 4:return (a.voice==='mira'?'Мира':'Ян')+' · Первый голос наш. В паузе после вызова говорит кто-то ещё.'
    case 6:return a.proof==='plate'?'На борту опечатанная панель. Храните её до экспертизы в Q019.':'Две проекции заменяют оригинал на экспертизе.'
    case 13:return b.cases[q.id].quiet?'Дежурный · «Документы ещё действуют. Открывай!»':'Запись пропусков спасена. Разговор заглушил шум боя.'
    case 17:return witness+'. Лев разрешил передать своё имя.'
    case 19:return 'Рута · Номер вернулся на мемориал. '+(choices(b,'Q006').proof==='plate'?'С панели снята пломба.':'На обеих проекциях видна одна и та же пара креплений.')
    case 23:return proof+'. '+witness+'. Лев подтвердил посадку. Девятый рейс признан.'
    case 24:return ({
      open:'В эфире читают имена девяти кораблей. '+proof+'. Лев первым зажёг своё окно.',
      quiet:'Девять квитанций по кодам. «Спасибо, что не назвали наших имён». В доке горит один общий фонарь.',
      watch:'Дозор, Атлас, Литейная, Меридиан. Памятный катер передаёт вахту, повторяя ваш рисунок огней.'
    })[ending]+(a.cup==='ada'?' Ада забрала кружку.':' Кружка «Ласточки» у окна B2.')
    case 26:return a.exhibit==='bring'?'Эля · Дети узнали свою краску. Открываем музей!':'Эля · Весь класс смотрит на ваш огонёк.'
    case 27:return 'Лу · Купол дрожал так, что пришлось держать антенну руками. Теперь слышно каждое слово.'
    case 37:return 'Зоя · Рекорд без форсажа — '+(b.cases[q.id].proofs[2].time-b.cases[q.id].proofs[0].time).toFixed(1)+' с. За просвет дают зачёт.'
    case 64:return ending?({open:'Инга · Теперь знаем все девять позывных.',quiet:'Инга · Мы услышали ответ без имён.',watch:'Инга · Примем вахту вместе.'})[ending]:q.result
    default:return q.result
  }
}

function consolePanel(g,c){
  const {row,q,step:s,steps}=c
  const blocked=requirement(g,c)
  const progress=steps.map((_,i)=>'<i class="'+(i===row.step?'now':i<row.step?'lit':'')+'"></i>').join('')
  let controls=''
  if(s.type==='test'||s.type==='order'){
    controls='<div class="q-tiles">'+s.items.map((item,i)=>action('tile-'+i,item)).join('')+'</div>'
    if(s.type==='order')controls+='<div class="q-sequence" aria-live="polite"></div>'+action('back','Убрать крайний')
  }else if(s.type==='choice'){
    controls='<div class="q-tiles">'+Object.entries(s.options).map(([key,label])=>action('option-'+key,label)).join('')+'</div>'
  }else if(s.type==='align'){
    const ticks=Array.from({length:s.max+1},(_,i)=>'<span>'+i+'</span>').join('')
    controls='<div class="q-ruler"><div>'+ticks+'</div><input type="range" min="0" value="0" max="'+s.max+'" aria-label="Сдвиг"><output>0 '+s.unit+'</output></div>'
  }
  if(row.convoy)controls+='<p>Связь до '+lengthText(RECEIVER_RANGE)+' · '+
    ({wait:'Ожидание',follow:'Следует за вами',next:'К метке',lost:'Потеряна'})[row.convoy.mode]+
    ' · '+row.convoy.actors.map(v=>lengthText(distance(g.player,v))).join(' / ')+'</p>'+
    action('follow','Следовать')+action('wait','Ждать')+(s.type==='escort'?action('next','Следующая метка'):'')
  const foil=projection(c)
  if(foil)controls='<div class="q-projection">'+foil+'</div>'+controls
  if(s.type==='archive'&&!blocked)controls+='<p>'+ARCHIVES[s.place].record+'</p>'
  if(blocked)controls+='<p class="q-hint">'+blocked+'</p>'
  if(s.speed)controls+='<p>Предел '+s.speed+' м/с'+(s.lane?' · коридор ±'+s.lane*20+' м':'')+(s.swing?' · поворачивайте плавно':'')+'</p>'
  if(s.hold)controls+='<p>'+(s.type==='capture'?'Подлетите к золотому контейнеру, уведите курсор с обычного груза и удерживайте '+(g.key?.('capture')??'V')+'.':'Удерживайте позицию.')+' '+s.hold+' с</p>'
  const label=({archive:'Приложить выписку',visit:'Зафиксировать',race:'Отметить дугу',trace:'Записать манёвр',escort:'Подтвердить проход',choice:'Передать решение'})[s.type]??'Проверить'
  if(!blocked&&!s.hold)controls+=action('submit',label,'q-primary')
  if(s.place&&(!closeEnough(g,c)||s.hold))controls+=action('locate','На карте')+action('exit',g.campaign.docked?'В ангар':'В полёт','q-primary')
  return '<div class="q-task"><div class="q-progress">'+progress+'</div><small>ШАГ '+(row.step+1)+' / '+steps.length+
    ' &nbsp;·&nbsp; '+(s.place??'КАНАЛ СВЯЗИ')+'</small><h4>'+s.label+'</h4>'+controls+'<output class="q-error" role="status"></output></div>'
}

function card(g,q){
  const b=g.campaign.quests,row=b.cases[q.id],c=current(g,q.id),steps=stepsFor(q,b)
  if(!row&&q.n>24&&!withinSignal(g,q.source)){
    const pos=signalPoint(q.source),risk=risks(g.player,pos,g.points).map(v=>v.id)
    return '<div class="q-title"><small>▽ ВХОДЯЩИЙ ВЫЗОВ / '+q.source+'</small><h3>'+q.name+'</h3></div>'+
      '<p class="q-meta">'+signalLabel(q.source)+' · '+lengthText(distance(g.player,pos))+'</p>'+
      '<p class="q-risk">'+(risk.length?'Риск перехвата · '+risk.join(' / '):'Путь вне зон патрулей')+'</p>'+
      '<p>Условия поручения доступны у источника сигнала.</p>'+action('navigate-'+q.source,'Взять курс','q-primary')
  }
  const cell=c?.step??steps.find(s=>s.place)
  const dest=row?.status!=='done'&&cell?.place&&target(g,{step:cell,row:row??{}})
  const where=cell?.place??q.source
  const threat=dest?risks(g.player,dest,g.points).map(v=>v.id):[]
  const signal=patrolSummary(g.groupsById?.[where])
  const volume=neededSpace(q,b.cases)
  let actions=''
  if(!row||row.status==='paused')actions=action('accept',row?'Возобновить':'Принять и отслеживать','q-primary')
  else if(row.status==='active')actions=(q.id===b.tracked?action('untrack','Снять слежение'):action('accept','Отслеживать','q-primary'))+action('defer','Отложить')
  const lines=row?.proofs.map((p,i)=>'<li><b>'+String(i+1).padStart(2,'0')+'</b> '+text(steps[i],p)+'</li>').join('')
  const rejected=row?.rejected?.map(({index,option})=>{
    const s=steps[index]
    return '<li><b>−</b> '+s.items[option]+' · '+s.wrong+'</li>'
  }).join('')
  const packages=b.packages.filter(item=>item.quest===q.id||q.n===19&&item.quest==='Q006')
  const seals=packages.map(p=>'<p>Пломба '+p.id+' · '+p.name+' · '+(p.stored?'Склад B2':'Трюм')+
    (dockId(g.campaign)==='B2'?action('seal-'+p.id,p.stored?'Забрать':'На хранение'):'')+'</p>').join('')
  const ready=row?.status==='done'
  if(ready&&inAtlas(g.campaign)){
    const change=aftermath(q,row)
    if(change)actions+='<h4>Что изменилось</h4><p>'+change.join(' · ')+'</p>'+action('post:course:'+change[0],'Взять курс')
  }
  if(ready&&q.n<24){
    const next='Q'+String(q.n+1).padStart(3,'0')
    actions=action('story-next','Дальше · '+QUEST_BY_ID[next].name,'q-primary')
  }
  return '<div class="q-title"><small>'+q.id+' / '+dossier(q)+' &nbsp; · &nbsp; '+statuses[status(b,q)]+'</small>'+
    '<h3>'+q.name+'</h3><strong>'+q.reward+' CR</strong></div>'+
    '<div class="q-meta">'+q.from+' &nbsp; / &nbsp; '+(row?.legacy?q.oldRoute:q.route)+(volume?' &nbsp; / &nbsp; Трюм · '+volume:'')+
    (dest?' &nbsp; / &nbsp; '+lengthText(distance(g.player,dest)):'')+'</div>'+
    (ready?'<div class="q-result"><small>КВИТАНЦИЯ &nbsp; '+row.receipt.id+' &nbsp; / &nbsp; +'+q.reward+' CR</small><p>'+reply(q,b)+'</p></div>':'')+
    (ready?'':'<p class="q-lead">'+q.lead+'</p>')+
    (c?consolePanel(g,c):'')+(!ready?'<div class="q-risk">'+[signal,threat.length?'На пути · '+threat.join(' / '):''].filter(Boolean).join(' · ')+'</div>':'')+
    (ready?'<details><summary>Исходное поручение</summary><p>'+q.lead+'</p><p>'+q.brief+'</p></details>':
      c?'<details><summary>Условия задания</summary><p>'+q.brief+'</p></details>':'<p>'+q.brief+'</p>')+
    '<div class="q-actions">'+actions+'</div>'+seals+
    (lines?'<div class="q-evidence"><small>ПРОТОКОЛ ПИЛОТА</small><ol>'+lines+'</ol></div>':'')+
    (rejected?'<details class="q-evidence"><summary>Отклонённые версии</summary><ol>'+rejected+'</ol></details>':'')
}

export class Journal{
  constructor(chart,exit,save){
    this.chart=chart
    this.exit=exit
    this.save=save
    this.root=document.createElement('div')
    this.root.id='journal'
    this.root.hidden=true
    chart.root.append(this.root)
    const reveal=()=>{
      if(this.root.hidden)return
      const tab=this.$('.q-tabs :focus')??this.$('.q-tabs .q-on')
      tab?.scrollIntoView({inline:'nearest',block:'nearest'})
    }
    this.root.addEventListener('focusin',e=>{if(e.target.closest('.q-tabs'))reveal()})
    new ResizeObserver(reveal).observe(this.root)
    this.root.onclick=e=>{
      const button=e.target.closest('[data-q]')
      if(button)this.act(button.dataset.q,button)
    }
    this.root.oninput=e=>{
      if(e.target.type!=='range')return
      this.value=e.target.valueAsNumber
      this.preview()
      this.$('.q-ruler output').textContent=this.value+' '+this.context.step.unit
    }
    this.root.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();this.close()}
  }
  $(s){return this.root.querySelector(s)}
  preview(){
    this.$('.q-error').textContent=''
    const output=this.$('.q-projection')
    if(output)output.innerHTML=projection(this.context,this.value)
  }
  close(){
    this.root.hidden=true
    this.chart.root.classList.remove('q-mode')
    this.extra=null
    this.chart.card(this.chart.selected)
    this.chart.render()
    this.chart.$('#show-journal').focus()
  }
  show(id,filter='all',extra=null){
    this.chart.root.classList.add('q-mode')
    this.root.hidden=false
    this.extra=extra;this.filter=filter;this.id=id
    this.jobPort=null;this.tree=null;this.message='';this.picked=[];this.vessel=null
    this.display()
    this.$('[data-q="map"]').focus()
  }
  display(focus=false){
    const g=this.chart.game,b=g.campaign.quests
    const local=localOffers(g)
    const nearby=new Set(local.map(q=>q.id))
    const known=new Set(available(b))
    const list=QUESTS.filter(q=>q.n>24?b.cases[q.id]||nearby.has(q.id)||
      inAtlas(g.campaign)&&(this.filter==='suggested'||this.filter==='local'&&this.extra?.ids.includes(q.id)):
      known.has(q))
    const rank=q=>q.id===b.tracked?0:status(b,q)==='active'?1:status(b,q)==='done'?5:q.n<=24?2:status(b,q)==='paused'?4:3
    const offered=list.filter(q=>q.n>24&&status(b,q)==='new')
    const rows=this.filter==='suggested'?offered.sort((a,b)=>distance(g.player,signalPoint(a.source))-distance(g.player,signalPoint(b.source))):
      list.filter(q=>this.filter==='all'||status(b,q)===this.filter||
        this.filter==='story'&&q.n<=24||this.filter==='here'&&nearby.has(q.id)||
        this.filter==='local'&&this.extra?.ids.includes(q.id)).sort((a,b)=>rank(a)-rank(b))
    const active=rows.find(q=>q.id===this.id)??rows[0]
    this.id=active?.id
    this.context=current(g,this.id)
    this.value=this.context?.step.type==='align'?0:undefined
    let selected=rows.map(q=>action(q.id,'<span>'+q.id+'</span><div>'+q.name+'<small>'+
      (q.id===b.tracked?'◆ На связи':statuses[status(b,q)])+' · '+(b.cases[q.id]?.source??q.source)+'</small></div>',this.id===q.id?'q-selected':'')).join('')
    const filters={all:'Все',here:'Здесь',suggested:'Ближайшие',active:'В работе',story:'Сюжет',paused:'Отложено',done:'Итоги',logs:'Записи',...careerTabs}
    if(epilogue(g.campaign)){filters.jobs='Контракты';filters.gate='Врата'}
    if(this.extra)filters.local='У точки'
    const tabs=Object.entries(filters).map(([k,label])=>action('filter-'+k,label,k===this.filter?'q-on':'')).join('')
    const links=this.extra?(this.extra.dock?action('dock','Стыковка'):'')+(this.extra.archive?action('archive','Повторить архив'):''):''
    const logs=(g.campaign.recordings??[]).map(s=>'<p>'+escape(s)+'</p>').join('')+
      g.ruins.filter(o=>o.opened).map(o=>'<small>'+o.id+' · '+o.name+'</small><p>'+ARCHIVES[o.id].record+'</p>').join('')
    let page=this.filter==='logs'?'<h3>Бортовые записи</h3>'+(logs||'<p>Прочитайте архив или подберите кассету бортового журнала.</p>'):
      active?card(g,active):'<h3>Тихая линия</h3><p>'+(!list.length?'Пристыкуйтесь к B2. Мира оставила для вас коробку с девятью кружками. Связь с другими станциями и полями откроется при подлёте.':'В этом разделе пока нет дел.')+'</p>'
    if(Object.hasOwn(careerTabs,this.filter)){
      const panel=careerPage(this)
      selected=panel.list;page=panel.page
    }
    if(this.filter==='jobs'||this.filter==='gate'){
      const panel=postscript(this)
      selected=panel.list;page=panel.page
    }
    if(b.moved){
      page='<p class="q-hint">Вызовы переехали к местам происшествий. Найдите знак ▽ на карте или откройте «Ближайшие».</p>'+page
      delete b.moved
      this.save()
    }
    const y=this.$('.q-list')?.scrollTop??0
    this.root.innerHTML='<div class="q-head"><h2>Журнал</h2><b>'+countQuests(b)+' / 73</b><div>'+links+action('map','К карте')+action('exit',(g.campaign.docked?'В ангар · ':'В полёт · ')+(g.key?.('map')??'M'))+'</div></div>'+
      '<div class="q-tabs">'+tabs+'</div><div class="q-list" aria-label="Дела">'+selected+'</div><article>'+page+'</article>'
    this.$('.q-tabs .q-on')?.scrollIntoView({block:'nearest',inline:'nearest'})
    this.$('.q-list').scrollTop=y
    this.$('.q-selected')?.scrollIntoView({block:'nearest',inline:'nearest'})
    if(focus)(this.$('article button')??this.$('.q-selected')??this.$('.q-on')).focus({preventScroll:true})
  }
  act(k,button){
    const g=this.chart.game,c=this.context,id=this.id
    if(k.startsWith('post:'))return postAction(this,k)
    if(k.startsWith('fleet:'))return careerAction(this,k)
    if(k==='story-next'){this.filter='story';this.id='Q'+String(QUEST_BY_ID[id].n+1).padStart(3,'0');this.display(true);return}
    if(k==='map'){this.close();return}
    if(k==='exit'){this.exit();return}
    if(k==='dock'||k==='archive'){
      const handler=this.extra[k]
      this.exit();handler();return
    }
    if(k.startsWith('navigate-')){
      const place=k.slice(9),o=g.points.find(p=>p.id===place)
      if(o){this.chart.change({...o,approach:signalPoint(place)});this.exit()}
      return
    }
    if(k==='locate'){
      const pos=target(g,c)
      this.chart.cx=pos.x;this.chart.cz=pos.z;this.chart.scale=4
      this.chart.selected=g.points.find(p=>p.id===c.step.place)
      if(id!==c.book.tracked){accept(g,id);this.save()}
      this.close()
      return
    }
    if(k.startsWith('filter-')){this.message='';this.tree=null;this.picked=[];this.filter=k.slice(7);this.display();this.$('.q-on').focus();return}
    if(Object.hasOwn(QUEST_BY_ID,k)){this.id=k;this.display(true);return}
    if(k.startsWith('tile-')||k.startsWith('option-')){
      const item=k.slice(k.indexOf('-')+1)
      if(c.step.type==='order'){
        this.value=(this.value??'')+item
        this.$('.q-sequence').textContent=[...this.value].map(i=>c.step.items[i]).join(' → ')
        button.disabled=true
      }else{
        this.value=k.startsWith('tile-')?Number(item):item
        this.$('.q-tiles .q-on')?.classList.remove('q-on')
      }
      this.preview()
      button.classList.add('q-on')
      if(button.disabled)(this.$('.q-tiles button:enabled')??this.$('[data-q="submit"]'))?.focus()
      return
    }
    if(k==='back'){
      if(this.value){
        const t=this.$('[data-q="tile-'+this.value.at(-1)+'"]')
        t.disabled=false;t.classList.remove('q-on')
        this.value=this.value.slice(0,-1)
        this.preview()
        this.$('.q-sequence').textContent=[...this.value].map(i=>c.step.items[i]).join(' → ')
        t.focus()
      }
      return
    }
    if(k==='accept'){
      if(!accept(g,id)){this.filter='suggested';this.display(true);return}
      if(['paused','suggested','here'].includes(this.filter))this.filter='active'
    }
    else if(k==='defer'||k==='untrack')defer(g,id,k==='untrack')
    else if(k.startsWith('seal-')){
      if(!stash(g,k.slice(5))){button.textContent='В трюме нет места';return}
    }else if(['follow','next','wait'].includes(k))command(g,id,k)
    else if(k==='submit'){
      const error=submit(g,id,c.row.step,this.value)
      if(error){this.$('.q-error').textContent=error;if(c.step.type==='test')this.save();return}
      if(c.row.status==='done'){this.filter='all';this.id=id;this.extra=null}
    }else return
    this.save()
    this.display(true)
  }
}

export function interact(chart,g,reset,dock,archive){
  if(!g.campaign.quests||g.archive&&!g.archive.opened)return false
  const b=g.campaign.quests
  const ids=Object.keys(b.cases).filter(id=>{
    const c=current(g,id)
    if(!c||c.step.type==='archive'&&g.archive?.id!==c.step.place)return false
    return closeEnough(g,c)
  })
  ids.push(...localOffers(g).map(q=>q.id))
  const gate=gateTarget(g),job=jobTarget(g)
  const control=gate?.close&&gate.o.type!=='station'
  const work=job&&distance(job,g.player)<10+(g.player.extent??0)
  if(!ids.length&&!control&&!work)return false
  reset()
  chart.show(g)
  chart.journal.show(ids.includes(b.tracked)?b.tracked:ids[0],ids.length?'local':control?'gate':'jobs',{
    ids,dock:approach(g)?.allowed&&dock,archive:g.archive?.opened&&archive
  })
  return true
}

function fieldOrder(g){
  const c=g.campaign,m=c.frontier?.[c.system]?.mission,t=c.extras?.contract
  const viaMap=(g.key?.('map')??'M')+' / Журнал · '
  const dock=(g.key?.('interact')??'G')+' / Стыковка'
  const beam=(g.key?.('capture')??'V')+' / '
  if(m&&!m.closed){
    const o=frontierTarget(g),quiet=c.system==='cinnabar'&&!m.side
    const wait=quiet&&g.time%16>8?'Затишье через '+Math.ceil(16-g.time%16)+' с':
      g.blind?'Восстановите связь':'До 40 м/с · дождитесь ведомого'
    if(o)return [o.id+' / '+o.name,o.type==='station'?dock:wait,(g.frontierHold??0)/2]
  }
  if(!inAtlas(c))return
  if(t){
    const o=jobTarget(g)
    const info=t.lost?'Вернитесь к каравану':o?.dock?dock:t.kind==='survey'&&o?'До 40 м/с · 3 с':
      t.kind==='rescue'&&!t.step?beam+'До 8 м/с · захват 1,5 с':viaMap+'Контракты'
    return [jobs[t.kind][0]+(o?' / '+lengthText(distance(g.player,o)):''),info,(g.jobHold??0)/(t.kind==='rescue'?1.5:3)]
  }
  const index=c.extras?.gate.proofs.length
  if(index>0&&index<14){
    const gate=gateTarget(g)
    return [gate.o.id+' / '+chapter[gate.step[0]],index===4?beam+'Захват катушки · 2 с':viaMap+'Врата',(g.gateHold??0)/2]
  }
}
export function questHUD(g,view,ctx,layout){
  const c=current(g),order=!c&&fieldOrder(g)
  const card=document.getElementById('objective-card')
  const hidden=!c&&!order
  if(card.hidden!==hidden)card.hidden=hidden
  const set=(id,text)=>{
    const el=document.getElementById(id)
    if(el.textContent!==text)el.textContent=text
  }
  if(order){
    set('objective-place',order[0])
    set('objective-step',order[1])
    set('relative-speed','')
    card.style.setProperty('--done',Math.min(100,100*order[2])+'%')
  }
  if(!c)return
  const {step:s,q}=c,p=g.player
  const archived=s.type==='archive'&&c.book.contacts.includes(s.place)
  const dest=archived?null:target(g,c)
  const {w,h}=view
  const range=dest&&distance(p,dest),link=c.row.convoy
  const far=range>50
  const ready=closeEnough(g,c)
  const summary=dest?(s.place+'  ·  '+lengthText(range)):'Канал связи'
  const prefix=ready&&(!g.archive||g.archive.opened)&&(s.type!=='archive'||g.archive?.id===s.place)?(g.key?.('interact')??'G')+' / ':s.type==='capture'?(g.key?.('capture')??'V')+' / ':(g.key?.('map')??'M')+' / '
  const info=archived?'Приложить выписку '+s.place:link?.mode==='lost'?'Связь потеряна · к последней опоре':
    (!s.place?q.name:(!far&&requirement(g,c))||s.label)
  set('objective-place',q.id+' / '+summary)
  set('objective-step',prefix+info)
  if(s.moving&&!far){
    const delta=20*Math.hypot(p.vx+.14*Math.sin(g.time*.07),p.vz-.14*Math.cos(g.time*.07))
    set('relative-speed','Δ '+delta.toFixed(1)+' м/с')
    document.getElementById('relative-speed').classList.toggle('fast',delta>=(s.speed??50))
  }else set('relative-speed','')
  if(g.questHold)card.style.setProperty('--done',Math.min(100,100*g.questHold.time/s.hold)+'%')
  else card.style.removeProperty('--done')
  if(dest&&range>2){
    ctx.save()
    const color='#ffcf7c'
    ctx.font='500 '+Math.max(11,Math.min(17,h*.016))+'px "IBM Plex Mono", monospace'
    ctx.textBaseline='middle'
    const a=view.project(dest.x,dest.z),k=a.behind?-1:1
    const dx=k*(a.x-layout.x),dy=k*(a.y-layout.y)
    const r=Math.min(1,(dx>0?w-layout.x-40:layout.x-40)/Math.max(.01,Math.abs(dx)),
      (dy>0?h-layout.footer-layout.y-30:layout.y-115)/Math.max(.01,Math.abs(dy)))
    const offset=dy<0?11:-11
    const tx=layout.x+dx*r,ty=layout.y+dy*r
    const tag=placePin(layout,w,h,tx,ty+offset,48,52)
    if(r===1&&!a.behind)pinLeader(ctx,layout,w,h,tx,ty,tag.x,tag.y-offset,color)
    ctx.translate(tag.x,tag.y-offset)
    ctx.lineWidth=2;ctx.strokeStyle=color
    ctx.shadowColor='#050818';ctx.shadowBlur=4
    ctx.rotate(Math.PI/4)
    ctx.strokeRect(-8,-8,16,16)
    ctx.rotate(-Math.PI/4)
    ctx.textAlign='center';ctx.fillStyle=color;ctx.fillText(q.id,0,dy<0?22:-22)
    ctx.restore()
  }
}
