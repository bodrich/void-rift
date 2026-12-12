// Puzzles store a replayable input tape. The same reducer drives the board,
// the step-by-step navigator, validation on load and the acceptance tests.
export const ARCHIVES=Object.fromEntries([
  ['Последняя лампа','Зажгите архив и шлюз. В сети всего четыре деления.',
    'Начните с угла у кормы. Замкните разрыв, оставьте прожектор без питания.',
    '02:14:36 · Спуск капсулы № 9. «Шлюз оставили гореть. Вдруг они ещё вернутся».'],
  ['Два солнца','Проведите один луч к треугольнику. Отсеките двойное отражение.',
    'Шторки действуют независимо. Сначала направьте свет от ближнего зеркала ко второму.',
    'Лёд · Опыт 17.04. На каждом кадре два солнца, на настиле лишь одна тень. Дата подтверждена.'],
  ['Место встречи','Задайте две оси от кормы к носу и выберите квадрат поиска.',
    'Метка • обозначает корму, ▸ — нос. У восточного корпуса вмятина. Сверьте его с обломками.',
    '314-К · Три буксира довернули к четвёртому. В журнале манёвров его зовут «Ласточка».'],
  ['Ответный такт','На каждой доле нужен ровно один знак. Нижний шов повторяет верхний с задержкой.',
    'Сначала расставьте нижние ромбы. Оставшиеся такты отдайте среднему шву.',
    'Расшифровка · «Ласточка, я слышу вас». Три шва отвечали на один позывной.'],
  ['Сортировочная смена','Доставьте архив в приёмник. Стекло должно уцелеть, лом идёт в пресс.',
    'Боковой выход откроется позже. В кармане помещается один ящик.',
    'Смена 08 · Ковш остановился по команде живого оператора. Кассета пролежала в приёмнике шесть лет.'],
  ['Нулевая точка','Совместите метки на три шага подряд. Пунктиром показан прогноз.',
    'Уравняйте шаг дуг, затем совместите фазы. Можно делать по одному шагу вручную.',
    'Поправка часов · Событие одно. На внешней дуге сигнал приходит на один такт позже.'],
  ['Четвёртая тень','Подберите фрагмент арки и совместите его тени спереди и сверху.',
    'Штриховка обозначает пустой участок отпечатка. Сверьте вырез на виде сверху.',
    'Контур замкнут · Арка указывала направление к причалу задолго до постройки станции.'],
  ['Последняя передача','Выложите четыре сообщения по порядку. Поместите дубль в «Повтор».',
    'Часы терминала и рации не совпадают. Сверяйте заряд, состояние люка и обрыв слова.',
    'Эхо · Закрытие, сброс питания, ручной вызов и ответ буксира. За голосом диспетчера слышно девятое имя.']
].map(([name,goal,hint,record],i)=>['P'+(i+1),{name,goal,hint,record}]))

export const messages=[
  ['02:13:18','Люк закрыт','92%','Эхо · Отсек герметичен.'],
  ['02:13:23','Люк закрыт','12%','Эхо · Сброс питания!'],
  ['02:12:04','Ручной режим','11%','Эхо · Откр… [шум 31] Чай остыл.'],
  ['02:12:09','Люк открыт','10%','Буксир · Вызов принят.'],
  ['02:18:04','Ручной режим','11%','Эхо · Откр… [шум 31] Чай остыл.']
]
export const destinations=['Карман','Пресс','Приёмник','Боковой выход']
export const axes=[[[48,112],[144,112]],[[248,191],[248,148]],[[398,37],[398,77]]]
export const sectors=alt=>alt?[[398,112],[248,54],[248,112]]:[[248,112],[398,112],[248,54]]
const origin=(id,alt)=>({
  P1:{elbow:alt?1:3,rail:1,bridge:0,branch:2},
  P2:{first:0,second:alt?0:1,main:1,ghost:1},
  P3:{lines:[0,0,0],pin:-1,area:-1,photo:0},
  P4:{mid:0,bottom:0},
  P5:{queue:alt?[1,0,2]:[0,1,2],pocket:false,bin:false,glass:false,read:false,step:1,route:0},
  P6:{phase:alt?4:9,rate:alt?1:2,time:0,aligned:0},
  P7:{piece:0,x:0,y:0,locked:0},
  P8:{order:[],duplicate:-1}
})[id]
export function createPuzzle(id,alt=false){
  return {version:1,id,alt,actions:[],errors:0,hints:0,solved:false}
}
export function circuit(s){
  const rail=s.elbow===0&&s.rail===0
  const archive=rail&&s.bridge===1,gate=rail&&s.branch!==2,spot=rail&&s.branch!==0
  return {rail,archive,gate,spot,load:2*archive+2*gate+Number(spot)}
}
export function optics(s,alt){
  const across=!!s.main&&s.first===(alt?2:1)
  return {across,hit:across&&s.second===(alt?1:2),ghost:!!s.ghost}
}
export function intersection(s){
  const active=s.lines.map((dir,i)=>dir?i:-1).filter(i=>i>=0)
  if(active.length!==2)return null
  const [[a,b],[c,d]]=active.map(i=>s.lines[i]===1?axes[i]:[...axes[i]].reverse())
  const x=b[0]-a[0],y=b[1]-a[1],u=d[0]-c[0],v=d[1]-c[1],cross=x*v-y*u
  if(!cross)return null
  const t=((c[0]-a[0])*v-(c[1]-a[1])*u)/cross
  const k=((c[0]-a[0])*y-(c[1]-a[1])*x)/cross
  if(t<1||k<1)return null
  return [a[0]+t*x,a[1]+t*y]
}
export const beat=(alt,i)=>i%3===0?0:i%3===(alt?2:1)?2:1
export const mod=n=>(n%12+12)%12
export const spin=alt=>alt?-1:1
export const phaseGap=(s,alt,n=0)=>mod(s.phase+(s.rate-spin(alt))*(s.time+n))
const parts=[
  [[0,0,0],[0,1,0],[0,2,0],[1,2,0],[2,2,0],[0,2,1],[0,2,2]],
  [[0,0,0],[0,1,0],[0,2,0],[1,2,0],[2,2,0],[1,2,1],[1,2,2]],
  [[0,0,0],[0,1,0],[1,1,0],[1,2,0],[2,2,0],[2,2,1],[2,2,2]]
]
export function voxels({piece,x,y}){
  return parts[piece].map(([a,b,c])=>{
    for(let i=0;i<x;i++)[b,c]=[2-c,b]
    for(let i=0;i<y;i++)[a,c]=[c,2-a]
    return [a,b,c]
  })
}
export const shadows=s=>[1,2].map(axis=>voxels(s).reduce((mask,p)=>mask|1<<(p[0]+p[axis]*3),0))
export const targetShadow=alt=>shadows(alt?{piece:2,x:1,y:3}:{piece:1,x:0,y:2})

const cycle=(s,key,n)=>s[key]=(s[key]+1)%n
function change(id,s,a,alt){
  switch(id){
    case 'P1':
      if(a===0)cycle(s,'elbow',4)
      if(a===1){if(alt)return 'Секция заклинила. Поставьте вторую перемычку.';cycle(s,'rail',2)}
      if(a===2)cycle(s,'bridge',2)
      if(a===3)cycle(s,'branch',3)
      if(a===4){if(!alt)return 'Нет запасной перемычки';cycle(s,'rail',2)}
      break
    case 'P2':cycle(s,['first','second','main','ghost'][a],a<2?3:2);break
    case 'P3':
      if(a<6){
        const axis=a>>1
        if(s.pin<0||s.pin>>1!==axis)s.pin=a
        else{
          s.lines[axis]=s.pin===a?0:s.pin%2?-1:1
          s.pin=-1
        }
      }else if(a<9)s.area=a-6
      else if(a===9)cycle(s,'photo',2)
      else{s.lines=[0,0,0];s.pin=-1}
      break
    case 'P4':s[a<6?'mid':'bottom']^=1<<(a%6);break
    case 'P5':{
      if(a<4){s.route=a;break}
      if(s.route===3){
        if(s.step<(alt?3:4))return 'Боковой выход закрыт до шага '+(alt?3:4)+'.'
        if(!s.pocket)return 'В кармане нет стекла.'
        s.pocket=false;s.glass=true
      }else{
        const item=s.queue[0]
        if(item===undefined)return 'Очередь пуста. Выпустите стекло через боковой выход.'
        if(s.route===0&&s.pocket)return 'Карман уже занят стеклом.'
        if(s.route!==item)return ['Стекло разобьётся. Нужно укрытие.','Лом блокирует ленту. Используйте пресс.','Пломбу читает только приёмник.'][item]
        s.queue.shift()
        s[['pocket','bin','read'][item]]=true
      }
      s.step++
      break
    }
    case 'P6':
      if(a===4){s.time++;s.aligned=phaseGap(s,alt)?0:s.aligned+1;break}
      if(a<2)s.phase=mod(s.phase+(a?1:-1))
      else s.rate=Math.min(3,Math.max(-3,s.rate+(a===3?1:-1)))
      s.aligned=0
      break
    case 'P7':{
      if(a===3){cycle(s,'locked',2);break}
      const front=shadows(s)[0],key=['piece','x','y'][a]
      cycle(s,key,a?4:3)
      if(s.locked&&front!==shadows(s)[0])return 'Снимите фиксацию передней тени.'
      break
    }
    case 'P8':
      if(a===5){
        if(!s.order.length)return 'Сначала выберите сообщение для повтора.'
        const old=s.duplicate
        s.duplicate=s.order.pop()
        if(old>=0)s.order.push(old)
      }else if(a===s.duplicate)s.duplicate=-1
      else if(s.order.includes(a))s.order=s.order.filter(n=>n!==a)
      else s.order.push(a)
  }
}
const count={P1:5,P2:4,P3:11,P4:12,P5:5,P6:5,P7:4,P8:6}
export function stateOf(p){
  const s=origin(p.id,p.alt)
  for(const a of p.actions){
    if(!Number.isInteger(a)||a<0||a>=count[p.id]||change(p.id,s,a,p.alt))throw Error('Недопустимый ход')
  }
  return s
}
export function play(p,a){
  const s=stateOf(p)
  if(!Number.isInteger(a)||a<0||a>=count[p.id]||p.solved)return 'Ход недоступен'
  if(p.actions.length>=512)return 'Сбросьте схему для новой попытки.'
  const error=change(p.id,s,a,p.alt)
  if(!error)p.actions.push(a)
  return error
}

// Empty string means that the physical constraint is satisfied.
export function check(p,s=stateOf(p)){
  const {alt}=p
  switch(p.id){
    case 'P1':{
      const {rail,load,archive,gate}=circuit(s)
      if(!rail)return 'Нет питания на развилке. Проверьте угол и прямую секцию.'
      if(load>4)return 'Перегрузка 5 / 4. Отключите прожектор.'
      if(!gate)return 'Свет есть только на прожекторе. Шлюз обесточен.'
      if(!archive)return 'Разрыв перед архивом. Нужна перемычка.'
      break
    }
    case 'P2':{
      const path=optics(s,alt)
      if(!s.main)return 'Закрыта шторка основного луча.'
      if(!path.across)return 'Луч не попадает на второе зеркало.'
      if(!path.hit)return 'Второе зеркало отражает свет мимо треугольника.'
      if(path.ghost)return 'Два пятна. Закройте шторку отражения.'
      break
    }
    case 'P3':{
      if(s.lines[2])return 'Восточный корпус развернуло. Проверьте старый след и очистите оси.'
      const q=intersection(s)
      if(!q)return 'Нужны две пересекающиеся оси, направленные к носам.'
      if(s.area<0)return 'Выберите квадрат предполагаемой встречи.'
      const [x,y]=sectors(alt)[s.area],d=Math.hypot(x-q[0],y-q[1])
      if(d>.01)return 'До пересечения ещё '+Math.round(d*2)+' м.'
      break
    }
    case 'P4':
      for(let i=0;i<6;i++){
        const col=Number(i%3===0)+((s.mid>>i)&1)+((s.bottom>>i)&1)
        if(col!==1)return 'Доля '+(i+1)+(col?' · Конфликт швов.':' · Пустая доля.')
        if(((s.bottom>>i)&1)!==Number(beat(alt,i)===2))return 'Доля '+(i+1)+' · Проверьте задержку нижнего шва.'
      }
      break
    case 'P5':if(!s.glass||!s.bin||!s.read||s.queue.length||s.pocket)return 'Лента ещё занята. Проверьте очередь и карман.';break
    case 'P6':
      if(s.aligned<3)return s.rate!==spin(alt)?'Дуги расходятся. Дрейф за шаг '+(s.rate-spin(alt))+' дел.':
        phaseGap(s,alt)?'Скорости равны. Осталось совместить метки.':'Совпадений '+s.aligned+' из 3. Продолжите движение.'
      break
    case 'P7':{
      const [a,b]=shadows(s),[x,y]=targetShadow(alt)
      if(a!==x||b!==y)return (a===x?'Спереди есть совпадение. Проверьте верхний вырез.':b===y?'Сверху есть совпадение. Проверьте лицо.':'Отпечатки расходятся. Сверьте обе проекции.')
      break
    }
    case 'P8':
      if(s.duplicate!==4)return 'Перенесите в повтор позднюю запись с тем же шумом 31.'
      if(s.order.length!==4)return 'Восстановите все четыре события.'
      if(s.order.indexOf(3)<s.order.indexOf(2))return 'Буксир ответил раньше ручного вызова.'
      if(s.order.some((n,i)=>n!==i))return 'Заряд не мог вырасти после сброса питания.'
  }
  return ''
}

// Guidance derives a single legal move from the current board, including
// partially correct attempts. It cannot issue a reward or bypass check().
export function guide(p,s=stateOf(p)){
  const {alt}=p
  if(!check(p,s))return null
  switch(p.id){
    case 'P1':return s.elbow?0:s.rail?(alt?4:1):!s.bridge?2:3
    case 'P2':return s.ghost?3:!s.main?2:!optics(s,alt).across?0:1
    case 'P3':
      if(s.lines[2]||s.lines.includes(-1)||s.pin%2===1)return 10
      if(s.pin>=0)return s.pin+1
      return !s.lines[0]?0:!s.lines[1]?2:alt?8:6
    case 'P4':
      for(let i=0;i<12;i++)if(((i<6?s.mid:s.bottom)>>(i%6)&1)!==Number(beat(alt,i%6)===(i<6?1:2)))return i
      break
    case 'P5':return s.route===(s.queue[0]??3)?4:s.queue[0]??3
    case 'P6':{
      if(s.rate!==spin(alt))return s.rate>spin(alt)?2:3
      const delta=phaseGap(s,alt)
      return !delta?4:delta>6?1:0
    }
    case 'P7':{
      if(s.locked)return 3
      if(s.piece!==(alt?2:1))return 0
      return s.x!==(alt?1:0)?1:2
    }
    case 'P8':{
      if(s.duplicate!==4)return s.order.at(-1)===4?5:4
      const invalid=s.order.findIndex((n,i)=>n!==i)
      return invalid<0?s.order.length:s.order[invalid]
    }
  }
}

export function finishPuzzle(g,o,p){
  if(!o||!p||p.id!==o.id||p.solved||check(p)||g.end)return false
  p.solved=true
  if(!o.opened){
    o.opened=o.visited=o.seen=true
    o.completedAt=g.time
    g.emit('archive',o)
  }
  return true
}
export function validPuzzles(c){
  if(c.puzzles===undefined)return true
  if(!c.puzzles||Array.isArray(c.puzzles)||typeof c.puzzles!=='object')return false
  try{
    return Object.entries(c.puzzles).every(([key,p])=>{
      if(!Object.hasOwn(ARCHIVES,key)||p.id!==key||p.version!==1||!Array.isArray(p.actions)||p.actions.length>512||
        typeof p.alt!=='boolean'||typeof p.solved!=='boolean'||!Number.isSafeInteger(p.hints)||p.hints<0||
        !Number.isSafeInteger(p.errors)||p.errors<0)return false
      const s=stateOf(p)
      return !p.solved||!check(p,s)&&c.world.points.some(o=>o.id===key&&o.opened)
    })
  }catch{return false}
}
