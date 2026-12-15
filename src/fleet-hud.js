import {t,seconds} from './i18n.js'
import {itemName} from './equipment.js'

const el=id=>document.getElementById(id)

function gunStatus(gun){
  if(gun.empty)return {state:'',ready:0}
  let state='',ready=1-gun.cooldown/gun.cycle
  if(gun.kind==='gatling'){
    ready=1-gun.heat
    state=gun.overheated?t.hud.overheat:gun.heat>.005?t.hud.heat+' '+Math.round(100*gun.heat)+'%':''
  }else if(gun.kind==='beam'||gun.kind==='cutter'){
    ready=gun.energy
    state=t.hud.charge+' '+Math.round(100*ready)+'%'
  }else if(gun.charge||gun.lock){
    ready=gun.charge||gun.lock
    state=(gun.lock?t.hud.lock:t.hud.charge)+' '+Math.round(100*ready)+'%'
  }else if(gun.heavy){
    state=gun.cooldown>0?seconds(Math.ceil(gun.cooldown*10)/10):gun.kind==='swarm'?`${t.hud.lock} · 2 ${t.second}`:t.hud.ready
  }
  return {state,ready}
}

export function fleetHUD(p,set,bar,label){
  const dual=p.primaries.length>1
  el('second-gun').hidden=!dual
  set('bind',p.primaries.every(g=>g.empty)?'—':label('primary'))
  p.primaries.forEach((gun,i)=>{
    const suffix=i?'-2':''
    const {state,ready}=gunStatus(gun)
    bar('primary'+suffix,ready)
    set('gun-name'+suffix,(dual?(i?t.hud.right:t.hud.left)+' · ':'')+(gun.empty?(dual?'—':t.hud.none):itemName(gun)))
    set('gun-state'+suffix,state)
    el('gun-state'+suffix).classList.toggle('warning',!!gun.overheated)
  })
}
