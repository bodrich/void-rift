import './hangar.css'
import {SLOTS,RARITIES,createFit,cargo,itemFor,resolveLoadout,install,tune} from './equipment.js'

const storage='void-rift-equipment-v1'
const get=id=>document.getElementById(id)
const icons={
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
const paint=item=>'--ink:#'+item.color.toString(16).padStart(6,'0')
const icon=item=>`<svg viewBox="0 0 32 32" aria-hidden="true"><path d="${icons[item.kind]||icons[item.type]}"/></svg>`
const keyName=item=>item.heavy?'1':'Пробел'
const num=value=>String(Math.round(value*100)/100).replace('.',',')
const percent=value=>Math.round(100*value)+'%'
function descriptor(item){
  switch(item.type){
    case 'turret':return RARITIES[item.rarity]
    case 'gun':return item.heavy?'Тяжёлое':'Лёгкое'
    case 'engine':return item.nozzles===2?'Разгон':item.nozzles===4?'Баланс':'Манёвр'
    case 'shield':return item.capacity+' ед.'
    case 'repair':return '+'+num(item.regen)+' ед/с'
  }
}
function stats(item){
  switch(item.type){
    case 'turret':return [['Урон',num(item.damage)],['Выстр./с',num(1/item.interval)],['М/с',item.speed*20]]
    case 'shield':return [['Щит',item.capacity],['Заряд/с',num(item.regen)],['Задержка',num(item.delay)+' с']]
    case 'engine':return [['Тяга',percent(item.thrust)],['Скорость',percent(item.speed)],['Манёвр',percent(item.handling)]]
    case 'repair':return [['Ремонт/с','+'+num(item.regen)],['Без урона',item.delay+' с']]
  }
}
function upgrades(item){
  const level=(key,name)=>`<div class="grade">${name}${[1,2,3].map(n=>
    `<button data-track="${key}" value="${n}" aria-label="${name}, уровень ${n}" aria-pressed="${item[key]===n}">${n}</button>`
  ).join('')}</div>`
  if(item.type==='turret')return level('damageLevel','Урон')+level('rateLevel','Темп огня')
  return level('level','Уровень модуля')
}
function details(item){
  const label={shield:'Генератор щита',repair:'Авторемонт',engine:'Сопла × '+item.nozzles}
  const title=`<small>${label[item.type]||descriptor(item)} · ${item.size}</small><h4>${item.name}</h4>`
  if(item.type==='gun')return title+`<p>${item.description}</p><div class="binding">Огонь по курсу <kbd>${keyName(item)}</kbd></div>`
  return title+`<dl>${stats(item).map(([name,value])=>`<div><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl><small class="upgrade">Модернизация</small>`+upgrades(item)
}
function savedFit(){
  try{return createFit(JSON.parse(localStorage.getItem(storage)))}catch{return createFit()}
}
export class Hangar {
  fit=savedFit()
  loadout=resolveLoadout(this.fit)
  slot=SLOTS[0]
  rotation=0
  zoom=1
  open=false
  constructor(click){
    const preview=get('preview')
    let last
    preview.onpointerdown=e=>{
      preview.setPointerCapture(e.pointerId)
      last=e.clientX
    }
    preview.onpointermove=e=>{
      if(!preview.hasPointerCapture(e.pointerId))return
      this.rotation+=(e.clientX-last)*.009
      last=e.clientX
    }
    preview.onwheel=e=>{
      e.preventDefault()
      this.zoom=Math.min(1.5,Math.max(1,this.zoom*Math.exp(-e.deltaY*.0018)))
    }
    get('hangar').onclick=e=>{
      const target=e.target.closest('button')
      if(!target||target.dataset.action)return
      const {slot,item,track}=target.dataset
      const id=this.fit.installed[this.slot.key]
      if(slot){
        this.slot=SLOTS.find(s=>s.key===slot)
        get('stored').textContent=''
        get('cargo').scrollTop=0
        get('cargo').parentElement.scrollTop=0
      }else if(item&&install(this.fit,this.slot.key,item)){
        this.save('Установлено · '+itemFor(this.fit,item).name)
      }else if(track&&tune(this.fit,id,track,Number(target.value))){
        this.save('Уровень сохранён')
      }else return
      click()
      this.render()
      if(e.detail===0){
        const focus=track?`[data-track="${track}"][value="${target.value}"]`:`[data-slot="${this.slot.key}"]`
        document.querySelector(focus).focus()
      }
    }
  }
  reset(){
    this.zoom=1
    this.rotation=0
  }
  show(open){
    this.open=open
    document.body.classList.toggle('docked',open)
    get('hangar').hidden=!open
    get('home').hidden=open
    if(open){
      this.reset()
      get('stored').textContent=''
      this.render()
    }
  }
  viewport(){
    if(!this.open)return null
    const {x,y,width,height}=get('preview').getBoundingClientRect()
    const selected=this.slot.type==='turret'?'turret'+SLOTS.indexOf(this.slot):this.slot.type
    return {x,y,width,height,zoom:this.zoom,rotation:this.rotation,selected}
  }
  save(message){
    this.loadout=resolveLoadout(this.fit)
    try{
      localStorage.setItem(storage,JSON.stringify(this.fit))
      get('stored').textContent=message
    }catch{
      get('stored').textContent='Сборка действует до перезагрузки'
    }
  }
  render(){
    const {fit,slot}=this
    const item=itemFor(fit,fit.installed[slot.key])
    const available=cargo(fit,slot)
    // Only validated catalog values, never raw storage, enter the markup.
    get('slots').innerHTML=SLOTS.map(s=>{
      const part=itemFor(fit,fit.installed[s.key])
      return `<button data-slot="${s.key}" style="${paint(part)}" aria-pressed="${s===slot}">
        ${icon(part)}<span><small>${s.name}</small>${part.name}</span>
        <em title="Размер слота">${s.type==='gun'?'S–L':s.size}</em>
      </button>`
    }).join('')
    get('detail').style.cssText=paint(item)
    get('detail').innerHTML=details(item)
    get('compatible').textContent='Подходит '+available.length+' из '+cargo(fit).length
    get('cargo').innerHTML=available.map(part=>
      `<button data-item="${part.id}" style="${paint(part)}" aria-label="Установить · ${part.name}" title="${part.description||'Установить'}">
        ${icon(part)}<span>${part.name}</span><small>${descriptor(part)} · ${part.size}</small><svg><use href="#arrow"/></svg>
      </button>`
    ).join('')
    if(!get('stored').textContent)get('stored').textContent='Выбери модуль в трюме для замены'
  }
}
