import {clamp} from './flight.js'
export const contexts={flight:'Полёт',common:'Карта и меню',dock:'Ангар',archive:'Архивы',photo:'Фоторежим'}
const rows=[
 ['forward','Тяга','KeyW','ArrowUp',1],['reverse','Реверс','KeyS','ArrowDown',1],['left','Левый разворот','KeyA','ArrowLeft',1],['right','Правый разворот','KeyD','ArrowRight',1],
 ['port','Боковая тяга влево','KeyQ','',1,4],['starboard','Боковая тяга вправо','KeyE','',1,5],['boost','Форсаж','ShiftLeft','ShiftRight',1,12],['brake','Торможение','KeyX','',1,1],
 ['primary','Курсовой огонь','Space','',1,3],['fire','Турели / бур','Mouse0','',1,7],['alt','Корма / осмотр','Mouse2','',1,13],['capture','Захват груза','KeyV','',1,2],
 ['interact','Контакт / стыковка','KeyG','',1,0],['orbit','Обзор','Mouse1','Alt+Mouse0',1],['aim','Прицел геймпада','','',1,6],
 ['spinL','Камера влево','KeyZ','',1],['spinR','Камера вправо','KeyC','',1],['near','Приблизить','Equal','WheelUp',0,15],['far','Отдалить','Minus','WheelDown',0,14],
 ['reset','Исходный ракурс','KeyR'],['hud','Приборы','KeyH'],['auto','Автопилот вкл / выкл','KeyU'],['stop','Отключить автопилот','Backspace','',0,10],
 ['radar','Ориентация радара','KeyN'],['narrow','Радар ближе','BracketLeft'],['wide','Радар дальше','BracketRight'],['layers','Слои радара','KeyB'],
 ['pin','Своя метка','KeyK'],['undoPin','Отменить метку','Delete'],['signals','Сигналы','KeyT'],['offer','Открыть предложение','Digit1'],['confirm','Подтвердить','KeyY'],['decline','Отказаться','KeyO'],
 ['drone','Дроны','Digit4'],['radio','Вызовы и эфир','Digit5'],
 ['pause','Пауза','Escape','KeyP',0,9,'common'],['map','Карта / журнал','KeyM','',0,8,'common'],['cargo','Трюм','KeyI','Tab',0,null,'common'],
 ['photo','Фоторежим','KeyF','',0,null,'common'],['light','Сменить свет','KeyL','',0,null,'common'],
 ['inspect','Сброс осмотра','KeyR','',0,null,'dock'],['launch','Назад / вылет','Escape','',0,null,'dock'],
 ['archiveNext','Следующий узел','ArrowRight','ArrowDown',0,null,'archive'],['archivePrev','Предыдущий узел','ArrowLeft','ArrowUp',0,null,'archive'],
 ['activate','Включить узел','Enter','Space',0,null,'archive'],
 ['subject','Следующий объект','KeyT','',0,null,'photo'],['capturePhoto','Снять PNG','Enter','',0,null,'photo'],['photoHud','Интерфейс','KeyH','',0,null,'photo']
]
export const commands=Object.fromEntries(rows.map(([id,label,a='',b='',hold=0,button,section='flight'])=>
  [id,{id,label,section,hold:!!hold,codes:[a,b,button!=null?'Pad'+button:'']}]))
const storageKey='void-rift-input-v2'
export const display=code=>({Mouse0:'ЛКМ',Mouse2:'ПКМ',Mouse1:'СКМ',Escape:'Esc',Space:'Пробел',Minus:'−',Equal:'+',WheelUp:'Колесо ↑',WheelDown:'Колесо ↓',
  BracketLeft:'[',BracketRight:']',ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓',ShiftLeft:'Shift Л',ShiftRight:'Shift П',
  Backspace:'⌫',Delete:'Del',Semicolon:'Ж / ;',Quote:'Э / ’',Slash:'/',Comma:',',Period:'.','Alt+Mouse0':'Alt + ЛКМ'})[code]||
  (code?.replace(/^Key|^Digit/,'').replace(/^Mouse(\d+)$/,(_,i)=>'Мышь '+(+i+1)).replace(/^Pad/,'Пад ')||'—')
export const defaults=()=>Object.fromEntries(rows.map(([id])=>[id,[...commands[id].codes]]))
export function resolve(map,code,context){
  return Object.keys(commands).find(id=>commands[id].section===context&&map[id].includes(code))||
    (['flight','dock','photo','map'].includes(context)&&Object.keys(commands).find(id=>commands[id].section==='common'&&map[id].includes(code)))
}
function overlap(a,b,key){
  const one=commands[a].section,two=commands[b].section
  if(one===two)return true
  if(one==='archive'||two==='archive'||one!=='common'&&two!=='common')return false
  // Escape acts as "back" in the hangar and pause elsewhere.
  return !(key==='Escape'&&[a,b].includes('pause')&&[a,b].includes('launch'))
}
const ids=Object.keys(commands)
export function reassign(map,id,index,code,method){
  if(code.startsWith('Wheel')&&commands[id].hold)return {error:'Для удержания нужна кнопка, а колесо даёт только импульс'}
  const conflicts=code?ids.filter(k=>k!==id&&map[k].includes(code)&&overlap(k,id,code)):[]
  if(conflicts.length&&!method)return {conflict:conflicts[0],conflicts}
  const next=structuredClone(map)
  for(const k of conflicts){
    const at=map[k].indexOf(code)
    const replacement=method==='swap'?map[id][index]:''
    if(commands[k].hold&&replacement.startsWith('Wheel'))return {error:'Колесо нельзя удерживать'}
    next[k][at]=replacement
  }
  if(code&&map[id].includes(code))next[id][map[id].indexOf(code)]=''
  next[id][index]=code
  if(!next.pause.some(v=>v&&!v.startsWith('Pad')))return {error:'Оставьте кнопку паузы'}
  // A swap across contexts must not turn a secondary binding into a
  // shadowed command in a different panel. Commit all changes at once.
  for(const a of [id,...conflicts])for(const key of next[a]){
    if(!key)continue
    const other=ids.find(k=>k!==a&&next[k].includes(key)&&overlap(a,k,key))
    if(other)return {error:'Ещё одна занятая команда · '+commands[other].label+'. Выберите снятие или другую клавишу'}
  }
  for(const k of [id,...conflicts])map[k]=next[k]
  return {}
}
export function stick(x,y,dz=.15,soft=false){
  const r=Math.hypot(x,y)
  if(r<=dz)return {x:0,y:0}
  const t=clamp((r-dz)/(1-dz),0,1),k=(soft?t*t:t)/r
  return {x:x*k,y:y*k}
}
export class Controls{
  map=defaults()
  down=new Map()
  taps=new Set()
  calibration={}
  padButtons=[]
  axes={x:0,y:0}
  keyboardAxis={x:false,y:false}
  constructor(){
    try{
      const saved=JSON.parse(localStorage.getItem(storageKey))
      if(saved?.version!==2)return
      for(const id of Object.keys(commands)){
        const m=saved.map[id]
        if(Array.isArray(m)&&m.length===3&&m.every(k=>typeof k==='string'&&/^[A-Za-z0-9+]*$/.test(k)))this.map[id]=m
      }
      if(saved.calibration)this.calibration=saved.calibration
    }catch{}
  }
  apply(map,calibration){
    this.map=map;this.calibration=calibration;this.clear()
    try{localStorage.setItem(storageKey,JSON.stringify({version:2,map,calibration}))}catch{}
  }
  label=id=>display(this.map[id]?.find(Boolean))
  clear(){
    this.down.clear();this.taps.clear();this.axes={x:0,y:0}
    this.neutral=true;this.keyboardAxis={x:false,y:false}
  }
  held(id){for(const v of this.down.values())if(v===id)return true;return false}
  press(id){return this.held(id)||this.taps.has(id)}
  release(code){this.down.delete(code)}
  start(code,context){
    const id=resolve(this.map,code,context)
    if(!id||this.down.has(code))return
    if(['left','right'].includes(id))this.keyboardAxis.x=true
    if(['forward','reverse'].includes(id))this.keyboardAxis.y=true
    this.down.set(code,id);this.taps.add(id)
    return id
  }
  motion(){
    const axis=(key,plus,minus)=>this.axes[key]&&!this.keyboardAxis[key]?-this.axes[key]:Number(this.press(plus))-Number(this.press(minus))
    return {throttle:axis('y','forward','reverse'),steer:axis('x','left','right'),
      strafe:Number(this.press('starboard'))-Number(this.press('port')),brake:this.press('brake'),boost:this.press('boost')}
  }
  poll(onButton,move,disconnect){
    let devices
    try{devices=Array.from(navigator.getGamepads?.()??[]).filter(Boolean)}catch{return}
    let pad=devices.find(g=>g.index===this.pad?.index)
    if(!pad&&this.pad){
      this.pad=null;this.padButtons=[];this.clear();disconnect();return
    }
    if(!pad){
      pad=devices.find(g=>g.buttons.some(b=>b.pressed))
      if(!pad)return
      this.neutral=true
    }
    this.pad=pad
    const {dz=.15,soft=false,invert=false,sensitivity=1,swap=false}=this.calibration[pad.id]??{}
    const buttons=pad.buttons.map(b=>b.pressed||b.value>.54)
    const axis=i=>stick(pad.axes[i]||0,pad.axes[i+1]||0,dz,soft)
    const left=axis(swap?2:0),right=axis(swap?0:2)
    if(this.neutral){
      this.padButtons=buttons
      if(!buttons.some(Boolean)&&!left.x&&!left.y&&!right.x&&!right.y)this.neutral=false
      return
    }
    for(let i=0;i<buttons.length;i++){
      if(buttons[i]!==this.padButtons[i])onButton(i,buttons[i])
      if(this.neutral)return
    }
    this.padButtons=buttons
    for(const k of ['x','y'])if(Math.abs(left[k]-this.axes[k])>.025)this.keyboardAxis[k]=false
    this.axes=left
    move(left,{x:right.x*sensitivity,y:right.y*(invert?-1:1)*sensitivity})
  }
}
