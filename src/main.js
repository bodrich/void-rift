import './menu.css'
import './hud.css'
import './panels.css'
import './offer.css'
import './chapter-intel.css'
import {inspectFleet} from './chapter-intel.js'
import {flight} from './combat.js'
import {Sound} from './sound.js'
import {Controls} from './bindings.js'
import {t,setLanguage,localizeDocument} from './i18n.js'
import {perkPreviews} from './perk-preview.js'
import {effects,presets} from './graphics.js'
import {choose,offer,settle,equipment} from './chapters.js'
import {SAVE_KEY,stateFrom,serializeState,startChapter,upgrade} from './profile.js'
import {SLOTS,install,remove,merge,mergePlan,chapterLoot,trainingFit,tune} from './equipment.js'
import {shipPower} from './power.js'
import {mountCarousel} from './carousel.js'
import {home,missionInfo,panelContent,pauseScreen,results,unlockedCount,lootList,mergeScreen,updateEnergy,trainingHint,updateSlider,updateEffects} from './ui.js'

const $=s=>document.querySelector(s)
const dialog=$('#panel'),banner=$('#warning')
function warn(key){
  banner.hidden=false
  banner.dataset.warning=key
  banner.textContent=t.errors[key]
}
function load(){
  try{
    const raw=JSON.parse(localStorage.getItem(SAVE_KEY))
    const loaded=stateFrom(raw)
    if(Array.isArray(raw?.profiles)&&raw.profiles.some(p=>p?.run))save(loaded)
    return loaded
  }
  catch{warn('load');return stateFrom()}
}
const state=load(),opts=state.options
const profile=()=>state.profiles[state.index]
function save(data=state){
  try{localStorage.setItem(SAVE_KEY,serializeState(data))}
  catch{warn('save')}
}
const audio=new Sound(opts),controls=new Controls()
const cursor={x:innerWidth/2,y:innerHeight/2}
const pose={zoom:1,rotation:0}
let mode='campaign',slot=SLOTS[0].key,drag=null,loadout,combat,carousel,previews,intel,training
let previewScene=false,claimedLoot

function applyLanguage(code){
  setLanguage(code)
  localizeDocument()
  if(!banner.hidden)warn(banner.dataset.warning)
}

function selectSection(section){
  for(const tab of dialog.querySelectorAll('.settings-tabs button')){
    const id=tab.getAttribute('aria-controls'),active=id===section
    tab.setAttribute('aria-pressed',active)
    document.getElementById(id).hidden=!active
  }
  dialog.scrollTop=0
}

function changeLanguage(code){
  if(opts.language===code)return
  applyLanguage(code)
  opts.language=code
  save()
  if(!combat){close();return warn('start')}
  if(dialog.dataset.page==='language')return menu()

  // Keep the current tab, training loadout and paused flight intact.
  if(combat.game)combat.localize()
  else{
    const field=$('#enemies')
    renderHome()
    if(field&&!field.validity.valid){
      $('#enemies').value=field.value
      updateEnemies($('#enemies'))
    }
  }
  const section=dialog.querySelector('.settings-tabs [aria-pressed=true]').getAttribute('aria-controls')
  const taps=dialog.querySelector('[data-taps]').dataset.taps
  dialog.innerHTML=panelContent('settings',state,training)
  selectSection(section)
  const stamp=dialog.querySelector('[data-taps]')
  stamp.dataset.taps=taps
  if(taps>=5){
    stamp.setAttribute('aria-expanded','true')
    $('#secret-loot').hidden=false
    if(claimedLoot)dialog.querySelector('[role="status"]').innerHTML=lootList(claimedLoot)
  }
  dialog.querySelector('[data-option="language"]').focus({preventScroll:true})
}

function renderHome(previousPower){
  carousel?.destroy()
  const desk=$('#desk'),active=desk.querySelector('button:focus-visible')
  const focusGroup=active?.closest('[role="group"]')?.getAttribute('aria-label')
  const sameSlot=desk.querySelector('.rack .selected')?.dataset.action==='slot:'+slot
  const scroll=sameSlot&&desk.querySelector('.stock')?.scrollTop
  // The simulator survives retries and pauses, but never enters the save.
  if(mode==='arena')training??={fit:trainingFit(profile().fit),count:null}
  else training=null
  pose.size=training ? .0265 : .029
  loadout=equipment(training??profile())
  document.body.classList.toggle('dock',mode!=='campaign')
  desk.innerHTML=home(state,mode,slot,previousPower,training)
  const stock=desk.querySelector('.stock')
  if(stock&&scroll)stock.scrollTop=scroll
  if(active){
    const group=focusGroup&&desk.querySelector(`[role="group"][aria-label="${focusGroup}"]`)
    const replacement=(group||desk).querySelector(`[data-action="${active.dataset.action}"]:enabled`)
    const target=replacement??desk.querySelector('.rack .selected,.mode[aria-pressed=true]')
    target?.focus({preventScroll:true})
  }
  carousel=mode==='campaign'?mountCarousel($('#frame'),profile().chapter,(chapter,direction)=>{
    const p=profile()
    p.chapter=chapter
    if(navigator.userActivation?.isActive)audio.start()
    audio.play('glide',direction)
    const info=$('.mission-info')
    const focused=info.querySelector('button:focus-visible')?.dataset.action
    info.style.setProperty('--direction',direction)
    info.innerHTML=missionInfo(p)
    if(focused)info.querySelector(`[data-action="${focused}"]:enabled`)?.focus({preventScroll:true})
    save()
  }):null
}
function close(){
  controls.clear()
  drag=null
  previews=null
  intel?.release()
  intel=null
  if(dialog.open)dialog.close()
  if(['offer','intel','language'].includes(dialog.dataset.page))dialog.replaceChildren()
  dialog.dataset.page=''
}
function menu(next='campaign'){
  close()
  profile().run=null
  if(combat.game)combat.clear()
  document.body.className='v2'
  $('#frame').hidden=false
  mode=next
  $('#frame').scrollTop=0
  renderHome()
}
function show(key,content,bossIndex){
  controls.clear()
  drag=null
  if(key==='radio'){
    profile().read=unlockedCount(profile())
    $('.unread')?.remove()
    save()
  }
  dialog.dataset.page=key
  dialog.innerHTML=content??(key==='pause'?pauseScreen(combat.game):key==='result'?results(combat.game,profile()):panelContent(key,state,training))
  previews=key==='offer'?perkPreviews(dialog,combat.view.skies[profile().run.chapter]):null
  if(!dialog.open)dialog.showModal()
  dialog.scrollTop=0
  if(key==='intel')intel=inspectFleet(dialog,combat.view,profile().chapter,bossIndex)
  else if(key==='language'){
    const preferred=navigator.language.startsWith('ru')?'ru':'en'
    dialog.querySelector('[lang="'+preferred+'"].language-choice').focus({preventScroll:true})
  }
  else if(key==='settings'){
    claimedLoot=null
    previewScene=!combat.game
    dialog.querySelector('.settings-tabs button').focus({preventScroll:true})
  }
  else dialog.querySelector('.primary,.perk,.selected')?.focus({preventScroll:true})
}
function back(){
  const key=dialog.dataset.page
  if(key==='language')return
  if(key==='offer'||key==='result')return menu(combat.game?.run||key==='offer'?'campaign':'arena')
  if(combat.game&&key!=='pause')return show('pause')
  close()
}
function start(){
  const p=profile()
  if(mode==='arena'){
    if(!combat.game&&!updateEnemies($('#enemies')))return
  }else{
    const action=startChapter(p)
    if(action==='locked')return
    if(action==='empty')return audio.play('denied')
    save()
  }
  close()
  $('#frame').hidden=true
  document.body.className='flying'
  combat.launch(p,mode==='arena'?training:null)
  audio.play('launch')
}
function advance(){
  const p=profile()
  if(p.run.pending)return show('offer')
  close()
  combat.launch(p)
}
function updateEnemies(field){
  const count=field.value===''?null:field.valueAsNumber
  const valid=field.validity.valid&&(count===null||Number.isSafeInteger(count))
  if(valid)training.count=count
  $('.classic').setAttribute('aria-pressed',valid&&count===null)
  $('.training-launch .cta').disabled=!valid
  $('#training-hint').textContent=valid?trainingHint(count):field.validity.rangeOverflow?
    t.training.tooMany:t.training.invalid
  return valid
}
function applyEffects(){
  updateEffects(dialog,opts)
  combat.view.setGraphics(opts)
  save()
}
function changeAction(action,source){
  const [key,arg,socket]=action.split(':'),p=profile(),i=Number(arg)
  const fit=training?.fit??p.fit
  const before=['fit','remove','merge','upgrade','copyFit','tune'].includes(key)?shipPower(fit).total:undefined
  switch(key){
    case 'language':return changeLanguage(arg)
    case 'bay':{
      const loot=combat.game?.run?.loot
      if(loot?.length){
        const empty=SLOTS.find(s=>!fit.installed[s.key]&&loot.some(m=>m.type===s.type))
        if(empty)slot=empty.key
      }
      return menu(key)
    }
    case 'campaign':case 'arena':return menu(key)
    case 'home':return menu(mode)
    case 'back':return back()
    case 'pause':if(combat.game&&!combat.game.end)show('pause');return
    case 'resume':return close()
    case 'slide':return carousel?.move(i)
    case 'preview':return carousel?.select(i)
    case 'boss':return show('intel',null,i)
    case 'inspect':return intel?.select(i)
    case 'switch':state.index=i;mode='campaign';break
    case 'stock':{
      const slots=SLOTS.filter(s=>s.type===arg)
      const ready=slots.find(s=>mergePlan(p.fit,p.fit.installed[s.key],s.key)?.count>=3)
      slot=(ready??slots.find(s=>!p.fit.installed[s.key])??slots[0]).key
      mode='bay'
      break
    }
    case 'slot':slot=arg;break
    case 'fit':install(fit,slot,arg);break
    case 'remove':remove(fit,slot);break
    case 'copyFit':training.fit=trainingFit(p.fit);break
    case 'tune':tune(training.fit,fit.installed[slot],arg,Number(socket));break
    case 'waves':case 'enemies':{
      const field=$('#enemies')
      if(key==='waves')field.value=''
      else field.stepUp(i)
      return updateEnemies(field)
    }
    case 'combine':{
      const content=mergeScreen(p.fit,arg,socket)
      if(content)show('merge',content)
      return
    }
    case 'merge':merge(p.fit,arg,socket);break
    case 'upgrade':upgrade(p,slot,arg);break
    case 'resetView':pose.zoom=1;pose.rotation=0;return
    case 'section':return selectSection(arg)
    case 'preset':
      Object.assign(opts,presets[arg].values)
      return applyEffects()
    case 'revealLoot':
      if(++source.dataset.taps===5){
        source.setAttribute('aria-expanded','true')
        const claim=$('#secret-loot')
        claim.hidden=false
        claim.focus()
      }
      return
    case 'claimLoot':{
      claimedLoot=chapterLoot(p.fit)
      save()
      if(!combat.game)renderHome()
      const status=dialog.querySelector('[role="status"]')
      status.innerHTML=lootList(claimedLoot)
      status.scrollIntoView({block:'nearest'})
      audio.play('reward')
      return
    }
    case 'sound':opts.enabled=!opts.enabled;audio.volume();break
    case 'full':{
      const toggle=document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()
      toggle.catch(()=>warn('full'))
      return
    }
    case 'launch':case 'retry':case 'next':return start()
    case 'take':
      if(choose(p.run,arg))advance()
      return
    default:return show(key)
  }
  if(mode!=='arena'||key==='sound')save()
  close()
  renderHome(before)
}

function setupInput(){
  const offerStep={ArrowUp:-1,ArrowDown:1,ArrowLeft:-1,ArrowRight:1}
  $('#desk').addEventListener('input',e=>{
    if(e.target.id==='enemies')updateEnemies(e.target)
    if(e.target.dataset.track)updateSlider(e.target)
  })
  // Rebuild the ship only on release, so a drag keeps its original slider.
  $('#desk').addEventListener('change',e=>{
    const track=e.target.dataset.track
    if(!track||!training)return
    changeAction(`tune:${track}:${e.target.value}`)
    $(`[data-track="${track}"]`).focus({preventScroll:true})
  })
  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-action]')
    if(!b||b.disabled)return
    audio.start()
    const picker=b.closest('.chapter-picker')
    const action=b.dataset.action
    if(!picker&&!action.startsWith('take:')&&action!=='next')audio.play('click')
    if(e.detail&&picker)b.blur()
    changeAction(action,b)
  })
  dialog.addEventListener('cancel',e=>{e.preventDefault();back()})
  dialog.addEventListener('pointermove',e=>{
    if(!previews||e.pointerType!=='mouse'||(!e.movementX&&!e.movementY))return
    const card=e.target.closest('.perk')
    if(card&&card!==document.activeElement)card.focus({preventScroll:true})
  })
  dialog.addEventListener('change',e=>{
    if(e.target.dataset.option==='language')changeLanguage(e.target.value)
  })
  dialog.addEventListener('input',e=>{
    const el=e.target,key=el.dataset.option
    if(key==='language'||!Object.hasOwn(opts,key))return
    opts[key]=el.type==='checkbox'?el.checked:el.valueAsNumber
    if(Object.hasOwn(effects,key))return applyEffects()
    if(el.type==='range')updateSlider(el)
    if(key==='tracing'){
      combat.view.setGraphics(opts)
      previewScene=true
    }else if(key!=='shake')audio.volume()
    save()
    if(!combat.game&&key==='enabled')renderHome()
  })
  document.addEventListener('keydown',e=>{
    if(e.metaKey||e.altKey||e.ctrlKey)return
    const code=e.code
    if(dialog.open){
      if(e.repeat&&(code==='Space'||code==='Enter'&&dialog.dataset.page==='settings')){e.preventDefault();return}
      if(!e.repeat&&dialog.dataset.page==='offer'&&/^Digit[123]$/.test(code)){
        const pick=offer(profile().run)[Number(code.at(-1))-1]
        changeAction('take:'+pick)
      }else if(intel&&offerStep[code]){
        e.preventDefault()
        intel.move(offerStep[code])
      }else if(['offer','language'].includes(dialog.dataset.page)&&offerStep[code]){
        const cards=[...dialog.querySelectorAll('.perk,.language-choice')]
        const i=cards.indexOf(document.activeElement)
        if(i>=0){
          e.preventDefault()
          cards[(i+offerStep[code]+cards.length)%cards.length].focus()
        }
      }else if(!e.repeat&&code==='KeyP'&&dialog.dataset.page==='pause')close()
      return
    }
    if(!combat)return
    if(combat.game){
      if(code==='KeyP'||code==='Escape'){
        e.preventDefault()
        if(!e.repeat)changeAction('pause')
      }else if(e.repeat||controls.start(code))e.preventDefault()
      return
    }
    if(e.repeat)return
    if(code==='Escape')menu()
    if(carousel&&['ArrowLeft','ArrowRight'].includes(code)){
      e.preventDefault()
      carousel.move(code==='ArrowLeft'?-1:1)
    }
    if(code==='Enter'&&mode!=='bay'&&!e.target.closest('button,[data-track]')){
      e.preventDefault()
      audio.start()
      start()
    }
  })
  window.addEventListener('keyup',e=>controls.release(e.code))
  document.addEventListener('contextmenu',e=>e.preventDefault())
  // Mouse events report each button independently, including a left release
  // while another button is still held.
  window.addEventListener('mousedown',e=>{
    if(combat?.game&&!dialog.open&&e.button===0&&!e.target.closest('button'))controls.start('Mouse0')
  })
  window.addEventListener('mouseup',e=>{
    if(e.button===0)controls.release('Mouse0')
  })
  window.addEventListener('pointerdown',e=>{
    if(!dialog.open&&e.button===0&&e.target.closest('.turntable')){
      drag=e.clientX
      e.target.setPointerCapture(e.pointerId)
    }
  })
  window.addEventListener('pointermove',e=>{
    cursor.x=e.clientX
    cursor.y=e.clientY
    if(drag!==null){pose.rotation+=(cursor.x-drag)*.012;drag=cursor.x}
  })
  window.addEventListener('pointerup',()=>{drag=null})
  window.addEventListener('pointercancel',()=>{controls.release('Mouse0');drag=null})
  window.addEventListener('wheel',e=>{
    if(!dialog.open&&e.target.closest('.turntable'))
      pose.zoom=Math.min(1.35,Math.max(.7,pose.zoom*Math.exp(-e.deltaY*.001)))
  },{passive:true})
  function pause(){
    controls.clear()
    drag=null
    if(!dialog.open&&combat?.game)changeAction('pause')
  }
  window.addEventListener('blur',pause)
  // History navigation can restore an entire live document from bfcache.
  window.addEventListener('pagehide',()=>{if(profile().run)menu()})
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){pause();audio.ctx?.suspend()}
    else if(audio.ctx)audio.start()
  })
}
const menuFrame=$('#frame')
let compactScale=0
function resize(){
  compactScale=innerWidth/innerHeight<=1.2?Math.min(innerWidth/680,Math.max(.64,innerHeight/1460),1):0
  if(!compactScale)menuFrame.scrollTop=0
  menuFrame.classList.toggle('compact',!!compactScale)
  menuFrame.style.setProperty('--scale',compactScale||Math.min(innerWidth/1920,innerHeight/1080))
  combat.resize()
  if(dialog.dataset.page==='settings')previewScene=true
  else if(dialog.dataset.page==='pause')combat.redraw()
}
function drawSettings(t){
  const {view,game}=combat
  if(previewScene){
    if(game)combat.redraw()
    else{
      const box=dialog.getBoundingClientRect(),side=box.left>innerWidth*.25
      const w=side?box.left:innerWidth,h=side?innerHeight:box.top
      const layout={x:w/2,y:h/2,frame:Math.min(w*1.45,h*2.25)}
      view.menu(view.reducedMotion?2.2:t/1000,cursor,loadout,null,carousel?.position??0,layout)
    }
  }else view.optics.present(false)
  previewScene=false
}
let last=performance.now(),nextEnergyUpdate=0
function tick(t){
  const elapsed=(t-last)/1000
  last=t
  if(!document.hidden){
    const {view,game}=combat
    if((!game||dialog.dataset.page==='result')&&t>=nextEnergyUpdate){
      updateEnergy(profile())
      nextEnergyUpdate=t+1000
    }
    if(!dialog.open||dialog.dataset.page==='language'){
      view.adapt(elapsed)
      if(game)combat.step(Math.max(0,Math.min(.085,elapsed)))
      else view.menu(view.reducedMotion?2.2:t/1000,cursor,loadout,mode==='campaign'?null:pose,carousel?.position??0,
        compactScale?{x:innerWidth/2,y:335*compactScale-menuFrame.scrollTop,frame:compactScale*(mode==='campaign'?960:1250)}:null)
    }else if(previews)previews(t/1000,view.reducedMotion)
    else if(intel)intel.draw()
    else if(dialog.dataset.page==='settings')drawSettings(t)
    audio.tick(!!game&&!dialog.open,game?.player,game,view.cameraBearing??view.bearing)
  }
  requestAnimationFrame(tick)
}

setupInput()
if(opts.language)applyLanguage(opts.language)
else{
  loadout=equipment(profile())
  show('language')
}
try{
  combat=flight({controls,audio,cursor,opts,
    onEnd(game){if(game.run){settle(profile(),game);save()}},
    onJump(){combat.launch(profile(),false,true)},
    onResult(game){
      if(game.end==='cleared')advance()
      else show('result')
    }
  })
  resize()
  window.addEventListener('resize',resize)
  if(opts.language)menu()
  requestAnimationFrame(tick)
}catch(error){
  warn('start')
  console.error(error)
}
