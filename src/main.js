import {initQuests,questStep} from './quests.js'
import {Archives} from './archive-ui.js'
import {shipSpec,coupler} from './fleet.js'
import {patrolSummary} from './patrol.js'
import {returnToFlight} from './flight-camera.js'
import './ui.css'
import './hud.css'
import {fleetHUD} from './fleet-hud.js'
import {Dial} from './dial.js'
import {Scanner,RadarPanel} from './scanner.js'
import {Instruments} from './instruments.js'
import {Controls,resolve,display} from './bindings.js'
import {ControlPanel} from './control-ui.js'
import {Vault,systemName} from './save-vault.js'
import {ProfilesPanel} from './profile-ui.js'
import {initIndustry,stepIndustry} from './industry.js'
import {IndustryUI,portInfo} from './industry-ui.js'
import {installedDrone,commandDrone} from './collector.js'
import {advanceFleet} from './fleet-career.js'
import {initLife,stepLife,factions} from './sector-life.js'
import {planRoute,disengage,engage,assist} from './guidance.js'
import {atPin,setPin,mountPins,markTarget,undoPin} from './markers.js'
import {enterSystem,travelSnapshot} from './star-routes.js'
import {reconcile} from './finance.js'
import {SignalDeck} from './signal-deck.js'
import {FrontierUI} from './frontier-ui.js'
import {initFrontier,stepFrontier} from './frontier.js'
import {Radio} from './radio.js'
import {Photo} from './photo.js'
import {View} from './scene.js'
import {Battle,WAVES} from './battle.js'
import {Chart} from './chart.js'
import {SectorBattle} from './simulation.js'
import {createCampaign,getLoadout} from './inventory.js'
import {demoLoadout} from './equipment.js'
import {Mining} from './mining.js'
import {MiningView} from './mining-view.js'
import {cargoUsed} from './cargo.js'
import {beginRecovery,completeRecovery,deathPenalty} from './economy.js'
import {Manoeuvre,approach,dockService,launchIndustry,portBeacon} from './docking.js'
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
const defaults={subtitles:true,chatter:true,largeText:false,collisionAlarm:true,damage:90,music:32,sfx:65,ambient:55,compact:false,enabled:true,shake:true,tracing:true,orbit:'blue'}
const opts={...defaults}
const storageKey='void-rift-settings-v1'
try {Object.assign(opts,JSON.parse(localStorage.getItem(storageKey)));delete opts.voices} catch { /* Disallowing storage is fine. */ }
const audio=new Sound(opts)
const demo=demoLoadout(),profiles=new Vault()
const controls=new Controls()
const instruments=new Instruments(()=>{if(opts.collisionAlarm)audio.play('denied')})
const radio=new Radio(opts,save)
const bindings=new ControlPanel(controls,()=>changeScreen('flight','free'),refreshBindings)
const radar=new RadarPanel(scanner,opts.radar??={},()=>{options();if(game)scanner.draw(game,view.bearing,opts.radar)})
const signals=new SignalDeck({notice,save,view:()=>view,label:controls.label})
const archive=new ProfilesPanel(profiles,{
  live:()=>game?.sector&&!move?snapshot():null,save,
  launch:fresh=>{archive.close();changeScreen('flight',fresh?'new':'continue',true)},
  onClose:()=>{if(screen==='home')menuStatus();else storageStatus()}
})
function route(o,via){
  const point=typeof o==='string'?game.points.find(q=>q.id===o):o
  if(!point)return
  chart.change(point)
  if(via){game.campaign.route=typeof via==='string'?atPin(game.points.find(p=>p.id===via)??game.player):atPin(via);save()}
}
const dockMenu={
  save,current:()=>{
    if(profiles.canTrade())return true
    storageStatus()
    return false
  },
  launch:()=>manoeuvre('out'),home:()=>changeScreen('home'),profiles:()=>action('profiles'),
  chart:()=>{resetInput();chart.show(game)},route,notice,click:()=>audio.play('click'),
  hold:()=>miningView.toggle(game),
  actions:()=>[{label:'Карта и журнал',run:dockMenu.chart},{label:'Трюм',run:dockMenu.hold},
    {label:'Профили',run:dockMenu.profiles},{label:'Меню',run:dockMenu.home}]
}
const industry=new IndustryUI(dockMenu)
const frontier=new FrontierUI(dockMenu)
const hangar=new Hangar(()=>audio.play('click'),(campaign,loadout,operation)=>{
  game.refit(loadout)
  audio.play('trade',0,0,operation)
  return save()
},dockMenu.current)
const chart=new Chart(target=>{
  disengage(game)
  game.campaign.route=null
  game.target=target
  prediction=null
  save()
},()=>{chart.close();resetInput();if(hangar.open)hangar.render()},save)
const puzzles=new Archives(save,resetInput,(name,n)=>audio.play(name,0,0,n))
const dialog=$('#panel')
const cursor={x:innerWidth*.5,y:innerHeight*.5}
let draggingPhoto=false
let view,fx,game,departure,phase,screen='home',panel='',noticeUntil=0
let photo,miningView,move,prediction,saveAt=0,dirty=false
let rewards=[],cameraSave=Infinity,pendingArchive=null
const consoleOpen=()=>bindings.open||archive.open||radar.open||signals.open||industry.open||frontier?.open||radio.open
const active=()=>screen==='flight'&&!consoleOpen()&&!dialog.open&&!photo&&!chart.open&&!hangar.open&&!miningView?.open&&!puzzles.open
new ResizeObserver(([entry])=>{
  document.body.style.setProperty('--disk-height',entry.borderBoxSize[0].blockSize+'px')
}).observe($('#disk'))
function storageStatus(){
  $('#disk').hidden=!profiles.message
  $('#disk span').textContent=profiles.message
  button('retry').hidden=!profiles.data||profiles.readOnly
}
function snapshot(){
  game.snapshot()
  reconcile(game.campaign)
  game.campaign.target=markTarget(game)
  return game.campaign
}
function save(){
  if(!game?.sector||move)return false
  const ok=profiles.save(snapshot())
  saveAt=game.time+30
  dirty=false
  storageStatus()
  return ok
}
function menuStatus(){
  const b=button('continue')
  b.disabled=!profiles.data
  b.dataset.hint=b.title=b.disabled?'Нет сохранённой кампании.':
    profiles.current.callsign+' · '+systemName(profiles.data.system)+(profiles.data.docked?' / '+(profiles.data.port??'B2'):'')+' · '+profiles.data.credits+' CR'
  button('new').disabled=!!profiles.readOnly
  b.querySelector('span').dataset.reason=profiles.readOnly?'Другая версия':'Нет записи'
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
  const c=game.campaign
  disengage(game)
  resetInput()
  phase=1
  if(mode==='in')save()
  if(mode==='out'){
    if(!c.docked||hangar.open&&!hangar.canLaunch()||!launchIndustry(game))return
    if(hangar.open)hangar.show(false)
    industry.close();frontier?.close()
    if(c.port==='B2'&&!c.life.next)c.life.next=game.time+180
    radio.depart(game)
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
    c.docked=true
    if(c.port==='B2'||c.port==='B3'||mode==='rescue')game.refit(getLoadout(c))
    dockService(game)
    if(c.port==='B2')c.signalAccess=true
    initQuests(game)
    openDock(c)
    if(c.port==='B2'&&!c.quests.cases.Q001)hangar.message('Мира на связи · M — журнал заданий')
    audio.play('docked')
  }
  save()
}
function dockCommand(){
  if(move?.mode==='in'){
    returnToFlight(view,move.velocity)
    move=null
    game.lane=game.dockPort=null
    game.gates=0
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
    const q=game.autopilot?.via??game.autopilot?.goal??waypoint(o),d=distance(q,o.type==='station'?coupler(p):p),raw=eta(p,q)
    prediction=raw==null?null:prediction==null?raw:prediction+(raw-prediction)*.14
    const time=prediction==null?'Развернитесь':'≈ '+Math.round(prediction)+' с'
    const here=d<3||o.type==='station'&&berth||o.type==='ruin'&&game.prompt
    line=(game.autopilot?'АВТО · ':'')+o.id+' · '+title(o)+' · '+lengthText(d)+(here?'':' · '+time)
  }
  if(game.departing&&Math.hypot(p.vx,p.vz)>2)game.departing=false
  const interaction=game.prompt
  const hint=move?{in:'Стыковка · G отменить',out:'Выход из дока',rescue:'Эвакуация · Атлас'}[move.mode]:
    boundary(p)||berth?.text||interaction||(game.departing?'W · Тяга   /   A D · Поворот   /   X · Тормоз':game.safe?'Зона станции · Огонь запрещён':'')
  const prompt=$('#prompt')
  const text=hint.replace(/\b(G|W|A|D|X|V|M)\b/g,k=>controls.label(({G:'interact',W:'forward',A:'left',D:'right',X:'brake',V:'capture',M:'map'})[k]))
  prompt.hidden=!text
  if(prompt.textContent!==text)prompt.textContent=text
  const hazard=$('#hazard'),warning=game.weatherHint||''
  hazard.hidden=!warning||!!move
  if(hazard.textContent!==warning)hazard.textContent=warning
  prompt.style.setProperty('--done',game.progress*100+'%')
  if($('#leg').textContent!==line)$('#leg').textContent=line
  if(!fx.hideUI&&!move){
    mark(view,game,fx.ctx,layout)
    miningView.hud(game,cursor,fx.ctx,layout)
    chart.hud(game,view,fx.ctx,layout)
  }
}
function settle(){
  if(!game.sector)return
  if(dirty||game.time>=saveAt||game.time>=cameraSave){save();cameraSave=Infinity}
  if(!rewards.length)return
  const amount=rewards.reduce((sum,o)=>sum+o.amount+o.bonus,0)
  notice('+'+amount+' CR',rewards.map(o=>o.id+' +'+o.amount+(o.bonus?' · Группа +'+o.bonus:'')).join('   /   '))
  rewards=[]
  audio.play('reward')
}
function togglePhoto(){
  if(!game||phase<1||game.end||dialog.open||hangar.open||chart.open||miningView.open)return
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
  if(game?.sector){game.progress=0;game.held=false;game.questHold=null}
  controls.clear()
  draggingPhoto=false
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
  for(const key of ['sfx','music','ambient','damage']){
    $('#'+key).value=opts[key]
    $('#'+key).disabled=key!=='damage'&&!opts.enabled
    $('#'+key).style.setProperty('--amount',opts[key]+'%')
    $('#'+key+'Value').value=opts[key]+'%'
  }
  for(const key of ['shake','enabled','tracing','compact','chatter','largeText','collisionAlarm','subtitles']) $('#'+key).checked=opts[key]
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
  replace:['Замена сохранения','Новая игра'],recovery:['Корабль потерян','Эвакуация'],
  settings:['Система','Настройки'],controls:['Инструктаж','Управление'],
  pause:['Полёт приостановлен','Пауза'],won:['Сектор зачищен','Победа'],lost:['Фрегат уничтожен','Поражение']
}
function showPanel(name){
  panel=name
  resetInput()
  const isResult=screen==='result'
  const [context,title]=panels[name]
  $('#context').textContent=name==='pause'?systemName(game.campaign?.system)+' · '+(game.sector?'Открытый мир':game.free?'Свободный полёт':'Волна '+game.wave+' из '+WAVES.length):context
  dialog.dataset.page=name
  if(name==='controls')controlsTab(0)
  if(name==='pause')dialog.querySelector('[data-action=profiles]').hidden=!game.sector
  $('dialog h2').textContent=title
  dialog.querySelectorAll('section').forEach(s=>s.hidden=s.dataset.panel!==(isResult&&name!=='recovery'?'result':name))
  $('#back').hidden=isResult
  $('#back span').textContent=name==='pause'?'Вернуться в полёт':screen==='home'?'В меню':'Назад'
  button('close').hidden=isResult
  if(name==='recovery')$('#loss').textContent='Буксир → '+(game.campaign.recovery.port??'B2')+' · '+(game.campaign.recovery.name??'Базовый')+' · '+deathPenalty(game.campaign)+' CR. Груз и оборудование сохранятся.'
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
function openDock(c){
  if(c.port==='B2')hangar.show(true,c)
  else if(game.remote)frontier.show(game,c.port)
  else industry.show(game,c.port,'services')
}
function jumpSystem(address){
  const before=profiles.pending
  let next
  try{snapshot();next=travelSnapshot(game,address)}catch(error){return error.message}
  if(!profiles.save(next)){
    profiles.pending=before
    storageStatus();return 'Переход отменён · '+profiles.message
  }
  changeScreen('flight','continue',true)
  audio.play('launch')
  notice(systemName(address),'Переход завершён · обратный путь бесплатный')
  if(!view.reducedMotion){
    document.body.classList.add('gate-transit')
    setTimeout(()=>document.body.classList.remove('gate-transit'),1400)
  }
  return ''
}
function changeScreen(next,mode,skipSave=false){
  if(game?.sector&&!skipSave)save()
  if(chart.open)chart.close()
  if(industry.open)industry.close()
  if(frontier?.open)frontier.close()
  signals.bind(null)
  radio.bind(null)
  instruments.reset()
  $('#hazard').hidden=true
  delete document.body.dataset.system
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
  $('#objective-card').hidden=true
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
      c.system??='atlas'
      initIndustry(c)
      initFrontier(c)
      document.body.dataset.system=c.system
      game=new SectorBattle(event,getLoadout(c),c)
      enterSystem(game)
      mountPins(game)
      initLife(game)
      game.target=game.points.find(o=>o.id===c.target)??game.pins.find(o=>o.id===c.target?.pin)??null
      game.mining=new Mining(game)
      game.key=controls.label
      game.command=(code,context)=>resolve(controls.map,code,context)
      game.notify=notice
      game.jumpSystem=jumpSystem
      game.radioPanel=o=>{resetInput();radio.display(game,o)}
      game.redrawChart=()=>{if(chart.open){chart.card(game.target);chart.render()}}
      game.showSignals=()=>{if(!game.remote)signals.show()}
      game.terminal=id=>game.remote?frontier.show(game,id):industry.show(game,id)
      game.cargoMap=()=>{
        dockMenu.chart()
        chart.card(game.points.find(x=>game.remote?x.type==='gate':x.id==='B2'))
        chart.render()
      }
      game.cargoService=(tab,item,recipe)=>{
        const port=c.port??'B2'
        if(game.remote){
          frontier.show(game,port)
          frontier.act('tab:market')
          return
        }
        if(!industry.open)industry.show(game,port,tab)
        industry.port=port
        if(recipe){industry.recipe=recipe;industry.preferred=item.id}
        if(tab==='market'&&industry.i.stock[port][item.kind]!=null)industry.kind=item.kind
        industry.go(tab)
      }
      game.portInfo=id=>[game.remote?'':portInfo(c,id),factions[id]?factions[id]+' · '+c.life.reputation[id]+' · '+(c.life.reasons[id]??'Первый контакт'):''].filter(Boolean).join('\n')
      radio.bind(game)
      game.questChanged=(title,detail)=>{
        dirty=true
        if(title){notice(title,detail);audio.play('quest')}
      }
      initQuests(game)
      game.departing=mode==='new'
      if(!game.remote)signals.bind(game)
      game.inView=o=>view.inView(o)
      game.gates=Number(c.docked)
      saveAt=game.time+30
      if(mode==='new')save()
    }else game=new Battle(event,mode==='free',demo)
    departure=view.depart(game)
    if(game.sector){
      const remember=view.onViewChange
      view.onViewChange=()=>{remember();cameraSave=game.time+.4}
    }
    cameraSave=Infinity
    if(game.campaign?.docked){openDock(game.campaign);return}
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
    case 'journal':
      if(hangar.open&&!hangar.unloading&&!hangar.confirm&&!hangar.fleet){
        resetInput()
        chart.show(game)
        chart.journal.show(game.campaign.quests.tracked)
      }
      break
    case 'hold':if(hangar.open&&!hangar.unloading&&!hangar.confirm&&!hangar.fleet){resetInput();miningView.toggle(game)}break
    case 'undock':if(hangar.open)manoeuvre('out');break
    case 'new':
      if(profiles.data||!profiles.free)archive.openList(true)
      else{profiles.select(profiles.free.id);changeScreen('flight','new')}
      break
    case 'bindings':resetInput();bindings.edit();break
    case 'profiles':
      if(move){notice('Манёвр выполняется');break}
      resetInput();archive.openList();break
    case 'terminal':resetInput();game.terminal(game.campaign.port);break
    case 'signals':resetInput();game.showSignals();break
    case 'layers':resetInput();radar.draw();radar.show();break
    case 'replace':archive.openList(true);break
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
    if(name==='puzzle'){pendingArchive=object;return}
    if(['defeat','archive'].includes(name)){
      const reward=game.mining.reward(name,object)
      if(reward){dirty=true;rewards.push(reward)}
    }
    if(name==='lost'){
      beginRecovery(game.campaign,game.player,view)
      disengage(game);instruments.reset()
      $('#notice').replaceChildren()
      $('#notice').style.opacity=0
      noticeUntil=0
      rewards.length=0
    }
    if(['lost','patrol','inspect','signal','extract','scan','pickup','jettison','expired','salvage'].includes(name)){
      dirty=true
      if(miningView?.open)save()
    }
    if(name==='tactical'){dirty=true;if(object.title)notice(object.title,object.detail||'');return}
    if(name==='inspect')notice(object.name,object.hint,6)
    if(name==='contact')notice('Обнаружена угроза',patrolSummary(object),2)
    if(name==='signal'){
      notice(object.id+' · Неизвестный сигнал','До 180 м · '+controls.label('interact')+' для осмотра')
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
    if(object.target===game.player){instruments.impact(object);disengage(game,'Попадание');radio.silence(.9)}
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
    hint.textContent=start ? controls.label('fire')+' · Турели    '+controls.label('brake')+' · Тормоз'
      : 'Следующая волна '+(game.wave+1)+' / '+WAVES.length
    n.textContent=start?'Отбей три волны атак':'Волна отражена'
    n.append(hint)
    n.style.opacity=1
    noticeUntil=start?2.45:game.time+2.4
  }
}
function drawHud(){
  const p=game.player
  const towing=move?.mode==='rescue'
  document.body.classList.toggle('towing',towing)
  document.body.classList.toggle('autopilot',!!move)
  if(towing){
    $('#prompt').hidden=false
    $('#prompt').textContent='Буксир → '+move.port+' · '+lengthText(distance(p,portBeacon(move.port)))+' · '+Math.max(0,Math.ceil(move.duration-move.elapsed))+' с'
    fx.ctx.clearRect(0,0,view.w,view.h)
    return
  }
  const set=(id,val)=>{const el=$('#'+id);if(el.textContent!==val)el.textContent=val}
  const system=systemName(game.campaign?.system)
  if($('.objective span').textContent!==system)$('.objective span').textContent=system
  set('wave',game.sector?game.campaign.credits+' CR':game.free?'Свободный полёт':'Волна '+game.wave+' из '+WAVES.length)
  $('#counter').hidden=game.free
  const count=WAVES[game.wave-1]?.length||0
  set('counter',game.sector?controls.map.cargo.slice(0,2).filter(Boolean).map(display).join(' / ')+' · Трюм '+cargoUsed(game.campaign)+'/'+shipSpec(game.campaign).capacity:'Сбито '+(count-game.enemies.length)+'/'+count)
  if(game.time>noticeUntil || (game.prompt&&$('#notice').dataset.kind==='signal') || (game.wave===1 && !game.between &&
    game.enemies.some(e=>Math.abs(e.x-p.x)<9 && e.z-p.z< -9))) {
    $('#notice').style.opacity=0
  }
  const bar=(key,f)=>$('#'+key).style.transform='scaleX('+Math.min(1,Math.max(0,f))+')'
  scanner.draw(game,view.bearing,opts.radar)
  const failures=[]
  const drill=p.loadout.drill
  $('#drilling').hidden=!drill
  if(drill)set('drilling',controls.label('fire')+' · Бур Mk '+['','I','II','III'][drill.mk]+' · '+Math.round(drill.range*20)+' м\n'+controls.label('alt')+' · Осмотр  /  Нагрев '+Math.round(game.mining.heat*100)+'%')
  fleetHUD(p,set,bar,controls.label)
  for(const [system,parts] of [['Тяга',p.engines],['Манёвр',p.rcs]]){
    const working=parts.filter(part=>part.hp>0).length
    if(working<parts.length)failures.push(system+' '+working+'/'+parts.length)
  }
  $('#failures').hidden=!failures.length
  set('failures',failures.join(' · '))
  const layout=dial.draw(view,p)
  fx.draw(game,cursor,layout,!!move)
  if(!fx.hideUI&&!move)instruments.draw(game,view,fx.ctx,layout,opts.damage)
  if(game.sector)navigation(p,layout)
  bar('drive',p.boost/p.boostMax)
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
function refreshBindings(){
  const label=controls.label
  button('chart').querySelector('kbd').textContent=label('map')
  button('pause').querySelector('kbd').textContent=label('pause')
  button('hold').textContent='Трюм · '+label('cargo')
  button('journal').textContent='Журнал · '+label('map')
  hangar.key=label
  $('#chart-close kbd').textContent=label('map')
  $('#turrets kbd').firstChild.textContent=label('fire')+' · Все '
  $('#turrets kbd span').textContent=label('alt')+' · Корма'
  $('.boost').firstChild.textContent=label('boost')+' · Форсаж'
  button('subject').querySelector('kbd').textContent=label('subject')
  button('save').querySelector('kbd').textContent=label('capturePhoto')
  button('exitPhoto').querySelector('kbd').textContent=label('pause')
  const tips=document.querySelectorAll('.photo-tip span')
  tips[2].textContent=label('subject')+' — смена цели'
  tips[3].textContent=label('light')+' — свет'
  tips[4].textContent=label('photoHud')+' — скрыть панель'
  button('resetView').title='Сбросить ракурс ('+label('inspect')+')'
  button('undock').title='Вылет ('+label('launch')+')'
  const keys=['forward','reverse','left','right','port','starboard','boost','brake','pause',null,'fire','alt','primary','orbit',null,'light','photo','hud','reset','map','interact','alt','fire','capture','cargo']
  dialog.querySelectorAll('.bindings kbd').forEach((node,i)=>{if(keys[i])node.textContent=label(keys[i])})
}
refreshBindings()
const textField=el=>el?.closest?.('input:not([type=checkbox]):not([type=range]),textarea,select,[contenteditable=true]')
function execute(id){
  if(id==='light'){switchOrbit();return}
  if(photo){
    if(id==='pause'||id==='photo')togglePhoto()
    if(id==='photoHud')$('#photo').hidden=!$('#photo').hidden
    if(id==='subject')photo.next()
    if(id==='capturePhoto')photo.save()
    return
  }
  if(hangar.open){
    if(id==='launch'&&!hangar.cancel())action('undock')
    if(id==='inspect')action('resetView')
    if(!hangar.unloading&&!hangar.confirm&&!hangar.fleet){
      if(id==='cargo')action('hold')
      if(id==='map'){resetInput();chart.show(game)}
    }
    return
  }
  if(!active()||phase<1||game.end&&!move)return
  if(id==='pause'){showPanel('pause');return}
  if(id==='photo'&&!move){togglePhoto();return}
  if(id==='interact'&&game.sector){
    if(move)dockCommand()
    else if(!chart.interact(game,resetInput,dockCommand,()=>puzzles.show(game,game.archive))&&!dockCommand()){
      if(game.call&&distance(game.call,game.player)<game.player.extent+8)game.radioPanel(game.call)
    }
    return
  }
  if(move)return
  if(id==='reset')view.resetCamera()
  if(id==='hud')fx.hideUI=document.body.classList.toggle('cinematic')
  if(['radar','narrow','wide'].includes(id)){
    radar.act(id)
    notice((opts.radar.north?'Север сверху':'По камере')+' · '+Math.round(scanner.radius*20)+' м')
  }
  if(id==='layers')action(id)
  if(!game.sector)return
  const c=game.campaign
  switch(id){
    case 'map':action('chart');break
    case 'cargo':resetInput();miningView.toggle(game);break
    case 'signals':action('signals');break
    case 'offer':case 'confirm':case 'decline':if(signals.action(id)&&signals.open)resetInput();break
    case 'radio':resetInput();game.radioPanel();break
    case 'drone':
      if(game.remote)notice('Сборщик вне зоны обслуживания')
      else if(!installedDrone(c)||!game.mining.collect||!commandDrone(game)){resetInput();industry.show(game,c.port,'drone')}
      break
    case 'pin':{
      const rock=game.mining.rocks.get(miningView.hover.rockId)
      const sample=rock&&c.scanned[rock.id]
      const draft=sample?{...atPin(rock),kind:'ore',source:rock.id,name:rock.id,seenAt:c.surveyTime[rock.field]}:{...atPin(game.player),kind:'via'}
      if(game.pins.some(p=>p.kind===draft.kind&&distance(p,draft)<1)){
        action('chart');chart.markers.edit(draft);break
      }
      const pin=setPin(game,draft)
      if(!pin){action('chart');chart.markers.list();break}
      notice(pin.name,controls.label('undoPin')+' · отменить')
      save();break
    }
    case 'undoPin':if(undoPin(game)){save();notice('Изменение отменено')}break
    case 'auto':case 'stop':
      if(game.autopilot){disengage(game,'Команда пилота');break}
      if(id==='stop')break
      if(!game.target){action('chart');break}
      {
        const plan=planRoute(game,game.target,c.route)
        if(plan.anomalies.length){action('chart');break}
        const message=engage(game,game.target,plan)
        if(message)notice(message)
        else notice('Автопилот · '+game.target.id,controls.label('stop')+' · перехват')
      }
  }
}
function down(code){
  if(!photo&&!hangar.open&&phase<1)return false
  const context=photo?'photo':hangar.open?'dock':'flight'
  const id=controls.start(code,context)
  if(!id)return false
  execute(id)
  return true
}
function moveCursor(x,y){
  if(active()&&phase===1&&!move&&controls.held('orbit'))view.rotate(x-cursor.x,y-cursor.y)
  cursor.x=x;cursor.y=y
}
addEventListener('pointermove',e=>{
  if(photo){
    if(draggingPhoto)photo.turn(e.clientX-photo.dragX,e.clientY-photo.dragY)
    photo.dragX=e.clientX;photo.dragY=e.clientY;return
  }
  if(screen==='home'||active())moveCursor(e.clientX,e.clientY)
})
addEventListener('wheel',e=>{
  const code=e.deltaY>0?'WheelDown':'WheelUp'
  if(bindings.open&&bindings.inputEvent(code,true)){e.preventDefault();bindings.inputEvent(code,false);return}
  if((active()&&phase===1&&!move)||photo){
    const id=resolve(controls.map,code,'flight')
    if(!id)return
    e.preventDefault()
    if(id==='near'||id==='far'){
      const delta=Math.abs(e.deltaY)*(e.deltaMode===1?15:1)*(id==='near'?-1:1)
      if(photo)photo.zoom(delta);else view.scale(delta)
    }else execute(id)
  }
},{passive:false})
const mouseCode=e=>(e.altKey&&e.button===0?'Alt+':'')+'Mouse'+e.button
addEventListener('mousedown',e=>{
  audio.start()
  if(bindings.open&&!e.target.closest('button,input,select')&&bindings.inputEvent(mouseCode(e),true)){e.preventDefault();return}
  if(photo){
    if(!e.target.closest('button,label,input')){
      photo.dragX=e.clientX;photo.dragY=e.clientY;draggingPhoto=true;e.preventDefault()
    }
    return
  }
  if(phase<1||!active()||e.target.closest?.('button'))return
  moveCursor(e.clientX,e.clientY)
  if(down(mouseCode(e)))e.preventDefault()
})
addEventListener('mouseup',e=>{
  controls.release('Mouse'+e.button);controls.release('Alt+Mouse'+e.button)
  if(bindings.open)bindings.inputEvent(mouseCode(e),false)
  draggingPhoto=false
})
addEventListener('pointercancel',resetInput)
addEventListener('contextmenu',e=>e.preventDefault())
// macOS opens the collapsed native picker on the first arrow. Make every
// arrow choose one design, just like the horizontal D-pad on a narrow HUD.
function stepYardSelect(select,direction){
  if(!hangar.fleet||!select?.matches('#fleet select[data-select]'))return false
  const next=select.selectedIndex+direction
  if(select.options[next]&&!select.options[next].disabled){
    select.selectedIndex=next
    select.dispatchEvent(new Event('change',{bubbles:true}))
  }
  return true
}
addEventListener('keydown',e=>{
  if(e.repeat||e.altKey||e.metaKey||e.ctrlKey||e.isComposing)return
  audio.start()
  if(textField(e.target)){
    if((e.key==='ArrowDown'||e.key==='ArrowUp')&&stepYardSelect(e.target,e.key==='ArrowDown'?1:-1))e.preventDefault()
    if(e.code==='Escape'){e.preventDefault();e.target.blur()}
    return
  }
  if(bindings.open){if(bindings.inputEvent(e.code,true))e.preventDefault();return}
  const focused=e.target.closest?.('button')
  if(signals.open){
    const cmd=resolve(controls.map,e.code,'flight')
    if(['offer','confirm','decline'].includes(cmd)&&signals.action(cmd))e.preventDefault()
    return
  }
  if(archive.open||radio.open||radar.open||chart.markers.open)return
  if(miningView.open||puzzles.open)return
  if(e.target.closest('.trade-ui')){industry.key(e);return}
  if(chart.open){
    if(controls.map.map.includes(e.code)){e.preventDefault();chart.close();resetInput()}
    return
  }
  if(consoleOpen())return
  const choices=dialog.open?dialog.querySelector('section:not([hidden]).choices,section:not([hidden]) .choices'):
    screen==='home'&&!hangar.open?$('.menu nav'):null
  if(choices){
    const current=choices.querySelector('.on')
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault()
      const items=[...choices.querySelectorAll('button:enabled')].filter(b=>!b.hidden)
      items[(items.indexOf(current)+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus()
      return
    }
    if(e.key==='Enter'&&(!focused||choices.contains(e.target))){e.preventDefault();current?.click();return}
  }
  if(dialog.open)return
  if(screen==='home'){if(controls.map.light.includes(e.code))switchOrbit();return}
  if(e.code==='Tab'&&(e.shiftKey||hangar.open||photo||focused))return
  if(focused&&['Space','Enter'].includes(e.code))return
  if(down(e.code))e.preventDefault()
})
addEventListener('keyup',e=>{
  controls.release(e.code)
  if(e.code.startsWith('Alt'))controls.release('Alt+Mouse0')
  if(bindings.open)bindings.inputEvent(e.code,false)
})
let nextFocus=0
function focusedPanel(){
  const modal=document.activeElement?.closest?.('dialog[open]')
  return modal||[...document.querySelectorAll('dialog[open]')].at(-1)||
    (hangar.open?$('#hangar'):photo?$('#photo'):$('#home'))
}
function focusStep(step){
  const root=focusedPanel()
  const buttons=[...root.querySelectorAll('button:enabled,input:not([type=hidden]),select,[tabindex="0"]')].filter(n=>n.getClientRects().length)
  if(!buttons.length)return
  const i=buttons.indexOf(document.activeElement)
  buttons[(i<0?0:(i+step+buttons.length)%buttons.length)].focus()
}
function padButton(index,pressed){
  const code='Pad'+index
  if(bindings.open&&bindings.inputEvent(code,pressed))return
  if(!pressed){controls.release(code);return}
  audio.start()
  if(active()){down(code);return}
  if((index===14||index===15)&&stepYardSelect(document.activeElement,index===14?-1:1))return
  if([4,5,12,13,14,15].includes(index))return focusStep([4,12,14].includes(index)?-1:1)
  if(index===1||index===9||index===8){
    const root=focusedPanel()
    if(root.matches('dialog')){if(root.dispatchEvent(new Event('cancel',{cancelable:true})))root.close()}
    else if(hangar.open)execute('launch')
    else if(photo)togglePhoto()
    return
  }
  if(index===0||index===7){
    if(!focusedPanel().contains(document.activeElement))focusStep(1)
    const focused=document.activeElement
    if(focused.matches('svg [role=button]'))focused.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key:'Enter'}))
    else focused.click?.()
  }
  if(index===2&&hangar.open)action('hold')
  if(index===3&&hangar.open)action('journal')
}
function padMove(left,right,dt){
  if(active()&&phase===1&&!move){
    if(controls.held('aim')){
      moveCursor(Math.max(1,Math.min(view.w-1,cursor.x+right.x*dt*680)),Math.max(1,Math.min(view.h-1,cursor.y+right.y*dt*680)))
    }else if(right.x||right.y)view.rotate(right.x*dt*310,right.y*dt*174)
    return
  }
  if(chart.open&&right.y)chart.zoom(Math.exp(-right.y*dt*1.7))
  else if(hangar.open){hangar.turnTo+=right.x*dt*2;hangar.zoom=Math.min(1.65,Math.max(.7,hangar.zoom-right.y*dt))}
  else if(photo)photo.turn(right.x*dt*280,right.y*dt*170)
  const d=left.y||left.x
  if(Math.abs(d)>.4&&performance.now()>nextFocus){focusStep(Math.sign(d));nextFocus=performance.now()+200}
}
addEventListener('blur',()=>{
  resetInput()
  save()
  if(active() && (!game.end||move)) showPanel('pause')
})
addEventListener('pagehide',save)
document.addEventListener('visibilitychange',()=>{
  last=performance.now()
  if(document.hidden){resetInput();radio.silence();save();audio.ctx?.suspend()}
  else if(audio.ctx) audio.start()
})
addEventListener('resize',()=>{
  if(!view) return
  cursor.x*=innerWidth/view.w
  cursor.y*=innerHeight/view.h
  view.resize();fx.resize()
  if(photo){photo.dirty=true;photo.render();return}
  if(game&&!hangar.open) {
    if(phase<1)return
    view.fight(game,{x:0,z:0})
    drawHud()
  }
})
function fly(dt) {
  const light=lighting.warmth
  const delta=Number(opts.orbit==='amber')-light.value
  light.value+=Math.sign(delta)*Math.min(Math.abs(delta),1.31*dt)
  if(phase<1) {
    phase=Math.min(1,phase+dt/1.06)
    if(phase<1) {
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
  const pressed=id=>Number(controls.press(id))
  view.rotate((pressed('spinR')-pressed('spinL'))*dt*204,0)
  view.scale((pressed('far')-pressed('near'))*dt*810)
  const input={...controls.motion(),...view.aim(cursor,game.player,game.enemies),
    primary:controls.press('primary'),interact:controls.press('interact'),capture:controls.press('capture'),
    ...miningView.pick(game,cursor),fire:controls.press('fire'),alt:controls.press('alt')}
  const frameTime=dt
  controls.taps.clear()
  let actual=input
  while(dt>0){
    const step=Math.min(dt,1/120)
    actual=game.sector?assist(game,input):input
    game.step(step,actual)
    if(game.sector&&!game.end){
      questStep(game,step,actual)
      advanceFleet(game.campaign,step)
      stepLife(game,step,actual)
      stepIndustry(game,step,actual)
      stepFrontier(game,step)
    }
    game.mining?.step(step,actual)
    input.primary=controls.held('primary')
    input.interact=controls.held('interact')
    input.fire=controls.held('fire')
    input.alt=controls.held('alt')
    fx.update(step)
    dt-=step
    if(pendingArchive)break
  }
  if(!game.end)instruments.predict(game,actual)
  settle()
  view.fight(game,fx.shake(opts.shake&&!view.reducedMotion),frameTime)
  drawHud()
  if(pendingArchive){
    puzzles.show(game,pendingArchive)
    pendingArchive=null
  }
  if(game.end&&game.resultTime>1.14){
    screen='result'
    showPanel(game.sector?'recovery':game.end)
  }
}
let last=performance.now()
function run(t){
  if(document.hidden){last=t;requestAnimationFrame(run);return}
  const dt=Math.max(0,Math.min((t-last)/1000,.085))
  controls.poll(padButton,(left,right)=>padMove(left,right,dt),()=>{
    resetInput();if(active()){showPanel('pause');notice('Геймпад отключён')}
  })
  bindings.tick()
  if(!dialog.open&&(screen==='home'||(active()&&phase===1)))view.adapt((t-last)/1000)
  last=t
  if(screen==='home') view.menu(t/1000,cursor,demo)
  else if(hangar.open&&!chart.open&&!miningView.open)view.fight(game,{x:0,z:0},dt,hangar.viewport())
  else if(photo)photo.render()
  else if(active()) fly(dt)
  signals.update(active()&&!move&&phase===1&&!fx.hideUI)
  radio.update(active()&&!move&&phase===1&&!fx.hideUI)
  audio.tick(active(),game?.player,game,view.bearing,hangar.open)
  requestAnimationFrame(run)
}
try{
  view=new View()
  fx=new Effects(view)
  miningView=new MiningView(view)
  miningView.sheet.current=dockMenu.current
  hangar.storage=miningView.sheet.storage={
    retry:save,export:()=>archive.exportPending(),
    get pending(){return profiles.pending},
    get conflict(){return profiles.conflict===profiles.id},
    get message(){return profiles.message}
  }
  miningView.sheet.changed=operation=>{
    if(operation)audio.play(operation==='jettison'?'release':'trade',0,0,operation)
    if(hangar.open)hangar.render()
    return save()
  }
  view.prepareWorld()
  menuStatus()
  requestAnimationFrame(run)
} catch(error){
  $('#error').hidden=false
  $('#error').textContent='Не удалось запустить 3D. Нужен браузер с WebGL 2 и включённым аппаратным ускорением.'
  console.error(error)
}
