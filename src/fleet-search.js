import {HULLS,forSale,ownShip,shipSpec} from './fleet.js'
import {busy} from './fleet-career.js'
import {trait} from './fleet-effects.js'
import {findItem,quote,warehouse} from './inventory.js'
import {cargoUsed} from './cargo.js'
import {matches,money,num} from './shop.js'

const normalize=s=>s.toLocaleLowerCase('ru').replaceAll('ё','е').replace(/[«»"'“”]/g,'').trim().replace(/\s+/g,' ')
const orders=[s=>s.price,s=>-s.capacity,s=>-s.hp,s=>-s.modules.length,s=>s.turn]
export const conditions={rig:'Под бур',guns:'Два L',shield:'Щит × 2',fit:'Поместится груз',installed:'Установлен бур'}
export function volumeFor(panel){
  const actual=cargoUsed(panel.c)
  return panel.volume==='glass'?actual+8:panel.volume==='test'?panel.quantity:actual
}
export function searchHulls(panel,skip){
  const {c,classId,role,rarity,stock}=panel,n=volumeFor(panel)
  const query=normalize(panel.query??''),words=query.split(' ')
  const all=panel.stars||query&&!panel.limitClass
  const rank=s=>{
    const name=normalize(s.model??s.name)
    return !query?0:name===query?0:name.startsWith(query)?1:2
  }
  const order=orders[panel.order??0]
  return Object.values(HULLS).filter(s=>{
    if(s.prototypeId&&!c.personnel?.plans.includes(s.prototypeId))return false
    if(!all&&s.classId!==classId||panel.stars&&!c.yard?.favorites.includes(s.key))return false
    if(rarity&&s.rarity!==rarity-1||role&&s.role!==role)return false
    if(stock===1&&(ownShip(c,s.key)||s.price>c.credits||!forSale(s))||stock===2&&!ownShip(c,s.key))return false
    if(query){
      const haystack=normalize([s.name,s.yard?.name??'базовый',...s.aliases??[]].join(' '))
      if(!words.every(w=>haystack.includes(w)))return false
    }
    for(const key of panel.constraints??[]){
      if(key===skip)continue
      if(key==='rig'&&!s.drill||key==='guns'&&(s.size!=='L'||s.guns.length<2)||
        key==='shield'&&s.modules.filter(m=>m==='shield').length<2||key==='fit'&&s.capacity<n)return false
      if(key==='installed'&&findItem(c,(s===shipSpec(c)?c:c.parked?.[s.key])?.installed.port)?.type!=='drill')return false
    }
    return true
  }).sort((a,b)=>Number(!!a.prototypeId)-Number(!!b.prototypeId)||rank(a)-rank(b)||
    (!query?Number(!!a.project)-Number(!!b.project):0)||order(a)-order(b)||a.key.localeCompare(b.key))
}
// Project the active loadout into a spare set of slots, without simulating
// purchases or mutating the ownership graph. One drill consumes three ports.
export function fitting(c,spec){
  if(busy(c,spec.key))return 'Занят в рейсе'
  const assigned=new Set(),missing=[]
  const equipment=[...new Set(Object.values(c.installed))].map(id=>findItem(c,id)).filter(Boolean)
  for(const item of equipment){
    const free=spec.slots.filter(slot=>!assigned.has(slot.key)&&matches(slot,item))
    const count=item.type==='drill'?3:1
    if(free.length<count)missing.push(item.name+(count===3?' · нужны три общих места':''))
    else for(const slot of free.slice(0,count))assigned.add(slot.key)
  }
  const stock=warehouse(c)
  const engine=assigned.has('engine')||c.parked?.[spec.key]?.installed.engine||stock.some(i=>i.type==='engine')
  const needed=engine?0:quote('quad')
  return (missing.length?'Несовместимо · '+missing.join(', '):'Сборка подходит')+
    (engine?' · докупка 0 CR':' · двигатель +'+money(needed))
}
export function comparison(panel){
  const {c,box}=panel,y=c.yard
  const ordered=[y.reference,...y.compare.filter(k=>k!==y.reference)]
  const specs=ordered.map(k=>HULLS[k]),volume=volumeFor(panel)
  const rows=[
    ['Корпус',s=>ownShip(c,s.key)?'Уже есть':forSale(s)?money(s.price):s.prototypeId?'Сборка':'Не продаётся'],
    ['180° / с ↓',s=>s.turn,-1],['Трюм',s=>s.capacity,1],['Рейс · '+volume,s=>s.capacity<volume?'Выгрузить '+(volume-s.capacity):'Осталось '+(s.capacity-volume)],
    ['Прочность',s=>s.hp,1],['Масса',s=>s.mass,-1],['Тяга ×',s=>s.thrust,1],['Длина / м',s=>Math.round(s.length)],
    ['Курсовые',s=>s.guns.length+' × '+s.size],['Турели',s=>s.mounts.length,1],
    ['Бур',s=>s.drill?'Три места':'Нет'],
    ...Object.entries({engine:'Двигатель',shield:'Щит',repair:'Ремонт'}).map(([k,v])=>[v,s=>s.modules.filter(m=>m===k).length,1]),
    ['Особенности',s=>trait(s)?.label??(s.prototypeId?'Опытный образец':'Базовый')],
    ...(panel.fit?[['Примерка',s=>fitting(c,s)]]:[])
  ]
  const volumeName={actual:'Мой груз',test:'Условная загрузка',glass:'Мой груз + 8 стекла'}[panel.volume]
  const lines=rows.map(([name,value,dir])=>{
    const cells=specs.map(value)
    if(panel.differences&&new Set(cells).size===1)return ''
    const best=Math.max(...cells.map(v=>v*dir))
    return '<tr><th>'+name+'</th>'+cells.map(v=>'<td class="'+(v*dir===best?'leader':'')+'">'+(typeof v==='number'?num(v):v)+'</td>').join('')+'</tr>'
  }).join('')
  const titles=specs.map((s,i)=>'<th><button data-view="'+s.key+'">'+s.name+' ↗</button><button data-reference="'+s.key+'" aria-pressed="'+!i+'">'+(i?'В эталоны':'Эталон')+'</button> <button data-drop="'+s.key+'" aria-label="Убрать '+s.name+'">×</button></th>').join('')
  const before=box.querySelector('.yard-scroll'),scroll=before?.scrollTop??0
  const selected=before?.dataset.opponent
  const toggle=['diff','fit'].find(k=>document.activeElement?.hasAttribute('data-'+k))
  box.innerHTML='<header><h3>Сравнение</h3><small>Контур Mk I · '+volumeName+' / '+volume+'</small><button data-return>К моделям · Esc</button></header>'+
    '<section class="yard-tools"><select data-select="volume" aria-label="Объём рейса">'+['actual','test','glass'].map((key,i)=>'<option value="'+key+'" '+(key===panel.volume?'selected':'')+'>'+['Мой груз','Пробный рейс','+ 8 стекла'][i]+'</option>').join('')+'</select>'+
    (panel.volume==='test'?'<input type="number" min="0" max="9999" step="1" value="'+volume+'" data-quantity aria-label="Пробный объём">':'')+
    '<button data-diff aria-pressed="'+!!panel.differences+'">Только отличия</button><button data-fit aria-pressed="'+!!panel.fit+'">Примерить сборку</button>'+
    '<span class="yard-pages"><button data-rival="-1" aria-label="Предыдущий корабль">←</button><output></output><button data-rival="1" aria-label="Следующий корабль">→</button></span></section>'+
    '<section tabindex="0" class="yard-scroll"><table><thead><tr><th>Проект</th>'+titles+'</tr></thead><tbody>'+lines+'</tbody></table></section>'
  const node=box.querySelector('.yard-scroll')
  node.scrollTop=scroll
  // The first two cells stay pinned. Browser focus scrolling treats the
  // space underneath them as visible, including when using a gamepad.
  const [,reference,...columns]=node.querySelectorAll('thead th')
  const keys=columns.map(col=>col.querySelector('[data-view]').dataset.view)
  const count=box.querySelector('output')
  let index=Math.max(0,keys.indexOf(selected)),width
  function select(i){
    index=Math.max(0,Math.min(keys.length-1,i))
    node.dataset.opponent=keys[index]
    count.textContent=(index+1)+' / '+keys.length
  }
  function reveal(i){
    select(i)
    width=node.clientWidth
    const left=reference.getBoundingClientRect().right
    node.scrollLeft+=columns[index].getBoundingClientRect().left-left
  }
  reveal(index)
  const observer=new ResizeObserver(()=>{
    if(!node.isConnected){observer.disconnect();return}
    if(node.clientWidth!==width)reveal(index)
  })
  observer.observe(node)
  node.onscroll=()=>{
    if(!node.isConnected||width!==node.clientWidth)return
    const left=reference.getBoundingClientRect().right,right=node.getBoundingClientRect().right
    const visible=columns.map(col=>{
      const r=col.getBoundingClientRect()
      return (Math.min(r.right,right)-Math.max(r.left,left))/r.width
    })
    const best=Math.max(...visible)
    if(visible[index]+.02<best)select(visible.indexOf(best))
  }
  node.addEventListener('focusin',e=>{
    const i=columns.indexOf(e.target.closest('th'))
    if(i>=0)reveal(i)
  })
  node.onkeydown=e=>{
    if(!['ArrowRight','ArrowLeft'].includes(e.key))return
    e.preventDefault()
    const current=e.target.closest('th')
    const button=current&&[...current.querySelectorAll('button')].indexOf(e.target)
    reveal(index+(e.key==='ArrowRight'?1:-1))
    if(current&&button>=0)columns[index].querySelectorAll('button')[button]?.focus({preventScroll:true})
  }
  panel.moveRival=delta=>reveal(index+delta)
  const focus=toggle?box.querySelector('[data-'+toggle+']'):node
  focus.focus({preventScroll:true})
}
