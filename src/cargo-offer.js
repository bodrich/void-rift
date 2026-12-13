import {cargoUsed,unitSize} from './cargo.js'
import {transact,cargoIssue} from './inventory.js'

export const element=(tag,text='',className='')=>{
  const el=document.createElement(tag)
  el.className=className
  el.textContent=text
  return el
}
export const action=(name,fn,className='')=>{
  const b=element('button',name,className)
  b.onclick=fn
  return b
}

// Both windows display the same quote, including IDs hidden by grouping.
export function cargoOffer(c,op,all=false){
  const sale=op.action==='sellCargo',drop=op.action==='jettison'
  const sheet=element('article','','cargo-offer')
  const title=element('h2',sale?'Продажа':drop?'Сброс груза':'Разгрузка')
  title.id='cargo-title'
  sheet.append(element('small',drop?'Открытый космос':'Атлас   /   B2   /   № '+op.receipt),title)
  let volume=0,sum=0
  for(const lot of op.selections){
    const item=c[lot.list].find(x=>x.id===lot.id),hold=lot.list==='cargo'
    const p=element('p',item.name+' ×'+lot.quantity,'cargo-line')
    if(sale)p.append(element('b',lot.value+' CR'))
    p.append(element('small',(hold?'Трюм':'Склад B2')+' · '+lot.id))
    sheet.append(p)
    if(hold)volume+=unitSize(item)*lot.quantity
    if(sale)sum+=lot.value
  }
  sheet.append(element('p','Освобождается в трюме · '+volume+' ед.'+(sale?' · +'+sum+' CR':'')))
  if(all){
    const ids=new Set(op.selections.map(x=>x.id))
    const retained=c.cargo.filter(x=>!ids.has(x.id)).map(x=>x.name+' ×'+(x.quantity??1))
    const reserved=cargoUsed(c)-c.cargo.reduce((n,x)=>n+x.volume,0)
    if(reserved)retained.push('по поручениям · '+reserved+' мест')
    sheet.append(element('p',retained.length?'Останется на борту · '+retained.join(', '):'Трюм будет свободен'))
  }
  if(sale)sheet.append(element('h3',op.balance+' → '+(op.balance+sum)+' CR'))
  if(drop)sheet.append(element('p','Подобрать груз обратно можно лучом V в течение 10 минут.'))
  return sheet
}

export const conflict='Профиль изменён в другом окне. Откройте свежую запись.'

// A retry must never issue another order. The file export is only available
// for a validated pending snapshot that actually contains this receipt.
export function settleCargo(c,op,{current,changed,storage}){
  if(current?.()===false)return conflict
  if(!transact(c,op,op.receipt))return cargoIssue(c,op)??'Проверьте баланс и повторите расчёт.'
  const sale=op.action==='sellCargo',{id,amount}=c.receipt
  const receipt='Квитанция № '+id+(sale?' · +'+amount+' CR · Баланс '+c.credits+' CR':' · Груз на складе')
  if(changed(op.action)!==false)return receipt+' · Сохранено'
  const result=element('span','','cargo-warning')
  function show(){
    result.replaceChildren(element('strong',receipt),element('span',(sale?'Продажа учтена':'Разгрузка учтена')+
      ' в этом окне. Сохранение не подтверждено. '+(storage?.message??'')))
    if(!storage)return
    if(!storage.conflict)result.append(action('Повторить сохранение',()=>{
      if(storage.retry())result.replaceChildren(receipt+' · Сохранено')
      else show()
    }))
    if(storage.pending?.data.receipt.id===id)result.append(action('Выгрузить копию',storage.export))
  }
  show()
  return result
}
