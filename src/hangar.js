import './hangar.css'
import {shipSpec,forSale,HULLS} from './fleet.js'
import {FleetPanel} from './fleet-panel.js'
import {parkedOn,warehouse,findItem,getLoadout,modelFor,transact,resale,location,validInventory} from './inventory.js'
import {compatible} from './modifications.js'
import {cargoUsed} from './cargo.js'
import {offers,shopFilters,optionList,categories,category,comparison,place,matches,moduleDetails,buyCard,money,roman,escapeText} from './shop.js'
import {Unloading} from './unloading.js'

const get=id=>document.getElementById(id)
const icons={
  drill:'M6 27h20 M9 27v-5h14v5 M11 22v-4l-4-4 8-8 11 11-8 8 M19 10l7-7 3 3-7 7 M4 5l5 4 M2 11h4 M9 2v4',
  module:'M7 7h18v18H7z M12 12h8v8h-8z M12 3v4 M20 3v4 M12 25v4 M20 25v4 M3 12h4 M3 20h4 M25 12h4 M25 20h4',
  empty:'M8 4h16l5 6v12l-5 6H8l-5-6V10z M11 16h10 M16 11v10',
  laser:'M4 24h16v4H4z M6 24v-7l5-5h6l4 4-6 8 M16 12l7-7 4 4-7 7 M24 6l4-4 2 2-4 4 M10 19h3',
  bullet:'M4 24h16v4H4z M6 24v-7l5-5h6l4 4-6 8 M13 12l9-9 2 2-8 8 M19 14l8-8 2 2-9 9 M10 19h3',
  missile:'M4 24h16v4H4z M8 24v-5 M4 15l11-11 11 11-11 11z M12 11l3-3 7 7-3 3z M8 15l3-3 7 7-3 3z',
  gatling:'M9 27h14v-5H9z M11 22V6h10v16 M9 9h14 M9 17h14 M16 9v8',
  flak:'M12 28l-3-12h14l-3 12z M4 5l4 6 M12 3l2 8 M20 3l-2 8 M28 5l-4 6',
  rail:'M8 26V9l3-5v16h10V4l3 5v17z M16 15V1',
  grenade:'M9 22l3-8h8l3 8v5H9z M13 6l3-3 3 3v4h-6z M6 10l-2-2 M26 10l2-2',
  pulse:'M16 3v8 M9 8v7 M23 8v7 M12 19h8v9h-8z M16 14v5',
  beam:'M10 9v8l6 5 6-5V9 M16 16V2 M9 21l7 6 7-6',
  plasma:'M16 3a8 8 0 1 0 .01 0 M16 7v8 M12 11h8 M6 16l5 7v5h10v-5l5-7',
  emp:'M22 3L6 17h9l-4 12 15-15h-8z',
  salvo:'M12 28V10l4-7 4 7v18z M5 24V11 M27 24V11 M12 20h8',
  swarm:'M12 15v-5l4-7 4 7v5z M4 27v-5l4-7 4 7v5z M20 27v-5l4-7 4 7v5z',
  cutter:'M12 28v-7l-5-7 3-6 3 6 4-11 7 11-4 7v7z M12 21h8',
  shield:'M16 3l11 5v8q0 7-11 13Q5 23 5 16V8z M16 8l6 3v5q0 4-6 7-6-3-6-7v-5z',
  engine:'M10 12l3-8h6l3 8v6l3 5H7l3-5z M10 12h12 M10 18h12 M12 26v2 M16 26v4 M20 26v2 M5 12v5 M27 12v5',
  repair:'M5 10l11-7 11 7v12l-11 7-11-7z M10 16h12 M16 10v12'
}
const paint=item=>'--ink:#'+(modelFor(item?.kind)?.color??0x8298b7).toString(16).padStart(6,'0')
const icon=item=>'<svg viewBox="0 0 32 32" aria-hidden="true"><path d="'+(icons[item?.kind]||icons[item?.type]||icons.empty)+'"/></svg>'
const grade=item=>(item.type==='module'?'Класс ':'Mk ')+roman[item.mk]
const sockets=item=>item.sockets.filter(Boolean).length+'/'+item.sockets.length
const description=item=>grade(item)+(item.sockets.length?' · '+sockets(item)+' гн.':'')
const button=(attr,label,style='',disabled=false)=>'<button '+attr+' class="'+style+'" '+(disabled?'disabled':'')+'>'+label+'</button>'
const status={sellCargo:'Груз продан',borrow:'Перенесено',buyHull:'Корпус в ангаре',board:'Корабль выбран',buy:'Покупка на складе',sell:'Продано',remove:'Снято на склад',equip:'Установлено',
  restore:'Комплект восстановлен',insert:'Модуль установлен',extract:'Модуль извлечён',transfer:'Груз принят',sellOre:'Минералы проданы'}
const narrow=()=>matchMedia('(max-width:780px), (max-height:460px)').matches
const viewAngles={port:0,starboard:2.08,aft:.55,engine:.99,shield:.2,repair:.32,gun:-.17}
const defaultShop=()=>({type:'drill',mk:1,sockets:1,affordable:false,matching:false,descending:false})
const shopCategory=slot=>slot.group?slot.group+'Mods':slot.type

export class Hangar {
  open=false
  zoom=1
  rotation=0
  constructor(click=()=>{},onChange=()=>{},current=()=>true){
    this.current=current
    this.onChange=onChange
    const preview=get('preview'),root=get('hangar')
    let last
    preview.onpointerdown=e=>{
      preview.setPointerCapture(e.pointerId)
      last=e.clientX
    }
    preview.onpointermove=e=>{
      if(!preview.hasPointerCapture(e.pointerId))return
      this.rotation+=(e.clientX-last)*.009
      last=e.clientX
      this.turnTo=this.rotation
    }
    preview.onwheel=e=>{
      e.preventDefault()
      this.zoom=Math.min(1.65,Math.max(.7,this.zoom*Math.exp(-e.deltaY*.0018)))
    }
    const list=get('cargo')
    list.onwheel=e=>{
      if(Math.abs(e.deltaY)>Math.abs(e.deltaX))list.scrollLeft+=e.deltaY
    }
    list.onpointerover=e=>{
      if(e.pointerType!=='mouse'||narrow()||this.confirm||this.unloading)return
      const card=e.target.closest('[data-item]')
      if(card&&this.tab==='ship'){
        const item=this.choices[card.dataset.item]
        const preview=item===this.shown?null:item
        if(this.preview!==preview)this.renderDetail(preview)
      }
    }
    list.onpointerleave=()=>{if(this.preview)this.renderDetail()}
    root.onchange=e=>{
      const {filter}=e.target.dataset
      if(!filter)return
      if(filter==='stock')this.stockFilter=e.target.value
      else this.filters[filter]=['mk','sockets'].includes(filter)?Number(e.target.value):e.target.value
      this.qty=1
      this.confirm=null
      this.render()
      root.querySelector('[data-filter="'+filter+'"]')?.focus()
    }
    root.onclick=e=>{
      const b=e.target.closest('button')
      if(!b||b.dataset.action||b.disabled)return
      click()
      const keyboard=e.detail===0
      this.select(b.dataset)
      if(keyboard&&!this.fleet&&!this.unloading&&!root.contains(b)){
        const focus=get('detail')
        focus.querySelector('.wide:enabled, button:enabled')?.focus()
      }
    }
  }
  get slots(){return shipSpec(this.c).slots}
  get installed(){return findItem(this.c,this.c.installed[this.slot.key])}
  get host(){
    const item=findItem(this.c,this.item)
    return item&&item.type!=='module'?item:this.installed
  }
  get shown(){
    if(this.tab==='mods')return this.host
    if(this.tab==='shop')return this.choices.find(i=>i.kind===this.offer)
    if(this.tab==='stock')return this.choices.find(i=>i.id===this.item)
    return this.choices.find(i=>i.id===this.item)||this.installed
  }
  show(open,campaign){
    this.open=open
    document.body.classList.toggle('docked',open)
    get('hangar').hidden=!open
    if(this.fleet)this.setFleet(false)
    if(!open)return
    this.c=campaign
    this.loadout=getLoadout(campaign)
    this.reset()
    this.slot=this.slots[0]
    this.item=this.mod=this.confirm=this.offer=null
    this.filters=defaultShop()
    this.qty=1
    this.tab='ship'
    this.stockFilter='all'
    this.expanded=false
    this.setUnloading(false)
    this.message('')
    this.render()
  }
  reset(){this.zoom=1.22;this.rotation=this.turnTo=0}
  viewport(){
    if(!this.open)return null
    if(this.fleet?.paintView)return this.fleet.paintView
    const {x,y,width,height}=get('preview').getBoundingClientRect()
    const selected=this.slot.type==='turret'?(this.loadout.drill?'drill':'turret'+this.slots.indexOf(this.slot)):this.slot.group??this.slot.key
    const now=performance.now()
    const delay=Math.min(.1,(now-(this.last??now))/1000)
    this.last=now
    const delta=this.turnTo-this.rotation
    const t=matchMedia('(prefers-reduced-motion: reduce)').matches?1:1-Math.exp(-delay*7)
    this.rotation+=Math.atan2(Math.sin(delta),Math.cos(delta))*t
    return {x,y,width,height,zoom:this.zoom,rotation:this.rotation,selected,loadout:this.loadout}
  }
  canLaunch(){
    if(this.fleet||this.unloading)return false
    if(!this.c.installed.engine){
      this.select({slot:'engine',tab:'ship'})
      this.message('Установите двигатель')
    }
    else if(!validInventory(this.c))this.message('Проверьте оснащение и груз')
    else return true
    return false
  }
  message(text){
    get('stored').textContent=text
    clearTimeout(this.timer)
    if(text)this.timer=setTimeout(()=>{get('stored').textContent=''},4200)
  }
  setUnloading(open){
    const box=get('unloading')
    box.hidden=!open
    for(const child of get('hangar').children){
      if(child!==box&&child.id!=='stored')child.inert=open
    }
    this.unloading=open?new Unloading(box,this.c,{
      current:this.current,storage:this.storage,
      changed:op=>{
        const saved=this.onChange(this.c,this.loadout,op)
        this.render()
        return saved
      }
    }):null
    if(open)box.querySelector('button').focus()
    else{box.replaceChildren();box.oninput=null;box.classList.remove('confirming')}
  }
  setFleet(open,shop=false){
    const box=get('fleet')
    if(open)this.message('')
    for(const child of get('hangar').children)if(child!==box&&child.id!=='stored')child.inert=open
    box.hidden=!open
    this.fleet=open?new FleetPanel(box,this.c,shop,()=>{this.loadout=getLoadout(this.c);this.render();this.onChange(this.c,this.loadout,'fleet')}):null
    if(!open){
      box.oninput=null
      box.onchange=null
      box.replaceChildren()
      get('fleet-switch').focus()
    }
  }
  chooseHull(d){
    const panel=this.fleet
    if(panel.action(d))return
    if('back' in d){this.setFleet(false);return}
    if('refit' in d){this.setFleet(false);this.select({tab:'ship',clear:''});return}
    if(d.hull){panel.rarity=panel.role=panel.stock=0;panel.choose(d.hull);return}
    if(d.design){panel.choose(d.design);return}
    if('transfer' in d){panel.box.querySelector('.fleet-options input')?.focus();return}
    if('lineup' in d){panel.lineup=!panel.lineup;panel.solo=false;panel.diagram();return}
    if('whole' in d){panel.solo=panel.lineup||!panel.solo;panel.lineup=false;panel.diagram();return}
    if(!('buyHull' in d||'board' in d))return
    if(!this.current())return this.message('Профиль изменён в другом окне. Откройте свежую запись.')
    const op='buyHull' in d?{action:'buyHull',kind:panel.key}:panel.operation()
    if(op.action==='buyHull'&&!forSale(HULLS[op.kind])){
      panel.refresh()
      return this.message(HULLS[op.kind]?.classId==='dreadnought'?'Дредноуты сняты с продажи':'Проект недоступен для покупки')
    }
    if(!transact(this.c,op,panel.expected)){
      this.message('Проверьте груз, оснащение и баланс.')
      return
    }
    if(op.action==='board'){
      this.setFleet(false)
      this.show(true,this.c)
    }else{
      if(panel.stock===1)panel.stock=0
      panel.render()
      this.render()
    }
    this.onChange(this.c,this.loadout,op.action)
    this.message(op.action==='board'?status[op.action]+' · '+HULLS[op.kind].name:'')
  }
  cancel(){
    if(this.fleet?.cancel()||this.unloading?.cancel())return true
    if(this.fleet)this.setFleet(false)
    else if(this.unloading)this.setUnloading(false)
    else if(this.confirm)this.confirm=null
    else if(narrow()&&this.expanded)this.expanded=false
    else if(this.tab!=='ship')this.tab='ship'
    else if(this.item)this.item=null
    else return false
    this.render()
    return true
  }
  selectSlot(slot){
    if(this.slot!==slot)this.turnTo=viewAngles[slot.key.replace(/\d+$/,'')]??0
    this.slot=slot
  }
  focusItem(item){
    if(!matches(this.slot,item)){
      const next=this.slots.find(s=>!this.c.installed[s.key]&&matches(s,item))??this.slots.find(s=>matches(s,item))
      if(next)this.selectSlot(next)
    }
    this.item=item.id
  }
  select(d){
    if(this.fleet){this.chooseHull(d);return}
    if('fleet' in d||'hullShop' in d){this.confirm=null;this.setFleet(true,'hullShop' in d);return}
    if('back' in d){this.cancel();return}
    if(d.op){this.apply(d);return}
    if(d.confirm){
      this.confirm=d.confirm
      this.renderDetail()
      return
    }
    this.confirm=null
    if('unload' in d){
      this.message('')
      this.setUnloading(true)
      return
    }
    if(d.tab){
      if(d.tab==='mods'&&this.shown?.type==='module')this.mod=this.shown.id
      if(d.tab==='mods'&&this.slot.group){
        this.selectSlot(this.slots.find(s=>s.key===this.slot.group))
        this.item=null
      }
      if(d.tab==='shop'&&d.category){
        this.filters={...defaultShop(),type:d.category,matching:d.category.endsWith('Mods')}
        this.offer=null
      }
      this.tab=d.tab
      this.expanded=false
    }
    if(d.slot){
      this.selectSlot(this.slots.find(slot=>slot.key===d.slot))
      this.item=this.mod=null
      if(this.tab==='shop'){
        this.filters.type=shopCategory(this.slot)
        this.offer=null
      }else if(this.tab==='stock')this.tab='ship'
      this.expanded=true
    }
    if(d.item!==undefined){
      const item=this.choices[Number(d.item)]
      if(this.tab==='shop'){this.offer=item.kind;this.qty=1}
      else if(this.tab==='mods')this.mod=item.id
      else this.focusItem(item)
      this.expanded=true
    }
    if(d.stock!==undefined){
      const {item}=this.unloading.rows.minerals[Number(d.stock)]
      this.setUnloading(false)
      this.focusItem(item)
      this.tab='stock'
      this.stockFilter='all'
      this.expanded=true
    }
    if(d.switch)this.filters[d.switch]=!this.filters[d.switch]
    if(d.qty)this.qty=Math.max(1,Math.min(99,this.qty+Number(d.qty)))
    if('clear' in d){this.item=null;this.expanded=false}
    if('detail' in d)this.expanded=true
    this.render()
  }
  apply(d){
    if(this.unloading)return this.unloading.act(d.op)
    if(!this.current())return this.message('Профиль изменён в другом окне. Откройте свежую запись.')
    const item=this.shown
    const op={
      action:d.op,id:item?.id,slot:this.slot.key,module:d.op==='extract'?item.sockets[d.index]:this.mod,
      kind:item?.kind,mk:item?.mk,sockets:this.filters.sockets,quantity:this.qty
    }
    if(!transact(this.c,op,this.nextReceipt)){
      this.message('Операция недоступна. Проверьте выбор.')
      return
    }
    this.confirm=null
    if(['insert','extract','equip','borrow','remove','restore'].includes(op.action))this.loadout=getLoadout(this.c)
    this.onChange(this.c,this.loadout,op.action)
    const {amount}=this.c.receipt
    const missing=op.action==='restore'&&this.loadout.turrets.some(t=>t.empty)
    this.message(missing?'Есть свободные места · выберите замену':status[op.action]+(amount?' · '+(amount>0?'+':'')+money(amount):''))
    if(op.action==='buy'){
      const bought=this.c.items.at(-1)
      if(bought.type==='module'&&compatible(this.host,bought)){
        this.tab='mods'
        this.mod=bought.id
      }else{
        this.tab='stock'
        this.stockFilter='all'
        this.focusItem(bought)
      }
      this.qty=1
    }
    if(op.action==='sell')this.item=null
    if(op.action==='insert')this.mod=null
    if(['remove','restore','equip','borrow'].includes(op.action)){
      this.item=null
      this.tab='ship'
    }
    this.render()
  }
  render(){
    const {c,tab,slot}=this
    this.nextReceipt=c.receipt.id+1
    get('hangar').classList.toggle('expanded',this.expanded)
    get('hangar').dataset.tab=tab
    for(const b of get('hangar').querySelectorAll('header [data-tab]'))b.setAttribute('aria-pressed',b.dataset.tab===tab)
    get('wallet').querySelector('span').textContent=money(c.credits)
    get('unload').innerHTML='Разгрузка <span>Трюм '+cargoUsed(c)+' / '+shipSpec(c).capacity+'</span>'
    get('fleet-switch').innerHTML=shipSpec(c).name+' <span>Верфь ↗</span>'
    const pad=n=>String(n).padStart(2,'0')
    get('slot-count').textContent=pad(Object.values(c.installed).filter(Boolean).length)+' / '+pad(this.slots.length)
    get('slots').innerHTML=this.slots.map(s=>{
      const part=findItem(c,c.installed[s.key])
      const name=part?.type==='drill'&&s.key!=='port'?'Занято буром':part?.name??'Свободно'
      return '<button data-slot="'+s.key+'" style="'+paint(part)+'" aria-pressed="'+(s===slot)+'">'+icon(part)+
        '<span><small>'+s.name+'</small>'+name+'</span><em>'+(part?roman[part.mk]:'–')+'</em></button>'
    }).join('')
    get('slots').querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'})
    const stock=warehouse(c)
    const {filters}=this
    let caption
    if(tab==='shop'){
      this.choices=offers(c,slot,this.host,filters)
      if(!this.choices.some(i=>i.kind===this.offer))this.offer=this.choices[0]?.kind
      caption=button('data-hull-shop','Корпуса ↗')+shopFilters(filters)
    }else if(tab==='stock'){
      this.choices=stock.filter(i=>this.stockFilter==='all'||category(i)===this.stockFilter)
      if(!this.choices.some(i=>i.id===this.item)&&this.choices.length)this.focusItem(this.choices[0])
      caption=optionList('stock','Тип товара',categories,this.stockFilter)+button('data-unload','Разгрузка')
    }else if(tab==='mods'){
      this.choices=stock.filter(i=>i.type==='module')
      if(!this.choices.some(i=>i.id===this.mod))this.mod=this.choices.find(i=>compatible(this.host,i))?.id
      const group=['turret','gun','drill'].includes(this.host?.type)?'weapon':this.host?.type
      caption='<h3>Модули на складе</h3>'+button('data-tab="shop" data-category="'+(group??'weapon')+'Mods"','Магазин ↗')
    }else{
      const socketed=slot.group?new Set(c.items.flatMap(i=>i.sockets)):null
      this.choices=c.items.filter(i=>matches(slot,i)&&i.id!==c.installed[slot.key]&&!socketed?.has(i.id))
      caption='<h3>Совместимые <span>'+this.choices.length+'</span></h3>'+button('data-tab="shop" data-category="'+shopCategory(slot)+'"','Магазин ↗')
    }
    get('filters').innerHTML=caption+button('data-detail','Карточка','detail-link')
    const list=get('cargo')
    list.innerHTML=this.choices.map((item,index)=>{
      const selected=tab==='mods'?item.id===this.mod:tab==='shop'?item.kind===this.offer:item.id===this.item
      const info=tab==='shop'?money(item.price):tab==='mods'?(compatible(this.host,item)?'Подходит':'Несовместимо'):
        location(c,item.id)?place(c,item):escapeText(item.id)
      return '<button data-item="'+index+'" style="'+paint(item)+'" aria-pressed="'+selected+'">'+icon(item)+
        '<span>'+item.name+'</span><small>'+description(item)+'</small><b>'+info+'</b></button>'
    }).join('')||'<p>'+(tab==='shop'?'Измените фильтры для просмотра товаров.':tab==='stock'?'На складе нет таких предметов.':'Доступных экземпляров нет. Загляните в магазин.')+'</p>'
    const selected=list.querySelector('[aria-pressed=true]')
    if(selected)selected.scrollIntoView({block:'nearest',inline:'nearest'})
    else list.scrollLeft=0
    this.renderDetail()
  }
  renderDetail(preview){
    this.preview=preview??null
    const {tab,slot,c}=this
    const item=preview??this.shown
    get('hangar').classList.toggle('preview-drill',shipSpec(c).drill&&item?.type==='drill'&&item!==this.installed)
    const box=get('detail')
    const back=button('data-back','← К списку','detail-link')
    box.style.cssText=paint(item)
    if(this.confirm==='restore'){
      box.innerHTML=back+'<h3>Вернуть комплект</h3>'+this.confirmation(item)
      return
    }
    if(!item){
      const empty=tab==='ship'||tab==='mods'
      box.innerHTML=back+'<h3>'+(empty?slot.name:'Нет предметов')+'</h3>'+
        (empty?'<p>Свободное место · '+(slot.group?categories[shopCategory(slot)]:slot.type==='gun'?({S:'S',M:'S / M',L:'S / M / L'})[slot.size]:slot.size)+'</p>':'')+
        (slot.group?'<p>Модуль остаётся на корпусе при замене оборудования. Бонус действует, пока установлен соответствующий узел.</p>':'')+
        (empty?button('data-tab="shop" data-category="'+shopCategory(slot)+'"','В магазин','wide'):'')+this.restoreButton()
      return
    }
    const name=tab==='shop'?categories[category(item)]:place(c,item)+' · '+escapeText(item.id)
    const heading='<small>'+name+'</small><h4>'+item.name+'</h4>'
    let content
    if(tab==='shop')content=buyCard(c,item,slot,item.type==='module'?this.host:this.installed,this.qty,this.filters)
    else if(this.confirm)content=this.confirmation(item)
    else if(tab==='mods')content=this.moduleCard(item)
    else content=this.equipmentCard(item,preview)
    const key=[tab,item.id,item.kind,slot.key].join('/')
    const scroll=this.lastCard===key?box.scrollTop:0
    this.lastCard=key
    box.innerHTML=back+heading+content
    box.scrollTop=this.confirm?0:scroll
  }
  restoreButton(){
    return this.c.previousTurrets&&this.slot.type==='turret'?button('data-confirm="restore"','Вернуть комплект','restore'):''
  }
  equipmentCard(item,preview){
    const {c,installed,slot}=this
    const current=item.id===installed?.id
    const module=item.type==='module'
    const target=location(c,item.id)
    const owned=c.items.filter(i=>i.kind===item.kind&&i.mk===item.mk).length
    const hint=module?'':' title="Занято гнёзд '+item.sockets.filter(Boolean).length+' из '+item.sockets.length+'"'
    let info='<p'+hint+'>'+description(item)+' · Экземпляров '+owned+'</p>'
    info+=module?moduleDetails(item):comparison(c,item,installed)
    if(item.type==='gun')info+='<p><kbd>'+escapeText(this.key?.('primary')??'Пробел')+'</kbd> '+modelFor(item.kind).description+'</p>'
    if(item.type==='drill')info+='<p>Занимает три места. '+escapeText(this.key?.('alt')??'ПКМ')+' · разведка, '+escapeText(this.key?.('fire')??'ЛКМ')+' · бурение, '+escapeText(this.key?.('capture')??'V')+' · захват.</p>'
    if(item.origin==='starter')info+='<small>Стартовый комплект · продажа закрыта</small>'
    if(item.origin==='loot')info+='<small>Трофей · '+escapeText(item.source)+'</small>'
    if(preview)return info+'<p>Выберите экземпляр для установки.</p>'
    if(!module||matches(slot,item)){
      if(module)info+='<p>Гнездо корпуса · '+(c.installed[slot.group]?'усиливает установленное оборудование':'нет оборудования для активации')+'</p>'
      if(current)info+=button('data-op="remove"','Снять на склад')
      else if(!matches(slot,item))info+='<p class="warn">Нет подходящего места на корабле.</p>'
      else if(parkedOn(c,item.id))info+=button('data-confirm="borrow"','Перенести с корабля','wide')
      else{
        const drill=item.type==='drill'
        const confirm=drill||installed?.type==='drill'
        info+='<small>Позиция · '+(drill?'Три крепления':slot.name)+'</small>'+
          button(confirm?'data-confirm="equip"':'data-op="equip"',drill?'Установить бур':target?'Переставить':'Установить','wide')
      }
    }
    if(!module||!slot.group)info+=button('data-tab="mods"',module?'К модификациям':'Модификации · '+sockets(item))
    if(!target&&item.origin!=='starter')info+=button('data-confirm="sell"','Продать · '+money(resale(item)))
    if(!current&&this.tab==='ship')info+=button('data-clear','Отмена')
    return info+this.restoreButton()
  }
  moduleCard(item){
    const c=this.c,mod=findItem(c,this.mod)
    const ok=compatible(item,mod)
    const free=item.sockets.includes(null)
    const sockets=item.sockets.map((id,i)=>{
      const m=findItem(c,id)
      return m?button('data-op="extract" data-index="'+i+'"',m.name+' '+roman[m.mk]+' · Снять','socket'):
        '<span class="socket">Гнездо '+(i+1)+' · Свободно</span>'
    }).join('')
    let text='<p>'+description(item)+'</p>'+sockets
    if(mod){
      text+='<h3>'+mod.name+' '+roman[mod.mk]+'</h3>'
      if(!ok)text+='<p class="warn">У этой модели нет подходящего параметра для модуля.</p>'
      else if(!free)text+='<p class="warn">Сначала освободите гнездо.</p>'
      else text+=button('data-op="insert"','Установить модуль','wide')
    }
    return text+comparison(c,item,item,ok&&free?mod:null)
  }
  confirmation(item){
    const {c,confirm}=this
    let info,action
    if(confirm==='borrow'){
      info='Снять «'+item.name+'» с корабля «'+HULLS[parkedOn(c,item.id)].name+'» вместе с модулями. '+
        'Место на прежнем корабле освободится. Заменяемое оборудование перейдёт на склад.'
      action='Перенести'
    }else if(confirm==='sell'){
      info='Продажа за '+money(resale(item))+'. Вставленные модули вернутся на склад.'
      action='Продать'
    }else if(confirm==='restore'||item.type==='drill'){
      const restore=confirm==='restore'
      const list=restore?c.previousTurrets:['port','starboard','aft'].map(key=>c.installed[key])
      info=restore?'Прежние крепления':'На склад перейдут'
      for(const [i,id] of list.entries()){
        const part=findItem(c,id)
        info+='<p>'+this.slots[i].name+'<br>'+(part?part.name+' · '+escapeText(id)+' · '+sockets(part):'Свободно')+'</p>'
        if(part)for(const m of part.sockets)if(m)info+='<small>+ '+findItem(c,m).name+'</small>'
      }
      action=restore?'Вернуть комплект':'Установить бур'
    }else{
      info='Бур перейдёт на склад. Два других крепления останутся свободными.'
      action='Заменить бур'
    }
    return '<p>'+info+'</p>'+button('data-op="'+confirm+'"',action,'wide')+button('data-back','Отмена')
  }
}
