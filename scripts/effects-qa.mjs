// Stage 39. Local Vite only. The test clock, deterministic RNG and layer
// switches live in this browser context and are never bundled with the game.
import {createServer} from 'vite'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {cpus} from 'node:os'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const {chromium}=await import(process.env.PLAYWRIGHT_CORE?pathToFileURL(process.env.PLAYWRIGHT_CORE):'playwright-core')
const root=resolve(process.env.SOURCE||'.'), out=resolve(process.env.OUTPUT||'/tmp/vr-effects')
const mode=process.env.TAKE||'stern', byte=!!process.env.BYTE
await mkdir(out,{recursive:true})
const server=await createServer({root,cacheDir:resolve(out,'.vite'),server:{fs:{allow:[root,resolve('node_modules')]},host:'127.0.0.1',port:5410,hmr:false,watch:null}})
await server.listen()
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--enable-precise-memory-info']})
const height=Number(process.env.HEIGHT||720),width=height*16/9
async function openTab(){
  // A renderer dying before the first page exists is outside the navigation
  // timeout. Mark only that failure as retryable, never discard a slow sample.
  let timer
  try{
    return await Promise.race([
      browser.newPage({viewport:{width,height},deviceScaleFactor:1,reducedMotion:'no-preference'}),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Tab startup timed out')),20000)})
    ])
  }catch(error){
    await Promise.allSettled([browser.close(),server.close()])
    console.error(error.message)
    process.exit(75)
  }finally{clearTimeout(timer)}
}
const page=await openTab()
const errors=[],report={mode,version:browser.version(),cpu:cpus()[0].model,width,height,
  hash:createHash('sha256').update(await readFile(resolve(root,'dist/index.html'))).digest('hex'),errors}
page.on('pageerror',e=>{errors.push(e.stack);console.log(e.stack)})
page.on('console',e=>{if(e.type()==='error'){errors.push(e.text());console.log(e.text())}})
const inject=`
import {START as start39,BY_ID as site39} from '/src/sector.js'
import {CATALOG as eq39} from '/src/equipment.js'
import {ripple as ripple39} from '/src/shield.js'
window.a={
 get g(){return game}, get v(){return view}, get p(){return game.player},get o(){return view.optics},
 get ready(){return phase===1&&game?.sector}, get photo(){return photo}, photoMode:togglePhoto,
 site:site39, start:start39, light:lighting, rays:rayState, ripple:ripple39,
 setup(){
   window.freeze39=true
   const {renderer:r,resolution,hero,optics:o}=view,gl=r.getContext(),info=gl.getExtension('WEBGL_debug_renderer_info')
   Object.assign(resolution,{scale:1,frames:0,elapsed:0,cool:0});view.resize();view.returning=null
   r.info.autoReset=false
   this.rig()
   return {device:info&&gl.getParameter(info.UNMASKED_RENDERER_WEBGL),seed:game.campaign.seed,
     dpr:devicePixelRatio,buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],samples:o.frame.samples,type:o.frame.texture.type,
     tracing:rayState.tracing.value}
 },
 rig(engine='quad',ship='frigate'){
   game.campaign.ship=ship
   const fit=getLoadout(game.campaign)
   Object.assign(fit.engine,eq39.find(e=>e.id===engine))
   game.refit(fit); view.equip(fit)
   const jets=view.hero.userData.jets
   jets.forEach((j,i)=>j.material.uniforms.phase.value=i*1.52)
   Object.assign(this.p,{x:start39.x,z:start39.z,angle:Math.PI})
   this.cam();view.trails.clear();view.fire.clear();this.o.reset();game.time=11
 },
 cam(bearing=.49,inclination=18,range=10){
   Object.assign(view,{bearing,inclination,range,targetRange:range,shiftX:0,shiftY:0})
   view.lead.set(0,0,0)
 },
 draw(hud=false,dt=0){
   fx.hideUI=!hud;document.body.classList.toggle('cinematic',!hud)
   game.populate()
   view.renderer.info.reset()
   view.fight(game,{x:0,z:0},dt)
   drawHud();signals.update(hud);radio.update(hud)
 },
 stern({engine='quad',ship='frigate',power=0,bearing=.49,hud=false}){
   this.rig(engine,ship);this.cam(bearing)
   Object.assign(this.p,{thrust:power,vz:-8*power,overdrive:power===1})
   this.draw(hud)
   const v=view,o=this.o
   const jets=v.hero.userData.jets.map(j=>{
     const w=j.position.clone().applyMatrix4(v.hero.matrixWorld)
     const {x,y}=v.project(w.x,w.z,w.y)
     return [x,y]
   })
   return {jets,tail:o.tail.toArray(),wake:o.wake.toArray(),calls:v.renderer.info.render.calls}
 }
}
`
await page.addInitScript(()=>{
  window.seed39=3951
  Math.random=()=>((window.seed39=Math.imul(window.seed39,1664525)+1013904223>>>0)/4294967296)
})
await page.route('**/src/main.js*',async route=>{
  const response=await route.fetch()
  const body=(await response.text()).replace('Math.floor(Math.random()*2**31)','5')
    .replace('function run(t){','function run(t){if(window.freeze39){last=t;requestAnimationFrame(run);return}')+inject
  await route.fulfill({response,body})
})
if(byte)await page.route('**/src/optics.js*',async route=>{
  const response=await route.fetch()
  await route.fulfill({response,body:(await response.text()).replace(/const high=.*/,'const high=false')})
})
if(process.env.NO_SOFT){
  for(const [file,needle,replacement] of [
    ['soft-depth','float surfaceGap(){','float surfaceGap(){return 200.;'],
    ['scene','this.fire.useDepth(this.optics)','']
  ])await page.route('**/src/'+file+'.js*',async route=>{
    const response=await route.fetch(),text=await response.text()
    assert.ok(text.includes(needle))
    await route.fulfill({response,body:text.replace(needle,replacement)})
  })
}
const shot=async(name,clip)=>page.screenshot({path:resolve(out,name+'.jpg'),quality:94,clip})
async function stern(){
  report.rigs={}
  for(const engine of ['quad','twin','octa']){
    for(const [key,power,bearing] of [['idle',0,.49],['boost',1,.08],['bank',1,1.27]]){
      const id=engine+'-'+key
      const coords=report.rigs[id]=await page.evaluate(q=>a.stern(q),{engine,power,bearing})
      const y=coords.jets[0][1]
      await shot(id,key==='idle'&&engine==='quad'?undefined:{x:64,y:Math.round(Math.min(y-130,390)),width:1056,height:330})
    }
  }
  for(const ship of ['frigate','cruiser']){
    for(const bearing of [0,1.46]){
      const name=ship+'-'+bearing
      report.rigs[name]=await page.evaluate(args=>a.stern(args),{ship,bearing,power:1,hud:true})
      await shot(name)
    }
  }
}
async function layers(){
  report.field=await page.evaluate(()=>{
    const {v,o}=a,r=v.renderer
    const original=r.getClearColor(v.hero.userData.jets[0].material.uniforms.tint.value.clone())
    const alpha=r.getClearAlpha()
    const layer=o.diffusion.layers[0].write
    r.setRenderTarget(o.glare)
    r.setClearColor(original.clone().setRGB(.25,.25,.25),1)
    r.clear()
    o.diffusion.render(r,o.camera,o.quad,0)
    const hdr=layer.texture.type===1016
    const pixel=hdr?new Uint16Array(4):new Uint8Array(4)
    r.readRenderTargetPixels(layer,0,0,1,1,pixel)
    r.setRenderTarget(null)
    r.setClearColor(original,alpha)
    return hdr?(1+(pixel[0]&1023)/1024)*2**((pixel[0]>>10)-15):pixel[0]/255
  })
  assert.ok(Math.abs(report.field-(process.env.SOURCE ? .477 : .25))<.012,'0.25 test, got '+report.field)
  // Hold iris, camera and nozzle phase fixed. A separate render of the
  // already positioned meshes avoids advancing the world between samples.
  for(const variant of ['reference','glint','running','sun','volume','spill','glow','normalized','narrow','scene','diffuse']){
    await page.evaluate(variant=>{
      a.stern({power:.27})
      const {v,o}=a,h=v.hero
      const pass=o.mix, original=pass.fragmentShader, skin=h.material, frag=skin.fragmentShader
      const weights=o.diffusion.weights
      const mute=(from,to)=>{pass.fragmentShader=pass.fragmentShader.replace(from,to);pass.needsUpdate=true}
      if(['glint','scene','diffuse'].includes(variant))for(const j of h.userData.jets)for(const c of j.children)c.visible=false
      if(variant==='running')for(const b of h.userData.beacons)b.streak.visible=false
      if(variant==='sun')mute('+sunGlare(screen,size,light.gb)','')
      if(variant==='volume')for(const j of h.userData.jets)j.material.visible=false
      if(variant==='spill'){skin.fragmentShader=frag.replace('return base+spill;','return base;');skin.needsUpdate=true}
      if(variant==='glow')mute('c+=glow+scatter','c+=scatter')
      if(variant==='normalized'||variant==='narrow'){
        for(const j of h.userData.jets)for(const c of j.children)c.visible=false
        if(weights.length===6)o.diffusion.weights=variant==='normalized'?[.092,.137,.193,.232,.254,1].map(x=>x/1.908):[.30,.24,.185,.135,.09,.05]
        else if(variant==='normalized')mute('c+=glow+scatter','c+=glow/1.908+scatter')
      }
      if(variant==='scene'||variant==='diffuse')mute('vec2 uv=coord;', 'gl_FragColor=vec4(texture2D('+(variant==='scene'?'frame':'diffused')+',coord).rgb,1.);return;vec2 uv=coord;')
      mute('float sensitivity=texture2D(iris,vec2(.5)).r;', 'float sensitivity=1.;')
      o.render(v.scene,v.camera)
      for(const j of h.userData.jets){j.material.visible=true;for(const c of j.children)c.visible=true}
      for(const b of h.userData.beacons)b.streak.visible=true
      o.diffusion.weights=weights
      skin.fragmentShader=frag;skin.needsUpdate=true
      pass.fragmentShader=original;pass.needsUpdate=true
    },variant)
    await shot(variant,{x:160,y:280,width:766,height:396})
  }
}
try{
  await page.goto(server.resolvedUrls.local[0],{waitUntil:'networkidle'})
  await page.locator('nav [data-action=new]').click()
  await page.waitForFunction(()=>window.a?.ready)
  Object.assign(report,await page.evaluate(()=>a.setup()))
  console.log(report)
  assert.deepEqual(report.buffer,[width,height])
  if(mode==='bench'||mode==='film')await flyby(mode==='film')
  if(mode==='probes')await probes()
  if(mode==='mine'||mode==='passage')await extraction()
  if(mode==='stern')await stern()
  if(mode==='layers')await layers()
  assert.deepEqual(errors,[])
  report.ok=true
}finally{
  await writeFile(resolve(out,mode+'.json'),JSON.stringify(report,null,2))
  await browser.close()
  await server.close()
}

async function probes(){
  await page.evaluate(()=>{
    a.rig()
    a.cam(.55,33,13)
    a.draw()
    a.hit=(damage,x=1)=>{
      const {p,g}=a
      g.damage(p,{kind:'pulse',damage,x:p.x+x,z:p.z+1.7,height:.43,
        vx:-11*x,vz:-20,age:.21,friend:false})
    }
    a.tick=(dt,hud=false)=>{
      a.g.time+=dt;a.draw(hud,dt)
      const {v,p,g,o}=a
      const err=v.renderer.getContext().getError()
      if(err)throw Error('GL '+err+' at '+g.time)
      return {t:g.time,hp:p.hp,shield:p.shield,fronts:v.bubble.material.uniforms.fronts.value.map(x=>x.w),
        active:v.fire.impacts.active.length,bursts:v.fire.blasts.children.filter(m=>m.visible).length,
        calls:v.renderer.info.render.calls,depthPass:o.mix.uniforms.frame.value!==o.frame.texture}
    }
  })
  report.actions={}
  const tick=async(name,dt,hud=false)=>{
    report.actions[name]=await page.evaluate(([dt,hud])=>a.tick(dt,hud),[dt,hud])
    await shot(name)
  }
  for(const [name,damage] of [['shield',8],['breach',98],['metal',6]]){
    await page.evaluate(n=>a.hit(n),damage)
    await tick(name+'-start',.031)
    if(name==='shield')await page.evaluate(()=>a.hit(6,-1))
    await tick(name+'-peak',.097)
    await tick(name+'-hud',.048,true)
    await tick(name+'-fade',.21)
    await page.evaluate(()=>a.tick(.64))
  }
  await page.evaluate(()=>{
    const {p,v}=a
    window.seed39=153
    const enemy={...a.g.groupsById.R3.members[0],x:p.x-3.4,z:p.z-1.9,vx:.42,vz:-1,angle:.82,burns:[]}
    v.fire.explode(enemy);a.o.shock(enemy,1)
    v.fire.blasts.ignite({x:enemy.x+.86,z:enemy.z-.37,height:-.16},2.48,1.65,.18)
    a.cam(.34,42,17)
  })
  await tick('blast-start',.043)
  await tick('blast-peak',.32)
  await page.evaluate(()=>{a.p.thrust=.77;a.tick(.002)})
  report.scale=[]
  for(const [name,dt,frames] of [['full',0,0],['low',.16,8],['back',.016,1300]]){
    const data=await page.evaluate(([dt,frames])=>{
      const {v,o}=a
      for(let i=0;i<frames;i++)v.adapt(dt)
      a.tick(.002,true)
      const gl=v.renderer.getContext()
      return {scale:v.resolution.scale,buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],tail:o.tail.toArray(),
        hud:[v.w,v.h],pixel:o.pixel.toArray()}
    },[dt,frames])
    assert.deepEqual(data.hud,[width,height])
    assert.ok(Math.abs(data.pixel[0]*data.buffer[0]-1)<1e-6)
    report.scale.push(data)
    await shot('scale-'+name)
  }
  assert.deepEqual(report.scale.map(s=>s.scale),[1,.8,1])
  report.actions.photo=await page.evaluate(()=>{
    const {v,g}=a
    const stamp=()=>[g.time,...v.fire.blasts.children.map(m=>m.userData.age),...v.trails.strips[0].attr.array]
    const initial=stamp()
    a.photoMode()
    a.photo.turn(-41,-31);a.photo.render()
    return {frozen:initial.every((n,i)=>n===stamp()[i]),camera:a.photo.camera!==v.camera}
  })
  const dl=page.waitForEvent('download')
  await page.evaluate(()=>a.photo.save())
  const photo=await dl
  const data=await readFile(await photo.path())
  report.photoSize=[data.readUInt32BE(16),data.readUInt32BE(20)]
  await page.evaluate(()=>a.photoMode())
  await tick('blast-fade',.74)
  // Cast through a real visible face. Place a cloud behind that face and
  // let its edge expand past the silhouette, keeping the foreground solid.
  report.occlusion={}
  for(const key of ['wing','port']){
    report.occlusion[key]=await page.evaluate(key=>{
      const {v,p,site}=a
      v.fire.clear()
      a.o.reset()
      if(key==='port'){
        Object.assign(p,{x:site.B3.x-6,z:site.B3.z+5})
        a.cam(.32,43,35)
      }else a.cam(.3,53,12)
      a.tick(.01)
      const mesh=key==='wing'?v.hero:v.atlas.landmarks.find(m=>m.id==='B3').group
      const candidates=[]
      mesh.traverseVisible(m=>{
        if(m.isMesh&&m.material.depthWrite!==false)candidates.push(m)
      })
      const direction=v.ray.ray.direction,ray=v.ray
      ray.near=0;ray.far=Infinity
      let hit
      // Prefer outboard hull faces. Never depend on triangle indices.
      for(let j=0;j<25&&!hit;j++)for(let i=0;i<25&&!hit;i++){
        ray.setFromCamera({x:(key==='wing'?-.136:.28)*(1-i/24),y:-.42*j/24},v.camera)
        hit=ray.intersectObjects(candidates,false)[0]
      }
      if(!hit)throw Error('missing blocker '+key)
      const large=key==='port'
      const q=hit.point.clone().addScaledVector(direction,large?2.82:1.16)
      window.seed39=3929
      v.fire.blasts.ignite({x:q.x,height:q.y,z:q.z},large?7:3.14,1.4)
      return {point:hit.point.toArray(),burst:q.toArray()}
    },key)
    await tick(key+'-occlusion',.34)
  }
  await page.evaluate(()=>{
    a.rig();a.cam(.18,48,47)
    a.g.anomalies=[{...a.g.anomalies[0],x:a.p.x,z:a.p.z}]
  })
  for(const kind of [0,1,2,3]){
    await page.evaluate(k=>{a.g.anomalies[0].kind=k;a.g.fog=k===2},kind)
    await tick('weather-'+kind,.56)
  }
  await page.evaluate(()=>{
    a.g.anomalies=[];a.g.fog=false
    const {g,p,site}=a
    Object.assign(p,{x:site.G1.x,z:site.G1.z})
    a.cam(.18,15,89)
  })
  await tick('gate-idle',.016)
  for(const address of ['solveig','cinnabar']){
    await page.evaluate(address=>{
      const c=a.g.campaign
      c.quests.cases.Q024={status:'done',choices:{}}
      c.extras??={contracts:[],pending:[],reserved:0}
      c.extras.gate={proofs:Array(14).fill(0),seals:[],address}
      a.cam(address==='cinnabar'?Math.PI-.18:.18,15,89)
    },address)
    await tick('gate-'+address,.36)
  }
  await page.evaluate(()=>{
    a.rig()
    Object.assign(a.p,{thrust:.94,overdrive:true,vz:-8})
    a.cam(.42,26,13)
    a.tick(.02);a.o.shock(a.p,1);a.tick(.02)
  })
  report.motion=[]
  for(const state of ['no-preference','reduce','no-preference']){
    await page.emulateMedia({reducedMotion:state})
    await page.waitForFunction(value=>a.v.reducedMotion===value,state==='reduce')
    report.motion.push(await page.evaluate(()=>{
      const {o,v,p}=a
      p.angle+=.14;a.tick(.02)
      return [v.reducedMotion,o.wake.w,o.pulse.w,o.speed.value]
    }))
  }
  assert.ok(report.actions.photo.frozen)
  if(!process.env.SOURCE)assert.deepEqual(report.motion[1],[true,0,0,0])
}

async function extraction(){
  report.mine=await page.evaluate(async()=>{
    const {transact}=await import('/src/inventory.js')
    const g=a.g,c=g.campaign,m=g.mining
    c.credits=3000;c.docked=true;c.port='B2'
    if(!transact(c,{action:'buy',kind:'drill'})||!transact(c,{action:'equip',id:c.items.at(-1).id,slot:'port'}))throw Error('drill')
    c.docked=false
    a.rig()
    const rock=m.rocks.get('Y5-1'),p=a.p
    for(let i=0;i<24;i++){
      const phi=i*Math.PI/12
      Object.assign(p,{x:rock.x+Math.sin(phi)*(rock.r+7.4),z:rock.z+Math.cos(phi)*(rock.r+7.4),angle:phi+Math.PI})
      if(!m.obstruction(rock)&&!g.obstacles(p,p,3).some(o=>Math.hypot(p.x-o.x,p.z-o.z)<o.r+3))break
    }
    a.cam(p.angle-Math.PI+.75,40,22)
    a.draw()
    const q=a.v.project(rock.x,rock.z),aim=a.v.miningView.pick(g,q)
    if(!aim.hit||aim.rockId!==rock.id)throw Error('no vein '+JSON.stringify(aim))
    m.inspect(rock)
    a.mine=(dt,extra={},hud=false)=>{
      for(let left=dt;left>1e-8;left-=1/120){
        const step=Math.min(1/120,left)
        g.time+=step;m.step(step,{...aim,...extra})
      }
      a.draw(hud,dt)
      return {t:g.time,cut:!!m.contact,lock:m.lock?.progress,ore:c.cargo.find(i=>i.source==='Y5')?.quantity,hot:m.received?.time}
    }
    return {field:rock.id,kind:m.vein(rock.id).kind,hit:aim.hit,seconds:p.loadout.drill.seconds}
  })
  if(mode==='passage')return passage()
  const mine=async(name,dt,input={},hud=false)=>{
    report.mine[name]=await page.evaluate(([dt,input,hud])=>a.mine(dt,input,hud),[dt,input,hud])
    await shot(name)
  }
  await mine('drill',report.mine.seconds*.88,{fire:true,precise:false})
  await mine('drill-hud',.01,{fire:true,precise:false},true)
  await mine('drill-off',.078)
  await mine('yield',report.mine.seconds*.14,{fire:true,precise:false})
  const id=await page.evaluate(()=>a.g.campaign.loot.find(x=>x.veinId==='Y5-1')?.id)
  assert.ok(id)
  const grab={capture:true,lootId:id}
  const reserved=await page.evaluate(()=>{
    const q=a.g.campaign.quests,n=q.reserved??0
    q.reserved=24
    return n
  })
  await mine('full',.04,grab,true)
  assert.equal(report.mine.full.lock,undefined)
  assert.equal(report.mine.full.hot,undefined)
  report.mine.reason=await page.evaluate(n=>{
    const message=a.g.mining.message
    a.g.campaign.quests.reserved=n
    a.mine(.04)
    return message
  },reserved)
  assert.match(report.mine.reason,/Свободно 0/)
  await mine('tractor',.48,grab)
  await page.evaluate(()=>a.cam(a.v.bearing+.5,8,18))
  await mine('tractor-side',.34,grab)
  await mine('abort',.04)
  await page.evaluate(()=>a.mine(.5))
  await mine('retry',.12,grab)
  await page.evaluate(()=>a.cam(a.v.bearing,-22,13))
  await mine('receive',await page.evaluate(()=>a.g.mining.lock.seconds*(1-a.g.mining.lock.progress)+.04),grab)
  assert.equal(report.mine.receive.ore,2)
}

// Real-time camera rail, evaluated from elapsed seconds to give both versions
// identical positions. Profile the renderer independently of the video encoder.
async function flyby(record){
  const result=await page.evaluate(async({record,seconds,soft,combat,laps,profile})=>{
    const {g,v,site,start,o,p}=a,r=v.renderer,fire=v.fire
    const {x:bx,z:bz}=site.B2.approach
    const convoy=g.campaign.life.flights[0]
    const step=async()=>new Promise(requestAnimationFrame)
    const samples=[],marks=[],clicks=[],heap=[],reflights=[]
    const cpu=[]
    let tick=-1
    if(profile){
      for(const [obj,key] of [[g,'damage'],[g,'populate'],[v,'fight'],[a,'draw'],[o,'drawParticles']]){
        const original=obj[key]
        obj[key]=function(...args){
          const begin=performance.now(),value=original.apply(this,args),cost=performance.now()-begin
          if(tick>=0&&(cost>4||key==='damage'))cpu.push([tick,key,Math.round(cost*100)/100])
          return value
        }
      }
    }
    const longest=[]
    const peaks=Array.from({length:6},()=>[])
    const ranges=['B2','Y5','Y4','G1','R8','Y7','R10','P6','B4','Y9']
    const mem=()=>({js:performance.memory?.usedJSHeapSize,programs:r.info.programs.length,...r.info.memory})
    const info=()=>{
      const {render}=r.info
      const sparks=fire.flares.geometry.instanceCount
      const flakes=fire.impacts.flakes.geometry.instanceCount
      return [render.calls,render.triangles,sparks+flakes+fire.shards.length,fire.blasts.children.filter(x=>x.visible).length]
    }
    const impact=(damage,x)=>g.damage(p,{kind:'pulse',damage,x:p.x+x,z:p.z+1.7,height:.43,vx:-11*x,vz:-20,age:.21,friend:false})
    const explode=()=>{
      const enemy={...g.groupsById.R3.members[0],x:p.x-3.4,z:p.z-1.9,vx:.42,vz:-1,angle:.82,burns:[]}
      window.seed39=27489
      fire.explode(enemy);o.shock(enemy,1)
      fire.blasts.ignite({x:enemy.x+.86,z:enemy.z-.37,height:-.16},2.48,1.65,.18)
    }
    // The separate combat run replays six identical five-second encounters.
    // Pin positions, controls, contacts and projectiles so an AI change
    // cannot skip a costly event or vary the number of visible enemies.
    const crew=g.groupsById.R2.members.slice(0,12)
    if(combat){
      const patrol=g.groupsById.R2
      patrol.state='chase';patrol.near=true
      g.enemies=g.targets=crew
      g.populate=()=>{}
    }
    const fight=(t,dt)=>{
      const cut=Math.floor(t/5),u=t%5
      g.time=t+20
      if(cut!==chapter){
        fire.clear();v.trails.clear();o.reset()
        chapter=cut;event=0
        window.seed39=27489
        for(const b of [p,...crew]){
          b.hp=180;b.shield=16;b.burns.length=0
          for(const c of b.parts)c.hp=c.max
        }
      }
      Object.assign(p,{x:start.x,z:start.z,angle:Math.PI,vx:0,vz:0})
      a.cam(.1*Math.sin(u*1.71),33,27)
      for(const [i,e] of crew.entries()){
        const x=i%4-1.5,z=Math.floor(i/4)
        Object.assign(e,{x:p.x+x*5.88+1.7*Math.sin(u*2+i),z:p.z-3.9-z*5.67+Math.cos(u+i),
          angle:.42*Math.sin(i+u),bank:.2*Math.sin(i+u),thrust:.84,vx:0,vz:0})
      }
      const times=[.43,.6,1.24,1.67,2.21,2.56,3.31,3.74,4.21]
      while(event<times.length&&u>=times[event]){
        if(event===2||event===7)impact(event===2?11:24,1)
        else{
          const e=crew[[6,6,0,5,6,5,8,0,9][event]]
          g.damage(e,{kind:'pulse',friend:true,x:e.x+.37,z:e.z+.7,height:.48,vx:-2,vz:-21,
            age:.24,r:.06,damage:[9,12,0,18,180,180,26,0,14][event]})
        }
        event++
      }
      for(const b of [p,...crew])b.flash=Math.max(0,b.flash-dt)
      g.shots=Array.from({length:18},(_,i)=>{
        const friend=i%2===0,side=friend?-1:1,age=(u+i*.16)%.79
        return {kind:'pulse',age,life:1-age,x:p.x+Math.sin(3.183*i)*8.8,z:p.z-9+side*(age-.4)*21,
          vx:0,vz:side*21,height:.41,r:.1,friend}
      })
      a.draw(false,dt)
    }
    let event=0,previous=-1,chapter=-1
    const render=(t,dt)=>{
      if(combat)return fight(t,dt)
      const cut=Math.floor(t/5)
      const u=t%5/5,k=.5-.5*Math.cos(u*Math.PI)
      const theta=(u-.5)*1.44
      const place=(x,z,angle,bearing,pitch,distance)=>{
        Object.assign(p,{x,z,angle})
        a.cam(bearing,pitch,distance)
      }
      if(cut!==chapter){
        chapter=cut
        v.trails.clear()
        if(cut!==2)fire.clear()
        o.reset()
        p.shield=100;p.hp=180;p.burns.length=0
      }
      Object.assign(p,{thrust:.4,vx:0,vz:0,overdrive:false,bank:0,pitch:0})
      if(cut===0){
        const angle=k*1.54,throttle=Math.sin(Math.PI*u)**2
        Object.assign(p,{vz:-11*Math.cos(angle)*throttle,vx:11*Math.sin(angle)*throttle,
          overdrive:u>.32&&u<.77,thrust:throttle,bank:-.32*throttle,pitch:.05*throttle})
        place(start.x+18*(1-Math.cos(angle)),start.z-18*Math.sin(angle),Math.PI-angle,
          .32-angle+1.2*k,15+21*k,10+8*k)
      }else if(cut===1){
        const x=bx-31+27*k
        p.vx=8.48*Math.sin(u*Math.PI)
        Object.assign(convoy,{x:bx-16.5+8*(u-.5),z:bz+4.1,load:4,angle:-Math.PI*.5,hold:0,status:'В пути'})
        place(x,bz,Math.PI/2,-2.38+.94*k,16+19*k,21+5*Math.sin(u*Math.PI))
      }else if(cut===2){
        place(start.x,start.z,Math.PI+.37*u,.72-.73*u,32+11*k,12.8+5.7*k)
        const timeline=[.5,.68,1.62,2.34,3.05]
        while(event<timeline.length&&u*5>=timeline[event]){
          if(event===4)explode()
          else impact([8,6,98,6][event],event%2?-1:1)
          event++
        }
        p.flash=Math.max(0,p.flash-dt)
      }else if(cut===3){
        const q=site.G1
        place(q.x,q.z+26-52*k,Math.PI,.26*Math.sin(u*5),15+5*u,64-46*k)
        p.vz=-12;p.overdrive=true
      }else if(cut===4){
        const q=site.B3
        place(q.x+20*Math.cos(theta),q.z+20*Math.sin(theta),Math.PI+theta,
          Math.PI*.5-theta+.34,22+33*k,32+12*k)
      }else{
        const i=Math.min(9,Math.floor(u*10)),q=site[ranges[i]]
        const phase=(u*10)%1
        place(q.x+Math.sin(phase*1.2)*14,q.z+16-13*phase,Math.PI,.72*phase,46,28.8)
      }
      g.time=20+t
      a.draw(false,dt)
    }
    // Prime the particle pool and on-demand shaders. Exclude compilation and
    // resource allocation from measured calls, retain three route checkpoints.
    for(let n=0;n<laps;n++){
      for(let i=0;i<60;i++){
        const t=i*.5+.01
        render(t,.04)
        if(i%4===0)await step()
      }
      reflights.push(mem())
      event=0
    }
    const resources=performance.getEntriesByType('resource').length
    const parts=[]
    let recorder,stream,done
    if(record){
      stream=r.domElement.captureStream(30)
      recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp9',videoBitsPerSecond:5200000})
      recorder.ondataavailable=e=>parts.push(e.data)
      done=new Promise(resolve=>recorder.onstop=resolve)
      recorder.start()
    }
    let then=await step(),startTime=then
    while(previous<seconds){
      const now=await step(),t=(now-startTime)*.001,dt=(now-then)*.001
      if(t>=seconds)break
      then=now
      tick=t
      render(t,dt)
      samples.push(dt*1000)
      clicks.push(info())
      const cut=Math.min(5,Math.floor(previous/5))
      if(cut>=0){
        peaks[cut].push(dt*1000)
        if(!longest[cut]||dt>longest[cut].dt)longest[cut]={t:previous,dt,calls:clicks.at(-2)?.[0]}
      }
      if(Math.floor(t)!==Math.floor(previous)){heap.push(mem());marks.push([t,p.x,p.z,v.bearing,v.range])}
      previous=t
    }
    let video
    if(record){
      recorder.stop();await done;stream.getTracks().forEach(t=>t.stop())
      video=await new Promise(resolve=>{
        const f=new FileReader()
        f.onload=()=>resolve(f.result.split(',')[1])
        f.readAsDataURL(new Blob(parts,{type:'video/webm'}))
      })
    }
    const stats=values=>{
      const sorted=[...values].sort((a,b)=>a-b)
      return [.5,.95,1].map(q=>Number(sorted[Math.ceil(q*values.length)-1].toFixed(2)))
    }
    const gl=r.getContext()
    return {video,seconds,soft,combat,cpuTimings:cpu,frames:samples.length,elapsedMS:stats(samples),
      p99MS:Number([...samples].sort((a,b)=>a-b)[Math.ceil(samples.length*.99)-1].toFixed(2)),
      intervals:samples.map(x=>+x.toFixed(2)),
      frameStats:['calls','triangles','submittedParticles','bursts'].map((name,i)=>[name,...stats(clicks.map(c=>c[i]))]),
      longest,byScene:peaks.map(series=>series.length?stats(series):null),
      runs:reflights,last:mem(),maxHeap:Math.max(...heap.map(q=>q.js)),marks,
      late:performance.getEntriesByType('resource').slice(resources).map(x=>x.name),
      checkpoints:heap.filter((x,i)=>i%5===0),error:gl.getError(),buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight]}
  },{record,profile:!!process.env.PROFILE,laps:Number(process.env.LAPS||3),combat:!!process.env.COMBAT,seconds:Number(process.env.SECONDS_39||(record?25:30)),soft:!process.env.NO_SOFT&&!process.env.SOURCE})
  if(record){
    await writeFile(resolve(out,'flight.webm'),Buffer.from(result.video,'base64'))
    delete result.video
  }
  Object.assign(report,result)
  console.log(report.elapsedMS,report.frameStats,report.last)
  assert.equal(result.error,0)
  assert.deepEqual(result.buffer,[width,height])
}

// A second take exercises the actual Mining controller. The later cuts
// move the camera and pilot on rails to see both faces of the gate.
async function passage(){
  const record=await page.evaluate(async()=>{
    const {v,g}=a
    const stream=v.renderer.domElement.captureStream(30)
    const video=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp9',videoBitsPerSecond:5400000})
    const chunks=[]
    video.ondataavailable=e=>chunks.push(e.data)
    const done=new Promise(resolve=>video.onstop=resolve)
    const tick=()=>new Promise(requestAnimationFrame)
    let previous=0,index=-1,frames=0,ore,receiver,aim=v.bearing-.75
    const begin=await tick()
    video.start()
    while(previous<30){
      const now=await tick(),t=(now-begin)*.001,dt=t-previous
      previous=t
      frames++
      if(t<8){
        const grab=t>5.39
        const id=g.campaign.loot.find(x=>x.veinId==='Y5-1')?.id
        const u=t/8
        a.cam(aim+.37+1.24*u,43-61*u*u,23-8*u)
        const mine=a.mine(dt,grab?{capture:!!id,lootId:id}:{fire:t>.15})
        if(mine.ore){ore=mine.ore;receiver=mine.hot}
        continue
      }
      const n=Math.floor((t-8)/3)
      if(n!==index){
        index=n
        v.trails.clear()
        a.o.reset()
        if(n===0)a.rig()
        if(n>=4){
          g.anomalies=[];g.fog=false
          const c=g.campaign
          c.quests.cases.Q024={status:'done',choices:{}}
          c.extras??={contracts:[],pending:[],reserved:0}
          c.extras.gate={proofs:Array(14).fill(0),seals:[],address:n===4?'solveig':'cinnabar'}
        }
        if(n===6)a.rig('quad','cruiser')
      }
      const p=a.p
      if(n<4){
        const u=(t-8)%3/3,k=.5-.5*Math.cos(u*Math.PI)
        const {x,z}=a.start
        Object.assign(p,{x,z:z+19-38*k,angle:Math.PI,vz:-11,thrust:.42})
        g.anomalies=[{x,z,r:16,kind:n}]
        g.fog=n===2&&Math.abs(p.z-z)<16
        g.time=[5,10.45,3,6.5][n]+3*u
        a.cam(.42-.62*k,54-28*k,56-18*k)
      }else if(n<6){
        const u=(t-8)%3/3,sign=n===4?1:-1
        const {x,z}=a.site.G1
        Object.assign(p,{x,z:z+sign*(22-64*u),angle:sign===1?Math.PI:0,vz:-sign*20,thrust:.55})
        a.cam(p.angle-Math.PI+.155*Math.sin(u*Math.PI),15,56-39*u)
        g.time=15+u*3
      }else{
        const u=(t-26)/4,k=.5-.5*Math.cos(u*Math.PI)
        const angle=k*1.38,throttle=Math.sin(Math.PI*u)**2
        Object.assign(p,{x:a.start.x+27*(1-Math.cos(angle)),z:a.start.z-27*Math.sin(angle),angle:Math.PI-angle,
          vx:12*Math.sin(angle)*throttle,vz:-12*Math.cos(angle)*throttle,thrust:throttle,
          overdrive:u>.27&&u<.76,bank:-.37*throttle})
        a.cam(.32-angle+1.18*k,19+26*k,11.7+8*k)
        g.time=22+t-26
      }
      a.draw(false,dt)
    }
    video.stop()
    await done
    stream.getTracks().forEach(t=>t.stop())
    const data=await new Promise(resolve=>{
      const f=new FileReader()
      f.onload=()=>resolve(f.result.split(',')[1])
      f.readAsDataURL(new Blob(chunks,{type:'video/webm'}))
    })
    return {data,ore,receiver,frames,seconds:previous,error:v.renderer.getContext().getError()}
  })
  await writeFile(resolve(out,'passage.webm'),Buffer.from(record.data,'base64'))
  delete record.data
  Object.assign(report,record)
  assert.equal(record.ore,2)
  assert.equal(record.error,0)
}
