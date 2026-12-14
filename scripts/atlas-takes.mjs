// Browser-only replays. No scene hooks or development clock in the release.
import {createServer} from 'vite'
import {mkdir,writeFile,readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
const {chromium}=await import(process.env.PLAYWRIGHT_CORE?pathToFileURL(process.env.PLAYWRIGHT_CORE):'playwright-core')
const root=resolve(process.env.SOURCE||'.'),out=resolve(process.env.OUTPUT||'docs/qa40-48/after')
await mkdir(out,{recursive:true})
const server=await createServer({root,cacheDir:resolve(process.env.TMPDIR||'/tmp','atlas-qa-'+process.pid),
  server:{fs:{allow:[root,resolve('node_modules')]},host:'127.0.0.1',port:5432,hmr:false,watch:null}})
await server.listen()
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--enable-precise-memory-info']})
const hash=createHash('sha256').update(await readFile(resolve(root,'dist/index.html'))).digest('hex')
const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1})
const errors=[]
page.on('pageerror',e=>{errors.push(e.stack);console.log(e.stack)})
page.on('console',e=>{if(e.type()==='error'){errors.push(e.text());console.log(e.text())}})
await page.addInitScript(()=>{
  window.seed=3951
  Math.random=()=>((window.seed=Math.imul(window.seed,1664525)+1013904223>>>0)/4294967296)
})
const railSource=(await readFile(new URL('./patrol-replay.js',import.meta.url),'utf8')).replace('export function','function')
await page.route('**/src/main.js*',async route=>{
  const response=await route.fetch()
  const body=(await response.text()).replace('Math.floor(Math.random()*2**31)','(window.worldSeed??5)')
    .replace(',1400)',',60000)') // step CSS gate animation by hand during capture
    .replace('function run(t){','function run(t){if(window.freeze){last=t;requestAnimationFrame(run);return}')+`
    import * as sector48 from '/src/sector.js'
    import * as guns48 from '/src/arsenal.js'
    import {hull as hull48} from '/src/battle.js'
    import {configureRaider as raider48} from '/src/patrol-combat.js'
    import {transact as transact48,trophy as trophy48} from '/src/inventory.js'
    import {scrap as scrap48} from '/src/cargo.js'
    import {commandDrone as drone48} from '/src/collector.js'
    import {CATALOG as catalog48} from '/src/equipment.js'
    import {zones as zones48,intercept as intercept48} from '/src/flight.js'
    ${railSource}
    window.qa={get game(){return game},get paused(){return dialog.open},get photo(){return photo},
      profiles,jumpSystem,changeScreen,showPanel,closePanel,drawHud,view,fx,opts,instruments,
      railReplay,hull:hull48,raider:raider48,transact:transact48,trophy:trophy48,scrap:scrap48,drone:drone48,
      get ready(){return phase===1&&game?.sector},
      restart(arena){
        changeScreen('flight',arena?'arena':'new',true)
        return {g:game,v:view,fx,cursor,instruments,opts,drawHud,signals,radio,lighting,rayState,sector:sector48,
          guns:guns48,catalog:catalog48,getLoadout,zones:zones48,intercept:intercept48,photo:togglePhoto}
      }
    }
    `
  await route.fulfill({response,body})
})
if(process.env.BYTE)await page.route('**/src/optics.js*',async route=>{
  const response=await route.fetch()
  await route.fulfill({response,body:(await response.text()).replace(/const high=.*/,'const high=false')})
})
function prepare({name,hud,low,rate,seconds,fixed,sun=false,quiet=false,alternate=false,planet=false,breakaway=false}){
  const arena=name==='arena'
  const flyby=['pass','wide','narrow'].includes(name)
  window.seed=3951
  window.worldSeed=breakaway?9:name==='scouts'?154:name==='r10'||alternate?4:5
  const {g,v,fx,cursor,instruments,opts,drawHud,lighting,rayState,sector,guns,catalog,getLoadout,signals,radio,photo,intercept}=qa.restart(arena)
  // Pre-40 arenas crashed on the first incoming hit because the sector
  // radio was unbound. Only the original capture skips that empty callback.
  if(arena&&!g.traces)radio.silence=()=>{}
  const r=v.renderer,fire=v.fire,events=[],timeline=[]
  const cam=(bearing,inclination,range)=>Object.assign(v,{bearing,inclination,range,targetRange:range,shiftX:0,shiftY:0})
  Object.assign(v.resolution,{scale:1,frames:0,elapsed:0,cool:0})
  v.resize();v.returning=null;v.lead.set(0,0,0);r.info.autoReset=false
  v.reducedMotion=low
  rayState.tracing.value=!low
  fx.hideUI=!hud;document.body.classList.toggle('cinematic',!hud)
  document.getElementById('instruments').hidden=false
  document.getElementById('notice').style.opacity=0
  opts.damage=100
  const record=document.createElement('canvas')
  record.width=v.w;record.height=v.h
  const ctx=record.getContext('2d',{alpha:false})
  const emit=g.emit
  g.emit=(kind,o,...args)=>{
    if(['scrape','contact','boost','impact','muzzle','spark','collision','blast','module','explosion','signalImpact','hostile','charge'].includes(kind)||
        name==='mining'&&['drill','drillStop','extract','capture','denied','pickup','release'].includes(kind)){
      const {x,z,height,friend,vx,vz}=o.shot??o
      events.push({t:g.time,kind,x,z,height,vx,vz,friend,gun:o.shot?.kind??o.kind,id:o.target?.id??o.id,shield:o.absorbed,hull:o.loss,
        mount:o.mount,port:o.port,tracking:o.tracking,rock:o.rockId,direct:o.direct,broken:o.broken})
    }
    const seed=window.seed
    emit(kind,o,...args)
    if(fixed)window.seed=seed
  }
  const group=g.groupsById?.R2
  let tick=0,mode='',draw,controls,crew=[],peak=0
  if(v.passingLight){
    delete v.passingLight.update
    if(quiet)v.passingLight.update=()=>{}
  }
  v.orbit.space[1].set(...(sun?[23,-340,-943]:[-346,-620,-809]))
  let afterStep,afterDraw,mining
  const p0=g.player,originalHeading=p0.angle
  Object.assign(p0,{vx:0,vz:0,angle:Math.PI})
  const {x,z}=p0
  g.time=0
  g.target=null
  const dt=1/120
  const engine=['twin','quad','octa'].find(k=>name.startsWith(k))
  if(engine){
    const fit=getLoadout(g.campaign)
    Object.assign(fit.engine,catalog.find(e=>e.id===engine))
    g.refit(fit);v.equip(fit)
  }
  if(name==='mining'){
    const c=g.campaign
    Object.assign(c,{docked:true,port:'B2',credits:3000})
    if(!qa.transact(c,{action:'buy',kind:'drill'})||!qa.transact(c,{action:'equip',id:c.items.at(-1).id,slot:'port'}))throw Error('drill')
    c.docked=false
    const fit=getLoadout(c)
    g.refit(fit);v.equip(fit)
  }
  const p=g.player
  Object.assign(p,{angle:Math.PI})
  v.hero.userData.jets.forEach((j,i)=>j.material.uniforms.phase.value=i*1.52)
  const arm=kind=>{
    p.primary=guns.primaryState(catalog.find(item=>item.type==='gun'&&item.kind===kind))
    p.primaries=[p.primary]
  }
  const local=(target,damage,friend=true,dx=1)=>g.damage(target,{
    kind:'pulse',damage,friend,x:target.x+dx*.4,z:target.z+(friend?.89:-1.2),height:.26,
    vx:-dx*8,vz:friend?-23:23,age:.21,r:.1})
  let focus
  if(name.startsWith('r2')||name==='r7'||name==='r10'||name==='scouts'||name.startsWith('rail')){
    const home=g.groupsById[name==='r7'?'R7':name==='r10'?'R10':'R2']
    const far=name.startsWith('rail')
    Object.assign(p,{x:home.x,z:home.z+24,vx:0,vz:0,angle:originalHeading})
    let bearing=0
    if(far){
      const tape=qa.railReplay(g,guns,breakaway&&name==='rail-lead'?'break':name.split('-')[1])
      p.primary.name=catalog.find(q=>q.id==='rail').name
      bearing=tape.bearing;focus=tape.target
      controls=tape.controls
    }
    g.populate()
    draw=t=>cam(bearing,name==='r2-top'?79:far?26:39,name==='r2-top'?63:far?43:34)
  }else if(engine){
    Object.assign(p,{x,z,vz:-7.55})
    controls=t=>({throttle:t<3.5?1:0,boost:t>=.7&&t<2.45,brake:t>=4.25})
    draw=t=>cam(.13+1.19*(.5-.5*Math.cos(t*1.23)),18,11)
  }else if(arena){
    controls=t=>({fire:true,throttle:.21,steer:-.31,ax:11*Math.sin(t*2),az:-13})
    draw=t=>cam(.11*t,48,36)
  }else if(name==='mining'){
    const c=g.campaign,m=g.mining,w=v.miningView,stone=m.rocks.get('Y5-1')
    for(let i=0;i<24;i++){
      const phi=i*Math.PI/12
      Object.assign(p,{x:stone.x+Math.sin(phi)*(stone.r+7.4),z:stone.z+Math.cos(phi)*(stone.r+7.4),angle:phi+Math.PI})
      if(!m.obstruction(stone)&&!g.obstacles(p,p,3).some(o=>Math.hypot(p.x-o.x,p.z-o.z)<o.r+3))break
    }
    const angle=p.angle-Math.PI
    cam(angle+.75,40,22)
    v.fight(g,{x:0,z:0},0)
    const aim=w.pick(g,v.project(stone.x,stone.z))
    if(!aim.hit||aim.rockId!==stone.id)throw Error('vein '+JSON.stringify(aim))
    m.inspect(stone)
    focus=stone
    const reserved=c.quests.reserved??0
    let drop,drone
    mining={field:stone.id,seconds:p.loadout.drill.seconds,hit:aim.hit,frames:[]}
    afterStep=()=>{
      if(!tick)return
      const t=(tick-1)/120
      if(!drop){
        m.step(dt,{...aim,precise:false,fire:true})
        drop=m.fragment
        return
      }
      const full=t>=5.4&&t<5.83
      c.quests.reserved=full?24:reserved
      if(!drone&&t>=9.74){
        if(!c.cargo.length)throw Error('missing pickup')
        c.industry.drones.push({ship:c.ship,minerals:true,scrap:false})
        const add=(item,a)=>Object.assign(m.spawn(item,m.freePoint(p,p.angle+a,4.7),0),{vx:0,vz:0})
        drone=add({...drop.item,id:'drone-ore'},1.31)
        add(qa.trophy('case','laser',1,1,'R2'),.86)
        add(qa.scrap('plate','panel',1,'Y5'),1.76)
      }
      if(tick===1231&&!qa.drone(g))throw Error('failed drone launch')
      const capture=full||t>=6&&t<6.9||t>=7.5&&t<9.8
      w.hover=drop.inTransit||c.cargo.length?{}:{lootId:drop.id}
      focus=drone??(c.cargo.length?undefined:drop)
      m.step(dt,{capture,lootId:drop.id})
      if(full){
        if(m.lock||m.received)throw Error('false pickup')
        mining.reason=m.message
      }
    }
    const ramp=(t,a,b)=>.5-.5*Math.cos(Math.PI*Math.max(0,Math.min(1,(t-a)/(b-a))))
    draw=t=>{
      const k=ramp(t,4.86,6.6),u=ramp(t,7.58,8.45),d=ramp(t,9.76,10.55)
      cam(angle+.75+.43*k-1.28*d,40-30*k-31*u+49*d,18-4*k-4*u+.5*d)
      const center=drone??stone
      const strength=drone?.61*d:.47-.21*k-.26*u
      v.lead.set((center.x-p.x)*strength,0,(center.z-p.z)*strength)
    }
    afterDraw=t=>{
      const tractor=w.tractor,lights=w.kit.material.uniforms
      if(mining.frames.at(-1)?.t===t)return
      mining.frames.push({t,heat:lights.transfer?.value.w,cut:w.surfaces.get(stone.id)?.material.uniforms.impact.value.w,
        progress:m.lock?.progress,stage:m.lock?.stage,cargo:c.cargo.length,beam:tractor.visible&&tractor.beam.visible,
        hatch:tractor.visible&&tractor.hatch.visible,release:tractor.beam.material.uniforms.release?.value,claw:lights.claw?.value.w})
    }
  }else if(name==='rock'){
    const stone=g.rocks.find(o=>o.id==='Y5-1')
    for(let i=0;i<24;i++){
      const phi=i*Math.PI/12
      Object.assign(p,{x:stone.x+Math.sin(phi)*(stone.r+7.4),z:stone.z+Math.cos(phi)*(stone.r+7.4),angle:phi+Math.PI})
      if(!g.blocked(p,stone,stone.id)&&!g.obstacles(p,p,3).some(o=>Math.hypot(p.x-o.x,p.z-o.z)<o.r+3))break
    }
    const angle=p.angle
    arm('pulse')
    focus=stone
    controls=t=>{
      if(t>3.13&&p.primary.kind!=='beam')arm('beam')
      const tilt=tick>=78&&tick<132?.15:tick>=144&&tick<=325?.056*Math.sin(t*6):tick>384?.09*Math.sin(t*5):0
      Object.assign(p,{angle:angle+tilt,vx:0,vz:0})
      return {primary:tick===15||tick===78||tick>=144&&tick<=325||tick>=384&&tick<510}
    }
    draw=()=>{
      cam(angle-Math.PI+.34,37,11.7)
      v.lead.set(stone.x-p.x,0,stone.z-p.z)
    }
  }else if(['gear','miss','slew'].includes(name)){
    group.state='chase';group.near=true
    crew=group.members.slice(0,name==='slew'?2:1)
    if(fixed)for(const e of crew){
      // Compare VFX on the very same legacy geometry in both revisions.
      const base=qa.hull(e.kind,e.x,e.z,0)
      Object.assign(e,qa.raider(base,group.roster[e.index],null))
    }
    g.enemies=g.targets=crew
    focus=crew[0]
    for(const [i,e] of crew.entries()){
      Object.assign(e,{x:x+(name==='slew'?(i?9:-9):0),z:z-11,angle:0,vx:0,vz:0,
        shield:26,shieldMax:26,hp:5000,max:5000,thrust:0,bank:0,pitch:0})
    }
    if(name==='miss'){
      arm('pulse')
      const spec=guns.PRIMARY.pulse
      const radius=11-intercept({x,z},0,-1,focus,spec.r)
      focus.z=z-spec.speed*spec.life-radius+1e-7
      controls=()=>{
        if(tick===2||tick===110){
          for(const dx of [0,-4.4]){
            const shot={...spec,kind:'pulse',x:x+dx,z,height:.41,vx:0,vz:-spec.speed,friend:true,age:0}
            g.shots.push(shot)
            g.emit('muzzle',shot)
          }
        }
        return {}
      }
      draw=t=>{
        cam(t<.89?1.25:-1.25,38,15.1)
        v.lead.set(-1.6,0,-30.6)
      }
    }else if(name==='gear'){
      let prev
      controls=t=>{
        const kind=['gatling','flak','rail','grenade','pulse','beam','plasma','emp','salvo','swarm','swarm','swarm','cutter'][Math.floor(t)]
        if(kind&&kind!==prev){arm(kind);prev=kind}
        Object.assign(p,{x,z,vx:0,vz:0,angle:Math.PI})
        focus.disabled=Math.max(0,(focus.disabled||0)-dt)
        focus.z=z-11+Math.min(1,Math.max(0,(t-11.5)*2))*4
        return {primary:kind==='swarm'?t<11.36:t%1<.78,ax:0,az:focus.z-z}
      }
      draw=t=>{
        cam(.82,27,16)
        v.lead.set(0,0,-5.7)
      }
    }else{
      for(let i=0;i<180;i++)guns.turrets(g,dt,{}, {x,z:z-14})
      controls=t=>{
        const a=Math.PI+(tick<30?0:tick<107?.698:tick<173?-.698:tick<249?2.14:0)
        const ax=Math.sin(a)*14,az=Math.cos(a)*14
        focus={x:p.x+ax,z:p.z+az}
        return {fire:tick>=30,ax,az}
      }
      draw=t=>{
        cam(.014,51,29)
        v.lead.set(0,0,-1.9)
      }
    }
  }else if(name==='transfer'){
    p.vz=-12.2
    group.state='chase';group.near=true
    crew=group.members.slice(0,2)
    g.enemies=g.targets=crew
    for(const [i,e] of crew.entries())Object.assign(e,{x:x+(i?4:-5),z:z-19-6*i,angle:Math.PI*.5,vx:0,vz:0,gun:2})
    for(let i=0;i<180;i++)guns.turrets(g,dt,{}, {x,z:z-14})
    controls=t=>{
      for(const [i,e] of crew.entries())e.x=x+(i?1:-1)*(3.7+t*5.4)
      const aim=crew[t<.82?0:1]
      const a=t>1.65?Math.PI:Math.atan2(aim.x-p.x,aim.z-p.z)
      const ax=Math.sin(a)*14,az=Math.cos(a)*14
      focus={x:p.x+ax,z:p.z+az}
      return {throttle:name==='transfer'?1:0,boost:name==='transfer'&&t<.34,fire:t>.25,ax,az}
    }
    draw=t=>cam(.014,45,40)
  }else if(name==='signals'){
    draw=t=>{
      const id=Math.min(2,Math.floor(t/3)),u=t%3
      g.signals.active={id,phase:[3,2,1][id],clock:u,elapsed:t,window:0,entry:0,depart:0,angle:0,
        step:0,radius:21,x,z:z-18,start:{x,z},sequence:[0,1,2],hp:120,cooldown:2}
      if(id===1&&u>=2.2)Object.assign(g.signals.active,{phase:3,clock:(u-2.2)*2.5,window:3-u})
      cam(.16*Math.sin(t),42,47)
    }
  }else if(name==='weather'){
    draw=t=>{
      const kind=Math.min(3,Math.floor(t/4))
      g.time=12*kind+(kind===1?10:kind===3?2:0)+t%4
      g.anomalies=[{id:'A1',type:'weather',kind,x:x+6,z:z-6,r:16}]
      cam(.48*Math.sin(t*.91),26,29)
    }
  }else if(name==='convoy'){
    draw=t=>{
      Object.assign(g.campaign.life.flights[0],{x:x-8+t*3.5,z:z-7,angle:Math.PI/2,wait:0,delay:0,hold:0,trip:1,departedAt:0,load:6,status:'В пути'})
      g.call={id:'SOS1',x:x+4,z:z-3,kind:0,startedAt:0,status:'offer'}
      cam(.3*Math.sin(t),29,21)
    }
  }else if(name==='ruins'){
    draw=t=>{
      const o=sector.BY_ID.P1
      Object.assign(p,{x:o.x,z:o.z+7})
      if(t>=2)g.campaign.quests.cases.Q057={status:'done',choices:{toy:'light'}}
      cam(.42*Math.sin(t),42,17)
    }
  }else if(flyby){
    group.state='chase';group.near=true
    crew=group.members.slice(0,4)
    const [frigate,scout,victim,next]=crew
    for(const e of group.members)if(!crew.includes(e))e.hp=0
    if(fixed)for(const e of crew)Object.assign(e,qa.raider(qa.hull(e.kind,e.x,e.z,0),group.roster[e.index],null))
    if(name!=='pass'){
      const wide=name==='wide',id=wide?'C02':'S03'
      const spec=wide?{classId:'corvette',role:'guard',guns:['pulse','pulse'],turrets:['bullet','bullet','bullet']}:group.roster[1]
      Object.assign(victim,qa.raider(qa.hull(wide?'heavy':'scout',x,z,0),spec,id))
    }
    g.enemies=g.targets=crew;focus=victim
    Object.assign(victim,{hp:71,max:71,shield:16,shieldMax:16})
    const q=name==='wide'?1.62:1
    const place=(e,x0,z0,a,vx=0,vz=0,power=.12)=>Object.assign(e,{x:x+x0*q,z:z+z0*q,angle:a,vx:vx*q,vz:vz*q,thrust:power,gun:2})
    draw=t=>{
      cam(.06*Math.sin(t*1.6),26,19*q)
      place(frigate,-3.7,-8.4,Math.PI*.57)
      place(scout,-11+t*6.8,-4.4-t*.65,1.666,6.8,-.65,1)
      place(victim,2.1-t*.35,-11.9+t*.41,.24,-.35,.41)
      place(next,12.2-2.7*t,-15.8+3.1*t,-.717,-2.7,3.1,.72)
      v.lead.set(0,0,-5*q)
    }
    draw(0)
    afterStep=()=>{
      draw(tick/120)
      if(tick===100||tick===139)local(victim,11)
      if(tick===116){
        const part=frigate.engines[0]
        part.hp=0
        g.emit('module',{target:frigate,part,time:g.time})
      }
      if(tick===153)g.emit('scrape',{x:x-2.6,z:z-6,vx:6,vz:-.8})
      if(tick===177)local(victim,80)
      if(tick===246){
        const dx=p.x-next.x,dz=p.z-next.z,n=22/Math.hypot(dx,dz)
        const shot={x:next.x,z:next.z,height:.38,vx:dx*n,vz:dz*n,kind:'pulse',age:0,life:1,friend:false,damage:12,r:.1}
        g.shots.push(shot);g.emit('muzzle',shot)
      }
      for(const b of g.shots)g.projectile(b,dt)
      g.shots=g.shots.filter(q=>q.life>0)
      g.traces?.advance(g.time,g.beams)
    }
  }else if(name==='ports'){
    draw=t=>{
      const q=sector.BY_ID.B2.approach
      const u=1-Math.abs(1-t/3)
      Object.assign(p,{x:q.x-20+20*u,z:q.z,angle:Math.PI/2})
      g.dockPort='B2';g.lane={port:'B2',mode:t<3?'in':'out'};g.gates=u
      cam(-1.87+.36*Math.sin(t),21,18)
    }
  }else{
    // Locked poses isolate the graphics change from the tactical replay.
    group.state='chase';group.near=true
    crew=group.members.slice(0,name==='crowd'?12:4)
    g.enemies=crew
    g.targets=crew
    for(const e of group.members)if(!crew.includes(e))e.hp=0
    focus=crew[0]
    Object.assign(focus,{shield:16,shieldMax:16,hp:141,max:141})
    p.shield=11
    const duel=name.startsWith('hud')
    const orbit=planet?-2.02:0,c=Math.cos(orbit),s=Math.sin(orbit)
    if(planet)p.angle+=orbit
    draw=t=>{
      cam(orbit+.12*Math.sin(t*1.4),planet?35:duel&&sun?20:duel?40:29,duel?24:20)
      for(const [i,e] of crew.entries()){
        const a=t*(i%2?1:-1)*.7
        Object.assign(e,{x:x+(i===0?1.5-t*.62:i===1?-6.9+4.6*t:i===2?-6.7:i===3?7.5:Math.cos(i*2.4+a)*11),
          z:z+(i===0?-8.4:i===1?-5.35:i===2?-10:i===3?-9.8:-8+Math.sin(i*2.4+a)*9),
          vx:i===1?4.6:0,vz:0,angle:i===1?Math.PI/2:Math.PI+.22*Math.sin(a+i),
          bank:.21*Math.sin(a+i),gun:3,thrust:i===1?1:.32})
        if(planet){
          const dx=e.x-x,dz=e.z-z
          Object.assign(e,{x:x+dx*c+dz*s,z:z+dz*c-dx*s,vx:e.vx*c,vz:-e.vx*s,angle:e.angle+orbit})
        }
      }
    }
    draw(0)
    afterStep=()=>{
      const hits=[6,8,6,5]
      if(tick<=54&&tick%18===0)local(focus,hits[tick/18])
      if(tick===9||tick===37)local(p,8,false,-1)
      if(!duel){
        if(tick===86)local(crew[2],36)
        if(tick===135)local(crew[2],500)
        if(tick===143)local(crew[3],18)
        if(tick===156)local(focus,80)
      }
    }
    controls=t=>{
      return {ax:Math.sin(t*2)*15,az:-17,fire:name==='crowd'&&t>.15}
    }
  }
  fx.clear();fire.clear();instruments.reset();v.trails.clear()
  afterStep?.()
  const script=flyby||['weather','convoy','ruins','signals','ports','rock','gear','miss','slew','transfer','crowd','mining'].includes(name)||name.startsWith('hud')
  const advance=()=>{
    const t=tick/120
    if(fixed)window.seed=3951+tick
    fx.update(dt)
    const input=controls?.(t)??{}
    if(script){
      g.time+=dt
      for(const body of [p,...crew])body.flash=Math.max(0,body.flash-dt)
      if(input.fire||input.primary||['slew','transfer','gear','miss','rock'].includes(name)){
        for(const b of g.beams)b.age+=dt
        g.beams=g.beams.filter(b=>b.kind==='rail'&&b.age<.16)
        g.pilot(dt,input)
        for(const shot of g.shots)g.projectile(shot,dt)
        g.shots=g.shots.filter(q=>q.life>0)
        g.traces?.advance(g.time,g.beams)
      }
    }else g.step(dt,input)
    peak=Math.max(peak,g.traces?.misses.length??0)
    tick++
    afterStep?.()
  }
  const drawFrame=(step,stats=false)=>{
    while(tick<step)advance()
    const t=step/120
    draw(t)
    r.info.reset()
    v.fight(g,{x:0,z:0},0)
    afterDraw?.(t)
    const part=focus&&name==='hud'&&t>.73&&v.enemies.get(focus)?.userData.mounts[0]
    const mount=part?.matrixWorld?.elements
    const aim=mount?v.project(mount[12],mount[14],mount[13]+.16):focus?v.project(focus.x,focus.z):{x:v.w*.57,y:v.h*.36}
    cursor.x=aim.x;cursor.y=aim.y
    v.aim(cursor,p,g.enemies)
    drawHud()
    if(!stats){
      ctx.drawImage(r.domElement,0,0)
      if(hud)ctx.drawImage(fx.canvas,0,0,v.w,v.h)
    }
    if(!(step%12)){
      const pose=e=>[e.id,e.x,e.z,e.angle,e.hp,e.shield,e.projectId,e.vx,e.vz,e.bank,e.pitch,e.thrust]
      timeline.push([t,...[v.bearing,v.inclination,v.range],p.flame,p.emission,p.refraction,pose(p),g.enemies.map(pose),
        fx.numbers.items.map(n=>[n.absorbed,n.loss,n.age,n.quiet,n.side]),rayState.localLights.value.map(q=>q.w),v.passingLight?.source?.id,v.passingLight?.level,window.seed,lighting.starPosition.value.toArray()])
    }
  }
  window.replay={
    drawFrame,step:advance,g,v,fx,events,photo,record,
    jpeg:()=>record.toDataURL('image/jpeg',.91).split(',')[1],
    report:()=>({name,hud,low,rate,seconds,fixed,seed:g.campaign?.seed,peak,events,timeline,mining,error:r.getContext().getError()})
  }
  drawFrame(0)
}
const durations={pass:4,wide:4,narrow:4,weather:16,convoy:4,ruins:4,r2:8,'r2-top':8,r7:5,r10:5,scouts:5,rail:5.3,'rail-lead':5.3,'rail-turn':5.3,twin:5,quad:5,octa:5,hud:2.7,crowd:3,rock:4.6,gear:13,
  arena:4,ports:6,signals:9,slew:3,miss:1.8,transfer:3,mining:14}
async function capture(id){
  const [name,...flags]=id.split('_'),rate=Number(flags.find(q=>Number(q))||30)
  const hud=!flags.includes('clean'),low=flags.includes('low'),small=flags.includes('small')
  const seconds=flags.includes('alt')||flags.includes('break')?8:durations[name]
  assert.ok(seconds,id)
  const file=resolve(out,id)
  await page.setViewportSize(small?{width:480,height:320}:{width:1280,height:720})
  await page.evaluate(prepare,{name,hud,low,rate,seconds,fixed:flags.includes('fixed'),sun:flags.includes('sun'),quiet:flags.includes('quiet'),alternate:flags.includes('alt'),planet:flags.includes('planet'),breakaway:flags.includes('break')})
  const ff=spawn(process.env.FFMPEG||'ffmpeg',['-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate',String(rate),
    '-vcodec','mjpeg','-i','-','-vcodec','libx264','-preset','veryfast','-crf','20','-pix_fmt','yuv420p','-movflags','+faststart',file+'.mp4'],{stdio:['pipe','ignore','inherit']})
  const done=once(ff,'exit')
  try{
    for(let frame=0;frame<Math.ceil(seconds*rate);frame++){
      const step=Math.round(frame*120/rate)
      const jpeg=await page.evaluate(step=>{replay.drawFrame(step);return replay.jpeg()},step)
      if(!ff.stdin.write(Buffer.from(jpeg,'base64')))await once(ff.stdin,'drain')
      if(['pass','wide','narrow'].includes(name)&&[140,212,292].includes(step)||name==='hud'&&[54,150].includes(step)||name==='crowd'&&step===152||
        name==='mining'&&[560,612,672,780,836,1000,1032,1276,1392,1660].includes(step)||
        hud&&rate===120&&(name==='rock'&&[24,30,42,70,88,94,106,134].includes(step)||
        name==='miss'&&[59,60,66,82].includes(step)||name==='slew'&&[31,46,61,89].includes(step)))
        await page.screenshot({path:file+'-'+step+'.jpg',quality:94})
      if(errors.length)throw Error(errors[0])
    }
  }finally{ff.stdin.end()}
  assert.equal((await done)[0],0)
  const report=await page.evaluate(()=>replay.report())
  assert.equal(report.error,0)
  await writeFile(file+'.json',JSON.stringify({...report,hash,version:browser.version()}))
  if(name==='mining'){
    const {frames,reason}=report.mining
    assert.match(reason,/Свободно 0/)
    assert.deepEqual(report.events.map(o=>o.kind),['drill','extract','drillStop','denied','capture','release','capture','pickup','capture','pickup'])
    assert.ok(frames.filter(q=>q.t>5.42&&q.t<5.8).every(q=>!q.beam&&!q.hatch))
    assert.ok(frames.some(q=>q.hatch&&!q.beam&&q.cargo===1))
    assert.equal(frames.at(-1).cargo,2)
    if(!process.env.SOURCE){
      assert.ok(frames.some(q=>q.cut<.1&&q.heat>.9))
      assert.ok(frames.some(q=>q.beam&&!q.hatch&&q.release>.2&&q.release<.8))
      assert.ok(frames.some(q=>q.stage===0&&q.claw>.5))
      assert.ok(frames.filter(q=>q.t>=10.25&&!(q.stage<2)).every(q=>q.claw===0))
    }
  }
  console.log(id,report.events.length,report.peak)
}
try{
  await page.goto(server.resolvedUrls.local[0],{waitUntil:'networkidle'})
  await page.locator('nav [data-action=new]').click()
  await page.waitForFunction(()=>window.qa?.ready,null,{timeout:60000})
  await page.evaluate(()=>{window.freeze=true})
  for(const id of process.argv.slice(2)){
    if(id==='states'||id==='gate'){
      const {checkStates,gateMovie}=await import('./atlas-states.mjs')
      if(id==='states')await checkStates(page,prepare,out)
      else await gateMovie(page,out)
    }else await capture(id)
  }
  assert.deepEqual(errors,[])
}finally{await browser.close();await server.close()}
