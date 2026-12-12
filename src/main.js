import './ui.css'
import {Scanner} from './scanner.js'
import {Photo} from './photo.js'
import {View} from './scene.js'
import {Battle,BOOST,HULL,WAVES} from './battle.js'
import {Hangar} from './hangar.js'
import {Effects} from './effects.js'
import {rayState} from './rays.js'
import {Sound} from './sound.js'
import {lighting} from './lighting.js'

const $=selector=>document.querySelector(selector)
const button=action=>$('[data-action="'+action+'"]')
const scanner=new Scanner()
const opts={music:32,sfx:65,enabled:true,shake:true,tracing:true,orbit:'blue'}
const storageKey='void-rift-settings-v1'
try {Object.assign(opts,JSON.parse(localStorage.getItem(storageKey)))} catch { /* Disallowing storage is fine. */ }
const audio=new Sound(opts)
const hangar=new Hangar(()=>audio.play('click'))
const dialog=$('#panel')
const cursor={x:innerWidth*.5,y:innerHeight*.5}
const keys=new Set(),held=new Set(),taps=new Set()
let view,fx,game,departure,phase,screen='home',panel='',noticeUntil=0
let photo
const active=()=>screen==='flight'&&!dialog.open&&!photo
function togglePhoto(){
  if(!game||game.end||dialog.open)return
  resetInput()
  if(photo){
    photo.close()
    photo=null
    fx.draw(game,cursor)
  }else{
    if(phase<1){phase=1;view.fight(game,{x:0,z:0})}
    fx.ctx.clearRect(0,0,view.w,view.h)
    lighting.warmth.value=Number(opts.orbit==='amber')
    photo=new Photo(view,game)
    photo.render()
  }
}
function resetInput(){
  keys.clear()
  held.clear()
  taps.clear()
}
function updateIcon(action,icon,label){
  const b=button(action)
  b.title=label
  b.setAttribute('aria-label',label)
  b.querySelector('use').setAttribute('href','#'+icon)
}
function options(){
  audio.volume()
  rayState.tracing.value=opts.tracing
  const amber=opts.orbit==='amber'
  if(!active()||view?.reducedMotion)lighting.warmth.value=Number(amber)
  $('#orbit').value=amber?'amber':'blue'
  document.body.classList.toggle('amber',amber)
  $('#orbitName').textContent=amber?'Янтарный пояс':'Синяя орбита'
  if(photo)photo.dirty=true
  updateIcon('mute',opts.enabled?'sound':'muted',opts.enabled?'Выключить звук':'Включить звук')
  for(const key of ['sfx','music']){
    $('#'+key).value=opts[key]
    $('#'+key+'Value').value=opts[key]+'%'
  }
  for(const key of ['shake','enabled','tracing']) $('#'+key).checked=opts[key]
  try{localStorage.setItem(storageKey,JSON.stringify(opts))}catch{}
}
for(const control of dialog.querySelectorAll('input, select')){
  control.oninput=()=>{
    opts[control.id]=control.type==='range'?Number(control.value):control.type==='checkbox'?control.checked:control.value
    options()
  }
  control.onchange=()=>audio.play('click')
}
options()
function fullscreenChanged(){
  updateIcon('screen',document.fullscreenElement?'compress':'expand',document.fullscreenElement?'Выйти из полного экрана':'На весь экран')
}
addEventListener('fullscreenchange',fullscreenChanged)
if(!document.fullscreenEnabled) button('screen').hidden=true

const panels={
  settings:['Система','Настройки'],controls:['Инструктаж','Управление'],
  pause:['Полёт приостановлен','Пауза'],won:['Сектор зачищен','Победа'],lost:['Фрегат уничтожен','Поражение']
}
function showPanel(name){
  panel=name
  resetInput()
  const isResult=screen==='result'
  const [context,title]=panels[name]
  $('#context').textContent=context
  $('dialog h2').textContent=title
  dialog.querySelectorAll('section').forEach(s=>s.hidden=s.dataset.panel!==(isResult?'result':name))
  $('#back').hidden=isResult||name==='pause'
  button('close').hidden=isResult
  if(isResult) $('#summary').textContent='Уничтожено кораблей — '+game.kills+' из '+WAVES.flat().length+'. Время в бою — '+Math.ceil(game.time)+' с.'
  if(!dialog.open) dialog.showModal()
  dialog.scrollTop=0
  dialog.querySelector('button:not([hidden])')?.blur()
}
function closePanel(){
  panel=''
  dialog.close()
  document.activeElement?.blur()
}
function back(){
  if(screen==='result')return
  if(screen==='flight'&&panel!=='pause') showPanel('pause')
  else closePanel()
}
function changeScreen(next,free=false){
  resetInput()
  closePanel()
  if(hangar.open)hangar.show(false)
  const fromMenu=screen==='home'
  screen=next
  fx.hideUI=false
  document.body.classList.remove('cinematic')
  const home=next==='home'
  document.body.classList.toggle('flying',!home)
  $('#home').hidden=!home
  $('#instruments').hidden=true
  button('photo').hidden=button('pause').hidden=home
  fx.clear()
  view.clearBattle()
  $('#notice').style.opacity=0
  noticeUntil=0
  phase=1
  if(home) {game=null;departure=null;lighting.warmth.value=Number(opts.orbit==='amber')}
  else {
    game=new Battle(event,free,hangar.loadout)
    departure=view.depart(game)
    phase=fromMenu&&!matchMedia('(prefers-reduced-motion: reduce)').matches?0:1
    if(!phase) audio.play('launch')
    else view.fight(game,{x:0,z:0})
    drawHud()
  }
}
function switchOrbit(){
  opts.orbit=opts.orbit==='amber'?'blue':'amber'
  options()
}
function action(name){
  audio.start()
  audio.play('click')
  switch(name){
    case 'screen':
      (document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(()=>button('screen').hidden=true)
      break
    case 'photo':case 'exitPhoto':togglePhoto();break
    case 'save':photo.save();break
    case 'subject':photo.next();break
    case 'light':switchOrbit();break
    case 'mute':opts.enabled=!opts.enabled;options();break
    case 'hangar':case 'undock':hangar.show(name==='hangar');break
    case 'resetView':hangar.reset();break
    case 'start':changeScreen('flight');break
    case 'free':changeScreen('flight',true);break
    case 'close':back();break
    case 'resume':closePanel();break
    case 'home':changeScreen('home');break
    default:showPanel(name)
  }
}
function event(name,object,value){
  if(name==='explosion')view.fire.explode(object)
  if(name==='blast'){
    const scale=Math.min(1,(object.blast??4)/4)
    view.fire.flash(object,1.37*scale)
    view.fire.blasts.ignite({x:object.x,z:object.z},1.69*scale,.75*Math.sqrt(scale))
    view.optics.shock(object,.67*scale)
  }
  if(name==='explosion')view.optics.shock(object,1)
  if(name==='plasma')view.fire.flash(object,.57)
  view.fire.emit(name,object)
  fx.emit(name,object)
  if(name==='impact'){
    const {x,z}=object.target
    audio.impact(object,view.project(x,z).x/view.w*2-1,Math.hypot(x-game.player.x,z-game.player.z))
  }else if(['explosion','blast','hostile','collision'].includes(name)){
    const {x,z}=object
    audio.play(name,view.project(x,z).x/view.w*2-1,Math.hypot(x-game.player.x,z-game.player.z),object)
  }else audio.play(name,0,0,object)
  if((name==='wave'&&value===1)||name==='clear'){
    const start=name==='wave'
    const n=$('#notice')
    const hint=document.createElement('small')
    hint.textContent=start ? 'ЛКМ · Турели    '+(object.primary.heavy?'1':'Пробел')+' · '+object.primary.name+'    X · Тормоз'
      : 'Следующая волна '+(game.wave+1)+' / '+WAVES.length
    n.textContent=start?'Сектор «Атлас»':'Волна отражена'
    n.append(hint)
    n.style.opacity=1
    noticeUntil=start?2.45:game.time+2.4
  }
}
const turretIndicators=[...document.querySelectorAll('#turret-bars output')]
const turretStatus={
  ready:'готова',tracking:'наводится',cooldown:'перезарядка',broken:'разрушена',
  arc:'цель вне сектора',hull:'мешает корпус',turret:'мешает соседняя башня',blocked:'огонь закрыт'
}
function updateTurret(t,i){
  const indicator=turretIndicators[i]
  let state=t.blockReason||'ready'
  if(!t.hp)state='broken'
  else if(t.blocked)state=t.blockReason||'blocked'
  else if(t.cooldown)state='cooldown'
  if(indicator.dataset.state!==state){
    indicator.dataset.state=state
    indicator.classList.toggle('blocked',!!(t.hp&&t.blocked))
    indicator.setAttribute('aria-label',indicator.textContent+' — '+turretStatus[state])
  }
  const ready=t.hp?Math.max(0,1-t.cooldown/t.cycle):0
  indicator.firstElementChild.style.transform='scaleX('+ready+')'
}
function drawHud(){
  const p=game.player
  const set=(id,val)=>{const el=$('#'+id);if(el.textContent!==val)el.textContent=val}
  set('wave',game.free?'Свободный полёт':'Волна 0'+game.wave+' / 0'+WAVES.length)
  set('task',game.free?'Станция «Атлас»':'Уничтожить противников')
  $('#counter').hidden=game.free
  const count=WAVES[game.wave-1]?.length||0
  set('counter',(count-game.enemies.length)+'/'+count)
  if(game.time>noticeUntil || (game.wave===1 && !game.between &&
    game.enemies.some(e=>Math.abs(e.x-p.x)<9 && e.z-p.z< -9))) {
    $('#notice').style.opacity=0
  }
  const bar=(key,f)=>$('#'+key).style.transform='scaleX('+Math.min(1,Math.max(0,f))+')'
  scanner.draw(game,view.bearing)
  const failures=[]
  p.turrets.forEach(updateTurret)
  for(const [system,parts] of [['Тяга',p.engines],['Манёвр',p.rcs]]){
    const working=parts.filter(part=>part.hp>0).length
    if(working<parts.length)failures.push(system+' '+working+'/'+parts.length)
  }
  $('#failures').hidden=!failures.length
  set('failures',failures.join(' · '))
  bar('shield',p.shield/p.shieldMax)
  bar('hull',p.hp/HULL)
  bar('drive',p.boost/BOOST)
  const gun=p.primary
  let state='',ready=1-gun.cooldown/gun.cycle
  if(gun.kind==='gatling'){
    ready=1-gun.heat
    state=gun.overheated?'Перегрев':'Нагрев '+Math.round(100*gun.heat)+'%'
  }else if(gun.kind==='beam'||gun.kind==='cutter'){
    ready=gun.energy
    state='Заряд '+Math.round(100*ready)+'%'
  }else if(gun.charge||gun.lock){
    ready=gun.charge||gun.lock
    state=(gun.lock?'Захват ':'Заряд ')+Math.round(100*ready)+'%'
  }else if(gun.heavy){
    state=gun.cooldown>0?(Math.ceil(gun.cooldown*10)/10).toFixed(1).replace('.',',')+' с':gun.kind==='swarm'?'Захват · 2 с':'Готово'
  }
  bar('primary',ready)
  set('bind',gun.heavy?'1':'Пробел')
  set('gun-name',gun.name)
  set('gun-state',state)
  $('#gun-state').classList.toggle('warning',!!gun.overheated)
  set('velocity',String(Math.round(Math.hypot(p.vx,p.vz)*20)).padStart(3,'0'))
  $('.telemetry').style.setProperty('--ticks',((180-p.angle*180/Math.PI)*-1.2%36)+'px')
  set('azimuth',String((Math.round(180-p.angle*180/Math.PI)%360+360)%360).padStart(3,'0')+'°')
  set('shield-value',String(Math.ceil(p.shield)))
  set('hull-value',String(Math.ceil(p.hp)))
}

dialog.oncancel=e=>{e.preventDefault();back()}
dialog.onclick=e=>{
  if(e.target===dialog) {
    const r=dialog.getBoundingClientRect()
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) back()
  }
}
for(const b of document.querySelectorAll('button[data-action]')){
  b.addEventListener('click',()=>{b.blur();action(b.dataset.action)})
  b.addEventListener('pointerenter',()=>audio.play('hover'))
}
addEventListener('pointermove',e=>{
  if(photo&&held.has(1))photo.turn(e.clientX-cursor.x,e.clientY-cursor.y)
  if(active()&&held.has(1))view.rotate(e.clientX-cursor.x,e.clientY-cursor.y)
  cursor.x=e.clientX;cursor.y=e.clientY
})
addEventListener('wheel',e=>{
  if(active()||photo){
    e.preventDefault()
    const dy=e.deltaY*(e.deltaMode===1?15:1)
    if(photo)photo.zoom(dy)
    else view.scale(dy)
  }
},{passive:false})
addEventListener('mousedown',e=>{
  audio.start()
  if(photo){
    if(!e.target.closest('button,label,input')){
      cursor.x=e.clientX;cursor.y=e.clientY
      held.add(1)
      e.preventDefault()
    }
    return
  }
  if(!active()||e.target.closest('button'))return
  cursor.x=e.clientX;cursor.y=e.clientY
  e.preventDefault()
  const key=(e.button===0&&e.altKey)?1:e.button
  held.add(key);taps.add(key)
})
addEventListener('mouseup',e=>{held.delete(e.button);if(!(e.buttons&4))held.delete(1)})
addEventListener('pointercancel',resetInput)
addEventListener('contextmenu',e=>e.preventDefault())
addEventListener('keydown',e=>{
  if(e.repeat || e.altKey || e.metaKey || e.ctrlKey) return
  audio.start()
  if(dialog.open) return
  if(e.code==='KeyL'){
    switchOrbit()
    e.preventDefault()
    return
  }
  if(hangar.open){
    if(e.code==='Escape')action('undock')
    if(e.code==='KeyR')action('resetView')
    return
  }
  if(photo){
    if(e.code==='Escape'||e.code==='KeyF')togglePhoto()
    else if(e.code==='KeyH')$('#photo').hidden=!$('#photo').hidden
    else if(e.code==='KeyT')photo.next()
    else if(e.code==='Enter'&&!e.target.closest('button'))photo.save()
    else return
    e.preventDefault()
    return
  }
  if(screen==='home'&&e.code==='Enter'&&!e.target.closest('button')) action('start')
  else if(active() && !game.end){
    if(e.code==='KeyF')togglePhoto()
    else if(e.code==='Escape'||e.code==='KeyP'){
      e.preventDefault()
      showPanel('pause')
    } else {
      keys.add(e.code)
      if(e.code==='Space'||e.code==='Digit1'||e.code==='Numpad1')taps.add(e.code)
      if(e.code==='KeyR')view.resetCamera()
      if(e.code==='KeyH')fx.hideUI=document.body.classList.toggle('cinematic')
      if(e.code==='Space')e.preventDefault()
      if(e.code.startsWith('Arrow')) e.preventDefault()
    }
  }
})
addEventListener('keyup',e=>keys.delete(e.code))
addEventListener('blur',()=>{
  resetInput()
  if(active() && !game.end) showPanel('pause')
})
document.addEventListener('visibilitychange',()=>{
  if(document.hidden) audio.ctx?.suspend()
  else if(audio.ctx) audio.start()
})
addEventListener('resize',()=>{
  if(!view) return
  view.resize();fx.resize()
  if(photo){photo.dirty=true;photo.render();return}
  if(game) {
    phase=1
    view.fight(game,{x:0,z:0})
    fx.draw(game,cursor)
  }
})
const press=(k,k2)=>Number(keys.has(k)||keys.has(k2))
function fly(dt) {
  const light=lighting.warmth
  const delta=Number(opts.orbit==='amber')-light.value
  light.value+=Math.sign(delta)*Math.min(Math.abs(delta),1.31*dt)
  if(phase<1) {
    phase=Math.min(1,phase+dt/1.06)
    if(!keys.size&&!taps.size&&phase<1) {
      departure(phase)
      return
    }
    phase=1
    view.fight(game,{x:0,z:0})
  }
  $('#instruments').hidden=false
  view.rotate((press('KeyC')-press('KeyZ'))*dt*204,0)
  view.scale((press('Minus')-press('Equal'))*dt*810)
  const input={
    throttle:press('KeyW','ArrowUp')-press('KeyS','ArrowDown'),
    steer:press('KeyA','ArrowLeft')-press('KeyD','ArrowRight'),
    strafe:press('KeyE')-press('KeyQ'),brake:keys.has('KeyX'),
    boost:press('ShiftLeft','ShiftRight'),
    ...view.aim(cursor,game.player,game.enemies),
    light:keys.has('Space')||taps.has('Space'),
    heavy:!!press('Digit1','Numpad1')||taps.has('Digit1')||taps.has('Numpad1'),
    fire:held.has(0)||taps.has(0),
    alt:held.has(2)||taps.has(2)
  }
  const frameTime=dt
  taps.clear()
  while(dt>0){
    const step=Math.min(dt,1/120)
    game.step(step,input)
    // A click completed between frames gets one chance to fire. A blocked
    // turret must not shoot on a later substep if the button was released.
    input.fire=held.has(0)
    input.alt=held.has(2)
    fx.update(step)
    dt-=step
  }
  view.fight(game,fx.shake(opts.shake),frameTime)
  fx.draw(game,cursor)
  drawHud()
  if(game.end&&game.resultTime>1.14){
    screen='result'
    showPanel(game.end)
  }
}
let last=performance.now()
function run(t){
  const dt=Math.max(0,Math.min((t-last)/1000,.085))
  if(!dialog.open&&(screen==='home'||(active()&&phase===1)))view.adapt((t-last)/1000)
  last=t
  if(screen==='home') view.menu(t/1000,cursor,hangar.loadout,hangar.viewport())
  else if(photo)photo.render()
  else if(active()) fly(dt)
  audio.tick(active(),game?.player)
  requestAnimationFrame(run)
}
try{
  view=new View()
  fx=new Effects(view)
  requestAnimationFrame(run)
} catch(error){
  $('#error').hidden=false
  $('#error').textContent='Не удалось запустить 3D. Нужен браузер с WebGL 2 и включённым аппаратным ускорением.'
  console.error(error)
}
