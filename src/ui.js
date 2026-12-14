import {CHAPTERS,ROOMS,GUARD_INTERVAL,VECTOR,MAX_LEVEL,runLevel,currentRoom,bossAt,offer,reward} from './chapters.js'
import {WAVES,WAVE_SIZE,waveCount} from './battle.js'
import {perkCard,pickedPerks} from './perk-cards.js'
import {intelScreen} from './chapter-intel.js'
import {BOSS_LOOT,SLOTS,cargo,fits,itemFor,LEVELS,MODULE_MAX,tracks,mergePlan,canRemove,merge,tune,trainingCatalog} from './equipment.js'
import {itemPower,shipPower,previewPower} from './power.js'
import {HULLS} from './fleet.js'
import {available,quote,energyStatus,MAX_ENERGY,CHAPTER_COST,ENERGY_INTERVAL} from './profile.js'
import {effects,presets,matchingPreset} from './graphics.js'
export {home,missionInfo,panelContent,stat,frame,primary,detail,button,pad,runLabel,cr,unlockedCount}

const labels={bay:'Ангар',hold:'Трюм',fleet:'Флот',journal:'Журнал',map:'Главы',radio:'Эфир',profile:'Профили',controls:'Управление',settings:'Настройки',cash:'Кредиты',full:'Полный экран',sound:'Звук',campaign:'Кампания',arena:'Тренировка'}
const large=['bay','hold','fleet','journal','map','radio','campaign','arena']
const icon=k=>`<svg aria-hidden="true" class="${k==='pilot'?'pilot':'i '+(large.includes(k)?'big':'')}"><use href="#${k}"/></svg>`
const button=(key,body,css='',extra='')=>`<button type="button" data-action="${key}" class="${css}" ${extra}>${body}</button>`
const tool=(k,svg=k)=>button(k,icon(svg),'',`aria-label="${labels[k]}" title="${labels[k]}"`)
const util=k=>button(k,icon(k)+labels[k],'utility')
const pad=i=>String(i).padStart(2,'0')
const callsign=i=>i===0?'bodrich':'Пилот '+pad(i+1)
const cr=n=>n.toLocaleString('ru-RU')+' CR'
const offerTitle='Выбери навык'
const primary=(k,text)=>button(k,icon('launch')+`<span class="te">${text}</span>`,'primary')
const stat=(k,value)=>`<div class="stat"><span>${k}</span><b>${value}</b></div>`
const detail=(key,title,tip,active=false,locked=false)=>button(key,`<b>${title}</b><small>${tip}</small>`,'detail'+(active?' selected':''),locked?'disabled':'')
const frame=(title,body,kicker='VOID RIFT',back='back')=>`
  ${back?button(back,icon('cross'),'exit','aria-label="Закрыть"'):''}
  <div class="stamp light">${kicker}</div><h2 class="te" id="panel-title">${title}</h2>${body}`
const runLabel=r=>`${CHAPTERS[r.chapter].name} · Волна ${currentRoom(r)} из ${ROOMS}`
const unlockedCount=p=>CHAPTERS.filter((_,i)=>available(p,i)).length

export function runSummary(run){
  // At an open gate run.room points to the next fight, including after a boss.
  const wave=Math.ceil(run.room/GUARD_INTERVAL)*GUARD_INTERVAL
  const boss=bossAt(CHAPTERS[run.chapter],wave)
  const prize=BOSS_LOOT[wave]?.label??'3–7 предметов'
  return stat('Уровень',`${runLevel(run)} / ${MAX_LEVEL}`)+
    stat('Заработано',cr(run.earned))+
    (run.loot.length?stat('Предметов собрано',run.loot.length):'')+
    stat('Босс на '+wave+'-й волне',boss.name)+stat('Награда',prize)
}

const energyCost=`<span class="energy-cost" role="img" aria-label="Расход энергии — ${CHAPTER_COST}">${icon('bolt')}−${CHAPTER_COST}</span>`
const energyAttrs=energy=>energy.amount<CHAPTER_COST?'disabled data-cost':'data-cost'
const countdown=seconds=>pad(Math.floor(seconds/60))+':'+pad(seconds%60)
const timer=seconds=>`<span class="energy-time" role="timer" aria-live="off">${countdown(seconds)}</span>`

function energyMeter({amount,seconds}){
  return `<span class="energy-meter">
    <small class="energy-regen" ${seconds?'':'hidden'}>+1 через ${timer(seconds)}</small>
    ${icon('bolt')}<span><span class="energy-value">${amount}</span><em> / ${MAX_ENERGY}</em></span>
  </span>`
}

export function chapterAction(p,key,label){
  const energy=energyStatus(p)
  return stat('Энергия',energyMeter(energy))+
    button(key,icon('launch')+`<span class="te">${label}</span>`+energyCost,'primary',energyAttrs(energy))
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

const points=n=>n.toLocaleString('ru-RU')
function powerDelta(change){
  const value=(change>0?'+':change<0?'−':'±')+points(Math.abs(change))
  const tone=change>0?'gain':change<0?'loss':'even'
  return `<span class="power-delta ${tone}" role="img" aria-label="Мощность ${value}">${icon('power')}${value}</span>`
}

function powerMeter(fit,previous){
  const {total}=shipPower(fit)
  const delta=previous!==undefined&&previous!==total?powerDelta(total-previous):''
  return button('power',`${icon('power')}<span><small>Мощность</small><b>${points(total)}</b></span>${delta}`,
    'power-meter','title="Из чего складывается мощность"')
}

function powerScreen(p,training){
  const {total,hull,slots}=shipPower(training?.fit??p.fit)
  const row=(name,score)=>`<div class="power-row" style="--share:${100*score/total}%">${stat(name,points(score))}</div>`
  const parts=SLOTS.filter(s=>slots[s.key]).map(s=>row(s.name,slots[s.key])).join('')
  if(training)return frame(`Мощность <span class="light">${points(total)}</span>`,
    row('Корпус',hull)+parts+'<p>Это тренировочный корабль. В ангаре осталось твоё снаряжение.</p>',
    'Тренировка · '+VECTOR.name)
  const chapter=CHAPTERS[p.chapter]
  return frame(`Мощность <span class="light">${points(total)}</span>`,
    row('Корпус',hull)+parts+
    '<p>Мощность зависит от корпуса, снаряжения и улучшений. Предметы в трюме и навыки в расчёт не входят.</p>'+
    `<p class="light">Для боя с боссом «${chapter.boss}» рекомендуем ${points(chapter.recommendedPower)}.</p>`+
    '<p>Начать главу можно с любой мощностью.</p>'+
    primary('bay','В ангар'),VECTOR.name)
}

function home(state,mode,slot,previousPower,training){
  const {index,profiles,options}=state,p=profiles[index]
  if(mode==='arena')training??={fit:p.fit,count:null}
  const fit=training?.fit??p.fit
  const stock=cargo(p.fit)
  const profile=button('profile',`${icon('pilot')}<span><b>${callsign(index)}</b><small>Профиль ${pad(index+1)}</small></span>${icon('down')}`,'profile row')
  const top=`<div class="top"><span class="spacer"></span>${profile}${powerMeter(fit,previousPower)}<div class="funds">
    ${button('energy',energyMeter(energyStatus(p)),'energy','title="Энергия для запуска главы"')}
    ${button('cash',icon('credit')+cr(p.credits).replace('CR','<em>CR</em>'),'cash','title="Кредиты"')}
    ${button('hold',icon('hold')+quantity(stock),'','title="Оборудование в трюме"')}
    </div><span class="divider"></span><div class="tools">${tool('sound',options.enabled?'sound':'muted')}${tool('settings')}${tool('full')}</div>
    </div>`

  const modes=['campaign','bay','arena'].map(k=>button(k,icon(k)+labels[k],'mode',`aria-pressed="${k===mode}"`)).join('')

  const footer=`<footer class="menu-bar"><nav class="modes" aria-label="Режимы">${modes}</nav>
    <nav class="hints">${util('profile')}${util('controls')}</nav></footer>`
  if(mode==='bay'||mode==='arena')return top+hangar(p,slot,stock,training)+footer
  return `${top}
    ${button('bay',`<span class="schema"></span><span><span class="stamp">Фрегат</span><span class="te">${VECTOR.name}</span></span>`+icon('chevron'),'idship','title="Открыть ангар"')}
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
    const desc=`Глава ${i+1} · ${map.name}${locked?' · Закрыто':''}`
    return button('preview:'+i,`<span class="world"></span>${locked?icon('locked'):''}`,
      'planet '+map.system,`aria-label="${desc}" title="${desc}" aria-current="${i===p.chapter}"`)
  }).join('')
  return `<nav class="chapter-picker" aria-label="Выбор главы" aria-roledescription="Карусель">
    ${arrow(-1,'Предыдущая глава')}
    <div class="planet-track"><i class="orbit-guide"></i>${planets}</div>
    ${arrow(1,'Следующая глава')}
  </nav>`
}

function bossRoute(map,best){
  const next=Math.min(Math.floor(best/GUARD_INTERVAL),map.bosses.length-1)
  const stops=map.bosses.map((boss,i)=>{
    const wave=(i+1)*GUARD_INTERVAL,prize=BOSS_LOOT[wave]?.label??'3–7 предметов'
    const name=`Волна ${wave}. ${boss.name}. Награда — ${prize}`
    return button('boss:'+i,`<span class="wave-number">${wave}</span>
      <span class="bounty"><b>${boss.name}</b><span>${icon('hold')}${prize}</span></span>`,
      'stop'+(wave<=best?' passed':'')+(i===next?' next':''),`aria-label="${name}"`)
  }).join('')
  return `<div class="route-title"><span>Волны с боссами</span><span>Рекорд <b>${best} / ${ROOMS}</b></span></div>
    <nav class="boss-route" aria-label="Боссы по волнам">${stops}</nav>`
}

function missionInfo(p,trial=false,count=null){
  if(trial)return trainingLaunch(count)
  const i=p.chapter,map=CHAPTERS[i],locked=!available(p,i)
  const label=locked?'Глава закрыта':p.best[i]===ROOMS?'Повторить главу':'Начать вылет'
  const tip=locked?'Сначала пройди «'+CHAPTERS[i-1].name+'»':`${ROOMS} волн за один вылет`
  const below=shipPower(p.fit).total<map.recommendedPower
  const rating=button('power',`Рекомендуется ${icon('power')}${points(map.recommendedPower)}`,
    'recommended'+(below?' below':''),`title="Рекомендуемая мощность для последнего босса" aria-label="Рекомендуемая мощность ${points(map.recommendedPower)}"`)
  const energy=energyStatus(p)
  return `<div class="mission-copy">
      <div class="mission"><span class="stamp">Глава ${i+1} из ${CHAPTERS.length}</span>${rating}</div>
      <h2>${map.name}</h2>
      <p class="target">${tip}</p>
      ${bossRoute(map,p.best[i])}
    </div>
    ${button('launch',`${icon(locked?'locked':'launch')}<span class="te">${label}</span>
      ${locked?'':energyCost+'<kbd>Enter</kbd><span class="energy-wait">Нет энергии · +1 через '+timer(energy.seconds)+'</span>'}`,
      'cta',locked?'disabled':energyAttrs(energy))}
    ${button('intel',icon('journal')+'Противники и награды','utility')}`
}

const quantity=stacks=>stacks.reduce((total,item)=>total+item.count,0)
const decimal=n=>n.toLocaleString('ru-RU',{maximumFractionDigits:4})
function stats(gear){
  switch(gear.type){
    case 'turret':return `${decimal(gear.damage)} урона каждые ${decimal(gear.interval)} с`
    case 'gun':return `Урон ×${decimal(gear.damageFactor)} · Автоматический огонь`
    case 'shield':return `Щит ${gear.capacity} · Восстановление ${decimal(gear.regen)}/с`
    case 'repair':return `Ремонт ${decimal(gear.regen)}/с · Задержка ${decimal(gear.delay)} с`
    case 'engine':return `Тяга ×${decimal(gear.thrust)} · Скорость ×${decimal(gear.speed)} · Манёвр ×${decimal(gear.handling)}`
  }
}

function moduleNames(gear){
  return {damageLevel:'Урон',rateLevel:'Темп огня',regenLevel:'Скорость восстановления',
    moduleLevel:{engine:'Динамика',shield:'Ёмкость',repair:'Ремонт'}[gear.type]}
}

function installedGear(p,slot,gear){
  const plan=mergePlan(p.fit,gear.id,slot)
  const fusion=plan?button(`combine:${gear.id}:${slot}`,
    `<b>Слияние до уровня ${LEVELS[gear.level]}</b><span>${Math.min(3,plan.count)} / 3</span>`,'fusion',plan.count<3?'disabled':''):
    '<div class="fusion">Максимальный уровень · X</div>'
  const names=moduleNames(gear)
  const upgrades=tracks(gear).map(k=>{
    const q=quote(p,slot,k)
    const delta=q?powerDelta(previewPower(p.fit,f=>tune(f,q.id,k,q.rank))):''
    return button('upgrade:'+k,`<b>${names[k]}</b>${delta}<span>${gear[k]}${q?' → '+q.rank:''}</span>
      <strong>${q?cr(q.price):'Макс.'}</strong>`,'upgrade',!q||q.price>p.credits?'disabled':'')
  }).join('')
  return `<header><span class="stamp light">Установлено</span>
      ${canRemove(p.fit,slot)?button('remove','Снять '+powerDelta(-itemPower(gear)),'unfit'):''}</header>
    <h2 class="te" title="${gear.description??gear.name}">${gear.name}</h2>
    <div class="ranks" aria-label="Уровень ${gear.level} из 10">${LEVELS.map((_,i)=>`<i class="${i<gear.level?'lit':''}"></i>`).join('')}</div>
    <p>${stats(gear)}</p>${fusion}
    ${plan&&plan.count<3?'<small>Нужны три предмета одной модели и уровня.</small>':''}
    <h3 class="stamp">Улучшения · до ${MODULE_MAX}-го уровня</h3>${upgrades}
    <small>Действуют на все экземпляры этой модели.</small>`
}

function stockRow(item,installed){
  const combine=item.count>=3&&item.level<LEVELS.length
  const swap=item.id===installed?.id?'<small>Запас</small>':
    button('fit:'+item.id,'Установить '+powerDelta(itemPower(item)-itemPower(installed)),'swap',`title="${stats(item)}"`)
  return `<div class="stack"><span title="${item.description??stats(item)}">${item.name} <em>×${item.count}</em></span>
    ${combine?button('combine:'+item.id,'Слияние → '+LEVELS[item.level],'fuse-stock'):''}
    ${swap}</div>`
}

function hold(fit){
  const stock=cargo(fit)
  if(!stock.length)return frame('Трюм пуст','<p>За каждого босса ты получишь снаряжение. Даже если потеряешь корабль, добыча останется в трюме.</p>'+
    Object.entries(BOSS_LOOT).map(([wave,{label}])=>stat('Волна '+wave,label)).join('')+
    stat('Волна '+ROOMS,'Ещё 3–7 предметов')+primary('bay','В ангар'))
  const groups=SLOTS.slice(2).map(s=>{
    const items=stock.filter(item=>item.type===s.type)
    if(!items.length)return ''
    const names=items.map(m=>m.name+' ×'+m.count).join(' · ')
    const title=s.type==='turret'?'Турели':s.name
    return detail('stock:'+s.type,title+' · '+quantity(items),names)
  })
  return frame('Трюм',`<p>Предметов в трюме — ${quantity(stock)}. Выбери, что открыть в ангаре.</p>`+groups.join(''))
}

export function trainingHint(count){
  if(count===null)return 'Для свободного полёта укажи 0 врагов.'
  if(count===0)return 'Свободный полёт без врагов. Esc откроет меню паузы.'
  if(count>WAVE_SIZE)return `Волн — ${points(waveCount(count))}. В каждой до ${WAVE_SIZE} врагов.`
  return 'Все противники появятся в одной волне.'
}

function trainingLaunch(count){
  const step=(n,label)=>button('enemies:'+n,n>0?'+':'−','',`aria-label="${label}"`)
  const waves=WAVES.map(w=>w.length).join(' + ')
  return `<section class="training-launch">
    <div class="training-heading"><h2 class="te">${VECTOR.name}</h2>${button('resetView','Сбросить вид')}</div>
    <div class="training-actions">
      <div class="enemy-picker">
        <label for="enemies" class="stamp">Количество врагов</label>
        <div class="enemy-count">${step(-1,'Убрать врага')}
          <input id="enemies" type="number" inputmode="numeric" min="0" max="${Number.MAX_SAFE_INTEGER}" step="1"
            value="${count??''}" placeholder="Авто" aria-describedby="training-hint">
          ${step(1,'Добавить врага')}</div>
      </div>
      ${button('waves',`Три волны<small>${waves}</small>`,'classic',`aria-pressed="${count===null}"`)}
      ${button('launch',`${icon('launch')}<span class="te">Начать</span><kbd>Enter</kbd>`,'cta')}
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
    <header><span class="stamp light">Доступны все модели</span>
      ${canRemove(fit,slot.key)?button('remove','Снять','unfit'):''}</header>
    <h2 class="te">${slot.name}</h2>
    <div class="training-models" role="group" aria-label="Модель">${models}</div>
    ${gear?`<h3 class="stamp">Уровень предмета</h3>
      <div class="training-levels" role="group" aria-label="Выбери уровень предмета">${levels}</div>
      <h3 class="stamp">Улучшения</h3>${modules}
      <div class="training-stats"><p>${stats(gear)}</p>${gear.description?`<small>${gear.description}</small>`:''}</div>`:
      '<p class="training-stats">Выбери модель. В тренировке можно сразу поставить любое улучшение.</p>'}
  </section>`
}

function hangar(p,slot,inventory,training){
  const fit=training?.fit??p.fit,gear=itemFor(fit,fit.installed[slot])
  const hull=HULLS[VECTOR.key],chosen=SLOTS.find(s=>s.key===slot)
  const compatible=s=>inventory.filter(m=>fits(s,m))
  const stock=compatible(chosen)
  const slots=SLOTS.map(s=>{
    const item=itemFor(fit,fit.installed[s.key]),available=training?0:quantity(compatible(s))
    const badge=available?`<em title="В трюме">+${available}</em>`:''
    const label=item?item.name:'Свободно'
    return button('slot:'+s.key,`${icon('slot-'+s.type)}<span><b>${s.name}</b>${item?'<small>'+label+'</small>':''}</span>${badge}`,
      'detail'+(s.key===slot?' selected':'')+(item?'':' vacant'),
      `aria-pressed="${s.key===slot}" aria-label="${s.name}. ${label}${available?'. В трюме '+available:''}"`)
  }).join('')
  const rack=`<div class="rack"><h2 class="te">Оснащение</h2>${slots}
      ${training?button('copyFit',icon('bay')+'Взять сборку из ангара','utility'):''}</div>
    <div class="turntable" aria-label="Повернуть корабль мышью"></div>`
  if(training)return rack+missionInfo(p,true,training.count)+trainingLocker(fit,chosen,gear)
  const drop=Object.entries(BOSS_LOOT).find(([,loot])=>loot.type===chosen.type)
  const hint=drop?`Победи босса на ${drop[0]}-й волне любой главы.`:'Новый двигатель может выпасть за прохождение главы.'
  return rack+`<div class="spec"><span class="stamp light">Фрегат · Прочность ${hull.hp}</span><h2 class="te">${VECTOR.name}</h2>
    <p>Вращение мышью · Масштаб колёсиком ${button('resetView','Сбросить вид')}</p></div>
    <section class="locker">
      ${gear?installedGear(p,slot,gear):`<span class="stamp light">Слот свободен</span><h2 class="te">${chosen.name}</h2>`}
      <h3 class="stamp">${stock.length?'В трюме · '+quantity(stock):'Где найти'}</h3>
      <div class="stock">${stock.map(m=>stockRow(m,gear)).join('')||
        '<p>'+hint+'</p>'}</div>
    </section>`
}

export function mergeScreen(fit,id,slot){
  const plan=mergePlan(fit,id,slot)
  if(!plan||plan.count<3)return
  const item=itemFor(fit,id),next=itemFor(fit,plan.next)
  const warning=plan.clear.map(s=>`<p class="vacated">Слот «${s.name}» освободится.</p>`).join('')
  const where=slot?'Останется на корабле':'В трюм'
  const change=slot?stat('Мощность корабля',powerDelta(previewPower(fit,f=>merge(f,id,slot)))):''
  return frame('Слияние',stat('×3',item.name)+`<p>${stats(item)}</p>`+
    stat('×1',next.name)+`<p class="light">${stats(next)}</p>`+change+warning+
    primary('merge:'+id+(slot?':'+slot:''),'Объединить')+button('back','Отмена','plain'),where)
}

export function lootList(loot){
  const stacks=new Map()
  for(const item of loot){
    if(!stacks.has(item.id))stacks.set(item.id,{...item,count:0})
    stacks.get(item.id).count++
  }
  return `<section class="loot"><h3>В трюм · ${loot.length}</h3>${[...stacks.values()].map(m=>
    `<div class="stat" data-level="${m.level}"><span>${m.name}</span><b>×${m.count}</b></div>`).join('')}</section>`
}

function settings(options){
  const hints={
    grain:'Мелкий шум, как на киноплёнке.',
    blur:'Смягчает дальний план и оставляет корабль в фокусе.',
    motionBlur:'На скорости детали фона вытягиваются вдоль траектории полёта.',
    bloom:'Светящиеся ореолы вокруг двигателей, огней и вспышек.',
    vignette:'Затемняет края кадра.',
    aberration:'Разделяет красный и синий контуры ближе к краям экрана.',
    scanlines:'Горизонтальные полосы, как на старом мониторе.'
  }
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
  const tabs=`<div class="settings-tabs" role="group" aria-label="Раздел настроек">
    ${button('section:graphics',icon('display')+'Графика','','aria-pressed="true" aria-controls="graphics"')}
    ${button('section:audio',icon('sound')+'Звук','','aria-pressed="false" aria-controls="audio"')}
  </div>`
  const graphics=`<section id="graphics" aria-label="Графика">
    <div class="presets" role="group" aria-label="Наборы эффектов">${styles}</div>
    ${rows(effects)}
    <div class="camera-options">${rows({shake:'Тряска камеры',tracing:'Трассировка лучей'})}</div>
    <p class="motion-note">В системе включено уменьшение движения. Зерно неподвижно, тряска камеры и размытие в движении отключены.</p>
  </section>`
  const sound=`<section id="audio" aria-label="Звук" hidden>
    ${rows({enabled:'Звук',music:'Музыка',sfx:'Звуковые эффекты',ambient:'Фоновые звуки'})}
  </section>`
  const stamp=button('revealLoot','VOID RIFT','','data-taps="0" aria-controls="secret-loot" aria-expanded="false"')
  const claim=button('claimLoot',icon('hold')+'Получить оборудование','plain','id="secret-loot" hidden')
  return frame('Настройки',tabs+graphics+sound+claim+'<div role="status"></div>',stamp)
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
  return frame('Управление',`<div class="bindings">
    ${group('Полёт',[
      ['Вперёд и назад','W','S'],['Поворот','A','D'],['Боковая тяга','Q','E'],['Форсаж','Shift'],['Тормоз','X']
    ])}
    ${group('Огонь',[
      ['Навести турели','Мышь'],['Стрелять из турелей','ЛКМ'],['Курсовое орудие','Пробел']
    ])}
    ${group('Меню',[
      ['Пауза','Esc','P'],['Сменить главу','←','→'],['Выбрать навык','1','2','3']
    ])}
  </div><p>Турели следят за прицелом в пределах своего сектора. Курсовое орудие стреляет прямо по носу. ЛКМ и пробел можно нажимать одновременно.</p>
    <p>На экране навыков работают и стрелки. Нажми Enter, чтобы подтвердить выбор.</p>`)
}

function upgradeScreen(run){
  const {chapter,room}=run,map=CHAPTERS[chapter],next=room+1
  const defeated=bossAt(map,room),upcoming=bossAt(map,next),item=run.loot.find(m=>m.wave===room)
  const source=defeated?`Бонус за босса «${defeated.name}»`:`Уровень ${runLevel(run)} / ${MAX_LEVEL}`
  const destination=upcoming?`${next===ROOMS?'Супербосс':'Босс'} «${upcoming.name}»`:map.name
  return `<section class="offer ${map.system}">
    <div class="offer-body">
      <header>
        <div class="offer-source">${source}</div>
        <h2 class="te" id="panel-title">${offerTitle}</h2>
        <div class="sector-clear">Волна ${room} пройдена
          <span class="reward">${icon('credit')}+${cr(reward(chapter,room))}</span>
          ${item?`<span class="reward">${icon('hold')}В трюм · ${item.name}</span>`:''}
        </div>
        <div class="sector-route">${icon('launch')}
          <div>Волна ${next} из ${ROOMS}<b>${destination}</b></div>
        </div>
      </header>
      <div class="perks">${offer(run).map((k,i)=>perkCard(run,k,i)).join('')}</div>
      <footer>
        ${pickedPerks(run)||'<span>Навык действует до конца вылета</span>'}
        ${button('home','<kbd>Esc</kbd> Выйти с добычей','leave')}
      </footer>
    </div>
  </section>`
}

function panelContent(key,state,training){
  const p=state.profiles[state.index],r=p.run,o=state.options
  switch(key){
    case 'intel':return frame(CHAPTERS[p.chapter].name,intelScreen(CHAPTERS[p.chapter]),'Глава '+pad(p.chapter+1)+' · Разведка')
    case 'power':return powerScreen(p,training)
    case 'profile':return frame('Профили',state.profiles.map((a,i)=>{
      const rating=points(shipPower(a.fit).total)
      const title=callsign(i)+`<span class="profile-power" role="img" aria-label="Мощность ${rating}">${icon('power')}${rating}</span>`
      const progress='Пройдено глав '+a.cleared+' / '+CHAPTERS.length
      return detail('switch:'+i,title,`${cr(a.credits)}　·　${progress}`,i===state.index)
    }).join(''))
    case 'radio':return frame('Эфир',CHAPTERS.slice(0,unlockedCount(p)).map(m=>`<h3>${m.name}</h3><p>${m.message}</p><p class="light">${m.warning}</p>`).join(''),'Сводки станции B2')
    case 'journal':return frame('Журнал',stat('Всего сбито',p.kills)+CHAPTERS.map((m,i)=>stat(m.name,p.best[i]+' / '+ROOMS)).join(''))
    case 'cash':return frame('Кредиты',stat('На счету',cr(p.credits))+'<p>За каждую пройденную волну ты получаешь кредиты. В ангаре их можно потратить на улучшения.</p>'+primary('bay','В ангар'))
    case 'energy':return frame('Энергия',stat('В запасе',energyMeter(energyStatus(p)))+
      `<p>На вылет в кампании уходит ${CHAPTER_COST} ед. энергии. Если выйти из главы, следующий вылет начнётся с первой волны.</p>
      <p>Раз в ${ENERGY_INTERVAL/60_000} минут восстанавливается единица энергии, даже когда игра закрыта.</p>
      <p class="light">На тренировку энергия не тратится.</p>`)
    case 'hold':return hold(p.fit)
    case 'controls':return controlGuide()
    case 'settings':return settings(o)
    case 'offer':return upgradeScreen(r)
  }
}
