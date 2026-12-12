import './ui.css'
import './hud.css'
import {Dial} from './dial.js'
import {Scanner} from './scanner.js'
import {Photo} from './photo.js'
import {View} from './scene.js'
import {Battle,WAVES} from './battle.js'
import {Chart} from './chart.js'
import {Profiles} from './profile.js'
import {SectorBattle} from './simulation.js'
import {createCampaign,getLoadout} from './inventory.js'
import {demoLoadout} from './equipment.js'
import {Mining} from './mining.js'
import {MiningView} from './mining-view.js'
import {cargoUsed,CARGO_CAPACITY} from './cargo.js'
import {beginRecovery,completeRecovery,deathPenalty} from './economy.js'
import {Manoeuvre,approach} from './docking.js'
import {boundary,waypoint,title,lengthText,eta,mark} from './course.js'
import {distance} from './flight.js'
import {Hangar} from './hangar.js'
import {Effects} from './effects.js'
import {rayState} from './rays.js'
import {Sound} from './sound.js'
import {lighting} from './lighting.js'

const $=selector=>document.querySelector(selector)
const button=action=>$('[data-action="'+action+'"]')
const scanner=new Scanner()
const dial=new Dial()
const defaults={music:32,sfx:65,ambient:55,compact:false,enabled:true,shake:true,tracing:true,orbit:'blue'}
const opts={...defaults}
const storageKey='void-rift-settings-v1'
try {Object.assign(opts,JSON.parse(localStorage.getItem(storageKey)))} catch { /* Disallowing storage is fine. */ }
const audio=new Sound(opts)
const demo=demoLoadout(),profiles=new Profiles()
const hangar=new Hangar(()=>audio.play('click'),(campaign,loadout,operation)=>{
  game.refit(loadout)
  save()
  audio.play('trade',0,0,operation)
})
const chart=new Chart(target=>{
  game.target=target
  prediction=null
  save()
},()=>{chart.close();resetInput()})
const dialog=$('#panel')
const cursor={x:innerWidth*.5,y:innerHeight*.5}
const keys=new Set(),held=new Set(),taps=new Set()
let view,fx,game,departure,phase,screen='home',panel='',noticeUntil=0
let photo,miningView,move,prediction,saveAt=0,dirty=false
let rewards=[]
const active=()=>screen==='flight'&&!dialog.open&&!photo&&!chart.open&&!hangar.open&&!miningView?.open
function storageStatus(){
  $('#disk').hidden=!profiles.message
  $('#disk span').textContent=profiles.message
  button('retry').hidden=!profiles.data||profiles.readOnly
}
function save(){
  if(!game?.sector||move)return
  game.snapshot()
  game.campaign.target=game.target?.id??null
  profiles.save(game.campaign)
  saveAt=game.time+30
  dirty=false
  storageStatus()
}
function menuStatus(){
  const b=button('continue')
  b.disabled=!profiles.data
  b.dataset.hint=b.title=b.disabled?'Нет сохранённой кампании.':
    (profiles.data.docked?'Причал «Атлас»':'Сектор «Атлас»')+' · '+profiles.data.credits+' CR'
  button('new').disabled=!!profiles.readOnly
  selectChoice($('.menu nav button:enabled'))
  storageStatus()
}
function notice(text,detail='',duration=3){
  const n=$('#notice')
  n.dataset.kind=''
  n.textContent=text
  if(detail){
    const sub=document.createElement('small')
    sub.textContent=detail
    n.append(sub)
  }
  n.style.opacity=1
  noticeUntil=game.time+duration
}
function manoeuvre(mode){
  resetInput()
  phase=1
  if(mode==='in')save()
  if(mode==='out'){
    if(!hangar.open||!hangar.canLaunch())return
    hangar.show(false)
    game.campaign.docked=false
    view.equip(game.player.loadout)
    view.inspect(null)
  }
  if(mode==='rescue'){
    view.trails.clear()
    screen='flight';closePanel()
    game.towHeight=0
  }
  game.mining.cancel()
  move=new Manoeuvre(game,mode,view)
  audio.play({in:'dock',out:'launch',rescue:'rescue'}[mode])
}
function arrive(){
  const c=game.campaign,mode=move.mode
  document.body.classList.remove('towing')
  move=null
  resetInput()
  if(mode!=='out'){
    delete game.towHeight
    if(mode==='rescue'){completeRecovery(c);view.optics.reset();view.fire.clear();fx.clear()}
    game.refit(getLoadout(c))
    c.docked=true
    hangar.show(true,c)
    audio.play('docked')
  }
  save()
}
function dockCommand(){
  if(move?.mode==='in'){
    const cam=move.camera
    move=null
    game.gates=0
    view.bearing=cam.bearing;view.inclination=cam.inclination
    view.targetRange=cam.range
    resetInput()
    audio.play('cancelDock')
    notice('Стыковка отменена')
    return true
  }
  if(move||!approach(game)?.allowed)return false
  manoeuvre('in')
  return true
}
function navigation(p,layout){
  if(game.end){$('#prompt').hidden=true;return}
  const o=game.target,berth=approach(game)
  let line=''
  if(o){
    const q=waypoint(o),d=distance(q,p),raw=eta(p,q)
    prediction=raw==null?null:prediction==null?raw:prediction+(raw-prediction)*.14
    const time=prediction==null?'Развернитесь':'≈ '+Math.round(prediction)+' с'
    const here=d<3||o.id==='B2'&&berth||o.type==='ruin'&&game.prompt
    line=o.id+' · '+title(o)+' · '+lengthText(d)+(here?'':' · '+time)
  }
  if(game.departing&&Math.hypot(p.vx,p.vz)>2)game.departing=false
  const site=game.archive
  const interaction=site?'Архив '+site.id+' · '+lengthText(distance(p,site.cache))+' · '+
    (site.opened?'Прочитан':site.cache.seconds?'Удерживайте G':'Читать · G'):game.prompt
  const hint=move?{in:'Стыковка · G отменить',out:'Выход из дока',rescue:'Эвакуация · Атлас'}[move.mode]:
    boundary(p)||berth?.text||interaction||(game.departing?'W · Тяга   /   A D · Поворот   /   X · Тормоз':game.safe?'Зона станции · Огонь запрещён':'')
  const prompt=$('#prompt')
  prompt.hidden=!hint
  if(prompt.textContent!==hint)prompt.textContent=hint
  prompt.style.setProperty('--done',game.progress*100+'%')
  if($('#leg').textContent!==line)$('#leg').textContent=line
  if(!fx.hideUI&&!move){
    mark(view,game,fx.ctx,layout)
    miningView.hud(game,cursor,fx.ctx)
  }
}
function settle(){
  if(!game.sector)return
  if(dirty||game.time>=saveAt)save()
  if(!rewards.length)return
  const amount=rewards.reduce((sum,o)=>sum+o.amount+o.bonus,0)
  notice('+'+amount+' CR',rewards.map(o=>o.id+' +'+o.amount+(o.bonus?' · Группа +'+o.bonus:'')).join('   /   '))
  rewards=[]
  audio.play('reward')
}
function togglePhoto(){
  if(!game||game.end||dialog.open||move||hangar.open||chart.open||miningView.open)return
  resetInput()
  if(photo){
    photo.close()
    photo=null
    drawHud()
  }else{
    if(phase<1){phase=1;view.fight(game,{x:0,z:0})}
    fx.ctx.clearRect(0,0,view.w,view.h)
    lighting.warmth.value=Number(opts.orbit==='amber')
    photo=new Photo(view,game)
    photo.render()
  }
}
function resetInput(){
  game?.mining?.cancel()
  if(game?.sector){game.progress=0;game.held=false}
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
  for(const key of ['sfx','music','ambient']){
    $('#'+key).value=opts[key]
    $('#'+key).disabled=!opts.enabled
    $('#'+key).style.setProperty('--amount',opts[key]+'%')
    $('#'+key+'Value').value=opts[key]+'%'
  }
  for(const key of ['shake','enabled','tracing','compact']) $('#'+key).checked=opts[key]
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

const toolbar=$('.tools')
function selectChoice(b){
  if(!b||b.disabled)return
  const list=b.parentElement
  list.querySelector('.on')?.classList.remove('on')
  b.classList.add('on')
  if(b.dataset.hint)$('#menu-hint').textContent=b.dataset.hint
}
for(const item of document.querySelectorAll('.choices button')){
  const caption=document.createElement('span')
  caption.textContent=item.textContent
  const stripe=document.createElement('i')
  stripe.className='slash'
  item.replaceChildren(stripe,caption)
  item.onpointerenter=item.onfocus=()=>selectChoice(item)
}
const tabs=[...dialog.querySelectorAll('.control-tabs button')]
function controlsTab(index){
  tabs.forEach((node,i)=>node.setAttribute('aria-pressed',index===i))
  dialog.querySelectorAll('.bindings').forEach((group,i)=>group.hidden=index!==i)
  $('.fire-tip').hidden=index!==1
  $('.camera-tip').hidden=index!==2
}
tabs.forEach((b,i)=>b.onclick=()=>{controlsTab(i);audio.play('click')})
const panels={
  replace:['Замена сохранения','Новая игра'],recovery:['Фрегат потерян','Эвакуация'],
  settings:['Система','Настройки'],controls:['Инструктаж','Управление'],
  pause:['Полёт приостановлен','Пауза'],won:['Сектор зачищен','Победа'],lost:['Фрегат уничтожен','Поражение']
}
function showPanel(name){
  panel=name
  resetInput()
  const isResult=screen==='result'
  const [context,title]=panels[name]
  $('#context').textContent=name==='pause'?'Атлас · '+(game.sector?'Открытый мир':game.free?'Свободный полёт':'Волна '+game.wave+' из '+WAVES.length):context
  dialog.dataset.page=name
  if(name==='controls')controlsTab(0)
  $('dialog h2').textContent=title
  dialog.querySelectorAll('section').forEach(s=>s.hidden=s.dataset.panel!==(isResult&&name!=='recovery'?'result':name))
  $('#back').hidden=isResult
  $('#back span').textContent=name==='pause'?'Вернуться в полёт':screen==='home'?'В меню':'Назад'
  button('close').hidden=isResult
  if(name==='recovery')$('#loss').textContent='Корпус разрушен. Буксир доставит вас на «Атлас». Стоимость эвакуации — '+deathPenalty(game.campaign)+' CR. Груз и оборудование сохранятся.'
  else if(isResult) $('#summary').textContent='Уничтожено кораблей — '+game.kills+' из '+WAVES.flat().length+'. Время в бою — '+Math.ceil(game.time)+' с.'
  if(!dialog.open) dialog.showModal()
  dialog.scrollTop=0
  document.activeElement?.blur()
  const first=dialog.querySelector('section:not([hidden]).choices button,section:not([hidden]) .choices button')
  if(first)selectChoice(first)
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
function changeScreen(next,mode){
  if(game?.sector)save()
  move=null;prediction=null;rewards=[];dirty=false
  resetInput()
  closePanel()
  if(hangar.open)hangar.show(false)
  const fromMenu=screen==='home'
  screen=next
  fx.hideUI=false
  document.body.classList.remove('cinematic','towing','autopilot')
  const home=next==='home'
  if(home){
    $('#home').after(toolbar)
    menuStatus()
  }else $('#utilities').append(toolbar)
  document.body.classList.toggle('flying',!home)
  $('#home').hidden=!home
  $('#instruments').hidden=true
  $('#route').hidden=!['new','continue'].includes(mode)
  $('#prompt').hidden=true
  button('photo').hidden=button('pause').hidden=home
  fx.clear()
  view.clearBattle()
  $('#notice').style.opacity=0
  noticeUntil=0
  phase=1
  if(home) {game=null;departure=null;lighting.warmth.value=Number(opts.orbit==='amber')}
  else {
    if(mode==='new'||mode==='continue'){
      const c=mode==='new'?{...createCampaign(),docked:false,seed:Math.floor(Math.random()*2**31),target:'B2'}:profiles.resume()
      game=new SectorBattle(event,getLoadout(c),c)
      game.target=game.points.find(o=>o.id===c.target)||null
      game.mining=new Mining(game)
      game.departing=mode==='new'
      game.inView=o=>{
        const a=view.project(o.x,o.z)
        return !a.behind&&a.x>=0&&a.x<view.w&&a.y>=0&&a.y<view.h
      }
      game.gates=Number(c.docked)
      saveAt=game.time+30
      if(mode==='new')save()
    }else game=new Battle(event,mode==='free',demo)
    departure=view.depart(game)
    if(game.campaign?.docked){hangar.show(true,game.campaign);return}
    phase=fromMenu&&!game.end&&!matchMedia('(prefers-reduced-motion: reduce)').matches?0:1
    if(!phase) audio.play('launch')
    else view.fight(game,{x:0,z:0})
    if(phase)drawHud()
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
    case 'undock':if(hangar.open)manoeuvre('out');break
    case 'new':if(profiles.data)showPanel('replace');else changeScreen('flight','new');break
    case 'replace':changeScreen('flight','new');break
    case 'continue':if(profiles.data)changeScreen('flight','continue');break
    case 'chart':if(active()&&game.sector&&!game.end&&!move){resetInput();chart.show(game)}break
    case 'retry':if(game?.sector)save();else if(profiles.data){profiles.save(profiles.data);storageStatus()}break
    case 'rescue':if(game?.campaign?.recovery)manoeuvre('rescue');break
    case 'defaults':Object.assign(opts,defaults);options();break
    case 'resetView':hangar.reset();break
    case 'start':changeScreen('flight');break
    case 'free':changeScreen('flight','free');break
    case 'close':back();break
    case 'resume':closePanel();break
    case 'home':changeScreen('home');break
    default:showPanel(name)
  }
}
function event(name,object,value){
  if(game?.sector){
    if(['defeat','archive'].includes(name)){
      const reward=game.mining.reward(name,object)
      if(reward){dirty=true;rewards.push(reward)}
    }
    if(name==='lost'){
      beginRecovery(game.campaign)
      $('#notice').replaceChildren()
      $('#notice').style.opacity=0
      noticeUntil=0
      rewards.length=0
    }
    if(['lost','patrol','inspect','signal','extract','scan','pickup','jettison','expired'].includes(name)){
      dirty=true
      if(miningView?.open)save()
    }
    if(name==='inspect')notice(object.name,object.hint,6)
    if(name==='contact')notice('Обнаружен патруль',object.id+' · '+object.members.length+(object.members.length===1?' корабль':object.members.length<5?' корабля':' кораблей'),2)
    if(name==='signal'){
      notice(object.id+' · Неизвестный сигнал','До 180 м · G для осмотра')
      $('#notice').dataset.kind='signal'
    }
  }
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
    hint.textContent=start ? 'ЛКМ · Турели    X · Тормоз'
      : 'Следующая волна '+(game.wave+1)+' / '+WAVES.length
    n.textContent=start?'Отбей три волны атак':'Волна отражена'
    n.append(hint)
    n.style.opacity=1
    noticeUntil=start?2.45:game.time+2.4
  }
}
const turretIndicators=[...document.querySelectorAll('#turret-bars output')]
const turretStatus={
  empty:'не установлена',overheat:'перегрев',ready:'готова',tracking:'наводится',cooldown:'перезарядка',broken:'разрушена',
  arc:'цель вне сектора',hull:'мешает корпус',turret:'мешает соседняя башня',blocked:'огонь закрыт'
}
function updateTurret(t,i){
  const indicator=turretIndicators[i]
  let state=t.blockReason||'ready'
  if(t.empty)state='empty'
  else if(!t.hp)state='broken'
  else if(t.overheated)state='overheat'
  else if(t.blocked)state=t.blockReason||'blocked'
  else if(t.cooldown)state='cooldown'
  if(indicator.dataset.state!==state){
    indicator.dataset.state=state
    indicator.classList.toggle('blocked',!!(t.hp&&t.blocked))
    indicator.setAttribute('aria-label',indicator.textContent+' — '+turretStatus[state])
  }
  const ready=t.overheated?t.heat:t.hp?Math.max(0,1-t.cooldown/t.cycle):0
  indicator.firstElementChild.style.transform='scaleX('+ready+')'
}
function drawHud(){
  const p=game.player
  const towing=move?.mode==='rescue'
  document.body.classList.toggle('towing',towing)
  document.body.classList.toggle('autopilot',!!move)
  if(towing){
    $('#prompt').hidden=false
    $('#prompt').textContent='Буксир · До Атласа '+lengthText(distance(p,waypoint(game.points.find(o=>o.id==='B2'))))+' · '+Math.max(0,Math.ceil(move.duration-move.elapsed))+' с'
    fx.ctx.clearRect(0,0,view.w,view.h)
    return
  }
  const set=(id,val)=>{const el=$('#'+id);if(el.textContent!==val)el.textContent=val}
  set('wave',game.sector?game.campaign.credits+' CR':game.free?'Свободный полёт':'Волна '+game.wave+' из '+WAVES.length)
  $('#counter').hidden=game.free
  const count=WAVES[game.wave-1]?.length||0
  set('counter',game.sector?'I · Трюм '+cargoUsed(game.campaign)+'/'+CARGO_CAPACITY:'Сбито '+(count-game.enemies.length)+'/'+count)
  if(game.time>noticeUntil || (game.prompt&&$('#notice').dataset.kind==='signal') || (game.wave===1 && !game.between &&
    game.enemies.some(e=>Math.abs(e.x-p.x)<9 && e.z-p.z< -9))) {
    $('#notice').style.opacity=0
  }
  const bar=(key,f)=>$('#'+key).style.transform='scaleX('+Math.min(1,Math.max(0,f))+')'
  scanner.draw(game,view.bearing)
  const failures=[]
  const drill=p.loadout.drill
  $('#drilling').hidden=!drill
  $('#turrets').hidden=!!drill
  if(drill)set('drilling','ЛКМ · Бур Mk '+['','I','II','III'][drill.mk]+' · '+Math.round(drill.range*20)+' м\nПКМ · Осмотр  /  Нагрев '+Math.round(game.mining.heat*100)+'%')
  p.turrets.forEach(updateTurret)
  for(const [system,parts] of [['Тяга',p.engines],['Манёвр',p.rcs]]){
    const working=parts.filter(part=>part.hp>0).length
    if(working<parts.length)failures.push(system+' '+working+'/'+parts.length)
  }
  $('#failures').hidden=!failures.length
  set('failures',failures.join(' · '))
  const layout=dial.draw(view,p)
  fx.draw(game,cursor,layout,!!move)
  if(game.sector)navigation(p,layout)
  bar('drive',p.boost/p.boostMax)
  const gun=p.primary
  let state='',ready=1-gun.cooldown/gun.cycle
  if(gun.kind==='gatling'){
    ready=1-gun.heat
    state=gun.overheated?'Перегрев':gun.heat>.005?'Нагрев '+Math.round(100*gun.heat)+'%':''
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
  set('bind',gun.empty?'—':'Пробел')
  set('gun-name',gun.name)
  set('gun-state',state)
  $('#gun-state').classList.toggle('warning',!!gun.overheated)
  set('velocity',String(Math.round(Math.hypot(p.vx,p.vz)*20)).padStart(3,'0'))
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
  if(active()&&!move&&held.has(1))view.rotate(e.clientX-cursor.x,e.clientY-cursor.y)
  cursor.x=e.clientX;cursor.y=e.clientY
})
addEventListener('wheel',e=>{
  if((active()&&!move)||photo){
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
  if(move||!active()||e.target.closest?.('button'))return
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
  if(chart.open){
    if(e.code==='KeyM'){e.preventDefault();chart.close();resetInput()}
    return
  }
  if(miningView.open)return
  const choices=dialog.open?dialog.querySelector('section:not([hidden]).choices,section:not([hidden]) .choices'):
    screen==='home'&&!hangar.open?$('.menu nav'):null
  if(choices){
    const current=choices.querySelector('.on')
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault()
      const items=[...choices.querySelectorAll('button:enabled')]
      items[(items.indexOf(current)+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus()
      return
    }
    if(e.key==='Enter'&&(!e.target.closest?.('button')||choices.contains(e.target))){
      e.preventDefault()
      current.click()
      return
    }
  }
  if(dialog.open) return
  if(e.code==='KeyL'){
    switchOrbit()
    e.preventDefault()
    return
  }
  if(hangar.open){
    if(e.code==='Escape'&&!hangar.cancel())action('undock')
    if(e.code==='KeyR')action('resetView')
    return
  }
  if(photo){
    if(e.code==='Escape'||e.code==='KeyF')togglePhoto()
    else if(e.code==='KeyH')$('#photo').hidden=!$('#photo').hidden
    else if(e.code==='KeyT')photo.next()
    else if(e.code==='Enter'&&!e.target.closest?.('button'))photo.save()
    else return
    e.preventDefault()
    return
  }
  if(active() && (!game.end||move)){
    if(e.target.closest?.('button')&&e.code==='Space')return
    if(game.sector&&e.code==='KeyM')action('chart')
    else if(game.sector&&!move&&e.code==='KeyI'){resetInput();miningView.toggle(game)}
    else if(game.sector&&e.code==='KeyG'&&dockCommand())e.preventDefault()
    else if(e.code==='KeyF')togglePhoto()
    else if(e.code==='Escape'||e.code==='KeyP'){
      e.preventDefault()
      showPanel('pause')
    } else if(!move){
      keys.add(e.code)
      if(e.code==='Space'||e.code==='KeyG')taps.add(e.code)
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
  save()
  if(active() && (!game.end||move)) showPanel('pause')
})
addEventListener('pagehide',save)
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){save();audio.ctx?.suspend()}
  else if(audio.ctx) audio.start()
})
addEventListener('resize',()=>{
  if(!view) return
  cursor.x=Math.min(innerWidth,cursor.x)
  cursor.y=Math.min(innerHeight,cursor.y)
  view.resize();fx.resize()
  if(photo){photo.dirty=true;photo.render();return}
  if(game&&!hangar.open) {
    phase=1
    view.fight(game,{x:0,z:0})
    drawHud()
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
  if($('#instruments').hidden)$('#instruments').hidden=false
  if(move){
    const finished=move.step(game,dt,view)
    if(game.towHeight!=null)game.resultTime+=dt
    else{
      // The ship follows the docking path. Everyone else keeps flying.
      game.step(dt,{docking:true})
      game.mining.step(dt)
    }
    fx.update(dt)
    view.fight(game,{x:0,z:0},dt)
    drawHud()
    if(finished)arrive()
    return
  }
  view.rotate((press('KeyC')-press('KeyZ'))*dt*204,0)
  view.scale((press('Minus')-press('Equal'))*dt*810)
  const input={
    throttle:press('KeyW','ArrowUp')-press('KeyS','ArrowDown'),
    steer:press('KeyA','ArrowLeft')-press('KeyD','ArrowRight'),
    strafe:press('KeyE')-press('KeyQ'),brake:keys.has('KeyX'),
    boost:press('ShiftLeft','ShiftRight'),
    ...view.aim(cursor,game.player,game.enemies),
    primary:keys.has('Space')||taps.has('Space'),
    interact:keys.has('KeyG')||taps.has('KeyG'),
    capture:keys.has('KeyV'),
    ...miningView.pick(game,cursor),
    fire:held.has(0)||taps.has(0),
    alt:held.has(2)||taps.has(2)
  }
  const frameTime=dt
  taps.clear()
  while(dt>0){
    const step=Math.min(dt,1/120)
    game.step(step,input)
    game.mining?.step(step,input)
    input.primary=keys.has('Space')
    input.interact=keys.has('KeyG')
    // A click completed between frames gets one chance to fire. A blocked
    // turret must not shoot on a later substep if the button was released.
    input.fire=held.has(0)
    input.alt=held.has(2)
    fx.update(step)
    dt-=step
  }
  settle()
  view.fight(game,fx.shake(opts.shake),frameTime)
  drawHud()
  if(game.end&&game.resultTime>1.14){
    screen='result'
    showPanel(game.sector?'recovery':game.end)
  }
}
let last=performance.now()
function run(t){
  const dt=Math.max(0,Math.min((t-last)/1000,.085))
  if(!dialog.open&&(screen==='home'||(active()&&phase===1)))view.adapt((t-last)/1000)
  last=t
  if(screen==='home') view.menu(t/1000,cursor,demo)
  else if(hangar.open)view.fight(game,{x:0,z:0},dt,hangar.viewport())
  else if(photo)photo.render()
  else if(active()) fly(dt)
  audio.tick(active(),game?.player,game,view.bearing,hangar.open)
  requestAnimationFrame(run)
}
try{
  view=new View()
  fx=new Effects(view)
  miningView=new MiningView(view)
  view.prepareWorld()
  menuStatus()
  requestAnimationFrame(run)
} catch(error){
  $('#error').hidden=false
  $('#error').textContent='Не удалось запустить 3D. Нужен браузер с WebGL 2 и включённым аппаратным ускорением.'
  console.error(error)
}
