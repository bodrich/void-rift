import {compatible} from './modifications.js'

// IDs identify stacks of identical equipment. Inventory totals include fitted
// copies, so changing a slot never creates or destroys an item.
export const SLOTS=[
  {key:'port',name:'Левая турель',type:'turret',size:'L',initial:'bullet-0'},
  {key:'starboard',name:'Правая турель',type:'turret',size:'L'},
  {key:'aft',name:'Кормовая турель',type:'turret',size:'L'},
  {key:'gun',name:'Курсовое орудие',type:'gun',size:'L'},
  {key:'shield',name:'Генератор щита',type:'shield',size:'L'},
  {key:'engine',name:'Двигатель',type:'engine',size:'M',initial:'quad'},
  {key:'repair',name:'Авторемонт',type:'repair',size:'L'}
]
export const LEVELS=['I','II','III','IV','V','VI','VII','VIII','IX','X']
export const MODULE_MAX=100
const colors=[0x49ddff,0xb18aff,0xffb552,0x68ffbe,0x70adff,0xef86ff,0xff7752,0xafff6f,0xff599a,0xffeb93]
const turrets=[
  ['laser','Лазерная',7,.23,41,'Быстрые импульсы снимают щиты и точно бьют по открытым узлам.'],
  ['bullet','Пулемётная',4,.12,30,'Бьёт по броне частыми очередями и сама берёт упреждение.'],
  ['missile','Ракетная',36,1.45,10,'Ракета по широкой дуге летит к врагу под прицелом. Если прицел пуст, выбирает ближайшего врага.']
]
const guns=[
  ['gatling','Автопушка','S',false,'Длинная очередь перегревает стволы. Стреляй с упреждением и делай паузы.'],
  ['flak','Флэк','M',false,'Широкий веер шрапнели. Держись ближе к цели, чтобы в неё попало больше осколков.'],
  ['rail','Рельсотрон','L',true,'После короткой зарядки пробивает корабли на одной линии. Доверни нос к цели.'],
  ['grenade','Гранатомёт','L',true,'Медленный снаряд с осколочным зарядом. Целься в центр группы кораблей.'],
  ['pulse','Импульсный лазер','S',false,'Быстрые сгустки энергии пробивают щит. На средней дистанции упреждение минимально.'],
  ['beam','Лучевой лазер','M',false,'Чем дольше луч бьёт по одной цели, тем выше урон. Следи за энергией.'],
  ['plasma','Плазменная пушка','L',true,'Медленный сгусток плазмы прожигает щит и броню. Сократи дистанцию перед залпом.'],
  ['emp','ЭМИ-пушка','M',true,'Гасит щиты, замедляет цель и ненадолго отключает системы. Почти не вредит корпусу.'],
  ['salvo','Блок НУРС','L',true,'Залп неуправляемых ракет по курсу. Зайди с борта, чтобы накрыть цель всей серией.'],
  ['swarm','Микроракеты','M',true,'Зажми клавишу и держи цель перед носом до захвата. Ракеты сами пойдут за ней.'],
  ['cutter','Плазменный резак','S',false,'Плотный поток плазмы прямо перед носом. Подойди вплотную и удерживай огонь.']
]
const models=[
  ...turrets.map(([kind,label,damage,interval,speed,description])=>({
    type:'turret',kind,name:label+' турель',size:'L',damage,interval,speed,description
  })),
  ...guns.map(([kind,name,size,heavy,description])=>({
    type:'gun',kind,name,size,heavy,description,color:heavy?0xffab61:0x7be7ff
  })),
  ...[
    ['flux','Поток',100,13,4.2,0x6fe5ff],
    ['aegis','Эгида',150,9,6,0xffb768],
    ['prism','Призма',74,22,2.6,0xbba0ff]
  ].map(([kind,name,capacity,regen,delay,color])=>({
    type:'shield',kind,name,size:'L',capacity,regen,delay,color
  })),
  ...[
    ['twin','Вектор',2,1.18,1.12,.84,0xffb06a],
    ['quad','Контур',4,1,1,1,0x68dfff],
    ['octa','Орбита',8,.92,.91,1.32,0xb398ff]
  ].map(([kind,name,nozzles,thrust,speed,handling,color])=>({
    type:'engine',kind,name,size:'M',nozzles,thrust,speed,handling,color
  })),
  ...[
    ['nano','Нанорой',1,8,0x8dfbd9],
    ['field','Верфь',2.5,13,0x6fc3ff]
  ].map(([kind,name,regen,delay,color])=>({
    type:'repair',kind,name,size:'L',regen,delay,color
  }))
]
// Keep the original IDs for legacy turrets and level I equipment.
const stackId=(model,rank)=>model.type==='turret'||rank?model.kind+'-'+rank:model.kind
function modelFor(id){
  if(typeof id!=='string')return
  const [kind,suffix]=id.split('-')
  const model=models.find(m=>m.kind===kind)
  const rank=Number(suffix??0)
  if(!model||!LEVELS[rank]||id!==stackId(model,rank))return
  return {...model,id,name:model.name+' '+LEVELS[rank],level:rank+1,color:model.color??colors[rank]}
}
const validModule=n=>Number.isInteger(n)&&n>0&&n<=MODULE_MAX

export function fits(slot,item){
  if(!slot||!item||item.type!==slot.type)return false
  if(slot.type==='module')return compatible({type:slot.group},item)
  const sizes=['S','M','L']
  if(!sizes.includes(item.size))return false
  return slot.type==='gun'?sizes.indexOf(item.size)<=sizes.indexOf(slot.size):item.size===slot.size
}

export function tracks(item){
  if(item.type==='turret')return ['damageLevel','rateLevel']
  return item.type==='gun'?['damageLevel']:['moduleLevel']
}

function starter(){
  const installed=Object.fromEntries(SLOTS.map(s=>[s.key,s.initial??null]))
  return {installed,inventory:{[installed.port]:1,[installed.engine]:1},upgrades:{}}
}

export function trainingCatalog(slot){
  return models.filter(m=>fits(slot,m)).map(m=>({
    kind:m.kind,name:m.name,ids:LEVELS.map((_,i)=>stackId(m,i))
  }))
}

// One copy per compatible socket, including three identical turrets.
// Keep the ordinary installation and module rules on a separate ship.
export function trainingFit(fit){
  const inventory={}
  for(const slot of SLOTS)for(const {ids} of trainingCatalog(slot)){
    for(const id of ids)inventory[id]=(inventory[id]??0)+1
  }
  return {installed:{...fit.installed},upgrades:structuredClone(fit.upgrades),inventory}
}

function legacyFit(saved,played){
  const old=['laser-0','laser-1','missile-0','gatling','flux','quad','nano']
  const ids=SLOTS.map(s=>saved.installed?.[s.key])
  const fit=starter()
  if(new Set(ids).size!==ids.length||!ids.every((id,i)=>fits(SLOTS[i],modelFor(id))))return fit
  if(!played&&ids.every((id,i)=>id===old[i])&&!Object.keys(saved.upgrades??{}).length)return fit
  // Keep the old loadout and paid spares, taking the best rank on each track.
  fit.inventory={}
  SLOTS.forEach((s,i)=>{
    fit.installed[s.key]=ids[i]
    fit.inventory[ids[i]]=1
  })
  for(const [id,record] of Object.entries(saved.upgrades??{})){
    const item=modelFor(id)
    if(!item||item.type==='gun')continue
    for(const key of tracks(item)){
      const rank=record?.[key==='moduleLevel'?'level':key]
      if(!validModule(rank))continue
      fit.inventory[id]=1
      const shared=fit.upgrades[item.kind]??={}
      shared[key]=Math.max(shared[key]??1,rank)
    }
  }
  return fit
}

export function createFit(saved,played=false){
  if(!saved)return starter()
  if(!Object.hasOwn(saved,'inventory'))return legacyFit(saved,played)
  const fit={installed:{},inventory:{},upgrades:{}}
  for(const [id,count] of Object.entries(saved.inventory??{})){
    if(Number.isSafeInteger(count)&&count>0&&modelFor(id))fit.inventory[id]=count
  }
  for(const slot of SLOTS){
    const id=saved.installed?.[slot.key]
    fit.installed[slot.key]=null
    if(id)install(fit,slot.key,id)
  }
  // A damaged save may reference missing or incompatible equipment.
  for(const type of ['turret','engine']){
    const slot=SLOTS.find(s=>s.type===type)
    if(SLOTS.some(s=>s.type===type&&fit.installed[s.key]))continue
    const id=Object.keys(fit.inventory).find(key=>modelFor(key).type===type)??slot.initial
    fit.inventory[id]??=1
    fit.installed[slot.key]=id
  }
  for(const item of models){
    const record=saved.upgrades?.[item.kind]
    if(record)for(const key of tracks(item)){
      if(validModule(record[key]))(fit.upgrades[item.kind]??={})[key]=record[key]
    }
  }
  return fit
}

export function tune(fit,id,key,value){
  const item=modelFor(id)
  if(!item||!fit.inventory[id]||!tracks(item).includes(key)||!validModule(value))return false
  const shared=fit.upgrades[item.kind]??={}
  shared[key]=value
  return true
}

const mounted=(fit,id)=>SLOTS.filter(s=>fit.installed[s.key]===id)
export function install(fit,key,id){
  const slot=SLOTS.find(s=>s.key===key)
  if(!fits(slot,modelFor(id))||fit.installed[key]===id)return false
  if((fit.inventory[id]??0)<=mounted(fit,id).length)return false
  fit.installed[key]=id
  return true
}

export function canRemove(fit,key){
  const item=modelFor(fit.installed[key])
  return !!item&&item.type!=='engine'&&(item.type!=='turret'||
    SLOTS.some(s=>s.type==='turret'&&s.key!==key&&fit.installed[s.key]))
}
export function remove(fit,key){
  if(!canRemove(fit,key))return false
  fit.installed[key]=null
  return true
}

function drop(fit,pool,random){
  const model=pool[Math.floor(random()*pool.length)]
  const id=stackId(model,random()<.2?1:0)
  fit.inventory[id]=(fit.inventory[id]??0)+1
  return modelFor(id)
}

// A pilot can bring a second turret home before the first chapter clear.
export const BOSS_LOOT={
  3:{type:'turret',label:'Турель'},6:{type:'shield',label:'Щит'},
  9:{type:'gun',label:'Курсовое орудие'},12:{type:'repair',label:'Авторемонт'}
}
export function bossLoot(fit,wave,random){
  const type=BOSS_LOOT[wave]?.type
  if(type)return drop(fit,models.filter(m=>m.type===type),random)
}

export function chapterLoot(fit,random=Math.random){
  const count=3+Math.floor(random()*5),loot=[]
  for(let i=0;i<count;i++){
    // Draw with replacement. Keep at least two distinct models in each haul.
    const pool=i===count-1&&loot.every(m=>m.kind===loot[0].kind)?
      models.filter(m=>m.kind!==loot[0].kind):models
    loot.push(drop(fit,pool,random))
  }
  return loot
}

// An upgrade in a socket keeps the result there. Spend loose copies first,
// and list any other sockets that would be cleared before asking to merge.
export function mergePlan(fit,id,slot){
  const item=modelFor(id)
  if(!item||item.level===LEVELS.length||slot&&fit.installed[slot]!==id)return
  const sockets=mounted(fit,id),total=fit.inventory[id]??0
  const loose=total-sockets.length
  const count=slot?total:loose
  const clear=slot?sockets.filter(s=>s.key!==slot).slice(0,Math.max(0,2-loose)):[]
  return {count,clear,next:stackId(item,item.level)}
}
export function merge(fit,id,slot){
  const plan=mergePlan(fit,id,slot)
  if(!plan||plan.count<3)return false
  fit.inventory[id]-=3
  if(!fit.inventory[id])delete fit.inventory[id]
  fit.inventory[plan.next]=(fit.inventory[plan.next]??0)+1
  for(const s of plan.clear)fit.installed[s.key]=null
  if(slot)fit.installed[slot]=plan.next
  return true
}

const round=n=>Math.round(n*1000)/1000
// Keep the original first three levels. Eight later upgrades give the
// same stat increase as one early upgrade, including on existing saves.
const moduleSteps=level=>level<=3?level-1:2+(level-3)/8

export function itemFor(fit,id){
  const item=modelFor(id)
  if(!item)return null
  const rank=item.level-1
  for(const key of tracks(item))item[key]=fit.upgrades[item.kind]?.[key]??1
  const mod=moduleSteps(item.moduleLevel??item.damageLevel)
  switch(item.type){
    case 'turret':{
      item.damage=round(item.damage*(1+.16*rank)*(1+.12*mod))
      // After level 3 increase shots per second. Rounding the final interval
      // to milliseconds would make consecutive upgrades identical.
      const rate=moduleSteps(item.rateLevel)
      const interval=round(item.interval/(1+.06*rank)*(1-.1*Math.min(rate,2)))
      item.interval=interval/(1+.1*Math.max(0,rate-2))
      break
    }
    case 'gun':
      item.damageFactor=round((1+.16*rank)*(1+.12*mod))
      break
    case 'shield':
      item.capacity=Math.round(item.capacity*(1+.12*rank)*(1+.12*mod))
      item.regen=round(item.regen*(1+.1*rank)*(1+.1*mod))
      break
    case 'engine':
      for(const key of ['thrust','speed','handling'])item[key]=round(item[key]*(1+.07*rank)*(1+.07*mod))
      break
    case 'repair':
      item.regen=round(item.regen*(1+.25*rank)*(1+.25*mod))
      break
  }
  return item
}

export function cargo(fit,slot){
  const stacks=[]
  for(const id of Object.keys(fit.inventory)){
    const item=itemFor(fit,id)
    if(!item||slot&&!fits(slot,item))continue
    const count=fit.inventory[id]-mounted(fit,id).length
    if(count>0)stacks.push({...item,count})
  }
  return stacks
}

export function resolveLoadout(fit){
  const result={turrets:[]}
  for(const slot of SLOTS){
    const item=itemFor(fit,fit.installed[slot.key])??{
      type:slot.type,kind:'empty',empty:true,name:'Не установлено',level:0,
      capacity:0,regen:0,delay:0
    }
    if(slot.type==='turret')result.turrets.push(item)
    else result[slot.type]=item
  }
  return result
}
export const defaultLoadout=()=>resolveLoadout(createFit())
