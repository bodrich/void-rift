const el=id=>document.getElementById(id)

function gunStatus(gun){
  if(gun.empty)return {state:'',ready:0}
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
    set('gun-name'+suffix,(dual?(i?'П · ':'Л · '):'')+(gun.empty?(dual?'—':'Нет орудия'):gun.name))
    set('gun-state'+suffix,state)
    el('gun-state'+suffix).classList.toggle('warning',!!gun.overheated)
  })
}
