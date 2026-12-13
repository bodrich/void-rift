import {shipSpec} from './fleet.js'
import {cargoUsed} from './cargo.js'

// Percentages are added to the equipment's generation before modifier caps.
export const CREW={
  irma:['Инженер Ирма Рен',180,'Ремонт узлов +10%','repair','service',10],
  tim:['Навигатор Тим Соль',150,'Торможение +8%','engine','brake',8],
  linda:['Мастер Линда Кей',210,'Время охлаждения бура −10%','drill','cooling',-10],
  neil:['Щитовик Нил Фор',200,'Восстановление щита +6%','shield','regen',6],
  rina:['Пилот Рина Таль',120,'Пополнение форсажа +5%','engine','recovery',5],
  arlie:['Пилот Арли Кей',140,'Управление +4%','engine','handling',4]
}
export const SKILLS={
  flight:['Пилотирование',['Торможение +5%','engine','brake',5],['Управление +4%','engine','handling',4],['Возврат форсажа +6%','engine','recovery',6]],
  trade:['Торговля',['Наценка −1 п. п.'],['Наценка ещё −1 п. п.'],['Прогноз убыточности рейса']],
  service:['Инженерия',['Ремонт узлов +5%','repair','service',5],['Задержка ремонта −5%','repair','delay',-5],['Нагрев бура −5%','drill','heat',-5]],
  survey:['Исследование',['Осмотр жилы +40 м'],['Ещё +40 м до 40 м/с'],['Срок обновления жилы на карте']]
}
const primary={
  rush:['Длинный рывок · форсаж +8%','engine','boost',8],
  freight:['Грузовой тормоз · торможение +10%','engine','brake',10],
  guard:['Резерв поля · восстановление щита +8%','shield','regen',8],
  relay:['Короткая стоянка · возврат форсажа +10%','engine','recovery',10],
  line:['Остывание · задержка щита −6%','shield','delay',-6],
  deep:['Раздельный теплоотвод · нагрев бура −8%','drill','heat',-8],
  veil:['Малый ход · управление +6% до 40 м/с','engine','handling',6],
  wing:['Дежурная смена · задержка ремонта −6%','repair','delay',-6]
}
const secondary={
  ray:['Управление','engine','handling'],forge:['Ремонт корпуса','repair','regen'],
  delta:['Торможение','engine','brake'],arc:['Восстановление щита','shield','regen'],
  pole:['Пополнение форсажа','engine','recovery']
}
export function trait(spec){
  if(!spec.project||spec.prototypeId)return
  const role=spec.project==='deep'&&!spec.drill?['Раздельный теплоотвод · ремонт узлов +8%','repair','service',8]:primary[spec.project]
  const yard=secondary[spec.yard.id]
  const pct={scout:1.5,frigate:2,corvette:2.5,cruiser:3,dreadnought:3.5}[spec.classId]
  return {role,bonus:[...yard,pct],label:role[0]+(spec.project==='freight'?' от '+Math.ceil(spec.capacity/2)+' мест':'')+
    ' · '+spec.yard.name+' / '+yard[0]+' +'+pct+'%'}
}
export function operational(c,type,player){
  if(type==='drill')return c.items?.some(i=>i.id===c.installed.port&&i.type==='drill')
  if(type==='engine'&&player&&(player.disabled||!player.engines.some(e=>e.hp>0)))return false
  return !!c.installed?.[type]
}
export function flightEffects(c,player){
  const s=shipSpec(c),t=trait(s),result={}
  const add=([,type,key,n])=>{
    if(!type||!operational(c,type,player))return
    const totals=result[type]??={}
    totals[key]=(totals[key]??0)+n
  }
  if(t&&operational(c,t.role[1],player)&&
    (s.project!=='freight'||cargoUsed(c)*2>=s.capacity)&&
    (s.project!=='veil'||!player||Math.hypot(player.vx,player.vz)<=2)){
    add(t.role);add(t.bonus)
  }
  for(const [id,person] of Object.entries(c.personnel?.crew??{})){
    if(person.ship===s.key&&Object.hasOwn(CREW,id))add(CREW[id].slice(2))
  }
  for(const key of c.personnel?.skills??[]){
    const effect=SKILLS[key.slice(0,-1)]?.[key.at(-1)]
    if(effect)add(effect)
  }
  return result
}
