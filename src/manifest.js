import {CARGO_CAPACITY,MINERALS,cargoUsed,manifest} from './cargo.js'
import {resale} from './inventory.js'
import './mining.css'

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
  if(item.type==='mineral')return item.name
  const prefix={shield:'Щит',engine:'Двигатель',repair:'Авторемонт'}[item.type]
  return (prefix?prefix+' «'+item.name+'»':item.name)+' · Mk '+['','I','II','III'][item.mk]
}

export function sockets(item){
  const n=item.sockets.length
  return n+(n===1?' гнездо':' гнезда')
}

export class Manifest {
  dialog=element('dialog','','cargo-manifest')
  get open(){return this.dialog.open}
  constructor(){
    const d=this.dialog
    d.setAttribute('aria-labelledby','cargo-title')
    d.oncancel=e=>{e.preventDefault();this.back()}
    d.onkeydown=e=>{
      if(e.code==='Escape'||e.code==='KeyI'){
        e.preventDefault()
        e.stopPropagation()
        if(e.repeat)return
        if(e.code==='KeyI')d.close()
        else this.back()
      }
    }
    d.oncontextmenu=e=>{e.preventDefault();this.back()}
    d.onclick=e=>{if(e.target===d)this.back()}
    document.body.append(d)
  }
  back(){
    if(this.row)this.draw()
    else this.dialog.close()
  }
  toggle(game){
    if(this.open){this.dialog.close();return}
    this.game=game
    this.draw()
    this.dialog.showModal()
  }
  draw(){
    const {dialog:d,game:g}=this
    const c=g.campaign,used=cargoUsed(c)
    const value=c.cargo.reduce((sum,item)=>sum+resale(item),0)
    const sheet=element('article')
    const title=element('h2','Трюм')
    title.id='cargo-title'
    const close=action('Закрыть',()=>d.close(),'cargo-close')
    close.prepend(element('kbd','I'))
    const status=element('div','','cargo-status')
    status.append(element('span','Заполнение'),element('strong',used+' / '+CARGO_CAPACITY),
      element('span','Оценка на B2'),element('strong',value+' CR'))
    const bar=element('div','','cargo-bar')
    for(let i=0;i<CARGO_CAPACITY;i++)bar.append(element('i','',i<used?'filled':''))
    sheet.append(element('small','VX-07   /   Грузовая ведомость'),close,title,status,bar)
    const rows=manifest(c)
    if(rows.length){
      const list=element('div','','cargo-list')
      for(const row of rows){
        const {key,item,quantity,volume,sources}=row
        const ore=item.type==='mineral'
        const b=action('',()=>this.select(row),'cargo-row')
        b.style.setProperty('--ore',ore?MINERALS[key].color:'#6af0ff')
        const label=element('span',cargoName(item)+(ore?' ×'+quantity:''))
        label.append(element('small',(ore?'Поле ':'Трофей · ')+[...sources].join(', ')+
          (ore?' · '+item.price+' CR за ед.':' · '+sockets(item))))
        const price=element('span',(ore?item.price*quantity:resale(item))+' CR')
        price.append(element('small','Объём '+volume))
        b.append(label,price)
        if(this.row?.key===key)this.restoreFocus=b
        list.append(b)
      }
      sheet.append(list)
    }else{
      const hint=element('div','','cargo-empty')
      hint.append(element('h3','Грузов на борту нет'),element('p','Наведите прицел на свободный минерал или трофей в радиусе 280 м. Удерживайте V до фиксации груза.'))
      sheet.append(hint)
    }
    sheet.append(element('p',rows.length?'Выберите груз, чтобы оставить его в космосе. Для продажи пристыкуйтесь к B2.':'За буровой установкой отправляйтесь на станцию B2.','cargo-help'))
    d.replaceChildren(sheet)
    this.row=null
    if(this.restoreFocus?.isConnected)this.restoreFocus.focus()
  }
  select(row){
    const {game:g,dialog:d}=this
    this.row=row
    const {item,key,quantity}=row
    const receipt=g.campaign.transfer?.id??0
    const sheet=element('article')
    const title=element('h2','Сброс груза')
    title.id='cargo-title'
    const info=element('p')
    const n=element('output')
    n.setAttribute('aria-live','polite')
    const controls=element('div','','cargo-quantity')
    const minus=action('−',()=>change(-1)),plus=action('+',()=>change(1))
    minus.setAttribute('aria-label','Уменьшить количество')
    plus.setAttribute('aria-label','Увеличить количество')
    controls.append(minus,n,plus)
    let amount=1
    const change=step=>{
      amount=Math.min(quantity,Math.max(1,amount+step))
      minus.disabled=amount===1
      plus.disabled=amount===quantity
      n.textContent=amount+' / '+quantity
      const ore=item.type==='mineral'
      info.textContent='Освободится '+(ore?amount:item.volume)+' ед. объёма · Стоимость '+
        (ore?item.price*amount:resale(item))+' CR'
    }
    change(0)
    const confirm=action('Оставить в космосе',()=>{
      if(g.mining.jettison(key,amount,receipt))this.draw()
      else info.textContent='Нет места для сброса. Отойдите от препятствий.'
    },'wide')
    const cancel=action('Отмена',()=>this.draw(),'cargo-cancel')
    sheet.append(element('small','VX-07   /   Подтверждение'),title,element('h3',cargoName(item)))
    if(quantity>1)sheet.append(controls)
    sheet.append(info,element('p','Вернуть груз можно только удержанием V. Через 10 минут полёта он исчезнет.','cargo-help'),confirm,cancel)
    d.replaceChildren(sheet)
    cancel.focus()
  }
}
