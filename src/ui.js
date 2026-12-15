import {t,languages,points,decimal} from './i18n.js'
import {CHAPTERS,ROOMS,GUARD_INTERVAL,VECTOR,MAX_LEVEL,runLevel,currentRoom,bossAt,offer,reward} from './chapters.js'
import {WAVES,WAVE_SIZE,waveCount} from './battle.js'
import {perkCard,pickedPerks} from './perk-cards.js'
import {intelScreen} from './chapter-intel.js'
import {BOSS_LOOT,SLOTS,cargo,fits,itemFor,itemName,LEVELS,MODULE_MAX,tracks,mergePlan,canRemove,merge,tune,trainingCatalog} from './equipment.js'
import {itemPower,shipPower,previewPower} from './power.js'
import {HULLS} from './fleet.js'
import {available,quote,energyStatus,MAX_ENERGY,CHAPTER_COST,ENERGY_INTERVAL} from './profile.js'
import {effects,presets,matchingPreset} from './graphics.js'
export {home,missionInfo,panelContent,stat,frame,primary,detail,button,pad,runLabel,cr,unlockedCount}

const large=['bay','hold','fleet','journal','map','radio','campaign','arena']
const icon=k=>`<svg aria-hidden="true" class="${k==='pilot'?'pilot':'i '+(large.includes(k)?'big':'')}"><use href="#${k}"/></svg>`
const button=(key,body,css='',extra='')=>`<button type="button" data-action="${key}" class="${css}" ${extra}>${body}</button>`
const tool=(k,svg=k)=>button(k,icon(svg),'',`aria-label="${t.menu[k]}" title="${t.menu[k]}"`)
const util=k=>button(k,icon(k)+t.menu[k],'utility')
const pad=i=>String(i).padStart(2,'0')
const callsign=i=>i===0?'bodrich':t.menu.pilot+' '+pad(i+1)
const cr=n=>points(n)+' CR'
const primary=(k,text)=>button(k,icon('launch')+`<span class="te">${text}</span>`,'primary')
const stat=(k,value)=>`<div class="stat"><span>${k}</span><b>${value}</b></div>`
const detail=(key,title,tip,active=false,locked=false)=>button(key,`<b>${title}</b><small>${tip}</small>`,'detail'+(active?' selected':''),locked?'disabled':'')
const frame=(title,body,kicker='VOID RIFT',back='back')=>`
  ${back?button(back,icon('cross'),'exit',`aria-label="${t.close}"`):''}
  <div class="stamp light">${kicker}</div><h2 class="te" id="panel-title">${title}</h2>${body}`
const runLabel=r=>`${CHAPTERS[r.chapter].name} · ${t.waveOf(currentRoom(r),ROOMS)}`
const unlockedCount=p=>CHAPTERS.filter((_,i)=>available(p,i)).length

export function runSummary(run){
  // At an open gate run.room points to the next fight, including after a boss.
  const wave=Math.ceil(run.room/GUARD_INTERVAL)*GUARD_INTERVAL
  const boss=bossAt(CHAPTERS[run.chapter],wave)
  const prize=BOSS_LOOT[wave]?.label??t.items
  return stat(t.level,`${runLevel(run)} / ${MAX_LEVEL}`)+
    stat(t.run.earned,cr(run.earned))+
    (run.loot.length?stat(t.run.collected,run.loot.length):'')+
    stat(t.campaign.bossWave(wave),boss.name)+stat(t.campaign.reward,prize)
}

const energyCost=()=>`<span class="energy-cost" role="img" aria-label="${t.charge.cost(CHAPTER_COST)}">${icon('bolt')}−${CHAPTER_COST}</span>`
const energyAttrs=energy=>energy.amount<CHAPTER_COST?'disabled data-cost':'data-cost'
const countdown=seconds=>pad(Math.floor(seconds/60))+':'+pad(seconds%60)
const timer=seconds=>`<span class="energy-time" role="timer" aria-live="off">${countdown(seconds)}</span>`

function energyMeter({amount,seconds}){
  return `<span class="energy-meter">
    <small class="energy-regen" ${seconds?'':'hidden'}>${t.charge.next} ${timer(seconds)}</small>
    ${icon('bolt')}<span><span class="energy-value">${amount}</span><em> / ${MAX_ENERGY}</em></span>
  </span>`
}

export function chapterAction(p,key,label){
  const energy=energyStatus(p)
  return stat(t.energy,energyMeter(energy))+
    button(key,icon('launch')+`<span class="te">${label}</span>`+energyCost(),'primary',energyAttrs(energy))
}

// Keep the carousel, dialog focus and hangar scroll position intact on refill.
export function updateEnergy(p){
  const {amount,seconds}=energyStatus(p)
  function sync(selector,key,value){
    for(const el of document.querySelectorAll(selector))if(el[key]!==value)el[key]=value
  }
  sync('.energy-time','textContent',countdown(seconds))
  sync('.energy-value','textContent',String(amount))
  sync('.energy-regen','hidden',seconds===0)
  sync('button[data-cost]','disabled',amount<CHAPTER_COST)
}

function powerDelta(change){
  const value=(change>0?'+':change<0?'−':'±')+points(Math.abs(change))
  const tone=change>0?'gain':change<0?'loss':'even'
  return `<span class="power-delta ${tone}" role="img" aria-label="${t.power.title} ${value}">${icon('power')}${value}</span>`
}

function powerMeter(fit,previous){
  const {total}=shipPower(fit)
  const delta=previous!==undefined&&previous!==total?powerDelta(total-previous):''
  return button('power',`${icon('power')}<span><small>${t.power.title}</small><b>${points(total)}</b></span>${delta}`,
    'power-meter',`title="${t.power.help}"`)
}

function powerScreen(p,training){
  const {total,hull,slots}=shipPower(training?.fit??p.fit)
  const row=(name,score)=>`<div class="power-row" style="--share:${100*score/total}%">${stat(name,points(score))}</div>`
  const parts=SLOTS.filter(s=>slots[s.key]).map(s=>row(s.name,slots[s.key])).join('')
  if(training)return frame(`${t.power.title} <span class="light">${points(total)}</span>`,
    row(t.hull,hull)+parts+`<p>${t.power.training}</p>`,
    t.menu.arena+' · '+VECTOR.name)
  const chapter=CHAPTERS[p.chapter]
  return frame(`${t.power.title} <span class="light">${points(total)}</span>`,
    row(t.hull,hull)+parts+
    `<p>${t.power.factors}</p>`+
    `<p class="light">${t.power.recommended(chapter.boss,points(chapter.recommendedPower))}</p>`+
    `<p>${t.power.minimum}</p>`+
    primary('bay',t.toHangar),VECTOR.name)
}

function home(state,mode,slot,previousPower,training){
  const {index,profiles,options}=state,p=profiles[index]
  if(mode==='arena')training??={fit:p.fit,count:null}
  const fit=training?.fit??p.fit
  const stock=cargo(p.fit)
  const profile=button('profile',`${icon('pilot')}<span><b>${callsign(index)}</b><small>${t.menu.slot} ${pad(index+1)}</small></span>${icon('down')}`,'profile row')
  const top=`<div class="top"><span class="spacer"></span>${profile}${powerMeter(fit,previousPower)}<div class="funds">
    ${button('energy',energyMeter(energyStatus(p)),'energy',`title="${t.charge.help}"`)}
    ${button('cash',icon('credit')+cr(p.credits).replace('CR','<em>CR</em>'),'cash',`title="${t.menu.cash}"`)}
    ${button('hold',icon('hold')+quantity(stock),'',`title="${t.menu.inHold}"`)}
    </div><span class="divider"></span><div class="tools">${tool('sound',options.enabled?'sound':'muted')}${tool('settings')}${tool('full')}</div>
    </div>`

  const modes=['campaign','bay','arena'].map(k=>button(k,icon(k)+t.menu[k],'mode',`aria-pressed="${k===mode}"`)).join('')

  const footer=`<footer class="menu-bar"><nav class="modes" aria-label="${t.menu.modes}">${modes}</nav>
    <nav class="hints">${util('profile')}${util('controls')}</nav></footer>`
  if(mode==='bay'||mode==='arena')return top+hangar(p,slot,stock,training)+footer
  return `${top}
    ${button('bay',`<span class="schema"></span><span><span class="stamp">${t.classes.frigate}</span><span class="te">${VECTOR.name}</span></span>`+icon('chevron'),'idship',`title="${t.menu.openHangar}"`)}
    <section class="summary campaign">
      ${chapterPicker(p)}
      <div class="mission-info" aria-live="polite" aria-atomic="true">${missionInfo(p)}</div>
    </section>${footer}`
}

function chapterPicker(p){
  const arrow=(n,label)=>button('slide:'+n,icon('chevron'),'arrow '+(n<0?'prev':'next'),
    `aria-label="${label}" aria-keyshortcuts="Arrow${n<0?'Left':'Right'}" title="${label} (${n<0?'←':'→'})"`)
  const planets=CHAPTERS.map((map,i)=>{
    const locked=!available(p,i)
    const desc=`${t.campaign.chapter} ${i+1} · ${map.name}${locked?' · '+t.campaign.locked:''}`
    return button('preview:'+i,`<span class="world"></span>${locked?icon('locked'):''}`,
      'planet '+map.system,`aria-label="${desc}" title="${desc}" aria-current="${i===p.chapter}"`)
  }).join('')
  return `<nav class="chapter-picker" aria-label="${t.campaign.select}" aria-roledescription="${t.campaign.carousel}">
    ${arrow(-1,t.campaign.prev)}
    <div class="planet-track"><i class="orbit-guide"></i>${planets}</div>
    ${arrow(1,t.campaign.next)}
  </nav>`
}

function bossRoute(map,best){
  const next=Math.min(Math.floor(best/GUARD_INTERVAL),map.bosses.length-1)
  const stops=map.bosses.map((boss,i)=>{
    const wave=(i+1)*GUARD_INTERVAL,prize=BOSS_LOOT[wave]?.label??t.items
    const name=t.campaign.bounty(wave,boss.name,prize)
    return button('boss:'+i,`<span class="wave-number">${wave}</span>
      <span class="bounty"><b>${boss.name}</b><span>${icon('hold')}${prize}</span></span>`,
      'stop'+(wave<=best?' passed':'')+(i===next?' next':''),`aria-label="${name}"`)
  }).join('')
  return `<div class="route-title"><span>${t.campaign.bosses}</span><span>${t.campaign.best} <b>${best} / ${ROOMS}</b></span></div>
    <nav class="boss-route" aria-label="${t.campaign.route}">${stops}</nav>`
}

function missionInfo(p,trial=false,count=null){
  if(trial)return trainingLaunch(count)
  const i=p.chapter,map=CHAPTERS[i],locked=!available(p,i)
  const label=locked?t.campaign.unavailable:p.best[i]===ROOMS?t.campaign.replay:t.campaign.launch
  const tip=locked?t.campaign.prerequisite(CHAPTERS[i-1].name):t.campaign.waves(ROOMS)
  const below=shipPower(p.fit).total<map.recommendedPower
  const rating=button('power',`${t.campaign.recommended} ${icon('power')}${points(map.recommendedPower)}`,
    'recommended'+(below?' below':''),`title="${t.campaign.ratingTip}" aria-label="${t.campaign.rating} ${points(map.recommendedPower)}"`)
  const energy=energyStatus(p)
  return `<div class="mission-copy">
      <div class="mission"><span class="stamp">${t.campaign.chapterOf(i+1,CHAPTERS.length)}</span>${rating}</div>
      <h2>${map.name}</h2>
      <p class="target">${tip}</p>
      ${bossRoute(map,p.best[i])}
    </div>
    ${button('launch',`${icon(locked?'locked':'launch')}<span class="te">${label}</span>
      ${locked?'':energyCost()+`<kbd>Enter</kbd><span class="energy-wait">${t.charge.empty} · ${t.charge.next} ${timer(energy.seconds)}</span>`}`,
      'cta',locked?'disabled':energyAttrs(energy))}
    ${button('intel',icon('journal')+t.campaign.enemies,'utility')}`
}

const quantity=stacks=>stacks.reduce((total,item)=>total+item.count,0)
function stats(gear){
  switch(gear.type){
    case 'turret':return t.stats.turret(decimal(gear.damage),decimal(gear.interval))
    case 'gun':return t.stats.gun(decimal(gear.damageFactor))
    case 'shield':return t.stats.shield(gear.capacity,decimal(gear.regen))
    case 'repair':return t.stats.repair(decimal(gear.regen),decimal(gear.delay))
    case 'engine':return t.stats.engine(decimal(gear.thrust),decimal(gear.speed),decimal(gear.handling))
  }
}

function moduleNames(gear){
  const {damage,rate,regen,delay,module}=t.stats
  return {damageLevel:damage,rateLevel:rate,regenLevel:regen,delayLevel:delay,moduleLevel:module[gear.type]}
}

function installedGear(p,slot,gear){
  const plan=mergePlan(p.fit,gear.id,slot)
  const fusion=plan?button(`combine:${gear.id}:${slot}`,
    `<b>${t.hangar.mergeTo} ${LEVELS[gear.level]}</b><span>${Math.min(3,plan.count)} / 3</span>`,'fusion',plan.count<3?'disabled':''):
    `<div class="fusion">${t.hangar.maxTier} · X</div>`
  const names=moduleNames(gear)
  const upgrades=tracks(gear).map(k=>{
    const q=quote(p,slot,k)
    const delta=q?powerDelta(previewPower(p.fit,f=>tune(f,q.id,k,q.rank))):''
    return button('upgrade:'+k,`<b>${names[k]}</b>${delta}<span>${gear[k]}${q?' → '+q.rank:''}</span>
      <strong>${q?cr(q.price):t.hangar.max}</strong>`,'upgrade',!q||q.price>p.credits?'disabled':'')
  }).join('')
  return `<header><span class="stamp light">${t.hangar.installed}</span>
      ${canRemove(p.fit,slot)?button('remove',t.hangar.remove+' '+powerDelta(-itemPower(gear)),'unfit'):''}</header>
    <h2 class="te" title="${gear.description??gear.name}">${gear.name}</h2>
    <div class="ranks" aria-label="${t.hangar.rank(gear.level,LEVELS.length)}">${LEVELS.map((_,i)=>`<i class="${i<gear.level?'lit':''}"></i>`).join('')}</div>
    <p>${stats(gear)}</p>${fusion}
    ${plan&&plan.count<3?`<small>${t.hangar.copies}</small>`:''}
    <h3 class="stamp">${t.hangar.upgrades} · ${t.hangar.upTo(MODULE_MAX)}</h3>${upgrades}
    <small>${t.hangar.shared}</small>`
}

function stockRow(item,installed){
  const combine=item.count>=3&&item.level<LEVELS.length
  const swap=item.id===installed?.id?`<small>${t.hangar.spare}</small>`:
    button('fit:'+item.id,t.hangar.install+' '+powerDelta(itemPower(item)-itemPower(installed)),'swap',`title="${stats(item)}"`)
  return `<div class="stack"><span title="${item.description??stats(item)}">${item.name} <em>×${item.count}</em></span>
    ${combine?button('combine:'+item.id,t.hangar.merge+' → '+LEVELS[item.level],'fuse-stock'):''}
    ${swap}</div>`
}

function hold(fit){
  const stock=cargo(fit)
  if(!stock.length)return frame(t.hangar.emptyHold,`<p>${t.hangar.bossLoot}</p>`+
    Object.entries(BOSS_LOOT).map(([wave,{label}])=>stat(t.wave+' '+wave,label)).join('')+
    stat(t.wave+' '+ROOMS,t.hangar.extra)+primary('bay',t.toHangar))
  const groups=SLOTS.slice(2).map(s=>{
    const items=stock.filter(item=>item.type===s.type)
    if(!items.length)return ''
    const names=items.map(m=>m.name+' ×'+m.count).join(' · ')
    const title=s.type==='turret'?t.hangar.turrets:s.name
    return detail('stock:'+s.type,title+' · '+quantity(items),names)
  })
  return frame(t.menu.hold,`<p>${t.hangar.stock(quantity(stock))}</p>`+groups.join(''))
}

export function trainingHint(count){
  if(count===null)return t.training.hint
  if(count===0)return t.training.free
  if(count>WAVE_SIZE)return t.training.waves(points(waveCount(count)),WAVE_SIZE)
  return t.training.single
}

function trainingLaunch(count){
  const step=(n,label)=>button('enemies:'+n,n>0?'+':'−','',`aria-label="${label}"`)
  const waves=WAVES.map(w=>w.length).join(' + ')
  return `<section class="training-launch">
    <div class="training-heading"><h2 class="te">${VECTOR.name}</h2>${button('resetView',t.hangar.reset)}</div>
    <div class="training-actions">
      <div class="enemy-picker">
        <label for="enemies" class="stamp">${t.training.enemies}</label>
        <div class="enemy-count">${step(-1,t.training.remove)}
          <input id="enemies" type="number" inputmode="numeric" min="0" max="${Number.MAX_SAFE_INTEGER}" step="1"
            value="${count??''}" placeholder="${t.training.auto}" aria-describedby="training-hint">
          ${step(1,t.training.add)}</div>
      </div>
      ${button('waves',`${t.training.classic}<small>${waves}</small>`,'classic',`aria-pressed="${count===null}"`)}
      ${button('launch',`${icon('launch')}<span class="te">${t.training.launch}</span><kbd>Enter</kbd>`,'cta')}
    </div>
    <p id="training-hint" aria-live="polite">${trainingHint(count)}</p>
  </section>`
}

function trainingLocker(fit,slot,gear){
  const catalog=trainingCatalog(slot)
  const selected=catalog.find(m=>m.kind===gear?.kind)
  const choice=(action,label,active)=>button(action,label,'',`aria-pressed="${active}"`)
  const models=catalog.map(m=>choice('fit:'+m.ids[(gear?.level??1)-1],m.name,m===selected)).join('')
  const levels=gear?LEVELS.map((label,i)=>choice('fit:'+selected.ids[i],label,gear.level===i+1)).join(''):''
  const modules=gear?tracks(gear).map(k=>{
    const level=gear[k]
    return `<label class="stat training-module"><span>${moduleNames(gear)[k]}</span>
      <input type="range" min="1" max="${MODULE_MAX}" step="1" value="${level}" data-track="${k}"
        style="--level:${sliderFill(level,1,MODULE_MAX)}">
      <span class="setting-value" aria-hidden="true">${level} / ${MODULE_MAX}</span></label>`
  }).join(''):''
  return `<section class="locker training-gear">
    <header><span class="stamp light">${t.training.all}</span>
      ${canRemove(fit,slot.key)?button('remove',t.hangar.remove,'unfit'):''}</header>
    <h2 class="te">${slot.name}</h2>
    <div class="training-models" role="group" aria-label="${t.training.model}">${models}</div>
    ${gear?`<h3 class="stamp">${t.training.level}</h3>
      <div class="training-levels" role="group" aria-label="${t.training.pickLevel}">${levels}</div>
      <h3 class="stamp">${t.hangar.upgrades}</h3>${modules}
      <div class="training-stats"><p>${stats(gear)}</p>${gear.description?`<small>${gear.description}</small>`:''}</div>`:
      `<p class="training-stats">${t.training.choose}</p>`}
  </section>`
}

function hangar(p,slot,inventory,training){
  const fit=training?.fit??p.fit,gear=itemFor(fit,fit.installed[slot])
  const hull=HULLS[VECTOR.key],chosen=SLOTS.find(s=>s.key===slot)
  const compatible=s=>inventory.filter(m=>fits(s,m))
  const stock=compatible(chosen)
  const slots=SLOTS.map(s=>{
    const item=itemFor(fit,fit.installed[s.key]),available=training?0:quantity(compatible(s))
    const badge=available?`<em title="${t.hangar.inHold}">+${available}</em>`:''
    const label=item?item.name:t.hangar.empty
    return button('slot:'+s.key,`${icon('slot-'+s.type)}<span><b>${s.name}</b>${item?'<small>'+label+'</small>':''}</span>${badge}`,
      'detail'+(s.key===slot?' selected':'')+(item?'':' vacant'),
      `aria-pressed="${s.key===slot}" aria-label="${s.name}. ${label}${available?'. '+t.hangar.inHold+' '+available:''}"`)
  }).join('')
  const rack=`<div class="rack"><h2 class="te">${t.hangar.title}</h2>${slots}
      ${training?button('copyFit',icon('bay')+t.training.copy,'utility'):''}</div>
    <div class="turntable" aria-label="${t.hangar.rotate}"></div>`
  if(training)return rack+missionInfo(p,true,training.count)+trainingLocker(fit,chosen,gear)
  const drop=Object.entries(BOSS_LOOT).find(([,loot])=>loot.type===chosen.type)
  const hint=drop?t.hangar.find(drop[0]):t.hangar.engine
  return rack+`<div class="spec"><span class="stamp light">${t.classes.frigate} · ${t.hangar.hp} ${hull.hp}</span><h2 class="te">${VECTOR.name}</h2>
    <p>${t.hangar.view} ${button('resetView',t.hangar.reset)}</p></div>
    <section class="locker">
      ${gear?installedGear(p,slot,gear):`<span class="stamp light">${t.hangar.vacant}</span><h2 class="te">${chosen.name}</h2>`}
      <h3 class="stamp">${stock.length?t.hangar.inHold+' · '+quantity(stock):t.hangar.where}</h3>
      <div class="stock">${stock.map(m=>stockRow(m,gear)).join('')||
        '<p>'+hint+'</p>'}</div>
    </section>`
}

export function mergeScreen(fit,id,slot){
  const plan=mergePlan(fit,id,slot)
  if(!plan||plan.count<3)return
  const item=itemFor(fit,id),next=itemFor(fit,plan.next)
  const warning=plan.clear.map(s=>`<p class="vacated">${t.hangar.warning(s.name)}</p>`).join('')
  const where=slot?t.hangar.fitted:t.hangar.toHold
  const change=slot?stat(t.hangar.power,powerDelta(previewPower(fit,f=>merge(f,id,slot)))):''
  return frame(t.hangar.merge,stat('×3',item.name)+`<p>${stats(item)}</p>`+
    stat('×1',next.name)+`<p class="light">${stats(next)}</p>`+change+warning+
    primary('merge:'+id+(slot?':'+slot:''),t.hangar.combine)+button('back',t.hangar.cancel,'plain'),where)
}

export function lootList(loot){
  const stacks=new Map()
  for(const item of loot){
    if(!stacks.has(item.id))stacks.set(item.id,{...item,count:0})
    stacks.get(item.id).count++
  }
  return `<section class="loot"><h3>${t.hangar.toHold} · ${loot.length}</h3>${[...stacks.values()].map(m=>
    `<div class="stat" data-level="${m.level}"><span>${itemName(m)}</span><b>×${m.count}</b></div>`).join('')}</section>`
}

function languagePicker(){
  const choices=Object.entries(languages).map(([code,name])=>
    button('language:'+code,`<span aria-hidden="true">${code.toUpperCase()}</span>${name}${icon('chevron')}`,
      'language-choice',`lang="${code}"`)).join('')
  return `<div class="language-mark">${icon('language')}</div>
    <h2 id="panel-title"><span lang="en">Choose a language</span> <span lang="ru">Выбери язык</span></h2>
    ${choices}`
}

function settings(options){
  const {hints}=t.settings
  const language=`<label class="language-setting">${icon('language')}<span>${t.settings.language}</span>
    <select data-option="language">${Object.entries(languages).map(([code,name])=>
      `<option lang="${code}" value="${code}" ${code===options.language?'selected':''}>${name}</option>`).join('')}
    </select></label>`
  const rows=fields=>Object.entries(fields).map(([key,name])=>{
    const value=options[key]
    const toggle=typeof value==='boolean'
    const input=toggle?`type="checkbox" ${value?'checked':''}`:
      `type="range" min="0" max="100" value="${value}" style="--level:${value}%" aria-valuetext="${value}%"`
    const tip=hints[key]?` title="${hints[key]}"`:''
    return `<label class="stat"${tip}><span>${name}</span><input ${input} data-option="${key}">
      ${toggle?'':'<span class="setting-value" aria-hidden="true">'+value+'%</span>'}</label>`
  }).join('')
  const current=matchingPreset(options)
  const styles=Object.entries(presets).map(([id,p])=>
    button('preset:'+id,p.name,'',`aria-pressed="${current===id}"`)).join('')
  const tabs=`<div class="settings-tabs" role="group" aria-label="${t.settings.section}">
    ${button('section:graphics',icon('display')+t.settings.graphics,'','aria-pressed="true" aria-controls="graphics"')}
    ${button('section:audio',icon('sound')+t.settings.audio,'','aria-pressed="false" aria-controls="audio"')}
  </div>`
  const graphics=`<section id="graphics" aria-label="${t.settings.graphics}">
    <div class="presets" role="group" aria-label="${t.settings.styles}">${styles}</div>
    ${rows(effects)}
    <div class="camera-options">${rows(t.settings.camera)}</div>
    <p class="motion-note">${t.settings.reduced}</p>
  </section>`
  const sound=`<section id="audio" aria-label="${t.settings.audio}" hidden>
    ${rows(t.settings.sound)}
  </section>`
  const stamp=button('revealLoot','VOID RIFT','','data-taps="0" aria-controls="secret-loot" aria-expanded="false"')
  const claim=button('claimLoot',icon('hold')+t.settings.claim,'plain','id="secret-loot" hidden')
  return frame(t.menu.settings,language+tabs+graphics+sound+claim+'<div role="status"></div>',stamp)
}

const sliderFill=(value,min,max)=>100*(value-min)/(max-min)+'%'
export function updateSlider(input){
  const value=input.dataset.track?input.value+' / '+input.max:input.value+'%'
  input.style.setProperty('--level',sliderFill(input.valueAsNumber,input.min,input.max))
  input.setAttribute('aria-valuetext',value)
  input.nextElementSibling.textContent=value
}

export function updateEffects(dialog,options){
  const current=matchingPreset(options)
  for(const button of dialog.querySelectorAll('.presets button')){
    button.setAttribute('aria-pressed',button.dataset.action==='preset:'+current)
  }
  for(const input of dialog.querySelectorAll('#graphics input[type=range]')){
    input.value=options[input.dataset.option]
    updateSlider(input)
  }
}

function controlGuide(){
  const group=(heading,rows)=>`<section><h3>${heading}</h3>${rows.map(([label,...keys])=>
    `<div class="stat"><span>${label}</span><span>${keys.map(key=>'<kbd>'+key+'</kbd>').join('')}</span></div>`
  ).join('')}</section>`
  return frame(t.menu.controls,`<div class="bindings">
    ${group(t.controls.flight,[
      [t.controls.thrust,'W','S'],[t.controls.turn,'A','D'],[t.controls.strafe,'Q','E'],[t.boost,'Shift'],[t.controls.brake,'X']
    ])}
    ${group(t.controls.fire,[
      [t.controls.aim,t.controls.mouse],[t.controls.turrets,t.leftClick],[t.slots.gun,t.space]
    ])}
    ${group(t.controls.menu,[
      [t.pause,'Esc','P'],[t.controls.chapter,'←','→'],[t.controls.perk,'1','2','3']
    ])}
  </div><p>${t.controls.aimHint}</p><p>${t.controls.perkHint}</p>`)
}

function upgradeScreen(run){
  const {chapter,room}=run,map=CHAPTERS[chapter],next=room+1
  const defeated=bossAt(map,room),upcoming=bossAt(map,next),item=run.loot.find(m=>m.wave===room)
  const source=defeated?t.offer.bonus(defeated.name):`${t.level} ${runLevel(run)} / ${MAX_LEVEL}`
  const destination=upcoming?t.bossName(next===ROOMS?t.superboss:t.boss,upcoming.name):map.name
  return `<section class="offer ${map.system}">
    <div class="offer-body">
      <header>
        <div class="offer-source">${source}</div>
        <h2 class="te" id="panel-title">${t.offer.title}</h2>
        <div class="sector-clear">${t.waveCleared(room)}
          <span class="reward">${icon('credit')}+${cr(reward(chapter,room))}</span>
          ${item?`<span class="reward">${icon('hold')}${t.hangar.toHold} · ${itemName(item)}</span>`:''}
        </div>
        <div class="sector-route">${icon('launch')}
          <div>${t.waveOf(next,ROOMS)}<b>${destination}</b></div>
        </div>
      </header>
      <div class="perks">${offer(run).map((k,i)=>perkCard(run,k,i)).join('')}</div>
      <footer>
        ${pickedPerks(run)||`<span>${t.offer.duration}</span>`}
        ${button('home',`<kbd>Esc</kbd> ${t.offer.leave}`,'leave')}
      </footer>
    </div>
  </section>`
}

export function pauseScreen(game){
  const progress=game.run?runSummary(game.run):''
  return frame(t.pause,progress+pickedPerks(game.run)+primary('resume',t.run.resume)+
    '<div class="result-actions">'+button('controls',t.menu.controls,'plain')+button('settings',t.menu.settings,'plain')+'</div>'+
    button('home',game.run?t.run.end:t.run.exit,'plain')+
    (game.run?`<p>${t.run.keep}</p>`:''),
    game.run?runLabel(game.run):t.menu.arena,'resume')
}

export function results(game,profile){
  const won=game.end==='won',run=game.run
  const title=run?(won?t.run.clear:t.run.lost):(won?t.run.victory:t.run.defeat)
  const next=run&&won&&run.chapter<CHAPTERS.length-1
  const reward=next?t.run.unlocked(CHAPTERS[run.chapter+1].name):
    won&&run?t.run.all:run?.loot.length?t.run.loot:run?t.run.turret(GUARD_INTERVAL):''
  return frame(title,stat(t.run.kills,run?run.kills:game.kills)+
    (run?stat(t.level,`${runLevel(run)} / ${MAX_LEVEL}`)+
      stat(t.run.waves,`${game.room-Number(!won)} / ${ROOMS}`)+stat(t.run.received,cr(run.earned)):'')+
    (reward?`<p>${reward}</p>`:'')+(run?.loot.length?lootList(run.loot):'')+
    (run?chapterAction(profile,next?'next':'retry',next?t.campaign.next:t.run.retry):primary('retry',t.run.retry))+
    '<footer class="result-actions">'+(run?button('bay',t.toHangar,'plain'):'')+button('home',t.mainMenu,'plain')+'</footer>',
    run?game.map.name:t.menu.arena,'home')
}

function panelContent(key,state,training){
  const p=state.profiles[state.index],r=p.run,o=state.options
  switch(key){
    case 'intel':return frame(CHAPTERS[p.chapter].name,intelScreen(CHAPTERS[p.chapter]),`${t.campaign.chapter} ${pad(p.chapter+1)} · ${t.campaign.intel}`)
    case 'power':return powerScreen(p,training)
    case 'profile':return frame(t.menu.profile,state.profiles.map((a,i)=>{
      const rating=points(shipPower(a.fit).total)
      const title=callsign(i)+`<span class="profile-power" role="img" aria-label="${t.power.title} ${rating}">${icon('power')}${rating}</span>`
      const progress=t.menu.chapters+' '+a.cleared+' / '+CHAPTERS.length
      return detail('switch:'+i,title,`${cr(a.credits)}　·　${progress}`,i===state.index)
    }).join(''))
    case 'radio':return frame(t.menu.radio,CHAPTERS.slice(0,unlockedCount(p)).map(m=>`<h3>${m.name}</h3><p>${m.message}</p><p class="light">${m.warning}</p>`).join(''),t.menu.briefings)
    case 'journal':return frame(t.menu.journal,stat(t.menu.kills,p.kills)+CHAPTERS.map((m,i)=>stat(m.name,p.best[i]+' / '+ROOMS)).join(''))
    case 'cash':return frame(t.menu.cash,stat(t.menu.balance,cr(p.credits))+`<p>${t.menu.credits}</p>`+primary('bay',t.toHangar))
    case 'energy':return frame(t.energy,stat(t.charge.available,energyMeter(energyStatus(p)))+
      `<p>${t.charge.flight(CHAPTER_COST)}</p>
      <p>${t.charge.refill(ENERGY_INTERVAL/60_000)}</p>
      <p class="light">${t.charge.free}</p>`)
    case 'hold':return hold(p.fit)
    case 'controls':return controlGuide()
    case 'language':return languagePicker()
    case 'settings':return settings(o)
    case 'offer':return upgradeScreen(r)
  }
}
