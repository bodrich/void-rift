import {shipSpec} from './fleet.js'
import {stackable,cargoUsed,locked,manifest,selectLots} from './cargo.js'
import {warehouse,resale,offerCargo,cargoIssue} from './inventory.js'
import {escapeText,money,roman} from './shop.js'
import {element,cargoOffer,settleCargo} from './cargo-offer.js'
import {at} from './trade.js'

function listing(rows,hold){
  return rows.map(({item,quantity,available,sources},i)=>{
    const name=escapeText(item.name)
    if(item.type==='trade')return '<p>'+name+' × '+quantity+' · Терминал · Затраты '+money(item.cost)+'</p>'
    const ore=stackable(item)
    const sub=ore?'× '+quantity+' · доступно '+available+' · '+money(item.price)+' / ед.':
      'Mk '+roman[item.mk]+' · '+item.sockets.length+' гн. · '+escapeText(item.id)
    const text='<span>'+name+'<small>'+sub+'</small></span>'
    if(!hold&&!ore)return '<button data-stock="'+i+'">'+text+'<b>Карточка ↗</b></button>'
    if(!available)return '<p>'+text+' · Защищено</p>'
    const key=hold?'cargo':'minerals'
    return '<label title="'+escapeText([...sources].join(' · '))+'">'+
      '<input type="checkbox" data-row="'+i+'" data-list="'+key+'">'+text+
      (ore?'<input type="number" min="1" max="'+available+'" value="'+available+'" aria-label="Количество · '+name+'">':'')+
      '<b>'+money(ore?item.price*available:resale(item))+'</b></label>'
  }).join('')||'<p>Здесь пока пусто</p>'
}

export class Unloading {
  constructor(root,campaign,hooks){
    this.root=root
    this.c=campaign
    this.hooks=hooks
    this.render()
    root.oninput=event=>{
      const label=event.target.closest('label')
      if(!label)return
      const box=label.querySelector('[data-row]')
      if(event.target.type==='number')box.checked=true
      this.update()
    }
  }
  render(message=''){
    const c=this.c
    this.pending=null
    this.root.classList.remove('confirming')
    this.rows={
      cargo:manifest(c),
      minerals:manifest({cargo:[...c.minerals,...warehouse(c)]})
    }
    this.root.innerHTML='<header><h3>Разгрузка</h3><output>'+money(c.credits)+'</output>'+
      '<button data-back>Назад</button></header>'+
      '<section><h3>Трюм <span>'+cargoUsed(c)+' / '+shipSpec(c).capacity+'</span></h3><div>'+listing(this.rows.cargo,true)+'</div></section>'+
      '<section><h3>Склад B2 <span>'+this.rows.minerals.length+'</span></h3><div>'+listing(this.rows.minerals,false)+'</div></section>'+
      '<footer><output></output><button data-op="transfer">Перенести выбранное</button>'+
      '<button data-op="unloadAll" '+(at(c,'B2')&&c.cargo.some(x=>!locked(x))?'':'disabled')+'>Разгрузить всё</button>'+
      '<button class="wide" data-op="sellOre"></button></footer>'
    this.note=this.root.querySelector('footer output')
    if(message)this.note.append(message)
    this.update()
  }
  update(){
    let value=0,valid=at(this.c,'B2'),cargo=false
    for(const box of this.root.querySelectorAll('[data-row]')){
      const {item,available}=this.rows[box.dataset.list][box.dataset.row]
      const input=box.parentNode.querySelector('input[type=number]')
      const n=input?input.valueAsNumber:1
      const ok=Number.isSafeInteger(n)&&n>=1&&n<=available
      const amount=stackable(item)?item.price*n:resale(item)
      if(input){
        input.setAttribute('aria-invalid',!ok)
        box.parentNode.querySelector('b').textContent=ok?money(amount):'От 1 до '+available
      }
      if(!box.checked)continue
      if(box.dataset.list==='cargo')cargo=true
      if(!ok)valid=false
      else value+=amount
    }
    this.root.querySelector('[data-op=transfer]').disabled=!valid||!cargo
    const sell=this.root.querySelector('[data-op=sellOre]')
    sell.disabled=!valid||!value
    sell.textContent=valid?'Продать выбранное · '+money(value):'Проверьте количество и причал'
  }
  operation(action){
    const selections=[]
    if(action==='unloadAll'){
      for(const item of this.c.cargo)if(!locked(item))selections.push({list:'cargo',id:item.id,quantity:item.quantity??1})
    }else for(const box of this.root.querySelectorAll('[data-row]:checked')){
      const list=box.dataset.list
      if(action==='transfer'&&list!=='cargo')continue
      const {item,key,available}=this.rows[list][box.dataset.row]
      const n=stackable(item)?Number(box.parentNode.querySelector('input[type=number]').value):1
      const lots=selectLots(this.c,key,n,false,list)
      if(n>available||!lots.length)return null
      selections.push(...lots)
    }
    return offerCargo(this.c,selections,action==='sellOre'?'sellCargo':'transfer')
  }
  cancel(){
    if(!this.pending)return false
    this.pending=null
    this.root.querySelector('.cargo-offer').remove()
    this.root.classList.remove('confirming')
    this.previous?.focus()
    return true
  }
  act(action){
    if(action==='approveCargo'){
      if(!this.pending)return
      const op=this.pending
      this.pending=null
      this.render(settleCargo(this.c,op,this.hooks))
      this.root.querySelector('[data-back]').focus()
      return
    }
    if(this.pending)return
    const op=this.operation(action)
    if(!op){this.note.textContent='Уточните количество доступного груза.';return}
    const issue=cargoIssue(this.c,op)
    if(issue)return this.render(issue)
    this.pending=op
    this.previous=document.activeElement
    const sheet=cargoOffer(this.c,op,action==='unloadAll')
    const accept=element('button',op.action==='sellCargo'?'Подтвердить продажу':'На склад','wide')
    accept.dataset.op='approveCargo'
    const back=element('button','Отмена','cargo-cancel')
    back.dataset.back=''
    sheet.append(accept,back)
    this.root.classList.add('confirming')
    this.root.append(sheet)
    back.focus()
  }
}
