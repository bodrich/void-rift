import {compatible} from './modifications.js'

// Each id denotes a single physical module. Cargo is the complement of the
// installed ids. Upgrades stay with the item when it returns to the hold.
export const SLOTS=[
  {key:'port',name:'Турель · левая',type:'turret',size:'L',initial:'laser-0'},
  {key:'starboard',name:'Турель · правая',type:'turret',size:'L',initial:'laser-1'},
  {key:'aft',name:'Турель · корма',type:'turret',size:'L',initial:'missile-0'},
  {key:'gun',name:'Курсовое орудие',type:'gun',size:'L',initial:'gatling'},
  {key:'shield',name:'Генератор щита',type:'shield',size:'L',initial:'flux'},
  {key:'engine',name:'Двигатель',type:'engine',size:'M',initial:'quad'},
  {key:'repair',name:'Авторемонт',type:'repair',size:'L',initial:'nano'}
]
export const RARITIES=['Серийная','Редкая','Опытная']
const turrets=[
  ['laser','Лазерная',7,.23,41,'Высокая скорость импульсов. Снимает щиты и точно бьёт по открытым узлам.'],
  ['bullet','Пулевая',4,.12,30,'Частые очереди по броне. При стрельбе на дистанции башня берёт упреждение.'],
  ['missile','Ракетная',36,1.45,10,'Ракета наследует скорость фрегата. Двигатель разгоняет её и корректирует курс.']
]
const guns=[
  ['gatling','Автопушка','S',false,'Длинная очередь перегревает стволы. Стреляй с упреждением и делай паузы.'],
  ['flak','Флэк','M',false,'Широкий веер шрапнели. Держись ближе к цели, чтобы в неё попало больше осколков.'],
  ['rail','Рельсотрон','L',true,'После короткой зарядки пробивает корабли на одной линии. Доверни нос к цели.'],
  ['grenade','Гранатомёт','L',true,'Медленный снаряд с осколочным зарядом. Целься в центр группы кораблей.'],
  ['pulse','Импульсный лазер','S',false,'Быстрые сгустки энергии пробивают щит. На средней дистанции упреждение минимально.'],
  ['beam','Лучевой лазер','M',false,'Удерживай луч на одной цели, чтобы усилить урон. Следи за запасом энергии.'],
  ['plasma','Плазменная пушка','L',true,'Медленный сгусток плазмы прожигает щит и броню. Сократи дистанцию перед залпом.'],
  ['emp','ЭМИ-пушка','M',true,'Гасит щиты, замедляет цель и временно отключает её системы. Слабо влияет на корпус.'],
  ['salvo','Блок НУРС','L',true,'Залп неуправляемых ракет по курсу. Зайди с борта, чтобы накрыть цель всей серией.'],
  ['swarm','Микроракеты','M',true,'Удерживай клавишу и держи цель перед носом до захвата. Ракеты довернут за ней.'],
  ['cutter','Плазменный резак','S',false,'Плотный поток плазмы прямо перед носом. Подойди вплотную и удерживай огонь.']
]
export const CATALOG=[
  ...turrets.flatMap(([kind,label,damage,interval,speed,description])=>
    RARITIES.map((_,rarity)=>({
      id:kind+'-'+rarity,type:'turret',kind,name:label+' '+['I','II','III'][rarity],size:'L',
      rarity,color:[0x49ddff,0xb18aff,0xffb552][rarity],damage,interval,speed,description
    }))),
  ...guns.map(([kind,name,size,heavy,description])=>({
    id:kind,type:'gun',kind,name,size,heavy,description,color:heavy?0xffab61:0x7be7ff
  })),
  ...[
    ['flux','Поток',100,13,4.2,0x6fe5ff],
    ['aegis','Эгида',150,9,6,0xffb768],
    ['prism','Призма',74,22,2.6,0xbba0ff]
  ].map(([kind,name,capacity,regen,delay,color])=>({
    id:kind,type:'shield',kind,name,size:'L',capacity,regen,delay,color
  })),
  ...[
    ['twin','Вектор',2,1.18,1.12,.84,0xffb06a],
    ['quad','Контур',4,1,1,1,0x68dfff],
    ['octa','Орбита',8,.92,.91,1.32,0xb398ff]
  ].map(([kind,label,nozzles,thrust,speed,handling,color])=>({
    id:kind,type:'engine',kind,name:label+' / '+nozzles,size:'M',nozzles,thrust,speed,handling,color
  })),
  ...[
    ['nano','Нанорой',1,8,0x8dfbd9],
    ['field','Верфь',2.5,13,0x6fc3ff]
  ].map(([kind,name,regen,delay,color])=>({
    id:kind,type:'repair',kind,name,size:'L',regen,delay,color
  }))
]
const catalog=new Map(CATALOG.map(item=>[item.id,item]))
const maxLevel=3
const validLevel=n=>Number.isInteger(n)&&n>0&&n<=maxLevel

export function fits(slot,item){
  if(!slot||!item||item.type!==slot.type)return false
  if(slot.type==='module')return compatible({type:slot.group},item)
  const sizes=['S','M','L']
  if(!sizes.includes(item.size))return false
  return slot.type==='gun'?sizes.indexOf(item.size)<=sizes.indexOf(slot.size):item.size===slot.size
}
export function createFit(saved){
  const installed=Object.fromEntries(SLOTS.map(slot=>[slot.key,slot.initial]))
  const upgrades={}
  // A partial or stale save must not yield missing or duplicated mounts.
  const ids=SLOTS.map(slot=>saved?.installed?.[slot.key])
  if(new Set(ids).size===ids.length&&ids.every((id,i)=>fits(SLOTS[i],catalog.get(id)))){
    SLOTS.forEach((slot,i)=>installed[slot.key]=ids[i])
  }
  for(const item of CATALOG){
    const record=saved?.upgrades?.[item.id]
    if(!record)continue
    for(const key of tracks(item)){
      if(validLevel(record[key]))(upgrades[item.id]??={})[key]=record[key]
    }
  }
  return {installed,upgrades}
}
function tracks(item){
  if(item.type==='gun')return []
  return item.type==='turret'?['damageLevel','rateLevel']:['level']
}
export function tune(fit,id,key,value){
  const item=catalog.get(id)
  if(!item||!tracks(item).includes(key)||!validLevel(value))return false
  fit.upgrades[id]??={}
  fit.upgrades[id][key]=value
  return true
}
export function install(fit,key,id){
  const slot=SLOTS.find(s=>s.key===key)
  if(!fits(slot,catalog.get(id))||Object.values(fit.installed).includes(id))return false
  fit.installed[key]=id
  return true
}
const round=n=>Math.round(n*1000)/1000
export function itemFor(fit,id){
  const item={rarity:0,level:1,...catalog.get(id),...fit.upgrades[id]}
  const rank=item.level-1
  switch(item.type){
    case 'turret':
      item.damageLevel??=1
      item.rateLevel??=1
      item.level=Math.max(item.damageLevel,item.rateLevel)
      item.damage=round(item.damage*(1+.12*(item.damageLevel-1)))
      item.interval=round(item.interval*(1-.1*(item.rateLevel-1)))
      break
    case 'shield':
      item.capacity=Math.round(item.capacity*(1+.12*rank))
      item.regen=round(item.regen*(1+.1*rank))
      break
    case 'engine':
      for(const key of ['thrust','speed','handling'])item[key]=round(item[key]*(1+.07*rank))
      break
    case 'repair':
      item.regen=round(item.regen*(1+.25*rank))
      break
  }
  return item
}
export function cargo(fit,slot){
  const used=new Set(Object.values(fit.installed))
  return CATALOG.filter(item=>!used.has(item.id)&&(!slot||fits(slot,item))).map(item=>itemFor(fit,item.id))
}
export function resolveLoadout(fit){
  const result={turrets:[]}
  for(const slot of SLOTS){
    const item=itemFor(fit,fit.installed[slot.key])
    if(slot.type==='turret')result.turrets.push(item)
    else result[slot.type]=item
  }
  return result
}
export const defaultLoadout=()=>resolveLoadout(createFit())

// Waves and free flight can still use a saved 0.6.1 demonstration fit.
// It is deliberately unrelated to ownership in a sector campaign.
export function demoLoadout(){
  let saved
  try {saved=JSON.parse(localStorage.getItem('void-rift-equipment-v1'))} catch {}
  return resolveLoadout(createFit(saved))
}
