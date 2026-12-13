import {stackable,markLots,selectLots,unitSize,locked,MINERALS,cargoUsed,manifest} from './cargo.js'
import {shipSpec} from './fleet.js'
import {QUEST_BY_ID} from './quest-catalog.js'
import {transact,offerCargo,resale} from './inventory.js'
import {Color,Euler,Vector3} from 'three'
import './mining.css'

// Draw the same faceted meshes as in flight without creating a second GL context.
const previews=new WeakMap()
function preview(mesh){
  if(!previews.has(mesh)){
    const canvas=element('canvas')
    canvas.width=canvas.height=144
    const ctx=canvas.getContext('2d')
    const {position,color}=mesh.attributes,faces=[]
    const orientation=new Euler(.63,-.65,-.2)
    const light=new Vector3(-.5,.75,.62).normalize()
    for(let i=0;i<position.count;i+=3){
      const [a,b,c]=[0,1,2].map(j=>new Vector3().fromBufferAttribute(position,i+j).applyEuler(orientation))
      const n=b.clone().sub(a).cross(c.clone().sub(a)).normalize()
      if(n.z<=0)continue
      const tint=new Color().fromBufferAttribute(color,i).multiplyScalar(.32+Math.max(0,n.dot(light)))
      tint.b+=.18*(1-n.z)
      faces.push({a,b,c,z:a.z+b.z+c.z,paint:tint.getStyle()})
    }
    for(const {a,b,c,paint} of faces.sort((a,b)=>a.z-b.z)){
      ctx.fillStyle=ctx.strokeStyle=paint
      ctx.beginPath()
      for(const point of [a,b,c])ctx.lineTo(72+139*point.x,72-139*point.y)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
    }
    previews.set(mesh,canvas.toDataURL())
  }
  const icon=element('img')
  icon.src=previews.get(mesh)
  icon.alt=''
  return icon
}

const element=(tag,text='',className='')=>{
  const el=document.createElement(tag)
  el.className=className
  el.textContent=text
  return el
}

const action=(name,fn,className='')=>{
  const b=element('button',name,className)
  b.onclick=fn
  return b
}

export function cargoName(item){
  if(stackable(item)||item.quest||item.type==='trade')return item.name
  const prefix={shield:'Щит',engine:'Двигатель',repair:'Авторемонт'}[item.type]
  return (prefix?prefix+' «'+item.name+'»':item.name)+' · Mk '+['','I','II','III'][item.mk]
}

export function sockets(item){
  const n=item.sockets.length
  return n+(n===1?' гнездо':' гнезда')
}

const type=item=>item.type==='trade'?'trade':item.quest?'quest':stackable(item)?item.type:'trophy'
const filters={all:'Всё',trade:'Рынок',mineral:'Минералы',trophy:'Трофеи',scrap:'Утиль',quest:'По заданию'}
const tint=item=>MINERALS[item.kind]?.color??({quest:'#ed9bff',scrap:'#ffc886'}[type(item)]??'#6af0ff')
const value=(item,n)=>item.type==='trade'?item.cost:item.quest?0:stackable(item)?item.price*n:resale(item)
const rank={price:r=>value(r.item,r.quantity),volume:r=>r.volume,density:r=>rank.price(r)/r.volume}

export class Manifest {
  dialog=element('dialog','','cargo-manifest')
  get open(){return this.dialog.open}
  constructor(geometries){
    this.geometries=geometries
    const d=this.dialog
    d.setAttribute('aria-labelledby','cargo-title')
    d.oncancel=e=>{e.preventDefault();this.back()}
    d.onkeydown=e=>{
      const head=e.target.id==='cargo-title'||e.target===d
      if(head&&e.code==='ArrowDown'){
        e.preventDefault()
        d.querySelector('.cargo-row, .cargo-list button')?.focus()
      }
      const cargo=this.game?.command?.(e.code,'flight')==='cargo'
      if(e.code==='Escape'||cargo&&(e.code!=='Tab'||head&&!e.shiftKey)){
        e.preventDefault()
        e.stopPropagation()
        if(e.repeat)return
        if(e.code==='Escape')this.back()
        else d.close()
      }
    }
    d.oncontextmenu=e=>{e.preventDefault();this.back()}
    d.onclick=e=>{if(e.target===d)this.back()}
    d.onclose=()=>this.returnFocus?.focus?.({preventScroll:true})
    document.body.append(d)
  }
  back(){
    if(this.confirming)this.draw(this.selected)
    else if(this.selected)this.draw(null,this.selected)
    else this.dialog.close()
  }
  toggle(game){
    if(this.open){this.dialog.close();return}
    this.game=game
    this.returnFocus=document.activeElement
    this.filter='all'
    this.sort='price'
    this.draw()
    this.dialog.showModal()
    this.title.focus()
  }
  draw(selected=null,focus=null,message=''){
    const {dialog:d,game:g}=this
    const c=g.campaign,used=cargoUsed(c),spec=shipSpec(c),capacity=spec.capacity
    const total=c.cargo.reduce((sum,item)=>sum+(locked(item)?0:resale(item)),0)
    this.selected=selected
    this.confirming=false
    const sheet=element('article')
    const title=this.title=element('h2','Инвентарь')
    title.id='cargo-title'
    title.tabIndex=-1
    const close=action('Закрыть',()=>d.close(),'cargo-close')
    close.prepend(element('kbd','I'))
    const status=element('div','','cargo-status')
    status.append(element('span','Трюм'),element('strong',used+' / '+capacity+' · Свободно '+(capacity-used)),
      element('span','Оценка на B2'),element('strong',total+' CR'))
    const bar=element('div','','cargo-bar')
    for(let i=0;i<capacity;i++)bar.append(element('i','',i<used?'filled':''))
    const head=element('small',spec.name+'   /   '+(c.docked?'B2 · Причал':'В полёте'))
    sheet.append(head,close,title,status,bar)
    const tabs=element('div','','cargo-tabs')
    for(const [key,label] of Object.entries(filters)){
      const b=action(label,()=>{this.filter=key;this.draw();d.querySelector('[aria-pressed=true]').focus()})
      b.setAttribute('aria-pressed',this.filter===key)
      tabs.append(b)
    }
    const sort=element('select')
    sort.setAttribute('aria-label','Порядок грузов')
    for(const [key,text] of Object.entries({price:'Цена ↓',volume:'Объём ↓',density:'CR за место ↓'}))sort.add(new Option(text,key))
    sort.value=this.sort
    sort.onchange=()=>{this.sort=sort.value;this.draw();d.querySelector('select').focus()}
    tabs.append(sort)
    const packages=(c.quests?.packages??[]).filter(o=>!o.stored)
    const rows=manifest({cargo:[...c.cargo,...packages]}).filter(r=>this.filter==='all'||type(r.item)===this.filter)
    rows.sort((a,b)=>rank[this.sort](b)-rank[this.sort](a))
    const layout=element('div','','cargo-layout')
    const list=element('div','','cargo-list')
    const card=this.card=element('div','','cargo-card')
    let restore
    for(const row of rows){
      const {key,item,quantity,volume,marked}=row
      const b=action('',()=>this.draw(key),'cargo-row')
      b.style.setProperty('--ore',tint(item))
      b.setAttribute('aria-pressed',key===selected)
      const label=element('span',cargoName(item)+(quantity>1?' ×'+quantity:''))
      const flags=[marked&&'✓ На продажу ×'+marked,item.pinned&&'Закреплено'].filter(Boolean)
      label.append(element('small',item.quest?'▣ Пломба · '+item.quest:flags.join(' · ')||filters[type(item)]))
      const price=element('span',item.quest?'—':rank.price(row)+' CR')
      price.append(element('small','Объём '+volume))
      b.append(preview(this.geometries[stackable(item)?item.kind:'container']),label,price)
      if(key===focus)restore=b
      list.append(b)
    }
    if(!rows.length){
      const hint=element('div','','cargo-empty')
      hint.append(element('h3',this.filter==='all'?'Трюм пуст':'Нет подходящего груза'),
        element('p',c.cargo.length?'Выберите другую категорию груза.':c.docked?
          'Вылетите со станции, чтобы собрать груз. В полёте удерживайте V рядом с находкой.':
          'Наведите прицел на находку в радиусе 280 м и удерживайте V до фиксации.'))
      list.append(hint)
    }
    const row=rows.find(r=>r.key===selected)
    if(row)this.details(row)
    else{
      card.append(element('small','Пункт приёма   /   B2'),element('h3','Атлас'),
        element('p',c.docked?'Выберите груз для разгрузки или продажи.':'Отметьте груз на продажу. Расчёт доступен после стыковки с «Атласом».'))
      if(c.quests?.reserved)card.append(element('p','Под пломбой · '+c.quests.reserved+' мест'))
    }
    layout.append(list,card)
    sheet.append(tabs,layout)
    sheet.classList.toggle('chosen',!!row)
    const marked=c.cargo.filter(i=>i.marked&&!locked(i)).map(i=>({id:i.id,quantity:i.marked}))
    const scrap=c.cargo.filter(i=>i.type==='scrap'&&!locked(i)&&!i.pinned).map(({id,quantity})=>({id,quantity}))
    const footer=element('div','','cargo-footer')
    footer.append(element('output',message||'Баланс · '+c.credits+' CR'))
    if(c.docked){
      const all=action('Весь утиль',()=>this.confirm(scrap,'sellCargo'))
      const sale=action('Продать выбранное',()=>this.confirm(marked,'sellCargo'))
      all.disabled=!scrap.length
      sale.disabled=!marked.length
      footer.append(all,sale)
    }
    sheet.append(footer)
    d.replaceChildren(sheet)
    if(this.open)(restore??(row?card.querySelector('button'):null)??title).focus()
  }
  details(row){
    const {card,game:g}=this,c=g.campaign
    const {item,quantity,key,available,marked}=row
    card.append(action('‹  К списку',()=>this.back()),element('h3',cargoName(item)))
    if(item.type==='trade'){
      const info=item.book?'Бронь '+item.book.port+' · '+item.book.total+' CR · '+Math.ceil(item.book.until-c.industry.time)+' с':
        item.sealed?'Пломба · выдать на '+item.sealed:'Управление в терминале станции'
      card.append(element('p',item.id+' · '+item.source+' · ×'+quantity),element('p',info),
        element('p','Занято мест · '+item.volume+' · Затраты '+item.cost+' CR'))
      return
    }
    if(item.quest){
      card.append(element('p',item.quest+' · '+QUEST_BY_ID[item.quest]?.name),element('p','Груз опечатан. Передача только по заданию.'))
      return
    }
    card.append(element('p',[...row.sources].join(' · ')+(stackable(item)?'':' / '+sockets(item))))
    if(item.kind==='log')for(const source of row.sources)card.append(action('Прочитать кассету · '+source,e=>{
      e.currentTarget.disabled=true
      const line=source==='P8'?'Эхо · Девятую кружку оставьте на подогреве. Они ещё в пути.':'Борт 719 · Подняли буксир. Лада, хлеб в камбузе, не забудь выключить печь.'
      const recordings=c.recordings??=[]
      if(!recordings.includes(line))recordings.push(line)
      card.append(element('p',line))
      this.changed()
    }))
    if(available<quantity)card.append(element('p','Доступно без пломбы · '+available))
    if(!available)return
    let amount=marked||1
    const controls=element('div','','cargo-quantity'),info=element('p'),n=element('output')
    const minus=action('−',()=>change(-1)),plus=action('+',()=>change(1))
    const change=step=>{
      amount=Math.min(available,Math.max(1,amount+step))
      minus.disabled=amount===1
      plus.disabled=amount===available
      n.textContent=amount+' / '+available
      info.textContent='Объём '+unitSize(item)*amount+'  ·  '+value(item,amount)+' CR'
    }
    change(0)
    controls.append(minus,n,plus,action('Все',()=>change(available)))
    if(available>1)card.append(controls)
    card.append(info)
    const lots=()=>selectLots(c,key,amount)
    card.append(action(marked?'Снять отметку':'Отметить на продажу',()=>{
      markLots(c,key,marked?0:amount)
      this.changed()
      this.draw(null,key,marked?'Отметка снята':'На продажу · '+amount+' шт.')
    }))
    if(item.type==='scrap')card.append(action(item.pinned?'Открепить':'Закрепить от общей продажи',()=>{
      const pin=!item.pinned
      for(const other of c.cargo)if(other.kind===item.kind)other.pinned=pin
      this.changed()
      this.draw(key)
    }))
    if(c.docked){
      card.append(action('Разгрузить',()=>this.confirm(lots(),'transfer')),
        action('Продать из трюма',()=>this.confirm(lots(),'sellCargo'),'wide'))
    }else{
      card.append(element('small','Для продажи пристыкуйтесь к Атласу'),
        action('Сбросить',()=>this.confirm(lots(),'jettison'),'discard'))
    }
  }
  confirm(lots,operation){
    const {dialog:d,game:g}=this,c=g.campaign
    const sheet=element('article','','cargo-offer')
    const drop=operation==='jettison',sell=operation==='sellCargo'
    const receipt=c.receipt.id+1,transfer=c.transfer?.id??0
    const op=sell?offerCargo(c,lots):{action:operation,selections:lots}
    this.confirming=true
    const title=element('h2',sell?'Продажа':drop?'Сброс груза':'Разгрузка')
    title.id='cargo-title'
    sheet.append(element('small',drop?'Открытый космос':'Атлас   /   B2   /   № '+receipt),title)
    let volume=0,sum=0,n=0
    for(const lot of lots){
      const item=c.cargo.find(r=>r.id===lot.id)
      const line=value(item,lot.quantity)
      sheet.append(element('p',cargoName(item)+' ×'+lot.quantity+(sell?' · '+line+' CR':'')))
      volume+=unitSize(item)*lot.quantity
      sum+=line
      n+=lot.quantity
    }
    sheet.append(element('p','Освобождаемый объём · '+volume+' ед.'+(sell?' · +'+sum+' CR':'')))
    if(sell)sheet.append(element('h3',c.credits+' → '+(c.credits+sum)+' CR'))
    if(drop)sheet.append(element('p','Подобрать груз обратно можно лучом V в течение 10 минут.'))
    const accept=action(sell?'Подтвердить продажу':drop?'Оставить в космосе':'На склад',()=>{
      if(!this.confirming||!accept.isConnected)return
      if(this.current?.()===false)return this.draw(null,null,'Профиль изменён в другом окне. Откройте свежую запись.')
      const ok=drop?g.mining.jettison(this.selected,n,transfer):transact(c,op,receipt)
      if(ok)this.changed(operation)
      this.draw(null,null,!ok?'Проверьте груз и повторите выбор':sell?'Квитанция № '+receipt+' · +'+sum+' CR · Баланс '+c.credits+' CR':drop?'Груз сброшен':'Груз на складе')
    },'wide')
    const cancel=action('Отмена',()=>this.back(),'cargo-cancel')
    sheet.append(accept,cancel)
    d.replaceChildren(sheet)
    cancel.focus()
  }
}
