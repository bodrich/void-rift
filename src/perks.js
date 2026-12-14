import {encounterRandom} from './sector.js'

export const FIELD_RADIUS=12 // 240 m
export const TIERS={
  common:{name:'Обычный',weight:50},
  rare:{name:'Редкий',weight:30},
  epic:{name:'Эпический',weight:15},
  legendary:{name:'Легендарный',weight:5}
}
const card=(tier,name,description,repeat=false)=>({tier,name,description,repeat})
export const PERKS={
  reflect:card('common','Отражатель','Снаряд турели отскакивает от астероида один раз, сохраняя 70% урона.'),
  charge:card('common','Урон +5%','Увеличивает урон всех атак фрегата.',true),
  hull:card('common','ХП +5%','Повышает максимальную прочность корпуса.',true),
  speed:card('common','Скорость +5%','Ускоряет полёт, боковой ход и форсаж.',true),
  glide:card('common','Скольжение','На форсаже скользишь вдоль астероида. Боковая тяга +20% на 2 с. Повтор через 5 с.'),
  twin:card('rare','Спаренный канал','Курсовое орудие выпускает два параллельных заряда по 65% урона.'),
  ricochet:card('rare','Рикошет','Турель наносит 50% урона второй цели в радиусе 180 м. Против одиночной цели +15% урона по щиту.'),
  heavy:card('rare','Тяжёлый импульс','Курсовой залп шире на 40%, урон +25%, темп −12%. Отталкивает лёгкие цели.'),
  split:card('rare','Расщепитель','При ударе о корпус снаряд турели даёт 3 осколка по 20% урона.'),
  thermal:card('rare','Термозаряд','Попадание в корпус поджигает цель на 3 с. Огонь наносит 5 урона в секунду.'),
  chain:card('rare','Цепной разряд','При попадании в щит разряд наносит 16 урона соседней цели или самому щиту. Раз в 0,7 с.'),
  cryo:card('rare','Криозаряд','Курсовой залп на 2 с замедляет цель на 35%, босса — на 20%. Повтор по той же цели через 5 с.'),
  focus:card('rare','Дальний фокус','Урон курсового залпа растёт с дистанцией. До +35% на 440 м или на пределе дальности.'),
  rush:card('epic','Боевой разгон','Форсаж от 0,5 с даёт +20% к урону турелей на 3 с. Повтор через 6 с.'),
  fan:card('epic','Веер','Курсовой залп даёт два боковых импульса по 12 урона под углами ±22°. Повтор через 0,8 с.'),
  belt:card('epic','Скоростная лента','Турели бьют на 40% чаще, но на 15% слабее. Разброс растёт.'),
  wings:card('epic','Световые крылья','Каждый пятый курсовой залп выпускает две световые дуги и наносит на 60% больше урона.'),
  field:card('epic','Вязкое поле',`В радиусе ${FIELD_RADIUS*20} м вражеские снаряды замедляются на 30%, корабли — на 15%. На лучи не действует.`),
  multi:card('legendary','Мультивыстрел','Через 0,18 с курсовое орудие повторяет залп в том же направлении с 50% урона.'),
  doubleDamage:card('legendary','Урон +100%','Удваивает урон всех атак с учётом собранных бонусов.'),
  doubleHull:card('legendary','ХП +100%','Удваивает текущую и максимальную прочность корпуса.')
}

export const level=(run,key)=>run?.picks.filter(p=>p===key).length??0
const pools=Object.entries(TIERS).map(([tier,{weight}])=>({
  weight,keys:Object.keys(PERKS).filter(id=>PERKS[id].tier===tier)
}))

// A ship without a course weapon only gets applicable skills.
const gunOnly=new Set(['twin','heavy','cryo','focus','fan','wings','multi'])
export function offer(run){
  const random=encounterRandom(run.seed,'supply/'+run.room)
  const available=pools.map(({weight,keys})=>({
    weight,keys:keys.filter(id=>(!run.noGun||!gunOnly.has(id))&&(PERKS[id].repeat||!run.picks.includes(id)))
  }))
  const result=[]
  // Draw rarity first. Only exhausted tiers lose their weight. The three
  // repeatable perks guarantee a full hand even at the end of a long run.
  while(result.length<3){
    const active=available.filter(p=>p.keys.length)
    let roll=random()*active.reduce((sum,p)=>sum+p.weight,0)
    const {keys}=active.find(p=>(roll-=p.weight)<0)
    result.push(...keys.splice(Math.floor(random()*keys.length),1))
  }
  return result
}

export function applyPerks(gear,run){
  const has=id=>run.picks.includes(id)
  const power=(1+.05*level(run,'charge'))*(has('doubleDamage')?2:1)
  gear.perks=new Set(run.picks)
  gear.power=power
  gear.hullFactor=(1+.05*level(run,'hull'))*(has('doubleHull')?2:1)
  gear.engine.speed*=1+.05*level(run,'speed')
  for(const t of gear.turrets){
    if(t.empty)continue
    t.damage*=power
    if(has('belt')){
      t.damage*=.85
      t.interval/=1.4
    }
  }
  if(gear.gun.empty)return
  gear.gun.damageFactor*=power*(has('heavy')?1.25:1)
  if(has('heavy'))gear.gun.rateFactor=.88
}
