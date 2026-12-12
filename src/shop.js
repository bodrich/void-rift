import {MODELS,quote,stats,modelFor,location} from './inventory.js'
import {MODULES,PARAMETERS,compatible} from './modifications.js'
import {primaryState} from './arsenal.js'
import {shipSpec,HULLS} from './fleet.js'
import {fits} from './equipment.js'

export const categories={
  all:'Всё оснащение',drill:'Промышленное оборудование',turret:'Турели',gun:'Курсовые орудия',
  shield:'Щиты',engine:'Двигатели',repair:'Авторемонт',weaponMods:'Модули · Орудия',
  shieldMods:'Модули · Щит',engineMods:'Модули · Двигатель',repairMods:'Модули · Ремонт'
}
export const roman=['','I','II','III']
export const num=n=>String(Math.round(n*100)/100).replace('.',',')
export const money=n=>n.toLocaleString('ru-RU')+' CR'
export const escapeText=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export const category=item=>item.type==='module'?modelFor(item.kind).group+'Mods':item.type
export const matches=(slot,item)=>fits(slot,item)||item.type==='drill'&&slot.type==='turret'&&slot.drill!==false
const accepts=(slot,host,item)=>item.type==='module'&&slot.type!=='module'?compatible(host,item):matches(slot,item)

export function offers(c,slot,host,filters){
  const {type,mk,sockets,affordable,matching,descending}=filters
  return [...MODELS,...MODULES]
    .filter(m=>type==='all'||type===category(m))
    .filter(m=>!matching||accepts(slot,host,m))
    .map(m=>({...m,mk,price:quote(m.kind,mk,sockets),sockets:Array(m.type==='module'?0:sockets).fill(null)}))
    .filter(m=>!affordable||m.price<=c.credits)
    .sort((a,b)=>descending?b.price-a.price:a.price-b.price)
}

export function optionList(key,label,options,current){
  return '<select data-filter="'+key+'" aria-label="'+label+'">'+Object.entries(options).map(([value,name])=>
    '<option value="'+value+'" '+(value===String(current)?'selected':'')+'>'+name+'</option>'
  ).join('')+'</select>'
}
export function shopFilters(filters){
  const toggle=(key,label)=>'<button data-switch="'+key+'" aria-pressed="'+filters[key]+'">'+label+'</button>'
  return optionList('type','Категория',categories,filters.type)+
    toggle('matching','Для слота')+toggle('affordable','По средствам')+
    toggle('descending',filters.descending?'Цена ↓':'Цена ↑')
}

export function moduleDetails(part){
  const {group,effects}=modelFor(part.kind)
  const lines=Object.entries(effects).map(([key,value])=>
    '<div><dt>'+PARAMETERS[key]+'</dt><dd>'+(value>0?'+':'')+num(part.mk*value/2)+'%</dd></div>')
  return '<p>'+categories[group+'Mods']+' · Класс '+roman[part.mk]+'</p><dl>'+lines.join('')+'</dl>'
}

function values(i){
  switch(i.type){
    case 'turret':return [
      ['Импульс',i.damage,' ед.'],['Темп',1/i.interval,' /с'],['Скорость',i.speed*20,' м/с'],
      ...(i.heatPerShot?[['До перегрева',Math.ceil(1/i.heatPerShot-1e-8),' имп.'],['Охлаждение',i.cooling,' с',true]]:[])
    ]
    case 'gun':{
      const g=primaryState(i),beam=g.kind==='beam'||g.kind==='cutter'
      return [[beam?'Урон в секунду':'Урон снаряда',g.damage,' ед.'],
        beam?['Энергия',(g.kind==='beam'?3.2:2.34)*g.energyFactor,' с']:['Цикл',g.cycle,' с',true],
        ['Дальность',(g.range??g.speed*g.life*g.rangeFactor)*20,' м']]
    }
    case 'shield':return [['Ёмкость',i.capacity,' ед.'],['Заряд',i.regen,' ед/с'],['Задержка',i.delay,' с',true],
      ['Урон щиту',i.protection*100,'%',true]]
    case 'engine':return [['Ускорение',105.6*i.thrust,' м/с²'],['Скорость',151*i.speed,' м/с'],
      ['Манёвр',i.handling*100,'%'],['Форсаж',i.boost,' с'],['Рекуперация',i.recovery,' с/с'],['Торможение',i.brake*100,'%']]
    case 'repair':return [['Корпус',i.regen,' ед/с'],['Узлы',i.service,' ед/с'],['Задержка',i.delay,' с',true],
      ['При корпусе &lt; 30%',i.emergency*100,'%']]
    case 'drill':return [['Дальность',i.range*20,' м'],['На секцию',i.seconds,' с',true],
      ['Нагрев',i.heatFactor*100,'%',true],['Охлаждение',i.coolingFactor*100,'%',true]]
  }
}

export function comparison(c,item,installed,extra){
  const next=stats(c,item,extra)
  const previous=installed?.type===item.type?stats(c,installed):null
  const old=previous?values(previous):[]
  const rows=values(next)
  const keys=new Set([...Object.keys(next.totals),...Object.keys(previous?.totals??{})])
  // Compare the absolute values above once. Show secondary modifiers that
  // have no natural row in that sheet, notably hull vs shield damage.
  const represented={
    turret:['damage','rate','cooling'],gun:['damage','rate','range','energy'],
    shield:['capacity','regen','delay','protection'],engine:['thrust','speed','handling','boost','recovery','brake'],
    repair:['regen','service','delay','emergency'],drill:['range','heat','cooling']
  }
  for(const key of keys){
    if(represented[item.type].includes(key))continue
    const label=PARAMETERS[key]+' · мод.'
    const lower=['heat','cooling','spread','protection','delay'].includes(key)
    rows.push([label,next.totals[key]??0,'%',lower])
    if(previous)old.push([label,previous.totals[key]??0])
  }
  const body=rows.map(([label,value,unit,lower])=>{
    const delta=value-old.find(row=>row[0]===label)?.[1]
    const change=Number.isFinite(delta)&&num(delta)!=='0'
      ? '<em class="'+((delta>0)!==!!lower?'gain':'loss')+'">'+(delta>0?'+':'−')+num(Math.abs(delta))+'</em>':''
    return '<div><dt>'+label+'</dt><dd>'+change+num(value)+unit+'</dd></div>'
  })
  const capped=next.capped.map(key=>PARAMETERS[key]+' · предел '+num(next.totals[key])+'%').join(' / ')
  return '<dl>'+body.join('')+'</dl>'+(capped?'<p class="warn">'+capped+'</p>':'')
}

export function place(c,item){
  const key=location(c,item.id)
  if(Object.hasOwn(HULLS,key))return HULLS[key].name
  return !key?'Склад B2':item.type==='drill'?'Три крепления':shipSpec(c).slots.find(s=>s.key===key)?.name??'В гнезде'
}

export function buyCard(c,item,slot,host,qty,filters){
  const module=item.type==='module'
  const total=item.price*qty,left=c.credits-total
  const own=c.items.filter(other=>other.kind===item.kind&&other.mk===item.mk&&
    other.sockets.length===item.sockets.length).length
  const allowed=accepts(slot,host,item)
  const info=module?moduleDetails(item):comparison(c,item,host)
  const variant=optionList('mk',module?'Класс':'Поколение',
    module?{1:'Класс I',2:'Класс II',3:'Класс III'}:{1:'Mk I',2:'Mk II',3:'Mk III'},filters.mk)+
    (module?'':optionList('sockets','Число гнёзд',{1:'1 гнездо',2:'2 гнезда',3:'3 гнезда',4:'4 гнезда'},filters.sockets))
  return '<div class="variant">'+variant+'</div>'+
    '<small>В собственности × '+own+' · '+(allowed?'Совместимо':'Выберите другой слот')+'</small>'+
    info+'<div class="order"><button data-qty="-1" '+(qty<=1?'disabled':'')+' aria-label="Уменьшить количество">−</button> × '+qty+
    '<button data-qty="1" '+(qty>=99?'disabled':'')+' aria-label="Увеличить количество">+</button><strong>'+money(total)+'</strong></div>'+
    '<p class="'+(left<0?'warn':'gain')+'">'+(left<0?'Не хватает '+money(-left):'Останется '+money(left))+'</p>'+
    '<button class="wide" data-op="buy" '+(left<0?'disabled':'')+'>Купить на склад</button>'
}
