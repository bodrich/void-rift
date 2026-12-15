import {t} from './i18n.js'
import {View} from './scene.js'
import {targetVisibility} from './flight-camera.js'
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
  let game,departure,phase,noticeUntil,activeNotice,settled

  function clear(){
    controls.clear()
    if(game)view.clearBattle()
    game=null
    activeNotice=null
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
    game.targetVisibility=target=>targetVisibility(view,target)
    settled=false
    if(game.flagship){
      const boss=$('#commander')
      boss.classList.toggle('super',game.flagship.superboss)
      boss.querySelector('.phase-marks').innerHTML=game.phases.map(({at})=>`<b style="left:${at*100}%"></b>`).join('')
    }
    $('#experience').hidden=training
    $('#counter').hidden=!!game.free
    $('#combat').hidden=false
    phase=transition?0:1
    departure=view.depart(game,keepCamera)
    if(!transition)arrive()
    noticeUntil=0
    localize()
    const armed=!game.player.primary.empty
    const approach=game.gate?.phase==='approach'
    $('#dial .field').hidden=!!game.player.loadout.shield.empty
    $('#dial .weapon').hidden=!armed||approach
    if(approach){
      notice(()=>[t.hud.enter,nextWave()])
      audio.play('gate')
    }else if(arriving)audio.play('emerge')
    else if(training||game.room===1){
      notice(()=>[armed?t.hud.armed:t.hud.aim,t.hud.flight+'　 '+t.hud.strafe])
    }
  }

  // These labels normally change only at launch. Refresh them separately
  // when switching languages so the simulation and notice timer stay put.
  function localize(){
    $('#sector-name').textContent=game.run?`${t.campaign.chapter} ${game.run.chapter+1} · ${game.map.name}`:t.menu.arena
    if(game.flagship){
      $('#commander small').textContent=game.flagship.superboss?t.superboss:t.boss
      $('#commander span').textContent=game.leaderName
    }
    if(game.run)drawExperience()
    const turrets=game.player.loadout.turrets.filter(m=>!m.empty)
    $('#utilities').textContent=game.gate?.phase==='approach'?t.hud.flight:
      (turrets.length===1?t.hud.turret:t.hud.turrets)+(game.player.primary.empty?'':'　 '+t.hud.gun)
    drawReadouts()
    drawNotice()
  }

  function nextWave(){
    const next=game.room+1,boss=bossAt(game.map,next)
    const target=boss?t.bossName(next===ROOMS?t.superboss:t.boss,boss.name):`${t.hud.next} ${next}`
    return `+${reward(game.run.chapter,game.room)} CR　·　${target}`
  }

  function arrive(){
    departure?.(1)
    departure=null
    view.fight(game,{x:0,z:0})
    $('#instruments').hidden=$('#effects').hidden=$('#combat').hidden=game.gate?.phase==='exit'
  }

  function drawNotice(){
    const n=$('#notice')
    if(!activeNotice)return n.replaceChildren()
    const [title,tip='']=activeNotice()
    const small=document.createElement('small')
    small.textContent=tip
    n.replaceChildren(title,small)
  }

  function notice(content){
    activeNotice=content
    noticeUntil=game.time+2.7
    drawNotice()
  }

  function event(name,object){
    if(!game)return
    if(name==='clear')notice(()=>[t.hud.clear,`${t.hud.nextWave} ${game.wave+1} / ${game.waveCount}`])
    if(name==='support')notice(()=>[t.hud.support])
    if(name==='barrier')notice(()=>[t.hud.barrier(game.leaderName)])
    if(name==='surge')notice(()=>[t.hud.surge(game.leaderName)])
    const combined=name==='explosion'&&view.fire.explode(object,game.time)
    if(name==='blast'&&object.surface!=='ship'){
      const scale=Math.min(1,(object.blast??4)/4)
      view.fire.flash(object,1.37*scale)
      view.optics.shock(object,.67*scale)
    }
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
    $('#run-level').textContent=`${t.level} ${level} / ${MAX_LEVEL}`
    $('#xp-count').textContent=!needed?t.hud.max:current===needed?t.hud.perk:`${t.xp} ${current}/${needed}`
    $('#xp-fill').style.transform=`scaleX(${needed?current/needed:1})`
  }

  const set=(id,val)=>{const el=$('#'+id);if(el.textContent!==val)el.textContent=val}
  const bar=(key,f)=>$('#'+key).style.transform='scaleX('+Math.min(1,Math.max(0,f))+')'

  function drawReadouts(){
    const {player:p,gate}=game
    set('wave',game.free?t.hud.free:`${t.wave} ${game.wave} / ${game.waveCount}`)
    const targets=game.enemyCount===null?game.enemies.length:game.enemyCount-game.kills
    set('counter',gate?`${t.hud.gate} · ${Math.round(distance(p,gate)*20)} ${t.meter}`:`${t.hud.targets} · ${targets}`)
    const failures=[]
    fleetHUD(p,set,bar,()=>t.space)
    for(const [system,parts] of [[t.hud.thrust,p.engines],[t.hud.handling,p.rcs]]){
      const working=parts.filter(part=>part.hp>0).length
      if(working<parts.length)failures.push(system+' '+working+'/'+parts.length)
    }
    $('#failures').hidden=!failures.length
    set('failures',failures.join(' · '))
  }

  function drawHud(){
    const gate=game.gate
    const crossing=!!gate&&gate.phase!=='approach'
    document.body.classList.toggle('approach',!!gate&&!crossing)
    const hide=crossing||game.end==='lost'
    $('#instruments').hidden=$('#effects').hidden=$('#combat').hidden=hide
    if(hide)return
    const p=game.player,e=game.flagship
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
    drawReadouts()
    $('#notice').style.opacity=game.time<noticeUntil&&(!game.end||game.end==='cleared')?1:0
    scanner.draw(game,view.cameraBearing)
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
        notice(()=>[t.waveCleared(game.room),nextWave()])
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
  return {view,launch,step,clear,redraw,localize,resize(){view.resize();fx.resize()},get game(){return game}}
}
