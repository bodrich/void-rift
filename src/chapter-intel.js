import {t} from './i18n.js'
import {Group,Scene} from 'three'
import {chapterShip,CHAPTERS,ROOMS,GUARD_INTERVAL,reward} from './chapters.js'
import {BOSS_LOOT} from './equipment.js'
import {frames,equipmentText} from './patrol.js'
import {patrolProjects} from './patrol-profiles.js'
import {fitPatrolModel} from './patrol-model.js'

function roster(map){
  const regular=Object.entries(map.fleet).map(([code,spec])=>({
    spec,wave:map.rooms.findIndex(row=>row.includes(code))+1
  })).sort((a,b)=>a.wave-b.wave)
  return regular.concat(map.bosses.map((spec,i)=>({spec,wave:(i+1)*GUARD_INTERVAL})))
}

export function intelScreen(map){
  const ships=roster(map)
  function list(boss){
    return ships.map(({spec,wave},i)=>!!spec.phases===boss?
      `<button data-action="inspect:${i}" aria-pressed="false">
        <span>${spec.projectId}</span>${spec.name}
        <small>${wave===ROOMS?t.superboss:boss?t.wave+' '+wave:frames[spec.classId].name}</small>
      </button>`:'').join('')
  }
  return `<div class="intel" style="--fleet:${map.tint}">
    <nav aria-label="${t.intel.fleet}">
      <div class="stamp">${t.intel.enemies}</div>${list(false)}
      <div class="stamp">${t.intel.bosses}</div>${list(true)}
    </nav>
    <section>
      <div class="scan"><canvas aria-label="${t.intel.model}"></canvas><span>${t.intel.zoom}</span></div>
      <div class="readout" aria-live="polite"></div>
    </section>
  </div>`
}

// Reuse the combat model pool and its renderer. Copy the largest crop
// matching the preview panel, including its full width on a close-up.
export function inspectFleet(dialog,view,chapter,bossIndex=0){
  const choices=roster(CHAPTERS[chapter])
  const buttons=[...dialog.querySelectorAll('.intel button')]
  const details=dialog.querySelector('.readout'),canvas=dialog.querySelector('canvas')
  const target=canvas.getContext('2d'),hint=canvas.nextElementSibling
  const controls=hint.textContent
  const scene=new Scene(),pivot=new Group(),camera=view.menuCamera.clone()
  scene.add(pivot)
  let index,body,mesh,dirty,drag,yaw=-.59,tilt=1
  let zoom=1,centreX=0,centreY=0
  function fit(){
    zoom=1
    centreX=centreY=0
    hint.textContent=controls
    dirty=true
  }
  const resize=new ResizeObserver(()=>{dirty=true})
  resize.observe(canvas)
  function discardShip(){
    if(!mesh)return
    pivot.remove(mesh)
    view.recycle(body,mesh)
  }
  function select(i){
    if(i===index)return
    discardShip()
    index=(i+choices.length)%choices.length
    const {spec,wave}=choices[index]
    body=chapterShip(spec,wave)
    const label=body.superboss?t.superboss:body.boss?t.boss:frames[body.classId].name
    const length=Math.round(patrolProjects[spec.projectId].length*body.scale*20)
    const prize=BOSS_LOOT[wave]?.label??t.items
    details.innerHTML=`<div class="stamp">${label} · ${length} ${t.meter} · ${body.boss?t.wave:t.intel.from} ${wave}</div>
      <h3>${spec.name}</h3>
      <div class="readings"><span>${t.hull} <b>${body.max}</b></span><span>${t.shield} <b>${body.shield}</b></span>${body.superboss?'':`<span>${t.xp} <b>+${spec.xp}</b></span>`}</div>
      <p class="battery">${equipmentText(body)}</p>
      <p>${t.ships[spec.projectId].note}</p>
      ${body.boss?`<p class="intel-prize">${prize} · +${reward(chapter,wave)} CR</p>`:''}`
    buttons.forEach((button,j)=>button.setAttribute('aria-pressed',j===index))
    buttons[index].focus({preventScroll:true})
    canvas.setAttribute('aria-label',t.intel.rotate(spec.name))
    mesh=view.pool[body.kind].pop()??view.enemy(body.kind)
    mesh.visible=true
    pivot.add(mesh)
    fitPatrolModel(mesh,body)
    body.scale=1
    body.angle=Math.PI
    view.drawShip({time:0},mesh,body,mesh.userData.bubble)
    if(!mesh.geometry.boundingSphere)mesh.geometry.computeBoundingSphere()
    mesh.position.copy(mesh.geometry.boundingSphere.center).negate()
    fit()
  }
  function draw(){
    if(!dirty)return
    dirty=false
    pivot.rotation.y=yaw
    camera.position.set(0,30*Math.sin(tilt),30*Math.cos(tilt))
    camera.lookAt(0,0,0)
    const src=view.renderer.domElement,box=canvas.getBoundingClientRect()
    if(!box.width||!box.height)return
    const scale=Math.min(src.width/box.width,src.height/box.height)
    const w=Math.round(box.width*scale),h=Math.round(box.height*scale),n=Math.min(w,h)
    const radius=mesh.geometry.boundingSphere.radius*1.105
    const units=radius/(n*zoom)
    camera.right=centreX*radius+src.width*units
    camera.left=centreX*radius-src.width*units
    camera.top=centreY*radius+src.height*units
    camera.bottom=centreY*radius-src.height*units
    camera.updateProjectionMatrix()
    view.optics.render(scene,camera)
    if(canvas.width!==w)canvas.width=w
    if(canvas.height!==h)canvas.height=h
    target.globalCompositeOperation='copy'
    target.drawImage(src,(src.width-w)/2,(src.height-h)/2,w,h,0,0,w,h)
  }
  // Zoom the camera around the cursor, not the last rendered bitmap.
  // Centre offsets use the shorter side of the preview as the unit.
  canvas.addEventListener('wheel',e=>{
    if(e.metaKey||e.ctrlKey||!e.deltaY)return
    const box=canvas.getBoundingClientRect(),side=Math.min(box.width,box.height)
    const dy=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?side:1)
    const next=Math.min(2.5,Math.max(1,zoom*Math.exp(-dy*.0019)))
    if(next===zoom)return
    e.preventDefault()
    if(next===1)return fit()
    const delta=(1/zoom-1/next)/side
    const bound=1-1/next
    const clamp=x=>Math.max(-bound,Math.min(bound,x))
    centreX=clamp(centreX+(2*e.clientX-box.left-box.right)*delta)
    centreY=clamp(centreY+(box.top+box.bottom-2*e.clientY)*delta)
    zoom=next
    hint.textContent=t.intel.reset
    dirty=true
  },{passive:false})
  canvas.ondblclick=fit
  canvas.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return
    canvas.setPointerCapture(e.pointerId)
    drag={x:e.clientX,y:e.clientY,yaw,tilt}
  }
  canvas.onpointermove=e=>{
    if(!drag||!e.isPrimary)return
    yaw=drag.yaw+(e.clientX-drag.x)*.014
    tilt=Math.min(1.56,Math.max(-.5,drag.tilt+(e.clientY-drag.y)*.01))
    dirty=true
  }
  canvas.onlostpointercapture=()=>{drag=null}
  select(choices.findIndex(c=>c.spec.phases)+bossIndex)
  return {select,draw,release(){resize.disconnect();discardShip()},move:step=>select(index+step)}
}
