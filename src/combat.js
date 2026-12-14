import {View} from './scene.js'
import {Battle} from './battle.js'
import {ChapterBattle,ROOMS,MAX_LEVEL,bossAt,equipment,levelProgress,reward} from './chapters.js'
import {Effects} from './effects.js'
import {Scanner} from './scanner.js'
import {Dial} from './dial.js'
import {Instruments} from './instruments.js'
import {fleetHUD} from './fleet-hud.js'
import {distance} from './flight.js'

const $=selector=>document.querySelector(selector)

export function flight({controls,audio,cursor,opts,onEnd,onResult,onJump}){
  const view=new View(opts),fx=new Effects(view)
  const scanner=new Scanner(),dial=new Dial()
  const instruments=new Instruments(()=>audio.play('denied'))
  let game,departure,phase,noticeUntil,settled

  function clear(){
    controls.clear()
    if(game)view.clearBattle()
    game=null
    departure=null
    instruments.reset()
    fx.clear()
    $('#commander').hidden=$('#combat').hidden=$('#instruments').hidden=$('#effects').hidden=true
  }

  function launch(profile,training,arriving=false){
    const transition=!game&&!view.reducedMotion&&(training||!profile.run.gate)
    const keepCamera=game?.end==='cleared'&&game.run===profile.run
    clear()
    if(!view.worldGroup)view.prepareWorld()
    game=training?new Battle(event,false,equipment(training),training.count):new ChapterBattle(profile,event,arriving)
    settled=false
    $('#sector-name').textContent=training?'Тренировка':`Глава ${game.run.chapter+1} · ${game.map.name}`
    if(game.flagship){
      const boss=$('#commander')
      boss.classList.toggle('super',game.flagship.superboss)
      boss.querySelector('small').textContent=game.flagship.superboss?'Супербосс':'Босс'
      boss.querySelector('span').textContent=game.leaderName
      boss.querySelector('.phase-marks').innerHTML=game.phases.map(({at})=>`<b style="left:${at*100}%"></b>`).join('')
    }
    $('#experience').hidden=training
    if(!training)drawExperience()
    $('#counter').hidden=!!game.free
    $('#combat').hidden=false
    phase=transition?0:1
    departure=view.depart(game,keepCamera)
    if(!transition)arrive()
    noticeUntil=0
    const turrets=game.player.loadout.turrets.filter(t=>!t.empty)
    const armed=!game.player.primary.empty
    const approach=game.gate?.phase==='approach'
    $('#utilities').textContent=approach?'W / S · Тяга　 A / D · Поворот':
      (turrets.length===1?'ЛКМ · Турель':'ЛКМ · Турели')+(armed?'　 Пробел · Курсовое':'')
    $('#dial .field').hidden=!!game.player.loadout.shield.empty
    $('#dial .weapon').hidden=!armed||approach
    if(approach){
      notice('Влети в варп-врата',nextWave())
      audio.play('gate')
    }else if(arriving)audio.play('emerge')
    else if(training||game.room===1){
      notice(armed?'ЛКМ — турели, пробел — курсовое орудие':'Наведи прицел и удерживай ЛКМ',
        'W / S · Тяга　 A / D · Поворот　 Q / E · Боковая тяга')
    }
  }

  function nextWave(){
    const next=game.room+1,boss=bossAt(game.map,next)
    const target=boss?`${next===ROOMS?'Супербосс':'Босс'} «${boss.name}»`:`Далее волна ${next}`
    return `+${reward(game.run.chapter,game.room)} CR　·　${target}`
  }

  function arrive(){
    departure?.(1)
    departure=null
    view.fight(game,{x:0,z:0})
    $('#instruments').hidden=$('#effects').hidden=$('#combat').hidden=game.gate?.phase==='exit'
  }

  function notice(title,tip=''){
    const n=$('#notice')
    const small=document.createElement('small')
    small.textContent=tip
    n.replaceChildren(title,small)
    noticeUntil=game.time+2.7
  }

  function event(name,object){
    if(!game)return
    if(name==='clear')notice('Волна отражена',`Следующая волна ${game.wave+1} / ${game.waveCount}`)
    if(name==='support')notice('К противнику прибыло подкрепление')
    if(name==='barrier')notice(`«${game.leaderName}» подзаряжает щит`)
    if(name==='surge')notice(`«${game.leaderName}» готовит новый залп`)
    const combined=name==='explosion'&&view.fire.explode(object)
    if(name==='blast'&&object.surface!=='ship'){
      const scale=Math.min(1,(object.blast??4)/4)
      view.fire.flash(object,1.37*scale)
      view.optics.shock(object,.67*scale)
    }
    if(name==='explosion'&&!combined)view.optics.shock(object,1)
    if(name==='plasma')view.fire.flash(object,.57)
    view.fire.emit(name,object)
    if(!combined)fx.emit(name,object)
    if(name==='impact'){
      if(object.target===game.player)instruments.impact(object)
      const {x,z}=object.target
      audio.impact(object,view.project(x,z).x/view.w*2-1,Math.hypot(x-game.player.x,z-game.player.z))
    }else if(['explosion','blast','hostile','collision'].includes(name)){
      const {x,z}=object
      audio.play(name,view.project(x,z).x/view.w*2-1,Math.hypot(x-game.player.x,z-game.player.z),object)
    }else audio.play(name,0,0,object)
  }

  function drawExperience(){
    const {level,current,needed}=levelProgress(game.run,settled?0:game.xp)
    $('#run-level').textContent=`Уровень ${level} / ${MAX_LEVEL}`
    $('#xp-count').textContent=!needed?'Максимум':current===needed?'Навык после боя':`Опыт ${current}/${needed}`
    $('#xp-fill').style.transform=`scaleX(${needed?current/needed:1})`
  }

  function drawHud(){
    const gate=game.gate
    const crossing=!!gate&&gate.phase!=='approach'
    document.body.classList.toggle('approach',!!gate&&!crossing)
    $('#instruments').hidden=$('#effects').hidden=$('#combat').hidden=crossing
    if(crossing)return
    const p=game.player,e=game.flagship
    const set=(id,val)=>{const el=$('#'+id);if(el.textContent!==val)el.textContent=val}
    $('#commander').hidden=!(e?.hp>0)
    if(e?.hp>0){
      const total=e.max+e.shieldMax,hull=e.hp/total
      set('boss-hull-value',String(Math.ceil(e.hp)))
      set('boss-shield-value',String(Math.ceil(e.shield)))
      $('#boss-hull').style.transform=`scaleX(${hull})`
      $('#boss-shield').style.transform=`translateX(${100*hull}%) scaleX(${e.shield/total})`
      const marks=$('#commander .phase-marks')
      while(marks.childElementCount>game.phases.length)marks.firstElementChild.remove()
    }
    set('wave',game.free?'Свободный полёт':'Волна '+game.wave+' / '+game.waveCount)
    const targets=game.enemyCount===null?game.enemies.length:game.enemyCount-game.kills
    set('counter',gate?`Варп-врата · ${Math.round(distance(p,gate)*20)} м`:'Цели · '+targets)
    $('#notice').style.opacity=game.time<noticeUntil&&(!game.end||game.end==='cleared')?1:0
    const bar=(key,f)=>$('#'+key).style.transform='scaleX('+Math.min(1,Math.max(0,f))+')'
    scanner.draw(game,view.cameraBearing)
    const failures=[]
    fleetHUD(p,set,bar,()=> 'Пробел')
    for(const [system,parts] of [['Тяга',p.engines],['Манёвр',p.rcs]]){
      const working=parts.filter(part=>part.hp>0).length
      if(working<parts.length)failures.push(system+' '+working+'/'+parts.length)
    }
    $('#failures').hidden=!failures.length
    set('failures',failures.join(' · '))
    const layout=dial.draw(view,p)
    fx.draw(game,cursor,layout)
    if(!fx.hideUI)instruments.draw(game,view,fx.ctx,layout,90)
    if(layout.contacts)fx.numbers.draw(fx.ctx,view,layout,layout.contacts,cursor)
    bar('drive',p.boost/p.boostMax)
    set('velocity',String(Math.round(Math.hypot(p.vx,p.vz)*20)).padStart(3,'0'))
    set('azimuth',String((Math.round(180-p.angle*180/Math.PI)%360+360)%360).padStart(3,'0')+'°')
  }

  function step(dt){
    if(departure){
      phase=Math.min(1,phase+dt/1.06)
      if(phase<1)return departure(phase)
      arrive()
    }
    const aim=view.aim(cursor,game.player,game.enemies)
    const kills=game.kills
    let actual,remaining=dt
    while(remaining>0){
      const h=Math.min(remaining,1/120)
      actual={...controls.sample(),...aim}
      fx.update(h)
      game.step(h,actual)
      remaining-=h
    }
    if(game.gate?.phase==='crossed')return onJump()
    if(actual&&!game.end&&!game.gate)instruments.predict(game,actual)
    if(game.end&&!settled){
      settled=true
      onEnd(game)
      if(game.end==='cleared'){
        notice(`Волна ${game.room} пройдена`,nextWave())
      }
    }
    if(game.run&&game.kills!==kills)drawExperience()
    view.fight(game,fx.shake(opts.shake&&!view.reducedMotion),dt)
    drawHud()
    if(game.end&&game.resultTime>.86)onResult(game)
  }
  function redraw(){
    if(departure)departure(phase)
    else view.renderBattle(game)
  }
  return {view,launch,step,clear,redraw,resize(){view.resize();fx.resize()},get game(){return game}}
}
