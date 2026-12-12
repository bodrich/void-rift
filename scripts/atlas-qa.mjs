// Local Vite only. The test bridge is added to this tab's response in memory.
// Run each scenario with a fresh browser context. See docs/atlas-validation.md.
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {mkdir,writeFile,mkdtemp,unlink,rmdir} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
const {chromium}=await import(process.env.PLAYWRIGHT_CORE?pathToFileURL(process.env.PLAYWRIGHT_CORE):'playwright-core')
const url=process.env.GAME_URL||'http://127.0.0.1:5289/'
assert.ok(['localhost','127.0.0.1'].includes(new URL(url).hostname))
const mode=process.argv[2]||'story'
const out=resolve(process.env.OUTPUT||'atlas-check')
await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--disable-background-timer-throttling','--disable-renderer-backgrounding']})
const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1})
page.setDefaultTimeout(30000)
const log={mode,browser:browser.version(),errors:[],frames:[],clips:[]}
const report=()=>writeFile(join(out,mode+'.json'),JSON.stringify(log,null,2))
page.on('pageerror',err=>{console.error(err);log.errors.push(err.stack)})
page.on('console',msg=>{if(msg.type()==='error'){console.error(msg.text());log.errors.push(msg.text())}})
const wait=ms=>page.waitForTimeout(ms),key=k=>page.keyboard.press(k)
const click=s=>page.locator(s).first().click()
const until=fn=>page.waitForFunction(fn,null,{timeout:46000})
const down=k=>page.keyboard.down(k),up=k=>page.keyboard.up(k)
const start=async()=>{
  await click('nav [data-action=new]')
  await until(()=>window.qa?.phase===1)
  await page.mouse.move(980,394)
}
const shot=async(id,delay=270)=>{
  await wait(delay)
  const file=id+'.png'
  await page.screenshot({path:join(out,file)})
  const info=await page.evaluate(()=>{
    const {view:v,game:g,opts}=window.qa||{},p=g?.player
    const {width,height}=document.getElementById('flight')
    return {window:[innerWidth,innerHeight,devicePixelRatio],buffer:[width,height],opts,
      t:g?.time,location:[p?.x,p?.z,p?.angle],camera:[v?.bearing,v?.inclination,v?.range],
      engine:p?.loadout.engine?.kind,gun:p?.primary.kind,drill:!!p?.loadout.drill,target:g?.target?.id,
      credits:g?.campaign?.credits,cargo:g?.campaign?.cargo,storage:window.qa?.profiles.message}
  })
  log.frames.push({file,...info})
  console.log(id,info.t?.toFixed(1),info.buffer,info.credits,info.storage)
  assert.ok(!info.storage)
}
const pair=async id=>{await shot(id);await key('h');await shot(id+'-H',110);await key('h')}
const client=await page.context().newCDPSession(page)
let capture
client.on('Page.screencastFrame',e=>{
  client.send('Page.screencastFrameAck',{sessionId:e.sessionId}).catch(()=>{})
  if(!capture)return
  const {frames,writes,dir}=capture
  const file=frames.length+'.jpg'
  frames.push({file,t:e.metadata.timestamp})
  writes.push(writeFile(join(dir,file),Buffer.from(e.data,'base64')))
})
async function begin(name){
  if(process.env.STILLS)return
  await page.evaluate(()=>qa.audio.samples.ready)
  capture={name,frames:[],writes:[],dir:await mkdtemp(join(tmpdir(),'atlas-'))}
  await client.send('Page.startScreencast',{format:'jpeg',quality:92,everyNthFrame:1})
  await wait(220)
  await page.evaluate(()=>{
    const a=qa.audio,bus=a.ctx.createMediaStreamDestination()
    a.compressor.connect(bus)
    const recorder=new MediaRecorder(bus.stream,{mimeType:'audio/webm;codecs=opus',audioBitsPerSecond:192000})
    const parts=[],times=[]
    recorder.ondataavailable=e=>parts.push(e.data)
    const stopped=new Promise(resolve=>recorder.onstop=resolve)
    const now=()=>(performance.timeOrigin+performance.now())/1000
    const start=now()
    recorder.start()
    requestAnimationFrame(function step(t){
      if(recorder.state==='recording'){times.push(t);requestAnimationFrame(step)}
    })
    window.finish=async()=>{
      const end=now()
      recorder.stop()
      await stopped
      a.compressor.disconnect(bus)
      bus.stream.getTracks().forEach(t=>t.stop())
      const bytes=await new Promise(resolve=>{
        const r=new FileReader()
        r.onload=()=>resolve(r.result.split(',')[1])
        r.readAsDataURL(new Blob(parts))
      })
      return {bytes,times,start,end}
    }
  })
}
const stats=values=>{
  const s=values.slice().sort((a,b)=>a-b)
  return {count:s.length,mean:s.reduce((a,b)=>a+b,0)/s.length,median:s[Math.floor(.5*s.length)],p95:s[Math.floor(.95*s.length)],max:s.at(-1)}
}
async function end(){
  if(!capture)return
  const {bytes,times,start,end}=await page.evaluate(()=>finish())
  await client.send('Page.stopScreencast')
  const {name,frames,writes,dir}=capture
  capture=null
  await Promise.all(writes)
  const actual=frames.filter(f=>f.t>=start&&f.t<end)
  assert.ok(actual.length>4)
  const span=end-start
  const durations=actual.map((f,i)=>(actual[i+1]?.t??end)-(i?f.t:start))
  const concat=actual.map((f,i)=>'file '+f.file+'\noption framerate 1000\nduration '+Math.max(.001,durations[i]).toFixed(6))
  const list=join(dir,'frames.txt'),audio=join(out,name+'-audio.webm')
  await writeFile(list,'ffconcat version 1.0\n'+concat.join('\n')+'\n')
  await writeFile(audio,Buffer.from(bytes,'base64'))
  const ffmpeg=process.env.FFMPEG||'ffmpeg'
  const video=join(out,name+'.mp4')
  execFileSync(ffmpeg,['-v','error','-y','-f','concat','-safe','0','-i',list,'-i',audio,
    '-c:v','libx264','-pix_fmt','yuv420p','-fps_mode','vfr','-enc_time_base','1:1000',
    '-preset','veryfast','-crf','18','-c:a','aac','-b:a','160k','-movflags','+faststart',video])
  execFileSync(ffmpeg,['-v','error','-xerror','-i',video,'-fps_mode','passthrough','-enc_time_base:v','1:1000000','-f','null','-'])
  const clip={name,span,fps:actual.length/span,captureMs:stats(durations.map(x=>x*1000)),
    renderMs:stats(times.slice(1).map((t,i)=>t-times[i]))}
  console.log(clip)
  log.clips.push(clip)
  await report()
  await Promise.all(frames.map(f=>unlink(join(dir,f.file))))
  await unlink(list)
  await rmdir(dir)
}


async function dock(){
  await start()
  await pair('V02-start')
  await begin('V02-berth')
  await wait(520)
  await down('w')
  await until(()=>qa.game.player.x>-55)
  await up('w');await down('x');await wait(1410);await up('x')
  await until(()=>document.querySelector('#prompt').textContent.includes('запросить'))
  await wait(760)
  await key('g')
  await until(()=>qa.hangar.open)
  await wait(1850)
  await click('[data-action=undock]')
  await until(()=>!qa.move)
  await wait(1280)
  await end()
  await pair('V02-launch')
  assert.equal(await page.evaluate(()=>qa.game.campaign.docked),false)
  await pose('P2',6,-7,48,Math.PI+.28,35)
  await shot('V05-P2-back')
  assert.match(await page.locator('#prompt').innerText(),/АРХИВ P2/i)
}

async function story(){
 await start()
 await page.evaluate(()=>{qa.game.departing=false})
 const state=()=>page.evaluate(()=>[qa.game.time,qa.game.player.x,qa.game.player.z,qa.game.campaign.credits,qa.profiles.message,qa.game.campaign.docked,qa.game.campaign.cargo.length])
 const good=async name=>{const s=await state();console.log(name,s);assert.equal(s[4],'')}
 await page.mouse.move(960,380)
 await page.evaluate(()=>{const p=qa.game.player;p.x=-52;p.z=-108})
 await page.keyboard.down('w')
 await until(()=>qa.game.player.x>-56)
 await page.keyboard.up('w');await page.keyboard.down('x');await wait(1210);await page.keyboard.up('x')
 await good('B2')
 await pair('V02-arrive')
 await key('g');await wait(500)
 await key('g');await good('cancel');await page.keyboard.down('x');await wait(700);await page.keyboard.up('x')
 await key('g')
 await until(()=>qa.hangar.open)
 await good('docked');await shot('V02-hangar')
 await click('#hangar [data-tab=shop]')
 await page.selectOption('[data-filter=type]','drill')
 await click('[data-op=buy]');await good('purchase')
 await click('#hangar [data-tab=stock]')
 await click('[data-item="0"]');await click('[data-confirm=equip]')
 await click('[data-op=equip]');await good('drill')
 await shot('V09-shop')
 await click('#hangar [data-action=home]');await click('[data-action=continue]')
 await until(()=>qa.hangar.open)
 await click('[data-action=undock]')
 await until(()=>!qa.move)
 await good('launch');await shot('V02-undock')
 await page.evaluate(()=>{
 const g=qa.game;const v=qa.view,o=g.rocks.find(r=>r.id==='Y5-1')
 Object.assign(v,{bearing:.34,inclination:56,range:26,targetRange:26})
 Object.assign(g.player,{x:o.x+6,z:o.z-4,angle:-.82,vx:0,vz:0})
 g.target=g.points.find(o=>o.id==='Y5')
 })
 await wait(400)
 await begin('V10-harvest')
 const aim=async (ore)=>{const p=await page.evaluate(ore=>{const o=ore?qa.game.rocks.find(r=>r.id==='Y5-1'):qa.game.campaign.loot[0];return qa.view.project(o.x,o.z,ore?0:.23)},ore);console.log(p);await page.mouse.move(p.x,p.y)}
 await aim(true)
 await page.mouse.click(...await page.evaluate(()=>[qa.cursor.x,qa.cursor.y]),{button:'right'})
 await wait(450)
 await shot('V10-scan');await good('scan')
 await page.mouse.down()
 await wait(2560)
 await shot('V10-drill')
 await until(()=>qa.game.campaign.loot.length>0)
 await page.mouse.up()
 await good('extracted')
 await aim(false)
 await page.keyboard.down('v')
 await wait(430);await shot('V10-capture')
 await page.keyboard.up('v')
 await wait(180)
 await aim(false);await page.keyboard.down('v')
 await until(()=>qa.game.campaign.cargo.length>0)
 await page.keyboard.up('v');await good('collected')
 await key('i');await shot('V10-cargo');await key('i');await wait(610);await end()
 await page.evaluate(()=>{const g=qa.game,o=g.points.find(o=>o.id==='P3');Object.assign(g.player,{x:o.cache.x,z:o.cache.z});g.target=o})
 await wait(330);await begin('V11-archive');await wait(1300);await key('g');await wait(310);await key('g');await good('archive')
 await shot('V11-archive');await wait(1460)
 await page.evaluate(()=>{const g=qa.game;g.damage(g.player,{kind:'bullet',x:g.player.x-1,z:g.player.z,damage:550,vx:1,vz:0})})
 await until(()=>document.querySelector('#panel').open)
 await good('loss');await shot('V11-lost');await wait(760);await end()
 await click('[data-panel=recovery] [data-action=home]')
 await page.reload({waitUntil:'networkidle'})
 await click('[data-action=continue]')
 await until(()=>document.querySelector('[data-action=rescue]').getClientRects().length)
 await begin('V11-rescue')
 await wait(1250)
 await click('[data-action=rescue]')
 await wait(2160)
 await shot('V11-rescue')
 await until(()=>qa.hangar.open)
 await good('respawn')
 await click('[data-unload]')
 await click('[data-list=cargo]')
 await shot('V11-unload');await click('[data-op=sellOre]')
 await good('sold');await shot('V11-sold');await wait(1570);await end()
 await page.reload({waitUntil:'networkidle'})
 await click('[data-action=continue]')
 await good('resume')
 assert.equal((await state())[6],0)
 assert.equal(await page.evaluate(()=>qa.game.campaign.deaths),1)
 assert.ok((await state())[3]>=260)
 await click('[data-action=undock]');await until(()=>!qa.move)
 await page.evaluate(async()=>{
   const {game:g,view:v,opts}=qa,o=g.rocks.find(r=>r.id==='Y5-1')
   Object.assign(g.player,{x:o.x+6,z:o.z-4,angle:-.82,vx:0,vz:0})
   Object.assign(v,{bearing:.34,inclination:56,range:26,targetRange:26})
   opts.tracing=false
   v.resolution.scale=.7;v.resolution.cool=60;v.resize()
   qa.options()
   g.target=g.points.find(o=>o.id==='Y5')
 })
 await key('l');await wait(1400)
 await aim(true);await page.mouse.down();await wait(1270);await pair('V10-amber')
 await until(()=>qa.game.campaign.loot.length>0);await page.mouse.up()
 await page.evaluate(async()=>{
   const {mineral}=await import('/src/cargo.js')
   qa.game.campaign.cargo.push(mineral('full','scheelite',24,'Y5'))
 })
 await aim(false);await down('v');await shot('V10-full');await up('v')
 await key('i');await shot('V10-manifest')
 assert.equal((await state())[6],1)
}


async function pose(id,x,z,inclination=42,bearing=.2,range=31,angle=Math.PI+bearing){
  await page.evaluate(({id,x,z,inclination,bearing,range,angle})=>{
    const {view:v,game:g}=qa,o=g.target=g.points.find(q=>q.id===id)
    Object.assign(g.player,{x:o.x+x,z:o.z+z,vx:0,vz:0,angle,omega:0})
    g.departing=false
    v.lead.set(0,0,0)
    Object.assign(v,{bearing,inclination,range,targetRange:range})
  },{id,x,z,inclination,bearing,range,angle})
  await wait(210)
}
async function gate(){
  await start()
  for(const sign of [1,-1]){
    const tag='V05-G1-'+(sign>0?'north':'south')
    await pose('G1',0,sign*46,15,sign>0?.12:Math.PI+.12,36,sign>0?Math.PI:0)
    await pair(tag)
    await begin(tag)
    await down('w')
    await page.waitForFunction(s=>s*(qa.game.player.z-qa.game.target.z)<1,sign)
    if(!process.env.CLIPS_ONLY)await shot(tag+'-mid',0)
    await page.waitForFunction(s=>s*(qa.game.player.z-qa.game.target.z)<-27,sign)
    await up('w');await down('x');await wait(1260);await up('x')
    await end()
    assert.equal(await page.evaluate(()=>qa.game.player.hp),180)
    await shot(tag+'-exit')
  }
}

async function reel(){
  await start()
  await key('h')
  await pose('G1',0,-51,15,Math.PI+.19,27,0)
  await begin('ring')
  await down('w')
  await wait(2600);await down('Shift')
  await wait(3270);await up('Shift')
  await wait(1650);await up('w')
  await end()
  await pose('B2',-41,6,21,-1.45,19,Math.PI/2+.15)
  await key('l');await wait(1220)
  await begin('amber')
  await down('w')
  await wait(5000);await up('w');await down('x')
  await wait(810);await up('x')
  await end()
  await key('l')
  await pose('P6',-7,-2,38,1.63,19,Math.PI*1.38)
  await wait(1160)
  await begin('anomaly')
  await down('c');await wait(4650);await up('c')
  await end()
  await pose('Y5',0,0,46,.63,19,Math.PI-.31)
  await begin('vein')
  await down('z');await wait(3800);await up('z')
  await end()
}

async function overview(){
  await start()
  await page.mouse.move(1070,472)
  for(const type of ['B','Y','P']){
    const ids=await page.evaluate(type=>qa.game.points.filter(o=>o.id.startsWith(type)).map(o=>o.id),type)
    for(const id of ids){
      const name=(type==='P'?'V05-':'V04-')+id
      const [x,z,a,b,range]=type==='Y'?[-7,8,50,.48,36]:id==='B2'?[-16,3,31,-1.18,24]:
        type==='B'?[-5,8,39,-.29,36]:[-6,8,id==='P2'?56:42,.35,31]
      await pose(id,x,z,a,b,range)
      await pair(name)
      await pose(id,6,-7,48,Math.PI+.28,35)
      await shot(name+'-back')
    }
  }
  for(const [x,z] of [[244,0],[-244,0],[0,338],[0,-338]]){
    await page.evaluate(([x,z])=>{
      const {view:v,game:g}=qa
      Object.assign(g.player,{x,z,angle:Math.atan2(x,z)})
      v.bearing=g.player.angle-Math.PI
    },[x,z])
    await shot('V04-edge-'+x+'-'+z)
  }
}
async function pass(){
  await start()
  const b=Math.atan2(23,26.5)
  await pose('B4',0,0,45,b+Math.PI+.26,32,b)
  await page.evaluate(()=>{qa.game.target=qa.game.points.find(o=>o.id==='Y9')})
  await begin('V04-Meridian')
  await wait(1570);await down('w')
  await until(()=>qa.game.player.x>174)
  await up('w');await down('x');await wait(1360);await up('x')
  await down('z');await wait(2090);await up('z')
  await wait(960);await end()
  await pair('V04-corridor')
  assert.equal(await page.evaluate(()=>qa.game.player.hp),180)
  assert.ok(await page.evaluate(()=>Math.hypot(qa.game.target.x-qa.game.player.x,qa.game.target.z-qa.game.player.z)<9))
  // Mouse and keyboard must stay released when the UI takes focus.
  await down('Space');await page.mouse.down();await wait(300)
  await key('m');await up('Space');await page.mouse.up()
  const t=await page.evaluate(()=>qa.game.time)
  await wait(450)
  assert.equal(await page.evaluate(()=>qa.game.time),t)
  await key('m')
  assert.ok(await page.evaluate(()=>!qa.keys.size&&!qa.held.size&&!qa.taps.size))
  await key('f')
  await key('t');await shot('V12-field')
  const pending=page.waitForEvent('download')
  await key('Enter')
  const file=await pending
  await file.saveAs(join(out,'V12-export.png'))
  await key('Escape')
  assert.equal(await page.evaluate(()=>!!qa.game.end),false)
}
async function journey(){
  await start()
  await page.context().setOffline(true)
  await page.evaluate(()=>{
    const g=qa.game
    window.identity=qa.view.scene
    window.since=performance.now()
    const step=g.step.bind(g)
    // Supply controls only. Physics, scene, interactions and time are live.
    g.step=(dt,input)=>{
      const next=window.waypoint,p=g.player
      if(next){
        const dx=next.x-p.x,dz=next.z-p.z
        const diff=Math.atan2(dx,dz)-p.angle
        const delta=Math.atan2(Math.sin(diff),Math.cos(diff))
        const speed=Math.hypot(p.vx,p.vz)
        if(next.stage===0&&Math.abs(delta)<.002&&Math.abs(p.omega)<.01)next.stage=1
        if(next.stage===1&&Math.hypot(dx,dz)<next.stop+speed**2/16.6)next.stage=2
        if(next.stage===2&&speed<=.001)window.waypoint=null
        input={...input,brake:next.stage!==1,throttle:Number(next.stage===1),
          steer:next.stage===0&&Math.abs(delta)>p.omega**2/5.04?Math.sign(delta):0}
      }
      return step(dt,input)
    }
  })
  log.route=[]
  const go=async(id,stop=0)=>{
    await page.evaluate(([id,stop])=>{
      const o=qa.game.points.find(o=>o.id===id)
      qa.game.target=o||null
      const {x,z}=o?.approach||o||{x:-146.25,z:-92.5}
      window.waypoint={x,z,stop,stage:0}
    },[id,stop])
    await page.waitForFunction(()=>!window.waypoint||qa.game.end,null,{timeout:65000})
    const report=await page.evaluate(()=>{
      const g=qa.game
      return {x:g.player.x,z:g.player.z,hp:g.player.hp,time:g.time,storage:qa.profiles.message,
        end:g.end,same:identity===qa.view.scene}
    })
    console.log(id,report)
    assert.ok(!report.end&&report.same&&!report.storage)
    log.route.push({id,...report})
  }
  await go('B2',8)
  await key('g');await until(()=>qa.hangar.open)
  await click('[data-action=undock]');await until(()=>!qa.move)
  await go('S1');await go('Y5')
  await shot('trip-Y5')
  for(let i=0;i<10;i++){
    await key('Escape');await until(()=>document.querySelector('#panel').open);await key('Escape')
    await until(()=>!document.querySelector('#panel').open)
    if(i%4===0){await key('m');await wait(150);await key('m')}
  }
  await go('G1');await shot('trip-G1')
  await go('P4')
  await key('g');await shot('trip-P4')
  await go('G1');await go('B2',8)
  await key('g');await until(()=>qa.hangar.open)
  await shot('trip-end')
  log.requests=await page.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.startTime>=since).map(r=>r.name.slice(0,100)))
  assert.deepEqual(log.requests,[])
}

async function flight(){
  await shot('V01-menu')
  await click('nav [data-action=settings]');await shot('V01-settings')
  await key('Escape')
  await begin('V01-launch')
  await page.locator('nav [data-action=new]').hover()
  await wait(1100);await start();await wait(1300);await key('m')
  const points=page.locator('#plot [data-id]')
  assert.equal(await points.count(),32)
  await shot('V03-chart')
  await click('#plot [data-id=B4] circle')
  await shot('V03-B4')
  await click('#plot [data-id=Y9] circle')
  await shot('V03-Y9')
  await click('#set-course')
  assert.equal(await page.evaluate(()=>qa.game.target.id),'Y9')
  await down('z');await wait(2390);await up('z')
  await shot('V03-tail')
  await end()
  await key('m');await click('#locate');await shot('V03-locate')
  await click('#fit');await click('#layers button')
  assert.ok(await points.count()<32)
  await click('#layers button')
  await page.setViewportSize({width:390,height:844})
  await shot('V03-small')
  await page.locator('#plot [data-id=P3]').focus();await key('Enter');await key('Enter')
  assert.equal(await page.evaluate(()=>qa.game.target?.id),'P3')
  await page.setViewportSize({width:1280,height:720});await key('r')
  await wait(400);await begin('V12-light')
  await key('Escape');await shot('V12-pause');await wait(850);await key('Escape')
  await key('f');await shot('V12-photo')
  await key('h');await shot('V12-photo-H')
  await key('h');await key('Escape');await wait(720);await key('l');await wait(1300)
  await pair('V12-amber')
  await down('w');await wait(1800);await up('w')
  await end()
  await page.setViewportSize({width:1920,height:1080})
  await pose('B2',-16,3,31,-1.18,24)
  await pair('V02-amber-wide')
  await page.evaluate(()=>{
    qa.opts.tracing=false;qa.options()
    qa.view.resolution.scale=.7;qa.view.resolution.cool=30;qa.view.resize()
  })
  await pair('V02-amber-low')
  await key('Escape');await click('[data-panel=pause] [data-action=home]')
  await shot('V01-return');await click('nav [data-action=new]');await shot('V01-replace')
  await key('Escape');await page.setViewportSize({width:390,height:844});await shot('V01-small')
  await click('nav [data-action=settings]');await shot('V01-settings-small')
}

async function perf(){
  await start()
  log.rows=[]
  await page.evaluate(()=>{
    const {view:v}=qa
    window.scene=v.scene
    window.since=performance.now()
    window.spikes=[]
    window.intervals=[]
    let prev
    requestAnimationFrame(function check(t){
      if(prev!==undefined)intervals.push(Math.round((t-prev)*1000)/1000)
      if(t-prev>34)spikes.push({time:t-since,id:qa.game.target?.id,ms:t-prev,programs:v.renderer.info.programs.length})
      prev=t
      requestAnimationFrame(check)
    })
    v.scene.onAfterRender=(renderer,scene,camera)=>{
      if(camera.layers.mask===1)window.counts={...renderer.info.render}
    }
  })
  const cases=[['B2',-14,3],['Y5',0,1],['Y4',0,2],['G1',0,25],['R8',0,25],
    ['Y7',0,-1],['R10',0,25],['P6',-7,9],['B4',0,11],['Y9',0,1]]
  async function bench(id,lap){
    const {times,...row}=await page.evaluate(async()=>{
      const {view:v,game:g}=qa,r=v.renderer
      const times=[]
      for(let i=0;i<44;i++)times.push(await new Promise(requestAnimationFrame))
      const materials=new Set()
      let objects=0
      v.scene.traverseVisible(o=>{if(o.material){materials.add(o.material.uuid);objects++}})
      const b=r.domElement
      return {times,objects,materials:materials.size,buffer:[b.width,b.height],same:scene===v.scene,
        ...r.info.memory,programs:r.info.programs.length,calls:counts.calls,triangles:counts.triangles,
        shots:g.shots.length,enemies:g.enemies.length,heap:performance.memory?.usedJSHeapSize}
    })
    assert.ok(row.same)
    log.rows.push({lap,id,...row,ms:stats(times.slice(1).map((t,i)=>t-times[i]))})
    console.log(lap,id,row.geometries,row.textures,row.programs,row.calls,log.rows.at(-1).ms.p95)
  }
  for(let lap=1;lap<=3;lap++){
    for(const [id,x,z] of cases){
      await pose(id,x,z,id==='G1'?18:43,.15,32)
      await bench(id,lap)
    }
    await pose('B2',-15,1)
    await key('g');await until(()=>qa.hangar.open)
    await click('#hangar [data-tab=shop]');await bench('shop',lap)
    await click('[data-action=undock]');await until(()=>!qa.move)
    await bench('launch',lap)
    await report()
  }
  const intervals=await page.evaluate(()=>window.intervals)
  log.timeline={...stats(intervals),within33ms3:intervals.filter(ms=>ms<=33.3).length,intervals}
  log.spikes=await page.evaluate(()=>spikes)
  log.requests=await page.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.startTime>=since).map(r=>r.name.slice(0,100)))
  console.log('Requests after start',log.requests)
  assert.deepEqual(log.requests,[])
}

async function file(){
  await shot('offline-menu')
  const home=async()=>{
    await key('Escape')
    await click('[data-panel=pause] [data-action=home]')
  }
  await click('nav [data-action=new]')
  await wait(2100);await down('w');await wait(1500);await up('w')
  await shot('offline-campaign')
  await key('m');await shot('offline-chart')
  assert.equal(await page.locator('#plot [data-id]').count(),32)
  await click('#plot [data-id=P3] circle');await click('#set-course')
  await key('i');await shot('offline-manifest');await key('i')
  await home()
  await page.reload({waitUntil:'load'})
  await click('nav [data-action=continue]');await wait(2300)
  assert.match(await page.locator('#leg').innerText(),/P3/)
  await shot('offline-resume')
  await home()
  for(const mode of ['free','start']){
    await click('nav [data-action='+mode+']')
    await wait(2000);await down('w');await down('Space');await wait(750)
    await up('Space');await up('w')
    await shot('offline-'+mode)
    await key('l');await wait(950);await key('f')
    await shot('offline-'+mode+'-photo')
    await key('Escape');await home()
  }
  assert.deepEqual(log.external,[])
}

try{
  const offline=mode==='file'
  if(!offline){
    await page.routeWebSocket('**/*',ws=>ws.send(JSON.stringify({type:'connected'})))
    await page.route('**/src/main.js*',async r=>{
      const response=await r.fetch()
      const bridge='\nwindow.qa={get game(){return game},get move(){return move},get phase(){return phase},keys,held,taps,view,fx,opts,profiles,hangar,audio,cursor,chart,action,options}'
      await r.fulfill({response,body:await response.text()+bridge})
    })
  }else{
    log.external=[]
    page.on('request',r=>{if(/^https?:/.test(r.url()))log.external.push(r.url())})
    await page.context().setOffline(true)
  }
  await page.goto(offline?pathToFileURL(resolve('dist/index.html')).href:url,{waitUntil:'networkidle',timeout:45000})
  log.gpu=await page.evaluate(()=>{
    const g=document.querySelector('#flight').getContext('webgl2')
    return g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
  })
  console.log(log.browser,log.gpu)
  const scenarios={dock,story,gate,pass,reel,journey,overview,flight,perf,file}
  await scenarios[mode]()
  assert.deepEqual(log.errors,[])
}finally{
  await report()
  await browser.close()
}
