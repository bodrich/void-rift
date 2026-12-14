import {patrolProjects} from './patrol-profiles.js'

export const ROOMS=15
export const GUARD_INTERVAL=3
export const isBoss=wave=>wave>0&&wave<=ROOMS&&wave%GUARD_INTERVAL===0
export const isGuard=wave=>isBoss(wave)&&wave<ROOMS
export const bossAt=(map,wave)=>isBoss(wave)?map.bosses[wave/GUARD_INTERVAL-1]:undefined

// A letter is local to its fleet. Every hull keeps its own silhouette,
// batteries, preferred distance and manoeuvre throughout the chapter.
// hp sets the wave-scaled budget, shield the fixed reserve. chapterShip
// splits their combined value between the live hull and shield.
function ship(projectId,hp,shield,xp,maneuver,range,guns,turrets=[]){
  const {name,classId}=patrolProjects[projectId]
  // Keep a fleet corvette longer than a frigate but shorter than a boss.
  const scale=classId==='corvette'?.98:undefined
  return {projectId,name,classId,scale,hp,shield,xp,maneuver,range,guns,turrets}
}
const boss=(hull,scale,pattern,phases)=>({...hull,scale,pattern,phases})
const phase=(at,pattern,changes={})=>({at,pattern,...changes})

export const CHAPTERS=[
  {
    name:'Разлом Атласа',system:'atlas',tint:'#68edff',recommendedPower:2700,finalReward:736,
    incomingDamage:[.72,.98,1.24,1.48,1.72],
    message:'Из дока B2 пришёл сигнал бедствия. Освободи коридор от патрулей и пробейся через блокаду Привратника.',
    warning:'Привратник вызывает прикрытие и перекрывает проход параллельными залпами.',
    fleet:{
      a:ship('SA1',68,6,3,'weave',8,['pulse']),
      b:ship('SA2',86,8,4,'pass',6,['gatling']),
      c:ship('SA3',104,10,5,'rush',1.6,['cutter']),
      d:ship('FA4',145,18,7,'screen',9,['gatling'],['bullet','bullet']),
      e:ship('FA5',168,20,8,'kite',15,['pulse'],['missile','bullet']),
      f:ship('CA6',250,32,11,'broadside',10,['flak','flak'],['bullet','bullet','laser'])
    },
    bosses:[
      boss(ship('CA10',425,38,16,'press',7,['gatling','gatling'],['bullet','bullet']),1.08,'fork',[
        phase(.5,'fan',{maneuver:'rush'})]),
      boss(ship('CA20',560,54,20,'broadside',11,['pulse','pulse'],['missile','bullet','bullet']),1.16,'tracks',[
        phase(.58,'cross',{support:'aa'})]),
      boss(ship('LA30',740,72,24,'kite',15,['plasma'],['laser','laser','bullet']),1.09,'cross',[
        phase(.55,'tracks',{shield:.8,maneuver:'press',range:10})]),
      boss(ship('LA40',910,90,28,'screen',10,['pulse','flak'],['bullet','missile','bullet','bullet','bullet']),1.18,'fan',[
        phase(.67,'ring',{support:'b'}),phase(.33,'fork',{maneuver:'pass',haste:1.25})]),
      boss(ship('LA50',1490,125,36,'press',12,['plasma','plasma'],['laser','bullet','missile','bullet','bullet']),1.38,'tracks',[
        phase(.7,'cross',{support:'ab'}),phase(.42,'ring',{shield:.75,maneuver:'broadside'}),
        phase(.2,'wall',{maneuver:'press',range:6,haste:1.35})])
    ],
    rooms:[
      'aa','ab','B',
      'ca','db','B',
      'ea','dcb','B',
      'fa','eda','B',
      'fdb','fecc','B'
    ]
  },
  {
    name:'Кольца Сольвейга',system:'solveig',tint:'#85fff0',recommendedPower:4400,finalReward:847,
    incomingDamage:[1.4,1.56,1.72,1.88,2],
    message:'В ледяных кольцах исчезла эскадра связи. Пройди сквозь строй перехватчиков и отключи ретранслятор Белой тени.',
    warning:'Белая тень дважды восстанавливает барьер. Уходи в просветы между лучами.',
    fleet:{
      a:ship('SS1',83,16,3,'rush',2.2,['cutter']),
      b:ship('SS2',92,23,4,'weave',11,['pulse','pulse']),
      c:ship('SS3',114,28,5,'orbit',7,['flak']),
      d:ship('FS4',162,38,7,'kite',14,['beam'],['laser','laser']),
      e:ship('FS5',198,42,8,'pass',5,['cutter','cutter'],['bullet','laser','bullet']),
      f:ship('CS6',277,66,11,'screen',12,['pulse','pulse'],['laser','laser','missile'])
    },
    bosses:[
      boss(ship('CS10',630,90,16,'weave',11,['pulse','pulse'],['laser','laser']),1.1,'split',[
        phase(.55,'cross',{shield:1,maneuver:'orbit'})]),
      boss(ship('CS20',830,108,20,'pass',3,['cutter','cutter'],['bullet','bullet','laser']),1.11,'fan',[
        phase(.66,'fork',{haste:1.25}),phase(.3,'wheel',{maneuver:'rush'})]),
      boss(ship('LS30',1050,140,24,'screen',13,['beam'],['laser','missile','laser']),1.08,'wheel',[
        phase(.6,'split',{support:'bc'}),phase(.3,'tracks',{shield:1})]),
      boss(ship('LS40',1360,155,28,'orbit',12,['pulse','beam'],['laser','laser','bullet','laser','laser']),1.16,'cross',[
        phase(.64,'lattice',{maneuver:'kite',shield:.6}),phase(.31,'ring',{support:'aa',haste:1.3})]),
      boss(ship('LS50',2030,215,36,'kite',14,['beam','beam'],['laser','laser','missile','laser','laser']),1.36,'split',[
        phase(.74,'lattice',{shield:1}),phase(.48,'wheel',{maneuver:'orbit',support:'bb'}),
        phase(.24,'eclipse',{shield:1,maneuver:'press',range:9,haste:1.3})])
    ],
    rooms:[
      'bab','cc','B',
      'da','eb','B',
      'ec','dab','B',
      'fb','ed','B',
      'fac','fed','B'
    ]
  },
  {
    name:'Сердце Киновари',system:'cinnabar',tint:'#ffa065',recommendedPower:5800,finalReward:954,
    incomingDamage:[1.38,1.46,1.52,1.58,1.66],
    message:'Крейсеры Киновари перекрыли последний переход. Выведи из строя Красного карлика и открой обратный путь.',
    warning:'Красный карлик выпускает две группы прикрытия. На последней фазе укрывайся за астероидами.',
    fleet:{
      a:ship('SK1',116,12,3,'pass',4,['flak','flak']),
      b:ship('SK2',135,14,4,'press',8,['gatling','gatling']),
      c:ship('FK3',177,26,6,'rush',2,['cutter'],['bullet','bullet']),
      d:ship('FK4',210,34,8,'weave',13,['plasma'],['laser','bullet']),
      e:ship('CK5',288,42,10,'broadside',10,['gatling','flak'],['bullet','laser','missile']),
      f:ship('CK6',346,54,12,'kite',16,['plasma','pulse'],['missile','bullet','bullet'])
    },
    bosses:[
      boss(ship('CK10',825,70,16,'rush',4,['flak','cutter'],['bullet','bullet','missile']),1.07,'fork',[
        phase(.63,'ring',{maneuver:'pass'}),phase(.3,'fan',{haste:1.35})]),
      boss(ship('CK20',1040,95,20,'broadside',12,['plasma','gatling'],['laser','missile','bullet']),1.18,'wall',[
        phase(.6,'tracks',{support:'ac'}),phase(.3,'cross',{maneuver:'press',range:7})]),
      boss(ship('LK30',1300,125,24,'press',9,['plasma','plasma'],['bullet','bullet','laser','bullet','bullet']),1.11,'ring',[
        phase(.65,'wheel',{shield:1}),phase(.36,'furnace',{maneuver:'rush',haste:1.2})]),
      boss(ship('LK40',1710,155,28,'kite',16,['beam','plasma'],['missile','missile','bullet','laser','laser']),1.2,'lattice',[
        phase(.7,'wall',{support:'d'}),phase(.4,'split',{maneuver:'broadside',support:'ab'})]),
      boss(ship('LK50',2710,220,36,'press',12,['plasma','beam'],['laser','missile','laser','missile','laser']),1.42,'furnace',[
        phase(.73,'wall',{support:'ab'}),phase(.46,'eclipse',{support:'dc',maneuver:'orbit'}),
        phase(.21,'nova',{maneuver:'press',range:8,haste:1.4})])
    ],
    rooms:[
      'acb','db','B',
      'caa','eb','B',
      'dc','eca','B',
      'fba','edc','B',
      'eec','fdbb','B'
    ]
  }
]

for(const map of CHAPTERS){
  map.boss=map.bosses.at(-1).name
  // Each regular wave earns one level. Count guaranteed kills only, so
  // skipping a boss phase never costs a level or its separate bonus pick.
  map.levels=[]
  let xp=0
  for(const [i,formation] of map.rooms.entries()){
    for(const code of formation)xp+=(code==='B'?bossAt(map,i+1):map.fleet[code]).xp
    if(!isBoss(i+1))map.levels.push(xp)
  }
}
