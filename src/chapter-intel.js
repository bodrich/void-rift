import {Group,Scene} from 'three'
import {chapterShip,CHAPTERS,ROOMS,GUARD_INTERVAL,reward} from './chapters.js'
import {BOSS_LOOT} from './equipment.js'
import {frames,equipmentText} from './patrol.js'
import {patrolProjects} from './patrol-profiles.js'
import {fitPatrolModel} from './patrol-model.js'

const notes={
  SA1:'Летит змейкой. Лови его на повороте.',
  SA2:'Проскакивает вдоль борта. Кормовая турель достанет его и вдогонку.',
  SA3:'Сближается для удара резаком. Держи дистанцию и целься в основание вилки.',
  FA4:'Прикрывает тяжёлые корабли. На носу две турели, заходи с кормы.',
  FA5:'Отходит под прикрытием ракет. Заходи со стороны длинного корпуса.',
  CA6:'Разворачивается бортом. Вблизи опасен двойной залп шрапнели.',
  CA10:'Когда прочность корпуса падает вдвое, идёт на сближение. Проскочи между лучами.',
  CA20:'Вызывает два буксира и сводит залпы крест-накрест. Пережди их за астероидом.',
  LA30:'Восстанавливает часть щита и переходит в наступление. Избегай трёх параллельных дорожек.',
  LA40:'Снаряды пролетают сквозь раму. Бей по бортам и следи за круговым залпом.',
  LA50:'Вызывает охрану, возвращает щит и выстраивает огневую стену. Ищи проход рядом с центральным лучом.',

  SS1:'Берёт упреждение и летит наперерез. Резко меняй направление боковой тяги.',
  SS2:'Два импульсных орудия на концах крыльев. Уходи с линии огня, когда корабль доворачивает нос.',
  SS3:'Летит по дуге и накрывает шрапнелью. Не подпускай к борту.',
  FS4:'Держится на расстоянии. Увидишь луч — сразу уходи вбок.',
  FS5:'Два резака на изогнутых носовых балках. Не встречай лоб в лоб.',
  CS6:'Встаёт между тобой и тяжёлой целью. Сначала сбей щит, затем бей вдоль центральной палубы.',
  CS10:'В середине боя восстанавливает барьер и заходит сбоку. Пройди между расходящимися веерами.',
  CS20:'Ускоряет перезарядку, затем идёт на сближение с двумя резаками. Береги форсаж для рывка.',
  LS30:'Вызывает «Ласточку» и «Ската». На последней фазе полностью восстанавливает щит.',
  LS40:'Бьёт импульсами крест-накрест. Под конец боя выпускает две «Иглы» и стреляет чаще.',
  LS50:'Дважды восстанавливает щит. В конце боя стреляет по кругу, затем веером перед собой.',

  SK1:'На пролёте бьёт шрапнелью. Держись подальше.',
  SK2:'Держит нос на цели и ведёт огонь из двух автопушек. Заходи сбоку.',
  FK3:'Тянется к корпусу резаком. Боковая тяга поможет пройти между ним и его эскортом.',
  FK4:'Меняет курс и выпускает сгустки плазмы. Дождись выстрела и смени направление.',
  CK5:'Разворачивается бортом, оставляя цель под огнём турелей. Следи за ракетами с кормы.',
  CK6:'Отступает, чередуя плазму и импульсы. Скройся за астероидом.',
  CK10:'Заходит вплотную, затем бьёт кольцом. К концу боя быстрее перезаряжает орудия.',
  CK20:'Закрывает путь огневой стеной и вызывает «Искру» с «Пробойником». Уходи через просвет в строю.',
  LK30:'Возвращает щит и закручивает круговой залп. На последней фазе идёт прямо на тебя.',
  LK40:'Дважды вызывает прикрытие. Целься в широкий левый корпус, между бортами есть сквозной проход.',
  LK50:'Вызывает две группы охраны. До кругового залпа с тремя зарядами плазмы найди укрытие.'
}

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
        <small>${wave===ROOMS?'Супербосс':boss?'Волна '+wave:frames[spec.classId].name}</small>
      </button>`:'').join('')
  }
  return `<div class="intel" style="--fleet:${map.tint}">
    <nav aria-label="Состав флота">
      <div class="stamp">Противники</div>${list(false)}
      <div class="stamp">Боссы</div>${list(true)}
    </nav>
    <section>
      <div class="scan"><canvas aria-label="Модель корабля"></canvas><span>Тяни для поворота · Колесо для масштаба</span></div>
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
    const label=body.superboss?'Супербосс':body.boss?'Босс':frames[body.classId].name
    const length=Math.round(patrolProjects[spec.projectId].length*body.scale*20)
    const prize=BOSS_LOOT[wave]?.label??'3–7 предметов'
    details.innerHTML=`<div class="stamp">${label} · ${length} м · ${body.boss?'Волна':'С волны'} ${wave}</div>
      <h3>${spec.name}</h3>
      <div class="readings"><span>Корпус <b>${body.max}</b></span><span>Щит <b>${body.shield}</b></span>${body.superboss?'':'<span>Опыт <b>+'+spec.xp+'</b></span>'}</div>
      <p class="battery">${equipmentText(body)}</p>
      <p>${notes[spec.projectId]}</p>
      ${body.boss?`<p class="intel-prize">${prize} · +${reward(chapter,wave)} CR</p>`:''}`
    buttons.forEach((button,j)=>button.setAttribute('aria-pressed',j===index))
    buttons[index].focus({preventScroll:true})
    canvas.setAttribute('aria-label','Вращать модель «'+spec.name+'»')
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
    hint.textContent='Двойной щелчок — сброс масштаба'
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
