// The same effects feed previews, installed equipment and the flight simulation.
// Values are class II percentages. Sum half-percent units before rounding or
// limiting so changing socket order cannot change a stat.
const definitions=[
  ['power','Усилитель мощности','weapon',{damage:10}],
  ['cycle','Ускоритель цикла','weapon',{rate:12}],
  ['coolant','Система охлаждения','weapon',{heat:-15}],
  ['sink','Теплоотвод','weapon',{cooling:-15}],
  ['optics','Фокусирующая оптика','weapon',{range:15}],
  ['stabilizer','Стабилизатор','weapon',{spread:-20}],
  ['drive','Привод наведения','weapon',{turn:20}],
  ['capacitor','Энергетический конденсатор','weapon',{energy:15}],
  ['disruptor','Импульсный усилитель','weapon',{shield:20}],
  ['piercing','Бронебойный модуль','weapon',{hull:20}],
  ['overload','Модуль перегрузки','weapon',{damage:25,heat:30}],
  ['storage','Накопитель','shield',{capacity:15}],
  ['regenerator','Регенератор','shield',{regen:20}],
  ['restart','Быстрый запуск','shield',{delay:-15}],
  ['density','Уплотнение поля','shield',{protection:-8}],
  ['reinforce','Форсированный контур','shield',{capacity:30,regen:-20}],
  ['throttle','Регулятор тяги','engine',{thrust:15}],
  ['cruise','Маршевый ускоритель','engine',{speed:8}],
  ['maneuver','Маневровый контроллер','engine',{handling:12}],
  ['reservoir','Форсажный накопитель','engine',{boost:20}],
  ['recovery','Система рекуперации','engine',{recovery:20}],
  ['braking','Тормозной контроллер','engine',{brake:20}],
  ['nanites','Ремонтные наниты','repair',{regen:20}],
  ['service','Сервисный контроллер','repair',{service:20}],
  ['startup','Ускоренный запуск','repair',{delay:-15}],
  ['emergency','Аварийное восстановление','repair',{emergency:35}]
]
export const MODULES=definitions.map(([kind,name,group,effects])=>({
  kind,name,group,effects,type:'module',color:0xb592ff
}))
export const PARAMETERS={
  damage:'Урон',rate:'Частота',heat:'Нагрев',cooling:'Охлаждение',range:'Дальность',
  spread:'Разброс',turn:'Наведение',energy:'Энергия',shield:'Урон щиту',hull:'Урон корпусу',
  capacity:'Ёмкость',regen:'Восстановление',delay:'Задержка',protection:'Входящий урон',thrust:'Ускорение',
  speed:'Скорость',handling:'Управление',boost:'Форсаж',recovery:'Возврат форсажа',brake:'Торможение',
  service:'Ремонт узлов',emergency:'Ремонт при корпусе < 30%'
}
const modules=new Map(MODULES.map(m=>[m.kind,m]))
export function compatible(item,mod){
  const m=modules.get(mod?.kind)
  if(!item||!m||item.empty)return false
  if(m.group!=='weapon')return m.group===item.type
  if(item.type==='drill')return ['optics','coolant','sink'].includes(m.kind)
  if(!['turret','gun'].includes(item.type))return false
  const beam=['beam','cutter'].includes(item.kind)
  switch(m.kind){
    case 'cycle':return !beam
    case 'overload':case 'coolant':case 'sink':return ['gatling','laser'].includes(item.kind)
    case 'stabilizer':return item.type==='turret'||['gatling','flak','swarm'].includes(item.kind)
    case 'drive':return item.type==='turret'
    case 'capacitor':return beam
    case 'disruptor':return item.kind!=='emp'
    default:return true
  }
}

const limits={heat:-70,spread:-70,delay:-70,cooling:-70,protection:-40}
export function modifiers(item,parts,perks){
  const totals={...perks}
  for(const part of parts){
    if(!compatible(item,part))continue
    for(const [key,value] of Object.entries(modules.get(part.kind).effects)){
      totals[key]=(totals[key]??0)+value*part.mk/2
    }
  }
  const capped=[]
  for(const [key,minimum] of Object.entries(limits)){
    if(totals[key]<minimum){totals[key]=minimum;capped.push(key)}
  }
  return {totals,capped}
}

export function modified(model,item,parts,perks){
  const {totals,capped}=modifiers(model,parts,perks)
  const factor=key=>(100+(totals[key]??0))/100
  const rank=item.mk-1
  const result={...model,id:item.id,level:item.mk,mk:item.mk,rarity:rank,totals,capped}
  switch(model.type){
    case 'turret':case 'gun':{
      Object.assign(result,{
        damageFactor:factor('damage'),rateFactor:factor('rate'),rangeFactor:factor('range'),
        spreadFactor:factor('spread'),turnFactor:factor('turn'),heatFactor:factor('heat'),
        coolingFactor:factor('cooling'),energyFactor:factor('energy'),
        hullBonus:factor('hull'),shieldBonus:factor('shield')
      })
      if(model.type==='gun'){
        result.damageFactor*=1+.16*rank
        break
      }
      result.color=[0x49ddff,0xb18aff,0xffb552][rank]
      result.damageLevel=item.mk
      result.rateLevel=item.mk
      if(model.kind==='laser'){
        result.damage=[10,12,14][rank]*factor('damage')
        result.interval=1/([8,9,10][rank]*factor('rate'))
        result.heatPerShot=factor('heat')/[24,21,28][rank]
        result.cooling=[3,3.2,2.7][rank]*factor('cooling')
      }else{
        result.damage=model.damage*(1+.16*rank)*factor('damage')
        result.interval=model.interval/(1+.06*rank)/factor('rate')
      }
      break
    }
    case 'drill':
      result.range=[12,14.5,17][rank]*factor('range')
      result.seconds=[5,4.2,3.6][rank]
      result.heatFactor=factor('heat')
      result.coolingFactor=factor('cooling')
      break
    case 'shield':
      result.capacity=model.capacity*(1+.12*rank)*factor('capacity')
      result.regen=model.regen*(1+.1*rank)*factor('regen')
      result.delay=model.delay*factor('delay')
      result.protection=factor('protection')
      break
    case 'engine':
      for(const key of ['thrust','speed','handling'])result[key]=model[key]*(1+.07*rank)*factor(key)
      result.boost=3.5*factor('boost')
      result.recovery=.53*factor('recovery')
      result.brake=factor('brake')
      break
    case 'repair':
      result.regen=model.regen*(1+.25*rank)*factor('regen')
      result.service=model.regen*(1+.25*rank)*factor('service')
      result.emergency=factor('emergency')
      result.delay=model.delay*factor('delay')
      break
  }
  return result
}
