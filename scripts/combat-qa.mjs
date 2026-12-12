// Vite only. The instrumentation lives in the disposable browser context.
// PLAYWRIGHT_CORE may point at a local playwright-core/index.mjs installation.
import {mkdir,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
const {chromium}=await import(process.env.PLAYWRIGHT_CORE?pathToFileURL(process.env.PLAYWRIGHT_CORE):'playwright-core')
const base=process.env.GAME_URL||'http://127.0.0.1:5289/'
const out=process.env.OUTPUT||'/private/tmp/atlas-combat'
const stages=process.argv.slice(2).join(',')||'06,07,08'
const models=['gatling','flak','rail','grenade','pulse','beam','plasma','emp','salvo','swarm','cutter']
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw new Error('Use a local Vite server')
await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-timer-throttling']})
const page=await browser.newPage({viewport:{width:1280,height:720}})
const log={browser:browser.version(),errors:[],frames:[],hits:[],clips:[]}
page.on('pageerror',e=>{log.errors.push(e.stack);console.error(e)})
page.on('console',m=>{if(m.type()==='error'){log.errors.push(m.text().slice(0,750));console.error(m.text().slice(0,750))}})
const save=()=>writeFile(out+'/log-'+stages.replaceAll(',','-')+(process.env.ORIGINAL?'-prev':'')+'.json',JSON.stringify(log,null,2))
const harness=`
import {transact} from '/src/inventory.js'
let hits=[],dummy
const hide=value=>{
  fx.hideUI=value
  document.body.classList.toggle('cinematic',value)
  drawHud()
}
function render(dt=0){
  view.fight(game,{x:0,z:0},dt)
  drawHud()
}
function setup({kind='gatling',engine='quad',group,hull,shield='guard',light='blue',ray=true,scale=1,duel=false,axis=0,el=33,range=21}={}){
  if(photo)togglePhoto()
  opts.enabled=false
  opts.orbit=light
  opts.tracing=ray
  opts.shake=false
  options()
  lighting.warmth.value=Number(light==='amber')
  if(view.resolution.scale!==scale){view.resolution.scale=scale;view.resize();fx.resize()}
  changeScreen('flight','new')
  phase=1
  game.target=null
  game.departing=false
  const c=game.campaign
  c.credits=20000
  for(const [slot,type] of [['gun',kind],['engine',engine]]){
    if(type==='gatling'||type==='quad')continue
    if(!transact(c,{action:'buy',kind:type})||!transact(c,{action:'equip',slot,id:c.items.at(-1).id}))throw Error('fit '+type)
  }
  c.credits=300
  game.refit(getLoadout(c))
  view.equip(game.player.loadout)
  view.lead.set(0,0,0)
  const p=game.player
  view.inclination=el;view.bearing=axis
  view.range=view.targetRange=range
  hits=[]
  dummy=null
  Object.assign(cursor,{x:1140,y:129})
  game.mining.rng=()=>.095
  const emit=game.emit
  game.emit=(name,o,...args)=>{
    if(name==='impact')hits.push({t:game.time,kind:o.shot.kind,victim:o.target.id,hp:o.target.hp,shield:o.target.shield,absorbed:o.absorbed,broken:o.broken,direct:o.direct})
    emit(name,o,...args)
  }
  if(group){
    const patrol=game.groupsById[group]
    Object.assign(p,{x:patrol.x,z:patrol.z+6,angle:Math.PI})
    game.populate()
    if(duel){
      const target=dummy=patrol.members.at(-1)
      patrol.state='contact';patrol.reaction=5
      patrol.members.slice(0,-1).forEach((m,i)=>Object.assign(m,{x:patrol.x+(i%2?1:-1)*(7+5*Math.floor(i/2)),z:patrol.z+2*i,vx:0,vz:0}))
      const value=shield==='guard'?450:shield==='break'?.5:0
      Object.assign(target,{x:p.x,z:p.z-(kind==='cutter'?7.32:9.64),angle:0,vx:0,vz:0,shield:value,shieldMax:Math.max(65,value),hp:hull??(group==='R6'?20:360)})
    }
  }else p.angle=Math.PI
  for(const t of p.turrets)t.angle=p.angle+t.yaw
  document.getElementById('instruments').hidden=false
  render()
  if(dummy){
    const q=view.project(dummy.x,dummy.z)
    Object.assign(cursor,{x:q.x,y:q.y})
  }
  return [p.x,p.z,p.loadout.gun.kind]
}
function step(frames,keysHeld=[],stopHit=false){
  keys.clear();taps.clear()
  for(const key of keysHeld)keys.add(key)
  for(let i=0;i<frames;i++){
    fly(1/30)
    if(stopHit&&hits.length)break
  }
  return hits
}
function info(){
  const p=game.player,c=game.campaign
  return {time:game.time,angle:p.angle,position:[p.x,p.z],speed:[p.vx,p.vz],
    bearing:view.bearing,inclination:view.inclination,range:view.range,
    engine:p.loadout.engine.kind,gun:p.loadout.gun.kind,boost:p.overdrive,
    course:game.target?.id,shield:p.shield,hull:p.hp,credits:c.credits,
    loot:c.loot.map(d=>d.item.name),kills:game.kills,contacts:game.enemies.length,
    light:opts.orbit,tracing:opts.tracing,canvas:[view.renderer.domElement.width,view.renderer.domElement.height],
    geometries:view.renderer.info.memory.geometries,textures:view.renderer.info.memory.textures}
}
async function capture(scene,seconds){
  opts.enabled=true
  audio.start()
  options()
  await audio.ctx.resume()
  await audio.samples.ready
  hide(true)
  const stream=view.renderer.domElement.captureStream(30)
  const bus=audio.ctx.createMediaStreamDestination()
  audio.compressor.connect(bus)
  stream.addTrack(bus.stream.getAudioTracks()[0])
  const mimeType='video/webm;codecs=vp9,opus'
  const recorder=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:3600000})
  const chunks=[],elapsed=[]
  recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
  const done=new Promise(resolve=>recorder.onstop=resolve)
  recorder.start()
  let previous=performance.now(),start=previous,frames=0
  await new Promise((resolve,reject)=>{
    function frame(now){
      try{
        const t=(now-start)/1000
        if(t>=seconds){resolve();return}
        const dt=Math.max(0,(now-previous)/1000)
        previous=now
        frames++
        elapsed.push(dt*1000)
        keys.clear()
        if(scene==='tour'){
          if(t>1&&t<6)keys.add('KeyW')
          if(t>2&&t<5.3)keys.add('ShiftLeft')
          if(t>3.4&&t<4.4)keys.add('KeyD')
          view.bearing=(game.player.angle-Math.PI)+t*2*Math.PI/seconds
          view.inclination=22+18*(1-Math.cos(t*4*Math.PI/seconds))
        }else if(t>.6&&t<(game.player.primary.kind==='swarm'?2.81:1.48))keys.add('Space')
        fly(Math.min(dt,.085))
        audio.tick(true,game.player,game,view.bearing,false)
        requestAnimationFrame(frame)
      }catch(error){reject(error)}
    }
    requestAnimationFrame(frame)
  })
  recorder.stop()
  await done
  audio.compressor.disconnect(bus)
  stream.getTracks().forEach(t=>t.stop())
  const blob=new Blob(chunks,{type:mimeType})
  const video=document.createElement('video')
  video.muted=true
  const status=await new Promise(resolve=>{
    video.onloadeddata=()=>resolve([video.videoWidth,video.videoHeight])
    video.onerror=()=>resolve([])
    video.src=URL.createObjectURL(blob)
  })
  URL.revokeObjectURL(video.src)
  const data=await new Promise(resolve=>{
    const r=new FileReader()
    r.onload=()=>resolve(r.result.split(',').at(-1))
    r.readAsDataURL(blob)
  })
  elapsed.sort((a,b)=>a-b)
  return {data,mimeType,frames,fps:frames/seconds,ms95:elapsed[Math.floor(frames*.95)],max:elapsed.at(-1),seconds,status,hits,info:info()}
}
window.qa={setup,step,render,hide,info,capture,get hits(){return hits},get game(){return game},get view(){return view},
  photo(){togglePhoto();if(photo){photo.next();while(photo.index<photo.points.length-1&&photo.center.distanceTo(view.enemies.get(dummy).position)>1)photo.next();photo.render();document.getElementById('photo').hidden=true}},
  angle(bearing,inclination,range){view.bearing=bearing;view.inclination=inclination;view.range=view.targetRange=range;render()}}
`
await page.routeWebSocket(/.*/,()=>{})
if(stages.includes('compare')){
  await page.addInitScript(()=>{
    let seed=3508
    Math.random=()=>((seed=seed*16807%2147483647)/2147483647)
  })
  if(process.env.ORIGINAL)await page.route(/\/src\/(drive|plumes)\.js/,async route=>{
    const response=await route.fetch()
    const body=(await response.text()).replace('.19*pinch*exp(-d*d*1.4)', '.19*pinch')
      .replace('col*envelope*falloff','col*falloff').replace('*fade.x*fade.y','').replace('body*edge*force','body*force')
    await route.fulfill({response,body})
  })
}
await page.route('**/src/main.js*',async route=>{
  const response=await route.fetch()
  const body=(await response.text()).replaceAll('requestAnimationFrame(run)','if(!window.hold)requestAnimationFrame(run)')+'\n'+harness
  await route.fulfill({response,body})
})
async function snap(name){
  await page.screenshot({path:out+'/'+name+'.png',timeout:12000})
  const data=await page.evaluate(()=>qa.info())
  log.frames.push({file:name+'.png',...data})
  console.log(name,data.time.toFixed(3),data.light,data.gun,data.engine,data.kills,data.credits,data.loot)
}
async function pair(name){
  await snap(name)
  await page.evaluate(()=>qa.hide(true))
  await snap(name+'-H')
  await page.evaluate(()=>qa.hide(false))
}
const prepare=async params=>{await page.evaluate(p=>qa.setup(p),params);await page.waitForTimeout(300)}
const fly=(n,k=[],stop=false)=>page.evaluate(([n,k,s])=>qa.step(n,k,s),[n,k,stop])
try{
  await page.goto(base,{waitUntil:'networkidle'})
  log.device=await page.evaluate(async()=>{
    window.hold=true
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
    await document.fonts.ready
    const gl=qa.view.renderer.getContext()
    return {gpu:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),cores:navigator.hardwareConcurrency}
  })
  console.log(log.device)
  if(stages.includes('compare')){
    await prepare({engine:'twin',axis:.71,el:22,range:14})
    await fly(18,['KeyW'])
    await fly(27,['KeyW','ShiftLeft'])
    await page.evaluate(()=>qa.hide(true))
    const code=process.env.ORIGINAL?'B':'A'
    for(const [label,angle,el,range] of [['profile',1.31,16,14],['quarter',.87,16,13],['aft',.14,15,15],['top',.06,71,17]]){
      await page.evaluate(args=>qa.angle(...args),[angle,el,range])
      await snap('V06-'+label+'-'+code)
    }
  }
  if(stages.includes('glare')){
    for(const light of ['blue','amber']){
      await prepare({engine:'twin',light,range:18,el:35,axis:-1.76})
      await page.evaluate(()=>{
        const p=qa.game.player
        p.angle=Math.PI-1.03
        for(const t of p.turrets)t.angle=p.angle+t.yaw
      })
      await fly(30,['KeyW'])
      await fly(18,['KeyW','ShiftLeft'])
      await fly(14)
      await pair('V06-glare-'+light)
      await page.evaluate(()=>qa.angle(-2.02,29,18))
      await pair('V06-transit-'+light)
    }
  }
  if(stages.includes('clips')){
    const record=async (name,scene,time,config)=>{
      await prepare(config)
      const {data,...record}=await page.evaluate(args=>qa.capture(...args),[scene,time])
      const file=name+'.webm'
      const bytes=Buffer.from(data,'base64')
      if(bytes.length<10000||bytes.readUInt32BE()!==0x1a45dfa3||!record.status.length)throw Error('Invalid clip '+file)
      await writeFile(out+'/'+file,bytes)
      log.clips.push({file,...record})
      console.log(file,record.status,record.fps.toFixed(1),record.hits.length,record.info.kills)
      await save()
    }
    await record('V06-twin-orbit','tour',11,{engine:'twin',range:18,el:19})
    await record('V08-R6-plasma','kill',11,{group:'R6',duel:true,shield:'hull',kind:'plasma',axis:1.1,el:34,range:22})
    for(const kind of models){
      for(const shield of ['guard','break','hull']){
        await record('V07-'+kind+'-'+shield,'hit',kind==='swarm'?4.1:2.65,
          {group:'R10',duel:true,shield,kind,axis:1.1,el:34,range:22})
      }
    }
  }
  if(stages.includes('retest')){
    for(const engine of ['twin','quad']){
      await prepare({engine,axis:0,el:19,range:19})
      await fly(3)
      await fly(24,['KeyW'])
      await fly(24,['KeyW','ShiftLeft'])
      if(engine==='twin')await page.evaluate(()=>qa.angle(1.57,24,19))
      await pair('V06-'+engine+'-blue-'+(engine==='twin'?'side':'stern')+'-boost-take2')
    }
    await prepare({group:'R10',duel:false,range:33,el:49,axis:.29})
    await fly(12)
    await page.waitForTimeout(380)
    await pair('V08-R10-contact-take2')
    await fly(95,['Space','KeyA'])
    await page.waitForTimeout(380)
    await pair('V08-R10-combat-take2')
  }
  if(stages.includes('06')){
    for(const engine of ['twin','quad','octa'])for(const light of ['blue','amber']){
      const ray=light==='blue',scale=ray?1:.7
      await prepare({engine,light,ray,scale,range:19,el:19,axis:0})
      for(const [action,n,keys] of [['idle',3,[]],['thrust',24,['KeyW']],['boost',24,['KeyW','ShiftLeft']],['turn',19,['KeyW','KeyD','ShiftLeft']],['coast',26,[]]]){
        await fly(n,keys)
        for(const [angle,a,e] of [['stern',0,19],['side',1.57,24],['zenith',0,74]]){
          await page.evaluate(([a,e])=>qa.angle(a,e,19),[a,e])
          const name='V06-'+engine+'-'+light+'-'+angle+'-'+action
          if(ray&&action==='boost')await pair(name)
          else await snap(name)
        }
      }
      await save()
    }
  }
  if(stages.includes('07')){
    const group=stages.includes('07r6')?'R6':'R10'
    for(const kind of models){
      for(const light of ['blue','amber'])for(const shield of ['guard','break','hull']){
        const ray=light==='blue'
        await prepare({kind,group,hull:360,duel:true,shield,axis:1.1,el:34,range:22,light,ray,scale:ray?1:.7})
        await fly(120,['Space'],true)
        const hits=await fly(2,['Space'])
        const name=(group==='R6'?'V07-R6-':'V07-')+kind+'-'+light+'-'+shield
        log.hits.push({name,hits})
        const [event]=hits
        const direct=event?.direct&&event.kind===kind&&event.victim===(group==='R6'?'R6-1-2':'R10-1-5')
        const absorbs=shield==='guard'&&kind!=='emp'
        const expected=direct&&(absorbs
          ?event.shield>0&&!event.broken&&event.hp===360
          :event.shield===0&&event.broken===(shield!=='hull')&&event.hp<360)
        if(!expected)log.errors.push('Unexpected first impact '+name)
        if(ray&&shield==='break')await pair(name)
        else await snap(name)
        if(ray&&hits.length){
          await page.evaluate(()=>qa.photo())
          await snap(name+'-F')
        }
      }
      await save()
    }
  }
  if(stages.includes('08')){
    for(const group of ['R6','R10']){
      await prepare({group,duel:false,range:33,el:49,axis:.29})
      await fly(12)
      await pair('V08-'+group+'-contact')
      await fly(95,['Space','KeyA'])
      await pair('V08-'+group+'-combat')
    }
    await prepare({kind:'plasma',group:'R6',duel:true,shield:'hull',axis:1.1,el:34,range:22})
    await fly(90,['Space'],true)
    for(const [n,id] of [[2,'breach'],[7,'explosion'],[18,'debris'],[37,'reward'],[62,'drop']]){
      await fly(n)
      if(id==='reward')await page.waitForTimeout(380)
      await pair('V08-R6-'+id)
    }
    const result=log.frames.at(-1)
    if(result.kills!==1||result.credits!==400||result.loot.length!==1)log.errors.push('Unexpected R6 reward')
  }
  if(log.errors.length)throw new Error(log.errors.join('\n'))
}finally{
  await save()
  await browser.close()
}
