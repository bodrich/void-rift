import {ConsolePanel,btn,esc} from './console.js'
import {cargoUsed,MINERALS} from './cargo.js'
import {GOODS,COMMODITIES} from './goods.js'
import {HULLS,shipSpec} from './fleet.js'
import {BY_ID,rescuePort} from './sector.js'
import {eta,risks,lengthText} from './course.js'
import {distance} from './flight.js'
import {TARIFFS,activePolicy,insure,towTime} from './economy.js'
import {accounts,financeSummary} from './finance.js'
import {initIndustry,refine,canRefine,RECIPES,collectRefined,unpack,acquireKit,droneEquipment,research} from './industry.js'
import {PORTS,available,at,quoteLot,marketPrice,freeSpace,executeQuote,settleBook,bookBuyer,freight,materials,storeGoods} from './trade.js'
import {FIRMS,buyFirm,manage,UPGRADES,SPECIALISTS,capacity,distributable,obligations,loadPersonal,deliverFreight} from './enterprise.js'
import {closeRare} from './prospecting.js'
import {commandDrone,installedDrone,droneTargets,droneStages} from './collector.js'
import './industry.css'

const TABS={services:'Причал',market:'Рынок',orders:'Заказы',routes:'Маршруты',industry:'Предприятия',
  process:'Переработка',drone:'Сбор',insurance:'Полисы',finance:'Финансы'}
const SPECIALTY={B1:'Исследования · Анализ пород · Прогноз поставок',B2:'Верфь · Личный склад · Оснащение',
  B3:'Плавка · Изготовление деталей · Ремонт',B4:'Караваны · Редкие лоты · Фрахт'}
const SHORT={glass:'Стекло',parts:'Запчасти',optics:'Оптика',wrap:'Упаковка',alloy:'Сплав'}
const cr=n=>n.toLocaleString('ru-RU')+' CR'
const signed=n=>(n>0?'+':'')+cr(Math.round(n))
const sec=n=>Math.ceil(Math.max(0,n))+' с'
const hh=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(Math.floor(n%60)).padStart(2,'0')
const station=id=>id+' · '+BY_ID[id].name
const times=q=>q.lines.map(l=>l.count+' × '+l.price).join(' + ')+' = '+cr(q.total)
const values=(object,fn)=>Object.entries(object).map(([k,v])=>fn(k,v)).join('')
const h=title=>'<h3>'+esc(title)+'</h3>'
const small=s=>'<small>'+esc(s)+'</small>'
const p=t=>t?'<p>'+esc(t)+'</p>':''
const field=(label,input)=>'<label>'+esc(label)+input+'</label>'
const pair=(a,b)=>'<div class="columns"><div>'+a+'</div><div>'+b+'</div></div>'
const line=(title,info,extra='')=>'<div class="line"><div>'+esc(title)+(info?small(info):'')+'</div>'+extra+'</div>'
const flow=(...buttons)=>'<div class="actions">'+buttons.join('')+'</div>'
const metric=(title,value)=>'<div class="stat">'+small(title)+'<strong>'+esc(value)+'</strong></div>'
const totals=(...stats)=>'<div class="indices">'+stats.join('')+'</div>'
const navNames=Object.fromEntries(PORTS.map(id=>[id,station(id)]))
const commodityName=kind=>GOODS[kind]?.name??MINERALS[kind]?.name??kind
const marked=(i,kind)=>i.favorites.includes(kind)
function stationForecast(c,port){
  const i=c.industry,list=i.events.filter(e=>e.port===port)
  return list.map(e=>e.name+' · '+(e.until-i.period)+' пер.').join(' / ')||'Штатные поставки'
}
export function portInfo(c,port){
  const i=c.industry
  if(!i)return ''
  const v=i.survey.rare
  if(!PORTS.includes(port)){
    const s=i.survey.history.findLast(x=>x.field===port)
    return v?.field===port?'Скол · '+(v.scanned?v.id+' · секций '+v.sections:sec(v.until-i.time)):
      s?'Старая разведка · '+s.id:''
  }
  const details=[SPECIALTY[port],i.favorites.map(k=>{
    const price=marketPrice(c,port,k)
    return SHORT[k]+' '+(price.stock?price.buy:'—')+' / '+price.sell
  }).join('   '),stationForecast(c,port)+' · обновление '+sec((i.period+1)*300-i.time)]
  for(const x of c.cargo)if(x.book?.port===port)details.push('Бронь · '+x.name+' · '+sec(x.book.until-i.time))
  if(port==='B3'&&i.job)details.push(i.job.output.name+' · '+(i.job.ready<=i.time?'Можно забрать':sec(i.job.ready-i.time)))
  return details.join('\n')
}
function path(game,from,to,via){
  const points=[BY_ID[from].approach,...(via?[via]:[]),BY_ID[to].approach],danger=new Set()
  const p=game.player
  let seconds=0,range=0
  for(let j=1;j<points.length;j++){
    const a=points[j-1],b=points[j]
    const pilot={...p,x:a.x,z:a.z,vx:0,vz:0,overdrive:false}
    seconds+=(eta(pilot,b)??0)+shipSpec(p).turn/4
    range+=distance(a,b)
    for(const o of risks(a,b,game.points))danger.add(o.id)
    for(const o of game.anomalies??[]){
      const t=Math.min(1,Math.max(0,((b.x-a.x)*(o.x-a.x)+(b.z-a.z)*(o.z-a.z))/(distance(a,b)**2||1)))
      if(Math.hypot(o.x-a.x-(b.x-a.x)*t,o.z-a.z-(b.z-a.z)*t)<o.r+p.extent)danger.add(o.name)
    }
  }
  return lengthText(range)+' · ≈ '+sec(seconds)+' · '+([...danger].join(' / ')||'без известных угроз')
}

export class IndustryUI extends ConsolePanel{
  constructor(options={}){
    super('Терминал','Сеть станций')
    this.options=options
    this.root.classList.add('trade-ui')
    this.root.onkeydown=e=>{if(e.code==='Escape'){e.stopPropagation();this.key(e)}}
    this.root.onchange=event=>{
      const input=event.target
      if(input.dataset.param){
        this[input.dataset.param]=input.type==='number'?Math.max(+input.min,Math.min(+input.max,Math.floor(+input.value))):input.value
        this.draw()
      }
    }
    this.$('header').insertAdjacentHTML('beforeend','<div class="account"></div>')
  }
  show(game,port='B2',tab='market'){
    // A port can open the chart, which in turn can browse a second port.
    // Keep the original berth underneath until its pilot requests launch.
    if(this.open){
      const overlay=new IndustryUI(this.options)
      overlay.root.addEventListener('close',()=>{overlay.root.remove();this.draw()},{once:true})
      overlay.show(game,port,tab)
      overlay.serviceOnly=false
      overlay.draw()
      return
    }
    const c=game.campaign,i=initIndustry(c),key=port==='Y5'?'B3':PORTS.includes(port)?port:'B2'
    Object.assign(this,{game,c,i,port:key,to:key==='B1'?'B3':'B1',tab:port==='Y5'?'industry':tab,
      kind:'glass',backKind:'optics',firm:port==='Y5'?'mine':Object.values(FIRMS).find(f=>f.port===key)?.id??'cells',
      amount:1,batch:1,via:'',min:0,max:999,routeName:'',filter:'all',sort:'profit',deposit:100,
      receipt:null,pending:null,preferred:'',recipe:'alloy',noteText:'',start:port,serviceOnly:c.docked&&c.port!=='B2'&&c.port===key})
    this.suggest()
    this.draw()
    super.show()
  }
  suggest(){
    const {c,kind,port}=this,price=marketPrice(c,port,kind)
    this.amount=Math.max(1,Math.min(8,price.stock,Math.floor(c.credits/price.buy),Math.floor(freeSpace(c)/GOODS[kind].size)))
    this.to=PORTS.filter(x=>x!==port).sort((a,b)=>marketPrice(c,b,kind).sell-marketPrice(c,a,kind).sell)[0]
  }
  key(e){
    if(e.code==='Escape'&&!e.repeat){e.preventDefault();this.act('back');return true}
    return false
  }
  act(cmd){
    this.options.click?.()
    if(cmd==='back'){
      if(this.pending){this.pending=null;this.draw();return}
      if(this.receipt){this.receipt=null;this.draw();return}
      if(this.serviceOnly){
        this.port=this.c.port
        this.go('services')
      }else this.close()
      return
    }
    this.handlers[cmd]?.()
  }
  button(label,fn,style='',disabled=false,icon=''){
    const cmd=String(this.handlers.push(fn)-1)
    return btn(cmd,label,style,disabled,icon)
  }
  select(key,entries){
    return '<select data-param="'+key+'">'+values(entries,(k,v)=>'<option value="'+esc(k)+'" '+(this[key]===k?'selected':'')+'>'+esc(v)+'</option>')+'</select>'
  }
  number(key,max=99999,min=0){
    return '<input type="number" min="'+min+'" max="'+max+'" data-param="'+key+'" value="'+esc(this[key])+'">'
  }
  confirm(title,info,fn){
    this.pending={title,info,fn}
    this.draw()
  }
  commit(fn,text='Готово'){
    if(this.options.current?.()===false){
      this.noteText='Профиль изменён в другом окне. Сделка отклонена. Загрузите свежую запись.'
      this.draw()
      return false
    }
    const before=accounts(this.c).rows.length
    const ok=fn()
    if(ok){
      const saved=this.options.save?.()
      const f=accounts(this.c)
      this.noteText=text+(f.rows.length>before?' · Квитанция № '+f.rows.length+' · '+cr(this.c.credits):'')
      if(saved===false)this.noteText='Запись не подтверждена · сохраните копию в профилях'
    }else this.noteText='Условия изменились. Проверьте сумму, свободные места и адрес.'
    this.draw()
    return ok
  }
  go(tab){
    this.tab=tab
    this.noteText=''
    this.receipt=null
    this.page.scrollTop=0
    this.draw()
  }
  course(id,via){
    this.options.route?.(id,via)
    if(!this.serviceOnly)this.close()
    else{this.noteText='Проложен курс · '+id;this.draw()}
  }
  action(text,fn,disabled=false,style=''){
    return this.button(text,()=>this.commit(fn),style,disabled)
  }
  draw(){
    const {c,i,port,tab,game}=this
    this.handlers=[]
    const b=this.button.bind(this)
    this.root.dataset.port=port
    this.$('header small').textContent=station(port)+'   /   '+(at(c,port)?'Стыковка':'Удалённая связь')+'   /   '+hh(i.time)
    this.$('h2').textContent=this.pending?'Подтверждение':TABS[tab]
    this.$('.account').innerHTML=metric('Трюм',cargoUsed(c)+' / '+shipSpec(c).capacity)+metric('Баланс',cr(c.credits))
    this.$('header button').hidden=this.serviceOnly&&tab==='services'&&at(c,port)&&!this.pending
    this.$('header button').textContent=this.serviceOnly?(this.pending?'Назад':'К причалу'):'Закрыть  ×'
    if(this.pending){
      const {title,info,fn}=this.pending
      this.render('<div class="invoice">'+small(station(port)) +h(title)+p(info)+
        flow(b('Отмена',()=>this.act('back')),b('Подтвердить',()=>{this.pending=null;this.commit(fn)},'main'))+'</div>')
      this.page.scrollTop=0
      this.page.querySelector('button')?.focus()
      return
    }
    const tabs=values(TABS,(k,label)=>b(label,()=>this.go(k),tab===k?'selected':'',false,c.docked?k:''))
    this.root.dataset.tab=tab
    const html=this[tab]()
    let footer=''
    if(c.docked){
      if(c.port!==port)footer+=b('В док '+c.port,()=>{this.port=c.port;this.suggest();this.go('services')})
      if(this.serviceOnly)footer+=b('Вылет ↗',()=>{this.close();this.options.launch?.()},'main',!c.installed.engine||freeSpace(c)<0)
      else if(at(c,'B2'))footer+=b('В ангар',()=>this.close())
    }
    if(!at(c,port))footer+=b('К причалу '+port,()=>this.course(port))
    const note=at(c,port)?'Часы стоят в доке · '+SPECIALTY[port]:'Операции с трюмом доступны у причала '+port
    this.render(html,tabs,footer,this.noteText||note)
  }
  services(){
    const {c,i,port,game}=this,b=this.button.bind(this),a=this.action.bind(this)
    const local=at(c,port),s=i.service
    let left=small('ОПЕРАЦИОННЫЙ ЗАЛ')+h(station(port))+p(SPECIALTY[port])
    if(local){
      left+=flow(...(this.options.actions?.(game,port)??[]).map(o=>b(o.label,()=>o.run(),o.kind??'')))
      if(s)left+=h('Состояние корпуса · '+s.before.hp+' → '+s.after.hp+' / '+shipSpec(c).hp)+
        '<div class="rcs-grid">'+s.before.rcs.map((hp,n)=>metric('Сопло '+(n+1),hp+'→'+s.after.rcs[n])).join('')+'</div>'
    }
    if(port==='B3'){
      const q=c.quests?.cases?.Q043
      if(q?.status==='done')left+=p(q.choices.vent==='wait'?'Q043 · Выпуск стекла повышен до 7 за смену':'Q043 · Открыт экспресс-приём каравана')
      left+=b('Заказать переработку',()=>this.go('process'),'main')
      const shipment=i.firms.mill?.shipment
      if(shipment?.mode==='personal')left+=a('Передать руду цеху',()=>deliverFreight(c,shipment.raw.id),!local)
    }
    if(port==='B1'){
      const {study,filter,enabled}=i.survey
      left+=h('Полоса излома')+p(filter?'Фильтр разведки получен':study?
        'Снимите спектры у двух краёв прохода в Y3. Север '+(study.north?'✓':'—')+' · юг '+(study.south?'✓':'—'):
        'Бесплатная программа B1. Проверьте два края поля Y3, чтобы различать сколы издалека.')+
        flow(a(filter?(enabled?'Выключить фильтр':'Включить фильтр'):study?'Передать спектры':'Начать исследование',
          ()=>research(c),!local||!!study&&!(study.north&&study.south)),b('К Y3',()=>this.course('Y3')))
      left+=h('Спрос на стекло')+p(stationForecast(c,port)+' · до смены '+sec((i.period+1)*300-i.time))
    }
    if(port==='B4'){
      const q=c.quests?.cases?.Q056
      if(q?.status==='done')left+=p('Q056 · В первой очереди '+(q.choices.first==='coal'?'топливо':'почта'))
      left+=h('Лот · заверенный комплект')+p('В наличии '+i.kits+' / 2 · корпус опытной серии · 2 места. Поставка через '+sec((i.period-i.period%2+2)*300-i.time))+
        flow(b('Купить за 450 CR',()=>this.confirm('Комплект для сборки','2 места · остаток '+cr(c.credits-450),()=>acquireKit(c)),'main',
          !local||!i.kits||c.credits<450||freeSpace(c)<2),
        a(i.waitKit?'Снять заявку':'Сообщить о поставке',()=>{i.waitKit=!i.waitKit;return true}))
      left+=p('Подрядчик 20 CR · свой флот 12 CR · личная доставка без сбора')+b('Выбрать перевозчика',()=>{this.firm='mill';this.go('industry')})
    }
    if(port==='B2')left+=b('Промышленные дроны',()=>this.go('drone'),'main')
    const v=i.survey.rare
    left+=h('Дозор · разведка')+(v?p(v.field+' · '+(v.scanned?'Скол закреплён · '+v.sections+' секц. · другой сигнал ожидает':
      'Поиск · '+sec(v.until-i.time))+(v.earlier!=null?' · Сведения устарели':'') )+
      flow(b('Взять курс',()=>this.course(v.field)),b('Закрыть сигнал',()=>this.confirm('Оставить скол?','Остаток жилы станет недоступен.',()=>closeRare(c)))):
      p(i.survey.pending?'Поиск безопасного участка':'Следующий сеанс через '+sec(i.survey.next-i.time)))
    let right=small('КОТИРОВКИ    /    ПОКУПКА И СБЫТ')
    for(const k of PORTS){
      const rates=i.favorites.map(kind=>{
        const {stock,buy,sell}=marketPrice(c,k,kind)
        return SHORT[kind]+' '+(stock?buy:'—')+' / '+sell
      }).join(' · ')
      right+=line(station(k),rates,b('Рынок',()=>{this.port=k;this.suggest();this.go('market')}))
    }
    right+=h('Груз на борту')+(c.cargo.map(x=>line(x.name+' ×'+(x.quantity??1),x.source+' · '+x.volume+' мест',
      x.type==='trade'?b('Партия',()=>{this.kind=SHORT[x.kind]?x.kind:this.kind;this.go('market')}):'')).join('')||p('Свободно '+freeSpace(c)+' мест'))
    return pair(left,right)
  }
  market(){
    const {c,i,kind,port,to,amount:n}=this,b=this.button.bind(this),a=this.action.bind(this)
    const local=at(c,port)
    const ports=flow(...PORTS.map(k=>b(station(k),()=>{this.port=k;this.suggest();this.draw()},port===k?'selected':'')))
    let list='<div class="quotes">'+['Товар','Запас','Купить за','Продать за'].map(small).join('')
    for(const good of COMMODITIES){
      const k=good.kind,{stock,buy,sell}=marketPrice(c,port,k)
      list+=b((marked(i,k)?'★ ':'')+SHORT[k],()=>{this.kind=k;this.suggest();this.batch=1;this.draw()},kind===k?'selected':'')+
        '<div>'+stock+'<meter value="'+stock+'" min="0" max="80"></meter></div><b>'+(stock?cr(buy):'—')+'</b><b>'+cr(sell)+'</b>'
    }
    list+='</div>'
    const quote=quoteLot(c,port,kind,n),q=quoteLot(c,to,kind,n,'sell'),size=GOODS[kind].size
    const demand=i.shortage[port+kind],buy=marketPrice(c,port,kind)
    const end=c.credits-quote.total+q.total
    const purchase=b('Купить за '+cr(quote.total),()=>this.confirm('Покупка · '+SHORT[kind],
      times(quote)+'\nЗанято '+size*n+' мест · останется '+cr(c.credits-quote.total)+
      '\nСдача на '+to+' · прогноз '+cr(q.total)+' · при неизменной ставке останется '+cr(end),()=>executeQuote(c,quote)),
      'main',!local||quote.limit<n||c.credits<quote.total||freeSpace(c)<size*n)
    const favorite=a(marked(i,kind)?'★ Убрать':'☆ Следить',()=>{
      i.favorites=marked(i,kind)?i.favorites.filter(k=>k!==kind):[kind,...i.favorites].slice(0,2)
      return true
    })
    const left=ports+list+p('Ближайший пересчёт через '+sec((i.period+1)*300-i.time)+' · '+stationForecast(c,port))+
      p('Наценка '+(5-buy.discount)+'% · приём 95%'+(demand?' · неудовлетворённый спрос '+demand:''))
    const right=h(commodityName(kind))+flow(field('Партия',this.number('amount',96,1)),field('Сбыт',this.select('to',
      Object.fromEntries(PORTS.filter(k=>k!==port).map(k=>[k,k])))),favorite)+
      p(times(quote)+' · '+size*n+' мест · остаток '+cr(c.credits-quote.total))+
      small('Прогноз '+to+' · '+times(q)+' · итог '+signed(end-c.credits))+
      p(path(this.game,port,to))+
      flow(purchase,b('Обратный груз',()=>this.go('routes')))+
      p(n>quote.limit?'В наличии '+quote.limit:n*size>freeSpace(c)?'Не хватает мест · '+(size*n-freeSpace(c)):
        c.credits<quote.total?'Не хватает '+cr(quote.total-c.credits):q.limit<n?'У покупателя нет места для всей партии':
        c.personnel?.skills?.includes('trade3')&&end<=c.credits?'Прогноз убытка · смените пункт сбыта':'')
    const onBoard=c.cargo.filter(x=>x.type==='trade')
    const storage=port==='B2'?i.store.map(x=>line(x.name+' ×'+x.quantity,'На складе B2 · '+x.id,a('В трюм',()=>storeGoods(c,x.id,true),!local||x.volume>freeSpace(c)))).join(''):''
    const lots=onBoard.map(x=>this.lotRow(x)).join('')
    return (lots||storage?'<div class="trade-cargo">'+lots+storage+'</div>':'')+pair(left,right)
  }
  lotRow(x){
    const {c,i,port,to}=this,b=this.button.bind(this),a=this.action.bind(this)
    const tag=x.id+' · '+x.source+' · '+x.volume+' мест · затраты '+cr(x.cost)
    const name=x.name+' ×'+x.quantity
    if(x.sealed)return line(name,tag+' · под пломбой до '+x.sealed,this.tab==='orders'?'':b('К заказам',()=>this.go('orders')))
    if(x.book)return line(name,tag+' · бронь '+x.book.port+' · '+sec(x.book.until-i.time),flow(
      a('Сдать за '+cr(x.book.total),()=>settleBook(c,x.id),!at(c,x.book.port),'main'),
      b('Снять бронь',()=>this.confirm('Освободить приёмку','12 CR не возвращаются.',()=>settleBook(c,x.id,true)))))
    const controls=[]
    const local=at(c,port)
    if(available(x)&&SHORT[x.kind]){
      const n=Math.min(x.quantity,this.batch),q=quoteLot(c,port,x.kind,n,'sell'),all=quoteLot(c,port,x.kind,x.quantity,'sell')
      const order=quoteLot(c,to,x.kind,x.quantity,'sell')
      const sell=q=>b('Сдать '+q.n+' · '+cr(q.total),()=>this.confirm('Продажа · '+x.name,
        tag+'\n'+times(q)+' · остаток '+cr(c.credits+q.total),()=>executeQuote(c,q,x.id)),'main',!local||q.n>q.limit)
      if(x.quantity>1)controls.push(field('Часть',this.number('batch',x.quantity,1)),sell(q))
      if(n!==x.quantity||x.quantity===1)controls.push(sell(all))
      controls.push(b('Бронь '+to+' · 12 CR',()=>this.confirm('Бронь на '+to,
        times(order)+' · 600 с активного полёта. Только вся партия. При отмене сбор останется у диспетчера.',
        ()=>bookBuyer(c,x.id,order)),'',!local||c.credits<12||order.n>order.limit))
    }
    if(local&&port==='B2'&&available(x)){
      controls.push(a('На склад',()=>storeGoods(c,x.id)))
      if(x.kind==='sink')controls.push(a('Распаковать на склад',()=>unpack(c,x.id)))
    }
    controls.push(a(x.pinned?'Открепить':'Закрепить',()=>{x.pinned=!x.pinned;return true}))
    return line(name,tag,flow(...controls))
  }
  orders(){
    const {game,c,i}=this,a=this.action.bind(this)
    const copy=i.order?'На борту · '+i.order+' · доставьте все четыре коробки на B2 или верните на B1.':
      'Заберите четыре опечатанные коробки на B1. Своих денег не требуется. Эвакуация сохраняет заказ.'
    const mill=i.firms.mill,ship=mill?.shipment
    return pair(h('Датчики · B1 → B2')+small('Фиксированный фрахт · 80 CR · 4 места')+p(copy)+
      flow(i.order?a('Сдать · +80 CR',()=>freight(c,i.order),!at(c,'B2'),'main'):
        a('Взять в рейс',()=>freight(c),!at(c,'B1')||freeSpace(c)<4,'main'),
        i.order?a('Вернуть без штрафа',()=>freight(c,i.order),!at(c,'B1')):'',
        this.button('К причалу '+(i.order?'B2':'B1'),()=>this.course(i.order?'B2':'B1'))),
      h('Снабжение · Y5 → B3')+small('Личная доставка · экономия 20 CR')+
      p(ship?ship.raw.id+' · '+ship.stage:'Нужны доли в артели и цехе. Выберите личную доставку в цехе, дождитесь выпуска руды и остановитесь в Y5.')+
      (ship?.mode==='personal'?a('Выгрузить на B3',()=>deliverFreight(c,ship.raw.id),!at(c,'B3')):
        a('Забрать на Y5',()=>loadPersonal(game),!game.atMine||!mill||!!ship)))+
      h('Бронь и пломбы')+(c.cargo.filter(x=>x.book||x.sealed).map(x=>this.lotRow(x)).join('')||p('Нет активных обязательств.'))+
      (i.job?line('Литейная · '+i.job.output.name,sec(i.job.ready-i.time),this.button('К выдаче',()=>this.go('process'))):'')
  }
  routes(){
    const {game,c,i,port:from,to,kind,backKind,amount:n}=this,b=this.button.bind(this),a=this.action.bind(this)
    const buy=quoteLot(c,from,kind,n),sell=quoteLot(c,to,kind,n,'sell')
    const ret=backKind&&quoteLot(c,to,backKind,n),sale=backKind&&quoteLot(c,from,backKind,n,'sell')
    const net=sell.total-buy.total-12,reverse=ret?sale.total-ret.total:0
    const choices=Object.fromEntries(PORTS.filter(k=>k!==from).map(k=>[k,k]))
    const pins=Object.fromEntries((game.pins??[]).map(x=>[x.id,x.name]))
    const via=this.via==='B2'?BY_ID.B2.approach:game.pins?.find(x=>x.id===this.via)
    const src=this.routeName||from+' → '+to+' / '+SHORT[kind]
    const warning=buy.lines.some(x=>x.price>this.max)||sell.lines.some(x=>x.price<this.min)
    const alt=PORTS.filter(k=>k!==from&&k!==to).sort((a,b)=>marketPrice(c,b,kind).sell-marketPrice(c,a,kind).sell)[0]
    const can=n<=buy.limit&&n<=sell.limit&&n*GOODS[kind].size<=freeSpace(c)&&c.credits>=buy.total+12&&
      (!ret||n<=ret.limit&&n<=sale.limit&&n*GOODS[backKind].size<=freeSpace(c)&&c.credits+net>=ret.total)
    const left=flow(field('Из '+from+' в',this.select('to',choices)),field('Объём',this.number('amount',96,1)))+
      flow(field('Груз',this.select('kind',SHORT)),field('Назад',this.select('backKind',{'':'Порожняком',...SHORT})))+
      flow(field('Макс. цена',this.number('max')),field('Мин. сбыт',this.number('min')))+
      field('Через',this.select('via',{'':'Напрямую',B2:'Обход у B2',...pins}))+
      p('Прямой путь · '+path(game,from,to))+
      p('Через '+(this.via||'B2')+' · '+path(game,from,to,via||BY_ID.B2.approach))+
      small('Сводка на '+hh(i.time)+' · ' +shipSpec(c).name)+
      p(this.via&&!via?'Метка удалена. Укажите другой путь. Бронь сохранена.':'')
    const right=h('Рейс '+from+' → '+to)+p(times(buy)+'\nПрогноз сдачи · '+times(sell)+
      '\nС бронью · от '+cr(Math.ceil((buy.total+12)/n))+' за единицу')+
      p(ret?'Обратно · '+times(ret)+'\nСдача · '+times(sale):'Обратно без груза')+
      totals(metric('Туда с бронью',signed(net)),metric('Обратно',signed(reverse)),metric('Круг',signed(net+reverse)))+
      p(warning?'Вне ваших лимитов. Альтернатива · '+alt+' по '+cr(marketPrice(c,alt,kind).sell):'')+
      p(can?'При текущих ставках · '+cr(c.credits+net+reverse):'Прогноз без гарантии. Проверьте средства, вместимость и запасы.')+
      flow(b('К закупке',()=>this.go('market')),b('Курс '+to,()=>this.course(to,via),'main'))+
      field('Имя', '<input type="text" data-param="routeName" maxlength="40" placeholder="'+esc(src)+'" value="'+esc(this.routeName)+'">')+
      a('Сохранить маршрут',()=>{
        const r={name:src,port:from,to,kind,backKind,amount:n,min:this.min,max:this.max,via:this.via}
        i.routes=[r,...i.routes.filter(x=>x.name!==src)].slice(0,20)
        i.route=src
        return true
      })
    return pair(left,right)+h('Мои маршруты')+i.routes.map(r=>line(r.name,r.port+' → '+r.to+' · '+SHORT[r.kind]+' ×'+r.amount,
      b('Пересчитать',()=>{Object.assign(this,r,{routeName:r.name});i.route=r.name;this.options.save?.();this.draw()}))).join('')
  }
  process(){
    const {c,i,recipe:key}=this,job=i.job,r=RECIPES[key],a=this.action.bind(this),b=this.button.bind(this)
    const fields=Object.fromEntries(Object.keys(RECIPES).map(k=>[k,commodityName(k)]))
    const availableBatches=Math.min(...Object.entries(r.inputs).map(([k,n])=>Math.floor(materials(c,k)/n)))
    const rows=c.cargo.filter(x=>r.inputs[x.kind]&&available(x))
    const local=at(c,'B3')
    const q=quoteLot(c,'B4','alloy',5,'sell')
    const plan=field('Рецепт',this.select('recipe',fields))+h(commodityName(key)+' ×'+r.quantity)+
      values(r.inputs,(k,n)=>line(commodityName(k)+' ×'+n,'В трюме '+materials(c,k)+' · остаток '+Math.max(0,materials(c,k)-n)))+
      p('Полных заказов · '+availableBatches+' · по '+cr(r.fee)+' · '+sec(r.seconds)+' активного времени · вывоз '+r.quantity+' мест')+
      (rows.length?field('В первую очередь',this.select('preferred',{'':'По порядку',...Object.fromEntries(rows.map(x=>[x.id,x.id+' · '+x.source+' ×'+x.quantity]))})): '')+
      flow(b('Запустить · '+cr(r.fee),()=>this.confirm('Литейная · '+commodityName(key),
        'После запуска отмена недоступна. До готовности '+sec(r.seconds)+' после вылета. Баланс '+cr(c.credits-r.fee),
        ()=>refine(c,key,[this.preferred])),'main',!canRefine(c,key)),local?'':b('К B3',()=>this.course('B3')))
    const right=h('Ячейка выдачи B3')+(job?p(job.output.name+' ×'+job.output.quantity+' · '+job.id)+
      p(job.ready>i.time?'До готовности '+sec(job.ready-i.time)+' · в доке часы стоят':
        freeSpace(c)<job.output.volume?'Нужно ещё мест · '+(job.output.volume-freeSpace(c)):'Партия готова')+
      a('Забрать партию',()=>collectRefined(c,job.id),!local||i.time<job.ready||freeSpace(c)<job.output.volume,'main'):p('Свободна · хранение без срока'))+
      h('Прогноз · своя руда')+line('Шеелит ×4 · B2','Без переработки',cr(140))+
      line('Сплав ×5 · B4',times(q)+' − 40 CR',cr(q.total-40))+
      p('Выигрыш до перелёта · '+signed(q.total-180)+'. Можно оставить 2 сплава для G1 и сдать 3 за '+cr(quoteLot(c,'B4','alloy',3,'sell').total)+'.')+
      p('Теплоотвод II сокращает охлаждение на 15%. Распакуйте его на складе B2 через «Рынок».')
    return pair(plan,right)
  }
  drone(){
    const {game,c,i}=this,d=installedDrone(c),g=game.mining,b=this.button.bind(this),a=this.action.bind(this)
    const dock=at(c,'B2'),active=g?.lock?.drone?g.lock:null
    let right=p('Люк свободен. Купите или установите аппарат на B2.')
    const left=small('ПРОМЫШЛЕННЫЙ ДРОН  /  '+shipSpec(c).name)+h('Сборщик')+
      p('До 180 м от обшивки, не быстрее 40 м/с. Отключите автопилот. Ручной луч получает приоритет до запуска.')+
      p('Форсаж или преграда прервут перенос. Отозванный аппарат оставит незачисленный груз за бортом.')+
      (dock?(d?a('Снять на склад',()=>droneEquipment(c,'remove')):
        b('Купить · 450 CR',()=>this.confirm('Сборщик','Установка на '+shipSpec(c).name+' · остаток '+cr(c.credits-450),
          ()=>droneEquipment(c,'buy')),'main',c.credits<450)):b('К B2',()=>this.course('B2')))+
      i.drones.map(o=>line(o.id,o.ship?HULLS[o.ship].name:'Склад B2',
        !o.ship&&dock&&!d?a('Установить',()=>droneEquipment(c,'equip',o.id)):'')).join('')
    if(d){
      const command=mode=>{if(this.commit(()=>commandDrone(game,mode)))this.close()}
      const targets=droneTargets(game)
      right=h(d.id+' · '+(active?droneStages[active.stage]:g.collect?'Поиск':'На борту'))+
        p('Команда отзыва · '+(game.key?.('drone')??'Сбор'))+
        flow(...['minerals','scrap'].map(k=>a((d[k]?'✓ ':'')+(k==='scrap'?'Утиль':'Минералы'),()=>{d[k]=!d[k];return true},!!active,d[k]?'selected':'')))+
        p(active?active.drop.item.name+' · '+active.drop.item.volume+' мест':'Доступно целей · '+targets.length)+
        (c.docked?p('Выберите режим после вылета. Каждый вылет начинается с отключённым сборщиком.'):
          g.collect||active?b('Отозвать',()=>command('off'),'main'):flow(b('Разово',()=>command('once'),'main'),b('Пока рядом',()=>command('auto'))))+
        (c.ship==='prototype-isthmus'?targets.map(x=>line(x.item.name,x.item.volume+' мест',
          a(g.queued===x.id?'Отменить':'Отметить следующей',()=>{g.queued=g.queued===x.id?null:x.id;return true}))).join(''):'')
    }
    return pair(left,right)
  }
  insurance(){
    const {c,i}=this,policy=activePolicy(c),b=this.button.bind(this)
    const summary=policy?TARIFFS[policy.tariff].name+' · действует ещё '+sec(policy.until-i.time):'Базовый тариф'
    return h(shipSpec(c).name+' · '+summary)+
      p('Доставка на '+rescuePort(c)+' · один вызов за 1 800 секунд кампании. Процент начисляется на личный остаток при потере корабля.')+
      '<div class="columns">'+values(TARIFFS,(key,t)=>{
        const funds=Math.max(0,c.credits-t.fee),price=Math.floor(funds*t.percent/100)
        return '<article>'+small(t.percent+'% ОТ КОШЕЛЬКА')+h(t.name)+line('Взнос','',cr(t.fee))+
          line('Вызов сейчас','После взноса',cr(price))+line('После доставки','Если потерять корабль сразу',cr(funds-price))+
          p('На примере 15 с · без груза '+towTime(15,key,false)+' с · с грузом '+towTime(15,key,true)+' с')+
          (t.fee?b('Оплатить · '+cr(t.fee),()=>this.confirm('Полис · '+t.name,
            'Взнос '+cr(t.fee)+' · баланс '+cr(funds)+' · действует до '+hh(i.time+1800),()=>insure(c,key)),'main',!!policy||!c.docked||c.credits<t.fee):small('Доступен всегда'))+'</article>'
      })+'</div>'
  }
  industry(){
    const {i,c,firm:id}=this,f=i.firms[id],spec=FIRMS[id],b=this.button.bind(this),a=this.action.bind(this)
    const all=Object.values(i.firms),sum=fn=>all.reduce((n,x)=>n+fn(x),0)
    const stats=totals(metric('Кассы',cr(sum(x=>x.cash))),metric('Можно вывести',cr(sum(distributable))),
      metric('Последние 6 смен',signed(financeSummary(c,'six').company)))
    const list='<div class="firm-list">'+values(FIRMS,(k,x)=>{
      const own=i.firms[k]
      return b(x.port+' · '+x.name+'   /   '+(own?cr(own.cash):cr(x.price)),()=>{this.firm=k;this.draw()},(id===k?'selected ':'')+(own?'owned':''))
    })+'</div>'
    const net=spec.gross-spec.expense
    let detail=small(station(spec.port)+'   /   '+(f?'МОЯ ДОЛЯ':'ПРОГНОЗ'))+h(spec.name)+p(spec.description)+
      p('За смену '+cr(spec.gross)+' − '+cr(spec.expense)+' = '+cr(net)+' · окупаемость '+Math.ceil(spec.price*5/net)+' мин\nСклад '+(f?capacity(f):2)+' смены · покупатель '+spec.buyer)
    if(!f){
      const total=spec.price+spec.capital,seen=i.visited[spec.port]||at(c,spec.port)
      detail+=p('Доля '+cr(spec.price)+' · аванс в кассу '+cr(spec.capital)+' · первая смена через 5 мин активного полёта. Управляющий входит в расходы.')+
        flow(b('Купить · '+cr(total),()=>this.confirm(spec.name,
          'Доля и аванс '+cr(total)+' · остаток '+cr(c.credits-total)+'\nТиповой договор, вывод прибыли вручную.',
          ()=>buyFirm(c,id)),'main',!seen||total>c.credits),b('К '+spec.port,()=>this.course(spec.port)))+
        p(!seen?'Сначала посетите '+spec.port:total>c.credits?'Не хватает '+cr(total-c.credits):'')
    }else detail+=this.management(f,spec)
    return stats+'<div class="holdings">'+list+'<div>'+detail+'</div></div>'
  }
  management(f,spec){
    const {i,c}=this,id=f.id
    const b=this.button.bind(this),a=this.action.bind(this)
    const op=(action,value)=>manage(c,id,action,value)
    const control=(title,action,value,disabled=false,style='')=>a(title,()=>op(action,value),disabled,style)
    const mode=(title,key)=>control(title,'mode',key,false,f.mode===key?'selected':'')
    const fresh=f.history.slice(-4).reverse().map(x=>line('Смена '+x.shift,x.status??cr(x.gross)+' − '+cr(x.expense),signed(x.profit))).join('')
    const shipment=f.shipment
    let result=line(f.paused?'На паузе':f.status,'До смены '+sec(f.next-i.time)+' · резерв '+cr(f.reserve),control(f.paused?'Запустить':'Пауза','pause'))+
      totals(metric('Касса',cr(f.cash)),metric('Сырьё',f.stock.length+' / '+capacity(f)),metric('Продукция',f.products.length))+
      (shipment?line(shipment.raw.id,shipment.stage+(shipment.arrival?' · '+sec(shipment.arrival-i.time):''),b('Заказы',()=>this.go('orders'))):'')+
      flow(control('Вывести '+cr(distributable(f)),'collect',null,!distributable(f),'main'),mode('Копить','save'),mode('Дивиденды','dividend'))+
      flow(field('Сумма',this.number('deposit')),control('Внести','deposit',this.deposit,c.credits<this.deposit),
        f.control?control('Резерв','reserve',this.deposit):'',f.control?control('Порог','minimum',this.deposit):'')
    if(f.control)result+=p('Минимальная выручка · '+cr(f.minimum)+(id==='mill'?' за единицу':' за смену'))
    if(['mine','mill'].includes(id)){
      const methods=id==='mill'?{contract:'Подрядчик 20 CR',personal:'Самостоятельно',fleet:'Флот 12 CR',network:'Своя сеть'}:{contract:'Внешний сбыт',hold:'Копить для цеха'}
      result+=h('Шеелит · снабжение')+flow(values(methods,(key,title)=>control(title,'supply',key,
        !!f.shipment||key==='network'&&!f.network,key===f.supply?'selected':'')))+
        p('Артель · '+(i.firms.mine?.stock.length??0)+' партий по 4 ед. В цехе · '+(i.firms.mill?.stock.length??0)+' партий.')+
        (id==='mill'?flow(b('Снабжение',()=>this.go('orders')),f.control?control('Обход до '+cr(this.deposit),'detour',this.deposit):''):'')
    }
    if(id==='cells'){
      const x=c.cargo.find(x=>x.type==='trade'&&available(x))
      result+=f.stored?control('Забрать · '+f.stored.name,'store',null,!at(c,'B2')):x?control('Занять ячейку · '+x.name,'store',x.id,!at(c,'B2')):''
    }
    if(id==='repair')result+=control('Заказать запчасти · 50 CR','parts',null,!at(c,'B2'))
    if(id==='sort')result+=c.cargo.filter(x=>x.type==='scrap'&&available(x)).map(x=>control('Разобрать · '+x.name+' · 20 CR','recycle',x.id,!at(c,'B3'))).join('')
    if(id==='relay')result+=Object.keys(i.visited).filter(x=>PORTS.includes(x)).map(x=>p(x+' · '+portInfo(c,x))).join('')
    if(['sort','repair'].includes(id)&&f.stock.length)result+=control('Вывести запчасти','take',null,!at(c,spec.port))
    const option={sort:'Оставлять запчасти',mail:'Срочная почта',hub:'Своя перевалка',yard:'Свой грузовой челнок'}[id]
    if(option)result+=control((f.local?'✓ ':'')+option,'local',null,false,f.local?'selected':'')
    result+=h('Развитие')+values(UPGRADES,(key,price)=>{
      const name={control:'Контрольный пакет',network:'Логистика сети',storage:'Склад на 4 смены',power:'Экономия 15 CR за смену'}[key]
      if(f[key])return small('✓ '+name)
      const blocked=key==='network'&&!f.control
      return line(name,cr(price),flow(control('Купить','upgrade',key,c.credits<price||blocked),
        b(f.mode==='invest'&&f.target===key?'Автопокупка включена':'Реинвестировать',()=>this.confirm(name,
          'Автопокупка после смены из свободной кассы. Лимит '+cr(price)+'.',()=>op('reinvest',{key,limit:price})),'',blocked)))
    })+h('Управление')+values(SPECIALISTS,(k,[name,fee])=>line(name,cr(fee)+' за смену · прогноз '+cr(spec.gross-spec.expense-fee+(f.power?15:0)),
      control(f.specialist===k?'Назначен':'Нанять','specialist',k,f.specialist===k)))+h('Последние смены')+(fresh||p('Отчётов пока нет.'))
    const blocked=obligations(c,id),refund=Math.floor(spec.price*7/10)
    return result+p(blocked?'Завершите доставку, освободите склад и дождитесь расчёта.':'Возврат 70% + касса · '+cr(refund+f.cash))+
      b('Продать долю',()=>this.confirm('Продать · '+spec.name,
        'Возврат '+cr(refund)+' · касса '+cr(f.cash)+' · остаток '+cr(c.credits+refund+f.cash)+'\nНепроданные товары перейдут на склад B2.',()=>op('sell')),'danger',blocked)
  }
  finance(){
    const {c,i}=this,b=this.button.bind(this),r=this.receipt
    if(r)return small('КВИТАНЦИЯ № '+r.id)+h(r.label)+p(hh(r.time)+' · '+r.port+' · '+HULLS[r.ship]?.name+
      '\nВылет '+r.flight+' · '+(r.route||'Без маршрута')+' · '+r.category)+
      p([r.lot,r.ref,r.detail].filter(Boolean).join(' · '))+
      totals(metric('Движение',signed(r.amount)),metric('Прибыль',signed(r.profit)),metric('Баланс',cr(r.balance)))+
      b('К операциям',()=>{this.receipt=null;this.draw()})
    const f=financeSummary(c,this.filter,this.sort)
    const bar=flow(field('Период',this.select('filter',{all:'Весь профиль',flight:'Вылет',six:'Шесть смен',route:'Маршрут'})),
      field('Сравнить',this.select('sort',{profit:'Чистые CR',rate:'За минуту',median:'Медиана'})))
    const stats=totals(metric('Начало',cr(f.opening)),metric('Конец',cr(f.closing)),metric('Кошелёк',signed(f.delta)),
      metric('Пилот',signed(f.profit)),metric('Запасы',cr(f.cost)),metric('Компании',signed(f.company)))
    return bar+stats+pair(h('Завершённые вылеты')+(f.stats.map(x=>line(x.kind+' · '+x.n+' за '+hh(x.seconds),
      (x.rate==null?'—':Math.round(x.rate)+' CR/мин')+' · медиана '+cr(x.median),signed(x.profit))).join('')||p('—'))+
      values(f.byKind,(name,n)=>line(name,'',signed(n))),h('Предприятия')+(values(f.companies,(k,v)=>line(FIRMS[k]?.name??k,'',signed(v)))||p('—')))+
      h('Квитанции · '+f.rows.length)+(f.rows.slice().reverse().map(x=>line(x.label,
        hh(x.time)+' · '+x.port+' · '+HULLS[x.ship]?.name+' · '+x.category+' · баланс '+cr(x.balance),
        b('№ '+x.id+' · '+signed(x.amount),()=>{this.receipt=x;this.draw()}))).join('')||p('Операций не было.'))
  }
}
