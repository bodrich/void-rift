import {BY_ID} from './sector.js'
import {inAtlas,dockId,gap} from './quest-signals.js'
import {freeSpace,takeMaterials} from './trade.js'

export const addresses={atlas:'Атлас',solveig:'Сольвейг',cinnabar:'Киноварь'}
export const chapter=['Отблеск','Пустое гнездо','Возвратная катушка','Холодный пуск','Две тени','Обратный адрес','Открытая линия']
export const epilogue=c=>c.quests?.cases.Q024?.status==='done'
export function extras(c){
  return c.extras??={reserved:0,gate:{proofs:[],seals:[]},contracts:[],pending:[]}
}
export function reserveCargo(x){
  x.reserved=x.gate.seals.reduce((n,s)=>n+s.volume,0)+(x.contract?.kind==='cargo'?4:0)
}
const component={
  coil:{id:'G1-P5-01',name:'Возвратная катушка',volume:2},
  converter:{id:'G1-B3-01',name:'Преобразователь',volume:2},
  lens:{id:'G1-B1-01',name:'Фазовая линза',volume:1}
}
export function gateScript(c){
  const left=c.quests?.cases.Q022?.choices.lights==='left'
  return [
    [0,'B1','Сев сохранил ваш сигнал Q022. Вычтите собственную волну из двух дорожек.',
      {left:'Янтарная · левый борт',right:'Лазурная · правый борт'},left?'left':'right'],
    [1,'G1','Северная ферма. У гнезда след электрической дуги и обрыв питания.',
      {power:'Гнездо преобразователя',phase:'Гнездо линзы'},'power',0,-30],
    [1,'G1','Южная ферма. На опоре остались два коаксиальных кольца.',
      {power:'Гнездо преобразователя',phase:'Гнездо линзы'},'phase',0,30],
    [2,'P5','Ведомость конвейера · А — питание, Б — приём. Найдите линию от приёмника обратно к входу.',
      {a:'А → Б',b:'Б → А'},'b',8,0],
    [2,'P5','Сервисный люк · удерживайте захват 2 с рядом с катушкой. Пломба занимает два места.',
      null,'capture',15,4],
    [3,'B3','Мастер принимает катушку. Вложите два сплава или включите секции от самой горячей к самой холодной.',
      {alloy:'Передать два сплава',cool:'II · 91° → III · 63° → I · 40°',heat:'I · 40° → III · 63° → II · 91°'},['alloy','cool']],
    [4,'P2','Контуры расходятся на шесть делений. Поворот на один градус сдвигает каждый из них на одно деление навстречу другому.',
      {two:'2°',three:'3°',six:'6°'},'three',6,-4],
    [4,'B1','В лаборатории отлили линзу по замерам купола. С преобразователем потребуется три места.',
      {take:'Получить линзу под пломбой'},'take'],
    [5,'G1','Северное гнездо · разрыв силовой линии.',{converter:'Установить преобразователь',lens:'Установить линзу'},'converter',0,-30],
    [5,'G1','Южное гнездо · ось фазового сдвига.',{lens:'Установить линзу'},'lens',0,30],
    [5,'G1','Смене на B4 нужен запрос на подключение. Убедитесь, что оба узла установлены.',
      {line:'B4 · Подключить дежурную линию'},'line',-18,0],
    [5,'G1','Дежурная линия открыта. Длительности сигнала зонда · ▪ ▬ ▪',
      {send:'Отправить зонд'},'send',-18,0],
    [5,'G1','Зонд передал ▪ ▬ ▪. Удалённый маяк инвертирует каждый импульс. Выберите ответ.',
      {a:'I · ▪ ▬ ▪',b:'II · ▬ ▬ ▪',c:'III · ▬ ▪ ▬'},'c',-18,0],
    [6,'G1','Зонд подтвердил свободный выход и обратный канал. Выберите адрес. Смена адреса бесплатна.',
      {solveig:'Сольвейг',cinnabar:'Киноварь'},['solveig','cinnabar'],-18,0]
  ]
}
const match=(step,value)=>Array.isArray(step[4])?step[4].includes(value):step[4]===value
const sealAt=n=>n===5?['coil']:n>=6&&n<8?['converter']:n===8?['converter','lens']:n===9?['lens']:[]
export function gateTarget(g){
  const c=g.campaign
  if(!epilogue(c))return
  const index=c.extras?.gate.proofs.length??0
  const step=gateScript(c)[Math.min(13,index)],remote=!inAtlas(c)
  const o=remote?g.points.find(v=>v.type==='gate'):BY_ID[step[1]]
  if(!o)return
  const pos=o.type==='station'?o.approach:{x:o.x+(remote?-18:step[5]??0),z:o.z+(remote?0:step[6]??0)}
  const close=o.type==='station'?dockId(c)===o.id:!c.docked&&gap(g.player,pos)<=10
  return {o,pos,step,index,close,remote}
}
export function gateAction(g,index,value){
  const c=g.campaign,target=gateTarget(g)
  if(!target||index!==target.index||!target.close)return 'Вернитесь к отмеченному узлу'
  const {step,remote}=target,x=extras(c),gate=x.gate
  if(index===14){
    const local=c.frontier?.[c.system]
    if(local?.mission&&!local.mission.closed){
      if(value!=='handoff')return 'Завершите экспедицию или передайте её диспетчеру.'
      local.mission=null
      g.frontierHold=0
      if(/^[SK]F\d+$/.test(g.target?.id)){g.target=null;g.autopilot=null}
      return ''
    }
    if(!remote&&['solveig','cinnabar'].includes(value)){gate.address=value;return ''}
    if(value!=='jump'||!g.jumpSystem)return 'Нет подтверждения пульта'
    if(x.contract?.kind==='escort'||Object.values(c.quests.cases).some(r=>r.convoy&&r.status==='active'))
      return 'Завершите сопровождение или передайте вахту диспетчеру.'
    return g.jumpSystem(remote?'atlas':gate.address)??''
  }
  if(remote||!match(step,value))return 'Сигналы не совпали. Повторите только этот замер.'
  if(index===3&&!c.quests.contacts.includes('P5'))return 'Сначала откройте архив P5.'
  if(index===4&&(g.gateHold??0)<2-1e-7)return 'Удерживайте луч у люка.'
  if(freeSpace(c)-(g.mining?.reserved??0)<(index===4?2:index===7?1:0))return 'Недостаточно места в трюме.'
  if(value==='alloy'&&!takeMaterials(c,{alloy:2}))return 'Нет двух свободных сплавов. Можно пройти испытание.'
  gate.proofs.push(value)
  gate.seals=sealAt(index+1).map(k=>({...component[k]}))
  reserveCargo(x)
  if(index===13)gate.address=value
  return ''
}
export function gateStep(g,dt,input){
  if(g.campaign.extras?.gate.proofs.length!==4||!inAtlas(g.campaign))return
  if(!input.capture||input.lootId||input.boost||g.questHold?.lock||g.mining?.lock||!gateTarget(g)?.close){
    g.gateHold=0;return
  }
  if(g.mining)g.mining.held=true
  g.gateHold=(g.gateHold??0)+dt
  if(g.gateHold<2-1e-7)return
  const error=gateAction(g,4,'capture')
  g.gateHold=0
  g.questChanged?.(error||'Катушка под пломбой',error?'Освободите два места':'Следующий узел · B3')
}
export function validGate(c){
  const x=c.extras
  if(!x)return inAtlas(c)
  const gate=x.gate,script=gateScript(c)
  if(!Array.isArray(gate?.proofs)||gate.proofs.length>14||!Array.isArray(gate.seals)||
    gate.proofs.length&&!epilogue(c)||!gate.proofs.every((v,i)=>match(script[i],v)))return false
  const expected=sealAt(gate.proofs.length)
  if(gate.seals.length!==expected.length||!expected.every((k,i)=>Object.entries(component[k]).every(([key,v])=>gate.seals[i][key]===v)))return false
  if(gate.proofs.length<14?gate.address!==undefined||!inAtlas(c):!['solveig','cinnabar'].includes(gate.address))return false
  return x.reserved===gate.seals.reduce((sum,s)=>sum+s.volume,0)+(x.contract?.kind==='cargo'?4:0)
}
