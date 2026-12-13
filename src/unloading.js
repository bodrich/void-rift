import {shipSpec} from './fleet.js'
import {stackable,cargoUsed,manifest} from './cargo.js'
import {warehouse,resale,offerCargo} from './inventory.js'
import {escapeText,money,roman} from './shop.js'

function listing(rows,hold){
  return rows.map(({item,quantity,sources},i)=>{
    if(item.type==='trade')return '<p>'+escapeText(item.name)+' × '+quantity+' · Терминал</p>'
    const ore=stackable(item)
    const sub=ore?'× '+quantity+' · '+money(item.price)+' / ед.':
      'Mk '+roman[item.mk]+' · '+item.sockets.length+' гн. · '+escapeText(item.id)
    const text='<span>'+escapeText(item.name)+'<small>'+sub+'</small></span>'
    if(!hold&&!ore)return '<button data-stock="'+i+'">'+text+'<b>Карточка ↗</b></button>'
    const key=hold?'cargo':'minerals'
    return '<label title="'+escapeText([...sources].join(' · '))+'">'+
      '<input type="checkbox" data-row="'+i+'" data-list="'+key+'">'+text+
      (ore?'<input type="number" min="1" max="'+quantity+'" value="'+quantity+'" aria-label="Количество · '+item.name+'">':'')+
      '<b>'+money(ore?item.price*quantity:resale(item))+'</b></label>'
  }).join('')||'<p>Здесь пока пусто</p>'
}

export class Unloading {
  constructor(root,campaign){
    this.root=root
    this.c=campaign
    this.render()
    root.oninput=event=>{
      const label=event.target.closest('label')
      if(!label)return
      const box=label.querySelector('[data-row]')
      if(event.target.type==='number')box.checked=true
      const {item}=this.rows[box.dataset.list][box.dataset.row]
      if(stackable(item))label.querySelector('b').textContent=money(item.price*Number(label.querySelector('input[type=number]').value))
      this.update()
    }
  }
  render(){
    const c=this.c
    this.rows={
      cargo:manifest(c),
      minerals:manifest({cargo:[...c.minerals,...warehouse(c)]})
    }
    this.root.innerHTML='<header><h3>Разгрузка</h3><output>'+money(c.credits)+'</output>'+
      '<button data-back>Назад</button></header>'+
      '<section><h3>Трюм <span>'+cargoUsed(c)+' / '+shipSpec(c).capacity+'</span></h3><div>'+listing(this.rows.cargo,true)+'</div></section>'+
      '<section><h3>Склад B2 <span>'+this.rows.minerals.length+'</span></h3><div>'+listing(this.rows.minerals,false)+'</div></section>'+
      '<footer><button data-op="transfer">Перенести выбранное</button>'+
      '<button data-op="unloadAll" '+(c.cargo.length?'':'disabled')+'>Разгрузить всё</button>'+
      '<button class="wide" data-op="sellOre"></button></footer>'
    this.update()
  }
  update(){
    let value=0,valid=true,cargo=false
    for(const box of this.root.querySelectorAll('[data-row]:checked')){
      const {item}=this.rows[box.dataset.list][box.dataset.row]
      if(box.dataset.list==='cargo')cargo=true
      if(!stackable(item)){value+=resale(item);continue}
      const input=box.parentNode.querySelector('input[type=number]')
      if(!input.checkValidity()||!input.value)valid=false
      value+=item.price*Number(input.value)
    }
    this.root.querySelector('[data-op=transfer]').disabled=!valid||!cargo
    const sell=this.root.querySelector('[data-op=sellOre]')
    sell.disabled=!valid||!value
    sell.textContent='Продать выбранное · '+money(value)
  }
  operation(action){
    const selections=[]
    if(action==='unloadAll'){
      for(const item of this.c.cargo)if(item.type!=='trade')selections.push({id:item.id,quantity:item.quantity??1})
      return {action:'transfer',selections}
    }
    for(const box of this.root.querySelectorAll('[data-row]:checked')){
      const list=box.dataset.list
      if(action==='transfer'&&list!=='cargo')continue
      const {item}=this.rows[list][box.dataset.row]
      if(!stackable(item)){selections.push({id:item.id,quantity:1});continue}
      let remaining=Number(box.parentNode.querySelector('input[type=number]').value)
      for(const stack of this.c[list]){
        if(stack.type!==item.type||stack.kind!==item.kind)continue
        const quantity=Math.min(remaining,stack.quantity)
        selections.push({id:stack.id,quantity})
        remaining-=quantity
        if(!remaining)break
      }
    }
    return action==='sellOre'?offerCargo(this.c,selections):{action,selections}
  }
}
