import {t} from './i18n.js'
import {compatible} from './modifications.js'

// IDs identify stacks of identical equipment. Inventory totals include fitted
// copies, so changing a slot never creates or destroys an item.
export const SLOTS=[
  {key:'port',type:'turret',size:'L',initial:'bullet-0'},
  {key:'starboard',type:'turret',size:'L'},
  {key:'aft',type:'turret',size:'L'},
  {key:'gun',type:'gun',size:'L'},
  {key:'shield',type:'shield',size:'L'},
  {key:'engine',type:'engine',size:'M',initial:'quad'},
  {key:'repair',type:'repair',size:'L'}
].map(slot=>({...slot,get name(){return t.slots[this.key]}}))
export const LEVELS=['I','II','III','IV','V','VI','VII','VIII','IX','X']
export const MODULE_MAX=100
const colors=[0x49ddff,0xb18aff,0xffb552,0x68ffbe,0x70adff,0xef86ff,0xff7752,0xafff6f,0xff599a,0xffeb93]
export const AEGIS_CAPACITY=150
const models=[
  {type:'turret',kind:'laser',size:'L',damage:7,interval:.23,speed:41},
  {type:'turret',kind:'bullet',size:'L',damage:4,interval:.12,speed:30},
  {type:'turret',kind:'missile',size:'L',damage:36,interval:1.45,speed:10},
  {type:'gun',kind:'gatling',size:'S',heavy:false,color:0x7be7ff},
  {type:'shield',kind:'aegis',size:'L',capacity:AEGIS_CAPACITY,regen:9,delay:6,color:0xffb768},
  {type:'engine',kind:'quad',size:'M',nozzles:4,thrust:1,speed:1,handling:1,color:0x68dfff},
  {type:'repair',kind:'nano',size:'L',regen:1,delay:8,color:0x8dfbd9}
]
const modelByKind=new Map(models.map(model=>[model.kind,model]))
// Keep the original IDs for legacy turrets and level I equipment.
const stackId=(model,rank)=>model.type==='turret'||rank?model.kind+'-'+rank:model.kind
// Loot and primaries can outlive a language change on the pause screen.
export function itemName(item){
  if(!modelByKind.has(item.kind))return item.name
  return t.equipment[item.kind]+' '+LEVELS[item.level-1]
}

function modelFor(id){
  if(typeof id!=='string')return
  const [kind,suffix]=id.split('-')
  const model=modelByKind.get(kind)
  const rank=Number(suffix??0)
  if(!model||!LEVELS[rank]||id!==stackId(model,rank))return
  return {...model,id,level:rank+1,color:model.color??colors[rank],get name(){return itemName(this)}}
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
  if(item.type==='shield')return ['moduleLevel','regenLevel']
  if(item.type==='repair')return ['moduleLevel','delayLevel']
  return item.type==='gun'?['damageLevel']:['moduleLevel']
}

function starter(){
  const installed=Object.fromEntries(SLOTS.map(s=>[s.key,s.initial??null]))
  return {installed,inventory:{[installed.port]:1,[installed.engine]:1},upgrades:{}}
}

export function trainingCatalog(slot){
  return models.filter(m=>fits(slot,m)).map(m=>({
    kind:m.kind,name:t.equipment[m.kind],ids:LEVELS.map((_,i)=>stackId(m,i))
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

// Translate retired models only at the save boundary. Preserve the level
// suffix verbatim so malformed IDs still fail the regular modelFor checks.
const replacements={
  flak:'gatling',rail:'gatling',grenade:'gatling',pulse:'gatling',beam:'gatling',
  plasma:'gatling',emp:'gatling',salvo:'gatling',swarm:'gatling',cutter:'gatling',
  flux:'aegis',prism:'aegis',twin:'quad',octa:'quad',field:'nano'
}
const savedKind=kind=>Object.hasOwn(replacements,kind)?replacements[kind]:kind
const savedId=id=>typeof id==='string'?id.replace(/^[^-]+/,savedKind):null

// Older shields had one paid upgrade for both stats. New purchases always
// store both ranks, even when one is still at its initial level.
function ranksFor(fit,item){
  return fit.upgrades[item.kind]??=item.type==='shield'?{moduleLevel:1,regenLevel:1}:{}
}

function legacyFit(saved,played){
  const old=['laser-0','laser-1','missile-0','gatling','flux','quad','nano']
  const ids=SLOTS.map(s=>saved.installed?.[s.key])
  const fit=starter()
  const owned=new Set(ids)
  if(owned.size!==ids.length||!ids.every((id,i)=>fits(SLOTS[i],modelFor(savedId(id)))))return fit
  if(!played&&ids.every((id,i)=>id===old[i])&&!Object.keys(saved.upgrades??{}).length)return fit
  // Keep the old loadout and paid spares, taking the best rank on each track.
  fit.inventory={}
  SLOTS.forEach((s,i)=>fit.installed[s.key]=savedId(ids[i]))
  for(const [id,record] of Object.entries(saved.upgrades??{})){
    const item=modelFor(savedId(id))
    if(!item||item.type==='gun')continue
    for(const key of tracks(item)){
      if(key==='delayLevel')continue // Legacy repair upgrades only increased the rate.
      const rank=record?.[item.type==='turret'?key:'level']
      if(!validModule(rank))continue
      owned.add(id)
      const shared=ranksFor(fit,item)
      shared[key]=Math.max(shared[key]??1,rank)
    }
  }
  for(const id of owned){
    const key=savedId(id)
    fit.inventory[key]=(fit.inventory[key]??0)+1
  }
  return fit
}

export function createFit(saved,played=false){
  if(!saved)return starter()
  if(!Object.hasOwn(saved,'inventory'))return legacyFit(saved,played)
  const fit={installed:{},inventory:{},upgrades:{}}
  for(const [oldId,count] of Object.entries(saved.inventory??{})){
    const id=savedId(oldId)
    if(!Number.isSafeInteger(count)||count<=0||!modelFor(id))continue
    fit.inventory[id]=Math.min(Number.MAX_SAFE_INTEGER,(fit.inventory[id]??0)+count)
  }
  for(const slot of SLOTS){
    const id=savedId(saved.installed?.[slot.key])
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
  for(const [kind,record] of Object.entries(saved.upgrades??{})){
    const item=modelByKind.get(savedKind(kind))
    if(!item||!record)continue
    for(const key of tracks(item)){
      const rank=key==='regenLevel'&&record[key]===undefined?record.moduleLevel:record[key]
      if(!validModule(rank))continue
      const shared=ranksFor(fit,item)
      shared[key]=Math.max(shared[key]??1,rank)
    }
  }
  return fit
}

export function tune(fit,id,key,value){
  const item=modelFor(id)
  if(!item||!fit.inventory[id]||!tracks(item).includes(key)||!validModule(value))return false
  ranksFor(fit,item)[key]=value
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
  3:{type:'turret',get label(){return t.loot.turret}},6:{type:'shield',get label(){return t.loot.shield}},
  9:{type:'gun',get label(){return t.loot.gun}},12:{type:'repair',get label(){return t.loot.repair}}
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
  if(item.type==='turret'||item.type==='gun')item.description=t.descriptions[item.kind]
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
      item.regen=round(item.regen*(1+.1*rank)*(1+.1*moduleSteps(item.regenLevel)))
      item.description=t.descriptions.aegis(item.delay)
      break
    case 'engine':
      for(const key of ['thrust','speed','handling'])item[key]=round(item[key]*(1+.07*rank)*(1+.07*mod))
      break
    case 'repair':
      item.regen=round(item.regen*(1+.25*rank)*(1+.25*mod))
      item.delay=round(item.delay-.4*moduleSteps(item.delayLevel))
      item.description=t.descriptions.nano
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
      type:slot.type,kind:'empty',empty:true,name:t.equipment.empty,level:0,
      capacity:0,regen:0,delay:0
    }
    if(slot.type==='turret')result.turrets.push(item)
    else result[slot.type]=item
  }
  return result
}
export const defaultLoadout=()=>resolveLoadout(createFit())
