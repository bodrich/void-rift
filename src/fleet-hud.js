const turretStatus={
  empty:'не установлена',overheat:'перегрев',ready:'готова',tracking:'наводится',cooldown:'перезарядка',broken:'разрушена',
  arc:'цель вне сектора',hull:'мешает корпус',turret:'мешает соседняя башня',blocked:'огонь закрыт'
}
function updateTurret(t,indicator){
  let state=t.blockReason||'ready'
  if(t.empty)state='empty'
  else if(!t.hp)state='broken'
  else if(t.overheated)state='overheat'
  else if(t.blocked)state=t.blockReason||'blocked'
  else if(t.cooldown)state='cooldown'
  if(indicator.dataset.state!==state){
    indicator.dataset.state=state
    indicator.classList.toggle('blocked',!!(t.hp&&t.blocked&&!t.overheated&&!t.empty))
    indicator.setAttribute('aria-label',indicator.textContent+' — '+turretStatus[state])
  }
  const ready=t.overheated?t.heat:t.hp?Math.max(0,1-t.cooldown/t.cycle):0
  indicator.firstElementChild.style.transform='scaleX('+ready+')'
  return state
}

const el=id=>document.getElementById(id)
const group=el('turret-bars'),template=group.innerHTML
let indicators=[...group.querySelectorAll('output')],current=3

function mounts(p){
  const n=p.turrets.length
  if(n!==current){
    current=n
    group.classList.toggle('battery',n>3)
    group.innerHTML=n<=3?template:p.turrets.map(({x},i)=>{
      const side=x<0?'Л':x>0?'П':'К'
      const num=i<2?1:Math.ceil(i/2)
      const row=x===0?1:x<0?1:2,col=x===0?(n+1)/2:num
      return '<output style="grid-area:'+row+'/'+col+'/'+(x===0?3:row+1)+'/'+(col+1)+'">'+
        side+(x===0?'':num)+'<b></b></output>'
    }).join('')
    if(n>3)group.style.setProperty('--guns',(n-1)/2)
    indicators=[...group.querySelectorAll('output')]
  }
  let left=0,right=0
  for(const t of p.turrets){
    if(updateTurret(t,indicators[t.index])!=='ready')continue
    if(t.x<0)left++
    if(t.x>0)right++
  }
  const summary=el('broadside')
  summary.hidden=n<=3
  if(n>3){
    const total=(n-1)/2,text='Л '+left+'/'+total+' · Готовы · П '+right+'/'+total
    if(summary.textContent!==text)summary.textContent=text
  }
}

function gunStatus(gun){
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
  return {state,ready:gun.empty?0:ready}
}

export function fleetHUD(p,set,bar,label){
  el('turrets').hidden=!!p.loadout.drill||!p.turrets.length
  mounts(p)
  const dual=p.primaries.length>1
  el('second-gun').hidden=!dual
  el('bind').parentNode.parentNode.classList.toggle('paired',dual)
  set('bind',p.primaries.every(g=>g.empty)?'—':label('primary'))
  p.primaries.forEach((gun,i)=>{
    const suffix=i?'-2':''
    const {state,ready}=gunStatus(gun)
    bar('primary'+suffix,ready)
    set('gun-name'+suffix,(dual?(i?'П · ':'Л · '):'')+(gun.empty&&dual?'—':gun.name))
    set('gun-state'+suffix,state)
    el('gun-state'+suffix).classList.toggle('warning',!!gun.overheated)
  })
}
