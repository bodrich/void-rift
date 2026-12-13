// Stable order for the five shipyards in each row of names. Save keys use
// the English project and yard codes, never display names or a list index.
export const HULL_RARITIES=[
  {name:'Обычный',color:'#b7cee7',factor:1},
  {name:'Необычный',color:'#6bf5b7',factor:1.38},
  {name:'Редкий',color:'#60c6ff',factor:1.91},
  {name:'Эпический',color:'#cd9aff',factor:2.65},
  {name:'Легендарный',color:'#ffbe59',factor:3.7}
]

const yards=[
  {id:'ray',name:'Луч',paint:0x49caff,prow:'Игла',hp:-4,hold:0,turn:-6,thrust:5},
  {id:'forge',name:'Литейная',paint:0xff8328,prow:'Таран',hp:12,hold:-5,turn:5,thrust:-3},
  {id:'delta',name:'Дельта',paint:0x28e7bf,prow:'Вилка',hp:-7,hold:12,turn:3,thrust:0},
  {id:'arc',name:'Дуга',paint:0xc38aff,prow:'Серп',hp:4,hold:0,turn:-2,thrust:-4},
  {id:'pole',name:'Полюс',paint:0xff427a,prow:'Молот',hp:0,hold:5,turn:1,thrust:6}
]

// Widths at the forward shoulder, waist and rear flanks. The model and
// collision envelope use these same stations. All stat offsets are percent.
const projects=[
  {id:'rush',role:'Перехват',shape:[.26,.35,1.25],hp:-14,hold:-19,turn:-12,thrust:18,
    modules:'EESR',guns:2,pairs:0,tiers:[0,1,0,2,4]},
  {id:'freight',role:'Перевозка',shape:[.96,1.07,.97],hp:-8,hold:44,turn:14,thrust:-12,
    modules:'RESR',guns:1,pairs:-1,tiers:[0,0,2,3,1]},
  {id:'guard',role:'Оборона',shape:[1.27,1.04,.46],hp:29,hold:-11,turn:13,thrust:-13,
    modules:'SSRE',guns:1,pairs:0,tiers:[1,4,0,0,2]},
  {id:'relay',role:'Курьер',shape:[.18,1.16,.27],hp:-21,hold:23,turn:-7,thrust:13,
    modules:'ERES',guns:1,pairs:-1,tiers:[2,0,1,1,3]},
  {id:'line',role:'Прорыв',shape:[1.31,.23,.93],hp:10,hold:-24,turn:7,thrust:6,
    modules:'SERS',guns:2,pairs:1,tiers:[3,2,1,0,0]},
  {id:'deep',role:'Экспедиция',shape:[.69,.34,1.19],hp:11,hold:18,turn:8,thrust:-8,
    modules:'RRSE',guns:1,pairs:-1,tiers:[0,1,4,2,0]},
  {id:'veil',role:'Разведка',shape:[1.14,.4,.21],hp:-16,hold:6,turn:-16,thrust:3,
    modules:'ESER',guns:1,pairs:0,tiers:[1,3,0,2,1]},
  {id:'wing',role:'Сопровождение',shape:[.47,1.23,.86],hp:1,hold:-9,turn:-3,thrust:-2,
    modules:'SRER',guns:2,pairs:0,tiers:[2,0,3,1,0]}
]

const names={
  scout:[
    'Стриж Сапсан Ветер Искра Рывок', 'Вьюрок Ласточка Синица Зяблик Дрозд',
    'Шип Колибри Скворец Грач Сорокопут', 'Гонец Касатка Ливень Шмель Чиж',
    'Овод Оса Шершень Коготь Коршун', 'Филин Полярник Крачка Нырок Сова',
    'Шорох Сумрак Тень Призрак Отблеск', 'Чайка Сойка Щегол Сокол Беркут'
  ],
  frigate:[
    'Импульс Стрела Разряд Лавина Молния', 'Караван Баркас Вьюга Поток Транзит',
    'Рубеж Оплот Грань Порог Застава', 'Вестник Эстафета Экспресс Вираж Сигнал',
    'Натиск Буран Форсаж Азарт Порыв', 'Странник Пеленг Маяк Тропа Горизонт',
    'Мираж Роса Туман Полночь Закат', 'Вымпел Дозор Кильватер Спутник Орбита'
  ],
  corvette:[
    'Шквал Бора Сирокко Мистраль Бриз', 'Самородок Слиток Кварц Жила Старатель',
    'Гранит Базальт Титанит Кремень Обсидиан', 'Перекат Дрейф Стремнина Парус Прибой',
    'Раскол Гром Гейзер Магма Вулкан', 'Шельф Глубина Геолог Уступ Предел',
    'Лазурит Опал Аметист Янтарь Берилл', 'Лоцман Шкипер Фарватер Боцман Капитан'
  ],
  cruiser:[
    'Альтаир Вега Денеб Ригель Сириус', 'Орион Телец Эридан Арго Лебедь',
    'Цефей Дракон Персей Атлант Геркулес', 'Гермес Ирида Пегас Эол Икар',
    'Феникс Кентавр Гидра Грифон Циклоп', 'Одиссей Калипсо Эней Навигатор Аргонавт',
    'Андромеда Лира Кассиопея Ворон Змееносец', 'Кастор Поллукс Арктур Спика Капелла'
  ],
  dreadnought:[
    'Тайфун Ураган Циклон Торнадо Самум', 'Ковчег Колосс Левиафан Исполин Мамонт',
    'Бастион Цитадель Крепость Монолит Кронверк', 'Зенит Надир Апогей Перигей Эклиптика',
    'Катаклизм Сверхновая Затмение Разлом Квазар', 'Вечность Пустота Бесконечность Начало Космос',
    'Сингулярность Бездна Забвение Энтропия Хаос', 'Адмирал Маршал Регент Канцлер Консул'
  ]
}

const groups={E:'engine',S:'shield',R:'repair'}
const round=n=>Math.round(n*100)/100
const adjust=(n,percent)=>n*(100+percent)/100

export const capitalFrame=({key,classId=key})=>classId==='cruiser'||classId==='dreadnought'
export function designs(base){
  const heavy=capitalFrame(base)
  const maxWidth=base.key==='dreadnought'?2.91:3.39
  const keel={scout:1.15,frigate:1.62,corvette:1.81,cruiser:2.16,dreadnought:2.23}[base.key]
  const list=projects.flatMap((project,i)=>yards.map((yard,j)=>{
    const rarity=project.tiers[j],model=names[base.key][i].split(' ')[j]
    const key=[base.key,project.id,yard.id].join('-')
    const count=[1,2,2,3,4][rarity]+Number(rarity<3&&project.id==='deep')
    const modules=[...project.modules.slice(0,count)].map(code=>groups[code])
    const width=project.shape.map(v=>round(keel+(maxWidth-keel)*v/1.31))
    // Leave room for the socket behind each lip. On a tapered stern
    // the nacelle (2.77) can project beyond the last wing station.
    const rim=x=>Math.min(base.key==='dreadnought'?2.96:3.55,x+.14)
    const ports=[[rim(Math.max(width[0],heavy?2.25:1.68)),.18,-2.27,.18],
      [rim(Math.max(width[2],2.77)),.19,2.34,.21]]
    const guns=project.guns===1?[0]:base.guns.length===2?base.guns:[-.81,.81]
    let mounts=base.mounts
    if(heavy){
      const n=Math.min(4,(mounts.length-1)/2+project.pairs)
      const first=base.key==='cruiser'?-2.97:-4.16
      const rows=Array.from({length:n},(_,k)=>n===1?-2.48:first+(3.16-first)*k/(n-1))
      const pair=z=>[[-1.91,1.1,z],[1.91,1.1,z]]
      mounts=[...pair(rows[0]),[0,1.13,3.62],...rows.slice(1).flatMap(pair)]
    }
    const hp=project.hp+yard.hp,hold=project.hold+yard.hold,turn=project.turn+yard.turn
    const price=Math.round((base.price||650)*HULL_RARITIES[rarity].factor*
      (1.14+i*.015+guns.length*.045+count*.04)/10)*10
    return {key,classId:base.key,name:base.name+' «'+model+'»',model,role:project.role,price,
      scale:base.scale,size:base.size,drill:base.drill,guns,mounts,modules,rarity,yard,project:project.id,width,ports,
      hp:Math.round(adjust(base.hp,hp)),capacity:Math.round(adjust(base.capacity,hold)),
      thrust:round(adjust(base.thrust,project.thrust+yard.thrust)),turn:round(adjust(base.turn,turn)),
      lateral:round(adjust(base.lateral,-turn)),mass:round(adjust(base.mass,hp*.6+hold*.3)),
      sections:footprint(width,yard.id,heavy)}
  }))
  // A compact escort with its own silhouette and a single circular engine bay.
  // Keep the original project/yard grid and its save keys intact.
  if(base.key==='frigate'){
    const escort=projects.find(p=>p.id==='wing')
    list.push({
      key:'frigate-rocinante',classId:base.key,name:'Фрегат «Росинант»',model:'Росинант',
      aliases:['Россинант','Rocinante'],project:escort.id,role:escort.role,
      yard:yards.find(y=>y.id==='forge'),rarity:3,price:2400,scale:base.scale,
      hp:210,capacity:18,thrust:1.16,turn:3.08,lateral:1.03,mass:3.35,
      guns:base.guns,size:base.size,mounts:base.mounts,drill:base.drill,
      modules:['engine','shield','repair'],ringDrive:true,
      ports:[[2.18,.04,-1.58,.18],[1.96,.03,3.17,.19]],
      sections:[[-2.16,.76],[-1.57,.94],[-.83,.81],[-.16,1.02],[.68,1.06],
        [1.22,.95],[1.96,.77],[2.58,.62],[3.04,.47,.18],[3.04,.47,-.18]]
    })
  }
  return list
}

// Forebody and flanks are separate from the engine pods. Avoid inflating
// the entire swept hull to its widest point, especially through gate G1.
function footprint(width,yard,heavy){
  const pair=(z,x,r)=>[[z,r,x],[z,r,-x]]
  const nose={ray:.5,forge:1.04,delta:1.33,arc:1.66,pole:1.91}[yard]
  return [...pair(-2.37,1.005,.47),[-1.9,.94],
    ...width.map((w,i)=>[1.13-i*1.1,w*.505]),
    [1.96,heavy?1.1:.85],[2.75,.68],...pair(3.12,nose*.505-.24,.37)]
}
