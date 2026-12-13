import {conditions,searchHulls,comparison,volumeFor} from './fleet-search.js'
import {busy,remaining} from './fleet-career.js'
import {trait} from './fleet-effects.js'
import {normalizeYard} from './fleet-paint.js'
import {Workshop} from './fleet-workshop.js'
import './fleet.css'
import {FLEET,HULLS,VARIANTS,moduleNames,forSale,ownShip,shipSpec} from './fleet.js'
import {defaultLoadout} from './equipment.js'
import {planDeck} from './clearance.js'
import {HULL_RARITIES} from './hull-catalog.js'
import {cargoUsed,unitSize,locked} from './cargo.js'
import {findItem} from './inventory.js'
import {money,num,matches,escapeText} from './shop.js'

// Derive orthographic plans from the actual deck mesh. Baking once per
// design keeps the same reference engine and empty mounts on every drawing.
const plans=new Map()
const modelCount=Object.values(VARIANTS).flat().length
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
      if(key===target.key||busy(c,key))continue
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
const label=s=>s.model??'Базовый'
const tint=s=>HULL_RARITIES[s.rarity]?.color??'#d7ebff'
const status=(c,s)=>busy(c,s.key)?'В пути':s===shipSpec(c)?'Выбран':ownShip(c,s.key)?(s.prototypeId?'Построен':'В ангаре'):s.prototypeId?'Чертёж':forSale(s)?money(s.price):'Не продаётся'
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
    (trait(spec)?'<p class="yard-perk">'+trait(spec).label+'</p>':'')+
    (spec===active?'':'<small>Сравнение · '+active.name+'</small>')+
    '<dl>'+rows.map(([key,value])=>'<div><dt>'+key+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>'
}

export class FleetPanel{
  rarity=0
  stock=0
  role=0
  order=0
  query=''
  constraints=new Set()
  volume='actual'
  quantity=30
  constructor(box,c,shop=false,commit=()=>{}){
    this.box=box;this.c=c;this.commit=commit
    normalizeYard(c)
    const current=shipSpec(c)
    this.classId=current.classId
    const available=s=>s.project&&forSale(s)&&!ownShip(c,s.key)
    const first=shop&&(this.list().find(available)??Object.values(HULLS).find(available))
    const initial=first||current
    this.classId=initial.classId
    this.key=initial.key
    this.solo=!!initial.project
    box.oninput=e=>{
      if('search' in e.target.dataset){
        const {value,selectionStart}=e.target
        if(!this.query)this.beforeSearch=this.key
        this.query=value
        if(!value)this.key=this.beforeSearch
        this.refresh()
        const node=box.querySelector('[data-search]')
        node.focus();node.setSelectionRange(selectionStart,selectionStart)
      }else if('quantity' in e.target.dataset){
        if(e.target.validity.valid&&Number.isInteger(e.target.valueAsNumber))this.quantity=e.target.valueAsNumber
      }else if(e.target.tagName==='INPUT')this.update()
    }
    box.onchange=e=>{
      const {select}=e.target.dataset
      if('quantity' in e.target.dataset){comparison(this);return}
      if(!select)return
      if(select==='volume'){this.volume=e.target.value;comparison(this)}
      else if(select==='model')this.choose(e.target.value)
      else{this[select]=Number(e.target.value);this.refresh()}
      box.querySelector('[data-select="'+select+'"]')?.focus()
    }
    this.render()
  }
  get paintView(){return this.workshop?.view}
  cancel(){
    if(this.workshop){this.workshop.cancel();return true}
    if(this.comparing||this.replace){this.comparing=this.replace=false;this.render();return true}
    return false
  }
  action(d){
    if(this.workshop)return this.workshop.act(d)
    if('return' in d){this.cancel();return true}
    const y=this.c.yard
    if('paintShip' in d){this.workshop=new Workshop(this);return true}
    if('rival' in d){this.moveRival(Number(d.rival));return true}
    if('diff' in d)this.differences=!this.differences
    else if('fit' in d)this.fit=!this.fit
    else if('compare' in d)this.comparing=true
    else if('reference' in d)y.reference=d.reference
    else if('replace' in d){y.compare[y.compare.indexOf(d.replace)]=this.replace;this.replace=null}
    else if('add' in d){
      if(y.compare.length===4)this.replace=d.add
      else if(!y.compare.includes(d.add))y.compare.push(d.add)
    }else if('drop' in d){
      y.compare=y.compare.filter(k=>k!==d.drop)
      if(y.compare.length<2)this.comparing=false
    }else if('view' in d){
      this.comparing=false;this.reset();this.choose(d.view);return true
    }else if('star' in d){
      y.favorites=y.favorites.includes(this.key)?y.favorites.filter(k=>k!==this.key):[...y.favorites,this.key]
      this.commit();this.refresh();return true
    }else if('constraint' in d||'stars' in d||'limit' in d){
      if('stars' in d)this.stars=!this.stars
      else if('limit' in d)this.limitClass=!this.limitClass
      else if(this.constraints.has(d.constraint))this.constraints.delete(d.constraint)
      else this.constraints.add(d.constraint)
      this.refresh();return true
    }else if(d.hull||'reset' in d){
      this.reset()
      this.choose(d.hull??this.classId)
      return true
    }else return false
    normalizeYard(this.c)
    if(['add','drop','reference','replace'].some(key=>key in d))this.commit()
    this.render()
    return true
  }
  reset(){
    this.rarity=this.role=this.stock=this.order=0
    this.stars=this.limitClass=false;this.query=''
    this.constraints.clear()
  }
  list(skip){return searchHulls({...this,role:this.role&&filters.role[1][this.role]},skip)}
  refresh(){
    const rows=this.list()
    this.key=rows.find(s=>s.key===this.key)?.key??rows[0]?.key
    this.lineup=false;this.solo=true;this.render()
  }
  choose(key){
    if(!this.query&&!this.stars)this.classId=HULLS[key].classId
    this.key=key;this.lineup=false;this.solo=!!HULLS[key].project
    this.render()
  }
  catalog(rows){
    const c=this.c
    const controls=Object.entries(filters).map(([key,[name,options]])=>
      '<select autocomplete="off" data-select="'+key+'" aria-label="'+name+'">'+options.map((text,i)=>
        '<option value="'+i+'" '+(i===this[key]?'selected':'')+'>'+text+'</option>').join('')+'</select>').join('')
    const title=s=>s.model??s.name+' · базовый'
    const button=s=>'<button data-design="'+s.key+'" aria-pressed="'+(this.key===s.key)+'" style="--grade:'+tint(s)+'">'+
      '<span>'+(c.yard.favorites.includes(s.key)?'★ ':'')+title(s)+'</span><strong>'+status(c,s)+'</strong><small>'+s.role+
      (s.project?' · '+FLEET[s.classId].name+' / '+s.yard.name+' · '+s.modules.length+' гн.':'')+'</small></button>'
    const options=rows.map(s=>'<option value="'+s.key+'" '+(s.key===this.key?'selected':'')+'>'+
      title(s)+' · '+s.role+' · '+status(c,s)+'</option>').join('')
    const extras=Object.entries(conditions).map(([k,label])=>'<button data-constraint="'+k+'" aria-pressed="'+this.constraints.has(k)+'">'+label+
      (k==='fit'?' · '+volumeFor(this):'')+'</button>').join('')
    return '<section class="fleet-catalog"><div class="yard-search"><input type="search" aria-label="Поиск по всем классам" placeholder="Имя, класс, верфь" data-search value="'+escapeText(this.query)+'">'+
      '<button data-stars aria-pressed="'+!!this.stars+'">★ Избранное</button></div>'+
      '<div class="catalog-tools">'+controls+'</div><details class="yard-limits" '+(this.constraints.size?'open':'')+'><summary>Оснащение · '+this.constraints.size+'</summary>'+
      extras+'<button data-reset>Сбросить</button></details>'+
      (this.query?'<button data-limit aria-pressed="'+!!this.limitClass+'">В текущем классе · '+FLEET[this.classId].name+'</button>':'')+
      '<select autocomplete="off" data-select="model" aria-label="Модель корпуса">'+(!this.key?'<option selected disabled>Нет подходящих моделей</option>':'')+options+'</select>'+
      '<div class="catalog-list">'+rows.filter(s=>!s.prototypeId).map(button).join('')+
      (rows.some(s=>s.prototypeId)?'<h4>Опытная серия</h4>'+rows.filter(s=>s.prototypeId).map(button).join(''):'')+'</div></section>'
  }
  toolbar(spec){
    const {c,key}=this,y=c.yard,selected=y.compare.includes(key),star=y.favorites.includes(key)
    if(this.replace)return '<div class="yard-tools">Заменить на '+HULLS[this.replace].name+'? '+
      y.compare.map(k=>'<button data-replace="'+k+'">'+HULLS[k].name+'</button>').join('')+'<button data-return>Отмена</button></div>'
    return '<div class="yard-tools"><button data-star aria-pressed="'+star+'">'+(star?'★ В избранном':'☆ В избранное')+'</button>'+
      '<button data-'+(selected?'drop':'add')+'="'+key+'">'+(selected?'Убрать':'К сравнению')+' · '+y.compare.length+'/4</button>'+
      (y.compare.length===1&&!y.compare.includes(shipSpec(c).key)?'<button data-add="'+shipSpec(c).key+'">+ мой корабль</button>':'')+
      (y.compare.length>=2?'<button data-compare>Сравнить</button>':'')+
      (ownShip(c,key)&&!busy(c,key)?'<button data-paint-ship>Окраска</button>':'')+
      (y.compare.length?'<small>'+y.compare.map(k=>HULLS[k].model??HULLS[k].name).join(' / ')+'</small>':'')+
      (y.warning?'<small>'+escapeText(y.warning)+'</small>':'')+'</div>'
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
    if(this.comparing){comparison(this);return}
    const {c,box,key}=this,spec=HULLS[key]
    this.expected=c.receipt.id+1
    const buttons=Object.values(FLEET).map(s=>{
      const count=VARIANTS[s.key].filter(v=>ownShip(c,v.key)).length+Number(ownShip(c,s.key))
      const state=shipSpec(c).classId===s.key?'Выбран · '+label(shipSpec(c)):
        count?'В ангаре · '+count:forSale(s)?'От '+money(s.price):'Не продаётся'
      return '<button data-hull="'+s.key+'" aria-pressed="'+(this.classId===s.key)+'">'+s.name+
        '<small>'+state+'</small></button>'
    }).join('')
    const rows=this.list()
    const header='<header><h3>Верфь · B2</h3><small class="model-count">Модели · '+rows.filter(v=>v.project&&!v.prototypeId).length+' / '+
      (this.stars||this.query&&!this.limitClass?modelCount:VARIANTS[this.classId].length)+'</small><strong>'+money(c.credits)+'</strong><button data-back>Закрыть · Esc</button></header>'+
      '<nav aria-label="Классы кораблей">'+buttons+'</nav>'+this.catalog(rows)
    if(!spec){
      box.innerHTML=header+'<section class="no-hulls">Нет моделей с такими условиями.'+[...this.constraints].map(k=>'<button data-constraint="'+k+'">Снять «'+conditions[k]+'» · '+this.list(k).length+'</button>').join('')+'<button data-hull="'+this.classId+'">Сбросить фильтры</button></section>'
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
    const trip=busy(c,key)
    const transfer=(!active&&owns&&!trip)?
      (moves?'<h4 class="fleet-transfer">Перенести с других кораблей</h4>'+moves:'<p>Сборка останется на корабле.</p>')+
      (lots?'<h4>Выгрузить на B2</h4><p>Остальной груз перейдёт на выбранный корабль.</p>'+lots:''):''
    const commit=trip?'<span>В пути · ещё '+remaining(trip)+' с</span>':spec.prototypeId&&!owns?'<span>Сборка · Журнал / Исследования</span>':active?'<button data-refit class="wide">К оснащению</button>':
      owns?'<div><output></output><small class="move-summary"></small></div>'+
      (moves||lots?'<button data-transfer>Груз и оснащение ↓</button>':'')+
      '<button data-board class="wide">Подтвердить пересадку</button>':
      !forSale(spec)?'<span>Не продаётся</span>':
      '<span>'+(c.credits<spec.price?'Не хватает '+money(spec.price-c.credits):'Останется '+money(c.credits-spec.price))+'</span>'+
      '<button data-buy-hull class="wide" '+(c.credits<spec.price?'disabled':'')+'>Купить корпус · '+money(spec.price)+'</button>'
    const scroll=box.querySelector('.catalog-list')?.scrollTop??0
    box.innerHTML=header+
      '<section class="fleet-plan"><div class="blueprint"></div><div class="plan-controls"><button data-whole></button><button data-lineup>Весь флот</button></div></section>'+
      '<section class="fleet-options">'+this.toolbar(spec)+details(spec,shipSpec(c))+
      (!owns&&forSale(spec)?'<p>Без оборудования. Пересадка после покупки.</p>':'')+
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
