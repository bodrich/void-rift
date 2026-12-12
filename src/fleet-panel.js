import './fleet.css'
import {FLEET,HULLS,VARIANTS,moduleNames,ownShip,shipSpec} from './fleet.js'
import {defaultLoadout} from './equipment.js'
import {planDeck} from './clearance.js'
import {HULL_RARITIES} from './hull-catalog.js'
import {cargoUsed,unitSize,locked} from './cargo.js'
import {findItem} from './inventory.js'
import {money,num,matches,escapeText} from './shop.js'

// Derive orthographic plans from the actual deck mesh. Baking once per
// design keeps the same reference engine and empty mounts on every drawing.
const plans=new Map()
function blueprint(spec){
  if(plans.has(spec.key))return plans.get(spec.key)
  const fit={...defaultLoadout(),ship:spec.key,gun:{empty:true},gun2:{empty:true},
    repair:{empty:true},shield:{empty:true}}
  const deck=planDeck(fit)
  const canvas=document.createElement('canvas')
  canvas.width=402;canvas.height=224
  const ctx=canvas.getContext('2d')
  const image=ctx.createImageData(canvas.width,canvas.height)
  for(let x=0;x<402;x++)for(let y=0;y<224;y++){
    const sx=(y-112)/32,sz=5.63-x/32,h=deck.height(sx,sz)
    if(h<=0)continue
    const a=deck.height(sx-.032,sz),b=deck.height(sx,sz+.032)
    const v=Math.min(1,.17+h*.29+Math.min(.52,Math.abs(h-a)+Math.abs(h-b))+.05*(y%3===0))
    image.data.set([v*133,v*241,64+v*191,255],(y*402+x)*4)
  }
  ctx.putImageData(image,0,0)
  for(const [x,,z] of spec.mounts){
    ctx.beginPath()
    ctx.arc((5.63-z)*32,112+x*32,15,0,Math.PI*2)
    ctx.strokeStyle='#ff86be';ctx.lineWidth=2
    ctx.stroke()
  }
  const url=canvas.toDataURL()
  plans.set(spec.key,url)
  return url
}

function transferable(c,target){
  const next=c.parked[target.key]
  if(!next)return []
  const donors={[shipSpec(c).key]:c,...c.parked}
  const options=[],used=new Set()
  for(const slot of target.slots){
    if(next.installed[slot.key])continue
    for(const [key,hull] of Object.entries(donors)){
      if(key===target.key)continue
      const entries=Object.entries(hull.installed)
      const items=entries.sort(([a],[b])=>Number(b===slot.key)-Number(a===slot.key))
      const item=items.map(([,id])=>findItem(c,id)).find(item=>item&&!used.has(item.id)&&matches(slot,item))
      if(!item)continue
      if(item.type==='drill'&&(!target.drill||['port','starboard','aft'].some(k=>next.installed[k])))continue
      if(slot.type==='turret'&&options.some(o=>o.item.type==='drill'))continue
      if(item.type==='drill'&&options.some(o=>o.item.type==='turret'))continue
      used.add(item.id)
      options.push({slot:slot.key,item,key})
      break
    }
  }
  return options
}

const filters={
  rarity:['Редкость',['Редкость',...HULL_RARITIES.map(r=>r.name)]],
  stock:['Наличие',['Все корпуса','По средствам','Мои корабли']],
  role:['Назначение',['Все роли',...new Set(VARIANTS.frigate.map(s=>s.role))]],
  order:['Сортировка',['По цене ↑','По трюму ↓','По прочности ↓','По гнёздам ↓','По развороту ↑']]
}
const orderBy=[s=>s.price,s=>-s.capacity,s=>-s.hp,s=>-s.modules.length,s=>s.turn]
const label=s=>s.model??'Базовый'
const tint=s=>HULL_RARITIES[s.rarity]?.color??'#d7ebff'
const status=(c,s)=>s===shipSpec(c)?'Выбран':ownShip(c,s.key)?'В ангаре':money(s.price)
function details(spec,active){
  const row=(title,property,unit='',lower=false)=>{
    const value=spec[property],delta=value-active[property]
    const diff=Math.round(delta*100)?'<em class="'+((delta>0)!==lower?'gain':'loss')+'">'+
      (delta>0?'+':'')+num(delta)+'</em>':''
    return [title,diff+num(value)+unit]
  }
  const modules=Object.entries(moduleNames).flatMap(([group,name])=>{
    const n=spec.modules.filter(g=>g===group).length
    return n?[name+(n>1?' ×'+n:'')]:[]
  })
  const rarity=HULL_RARITIES[spec.rarity]
  const origin=rarity?rarity.name+' · '+spec.yard.name+' / '+spec.yard.prow:'Базовый корпус'
  const rows=[
    row('Прочность','hp'),row('Трюм','capacity',' ед.'),row('Разворот 180°','turn',' с',true),
    row('Тяга','thrust','×'),row('Боковая тяга','lateral','×'),
    ['Курсовые',spec.guns.length+' × '+spec.size],
    ['Турели',spec.mounts.length||'Нет'],['Бур',spec.drill?'Вместо трёх турелей':'Нет'],
    ['Гнёзда корпуса · '+spec.modules.length,modules.join(' · ')||'Нет']
  ]
  return '<small style="color:'+tint(spec)+'">'+origin+'</small><h4>'+(spec.model??spec.name)+'</h4>'+
    '<div class="hull-role">'+spec.role+' · '+Math.round(spec.length)+' м</div>'+
    (spec===active?'':'<small>Сравнение · '+active.name+'</small>')+
    '<dl>'+rows.map(([key,value])=>'<div><dt>'+key+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>'
}

export class FleetPanel{
  rarity=0
  stock=0
  role=0
  order=0
  constructor(box,c,shop=false){
    this.box=box
    this.c=c
    this.classId=shipSpec(c).classId
    this.key=shop?this.list()[0].key:shipSpec(c).key
    this.solo=!!HULLS[this.key].project
    box.oninput=event=>{if(event.target.tagName==='INPUT')this.update()}
    box.onchange=event=>{
      const {select}=event.target.dataset
      if(!select)return
      if(select==='model')this.choose(event.target.value)
      else{
        this[select]=Number(event.target.value)
        const rows=this.list()
        this.key=rows.find(s=>s.key===this.key)?.key??rows[0]?.key??this.base()?.key
        this.lineup=false
        this.solo=true
        this.render()
      }
      box.querySelector('[data-select="'+select+'"]').focus()
    }
    this.render()
  }
  available(s){
    if(this.stock===1)return !ownShip(this.c,s.key)&&s.price<=this.c.credits
    return this.stock!==2||ownShip(this.c,s.key)
  }
  base(){
    const base=FLEET[this.classId]
    return !this.rarity&&!this.role&&this.available(base)?base:null
  }
  list(){
    const rank=orderBy[this.order]
    return VARIANTS[this.classId].filter(s=>
      (!this.rarity||s.rarity===this.rarity-1)&&(!this.role||s.role===filters.role[1][this.role])&&this.available(s))
      .sort((a,b)=>rank(a)-rank(b)||a.price-b.price)
  }
  choose(key){
    this.classId=HULLS[key].classId
    this.key=key
    this.lineup=false
    this.solo=!!HULLS[key].project
    this.render()
  }
  catalog(rows){
    const base=this.base(),c=this.c
    const controls=Object.entries(filters).map(([key,[name,options]])=>
      '<select autocomplete="off" data-select="'+key+'" aria-label="'+name+'">'+options.map((text,i)=>
        '<option value="'+i+'" '+(i===this[key]?'selected':'')+'>'+text+'</option>').join('')+'</select>').join('')
    const button=s=>'<button data-design="'+s.key+'" aria-pressed="'+(this.key===s.key)+'" style="--grade:'+tint(s)+'">'+
      '<span>'+label(s)+'</span><strong>'+status(c,s)+'</strong><small>'+s.role+
      (s.project?' · '+HULL_RARITIES[s.rarity].name+' · '+s.modules.length+' гн.':'')+'</small></button>'
    const models=base?[base,...rows]:rows
    const options=models.map(s=>'<option value="'+s.key+'" '+(s.key===this.key?'selected':'')+'>'+
      label(s)+' · '+s.role+' · '+status(c,s)+'</option>').join('')
    return '<section class="fleet-catalog"><div class="catalog-tools">'+controls+'</div>'+
      '<select autocomplete="off" data-select="model" aria-label="Модель корпуса">'+(!this.key?'<option selected disabled>Нет подходящих моделей</option>':'')+options+'</select>'+
      '<div class="catalog-list">'+models.map(button).join('')+'</div></section>'
  }
  operation(){
    const moves=[],selections=[]
    for(const el of this.box.querySelectorAll('[data-move]:checked')){
      const {item,slot}=this.options[el.dataset.move]
      moves.push({id:item.id,slot})
    }
    for(const el of this.box.querySelectorAll('[data-stack]')){
      const quantity=el.valueAsNumber
      if(quantity)selections.push({id:this.c.cargo[el.dataset.stack].id,quantity})
    }
    return {action:'board',kind:this.key,moves,selections}
  }
  update(){
    const confirm=this.box.querySelector('[data-board]')
    if(!confirm)return
    const {c}=this,capacity=HULLS[this.key].capacity
    const {selections,moves}=this.operation()
    let used=cargoUsed(c)
    for(const row of selections)used-=unitSize(c.cargo.find(i=>i.id===row.id))*row.quantity
    const overflow=used>capacity
    const missing=!c.parked[this.key].installed.engine&&!moves.some(m=>m.slot==='engine')
    const info=this.box.querySelector('output')
    info.textContent='На борту '+used+' / '+capacity+(overflow?' · Выгрузите ещё '+(used-capacity)+' ед.':
      missing?' · Для вылета нужен двигатель':' · Груз помещается')
    const list=this.box.querySelector('.move-summary')
    if(list)list.textContent=moves.length?'Перенос · '+moves.map(({id})=>findItem(c,id).name).join(', '):'Без переноса оборудования'
    info.classList.toggle('warn',overflow||missing)
    confirm.disabled=overflow||[...this.box.querySelectorAll('[data-stack]')].some(el=>!el.validity.valid)
  }
  diagram(){
    const spec=HULLS[this.key],current=shipSpec(this.c)
    const refs=this.lineup?Object.values(FLEET).map(s=>s.key===spec.classId?spec:s):
      this.solo?[spec]:[...new Set([spec,current,FLEET.frigate])]
    const longest=Math.max(...refs.map(s=>s.scale))
    const sheet=this.box.querySelector('.blueprint')
    sheet.classList.toggle('fleet-lineup',!!this.lineup)
    sheet.innerHTML=refs.map(s=>'<figure class="'+(s===spec?'selected':'')+'"><img alt="" src="'+blueprint(s)+'" style="--ratio:'+s.scale/longest+'">'+
      '<figcaption>'+(s.model??s.name)+' · '+Math.round(s.length)+'&nbsp;м</figcaption></figure>').join('')
    this.box.querySelector('[data-lineup]').setAttribute('aria-pressed',!!this.lineup)
    this.box.querySelector('[data-whole]').textContent=this.solo?'Сравнить длину':'Показать целиком'
  }
  render(){
    const {c,box,key}=this,spec=HULLS[key]
    this.expected=c.receipt.id+1
    const buttons=Object.values(FLEET).map(s=>{
      const count=VARIANTS[s.key].filter(v=>ownShip(c,v.key)).length+Number(ownShip(c,s.key))
      const state=shipSpec(c).classId===s.key?'Выбран · '+label(shipSpec(c)):
        count?'В ангаре · '+count:'От '+money(s.price)
      return '<button data-hull="'+s.key+'" aria-pressed="'+(this.classId===s.key)+'">'+s.name+
        '<small>'+state+'</small></button>'
    }).join('')
    const rows=this.list()
    const header='<header><h3>Верфь · B2</h3><small class="model-count">Модели · '+rows.length+' / '+
      VARIANTS[this.classId].length+'</small><strong>'+money(c.credits)+'</strong><button data-back>Закрыть · Esc</button></header>'+
      '<nav aria-label="Классы кораблей">'+buttons+'</nav>'+this.catalog(rows)
    if(!spec){
      box.innerHTML=header+'<section class="no-hulls">Нет моделей с такими условиями.<button data-hull="'+this.classId+'">Сбросить фильтры</button></section>'
      return
    }
    const active=shipSpec(c).key===key,owns=ownShip(c,key)
    this.options=transferable(c,spec)
    const moves=this.options.map(({item,key,slot},i)=>
      '<label><input type="checkbox" data-move="'+i+'" '+(['engine','gun'].includes(slot)?'checked':'')+'>'+
      '<span>'+item.name+'<small>'+HULLS[key].name+' · '+escapeText(item.id)+'</small></span></label>').join('')
    const lots=c.cargo.map((item,i)=>locked(item)?'':'<label><span>'+item.name+' × '+(item.quantity??1)+
      '<small>'+escapeText(item.source)+' · '+item.volume+' ед.</small></span><input type="number" min="0" step="1" max="'+
      (item.quantity??1)+'" value="0" data-stack="'+i+'"></label>').join('')
    const transfer=(!active&&owns)?
      (moves?'<h4 class="fleet-transfer">Перенести с других кораблей</h4>'+moves:'<p>Сборка останется на корабле.</p>')+
      (lots?'<h4>Выгрузить на B2</h4><p>Остальной груз перейдёт на выбранный корабль.</p>'+lots:''):''
    const commit=active?'<button data-refit class="wide">К оснащению</button>':
      owns?'<div><output></output><small class="move-summary"></small></div>'+
      (moves||lots?'<button data-transfer>Груз и оснащение ↓</button>':'')+
      '<button data-board class="wide">Подтвердить пересадку</button>':
      '<span>'+(c.credits<spec.price?'Не хватает '+money(spec.price-c.credits):'Останется '+money(c.credits-spec.price))+'</span>'+
      '<button data-buy-hull class="wide" '+(c.credits<spec.price?'disabled':'')+'>Купить корпус · '+money(spec.price)+'</button>'
    const scroll=box.querySelector('.catalog-list')?.scrollTop??0
    box.innerHTML=header+
      '<section class="fleet-plan"><div class="blueprint"></div><div class="plan-controls"><button data-whole></button><button data-lineup>Весь флот</button></div></section>'+
      '<section class="fleet-options">'+details(spec,shipSpec(c))+
      (!owns?'<p>Без оборудования. Пересадка после покупки.</p>':'')+
      transfer+'</section><footer>'+commit+'</footer>'
    this.diagram()
    this.update()
    const list=box.querySelector('.catalog-list')
    list.scrollTop=scroll
    const selected=list.offsetWidth?list.querySelector('[aria-pressed=true]'):box.querySelector('[data-select=model]')
    selected?.focus({preventScroll:true})
    selected?.scrollIntoView({block:'nearest',inline:'nearest'})
  }
}
