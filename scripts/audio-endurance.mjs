// Twenty minutes of continuous Web Audio output, rendered in short batches.
// No microphone, external audio device, acceleration of the music or input files.
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
const {chromium}=await import(process.env.PLAYWRIGHT_CORE?pathToFileURL(process.env.PLAYWRIGHT_CORE):'playwright-core')
const url=process.env.GAME_URL||'http://127.0.0.1:5289/'
const out=process.env.OUTPUT||'atlas-check'
assert.ok(['localhost','127.0.0.1'].includes(new URL(url).hostname))
await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
  const page=await browser.newPage()
  await page.route('**/favicon.ico',r=>r.fulfill({status:204}))
  page.on('console',msg=>console.log(msg.text().slice(0,190)))
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(new URL('/src/sound.js',url).href)
  const log=await page.evaluate(async()=>{
    let seed=79
    Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
    const {Sound}=await import('/src/sound.js')
    const {SectorBattle}=await import('/src/simulation.js')
    const {getLoadout,createCampaign}=await import('/src/inventory.js')
    const seconds=1200,rate=44100
    let live=0,created=0,ended=0
    const watch=node=>{
      created++
      live++
      node.addEventListener('ended',()=>{ended++;live--},{once:true})
      return node
    }
    class Offline extends OfflineAudioContext{
      time=0
      get currentTime(){return this.time}
      get state(){return 'running'}
      createOscillator(){return watch(super.createOscillator())}
      createBufferSource(){return watch(super.createBufferSource())}
      constructor(){super(2,seconds*rate,rate)}
    }
    window.AudioContext=Offline
    const s=new Sound({enabled:true,ambient:55,sfx:65,music:32})
    s.start()
    await s.samples.ready
    const c=s.ctx,model=createCampaign()
    const g=new SectorBattle(()=>{},getLoadout(model),model),p=g.player
    const changes=[],usage=[]
    let prev,peak=0,maxSamples=0
    function schedule(t){
      const u=t%120
      const id=u<12?'B2':u<34?'Y5':u<51?'P6':u<68?'G1':u<96?'R10':'B4'
      const target=g.points.find(v=>v.id===id)
      const fight=target.type==='patrol'
      const cut=id==='Y5'&&u%8<5
      c.time=g.time=t
      Object.assign(p,{x:target.x,z:target.z,hp:fight&&u>85?31:180,
        vx:cut?0:5,thrust:cut?0:.75,overdrive:id==='G1'&&u<55})
      g.mining={contact:cut,heat:cut?.63:0,lock:null}
      g.safe=target.type==='station'?target:null
      g.groups[9].state=fight?'chase':'patrol'
      g.enemies=fight?g.groups[9].members:[]
      if(fight&&Number.isInteger(t*2))s.play('hostile',Math.sin(t),7)
      if(fight&&t%4===0)s.play('shield')
      if(fight&&t%10===0)s.play('explosion',.2,5)
      if(cut&&t%8===0)s.play('drill')
      if(cut&&t%8===4)s.play('extract')
      if(u===34)s.play('signal',0,0,target)
      s.tick(true,p,g,t/4,false)
      if(prev!==s.score.active){prev=s.score.active;changes.push([t,prev])}
      maxSamples=Math.max(maxSamples,s.samples.active.size)
    }
    // Suspend on the audio graph's actual timeline. Each batch schedules
    // 100 ms steps, so ended sources can be collected between batches.
    const batch=2
    let rendering
    const start=performance.now()
    for(let t=0;t<seconds;t+=batch){
      if(t%30===0)usage.push([t,live,s.samples.active.size])
      if(t%240===0)console.log('scheduled',t,'seconds, sources',live)
      for(let i=0;i<batch*10;i++)schedule(t+i/10)
      const next=t+batch<seconds?c.suspend(t+batch):null
      if(!rendering)rendering=c.startRendering()
      else await c.resume()
      if(next)await next
    }
    const buffer=await rendering
    const rms=[]
    for(let start=0;start<seconds;start+=10){
      let energy=0
      for(const channel of [0,1]){
        const data=buffer.getChannelData(channel)
        for(let i=start*rate;i<(start+10)*rate;i++){
          const y=data[i]
          peak=Math.max(peak,Math.abs(y))
          energy+=y*y
        }
      }
      rms.push(+((10*Math.log10(energy/(20*rate))).toFixed(2)))
    }
    return {seconds,rate,elapsed:(performance.now()-start)/1000,created,ended,live,maxSamples,
      themes:[...new Set(changes.map(x=>x[1]))],peak,usage,rms,changes}
  })
  await writeFile(out+'/endurance.json',JSON.stringify({...log,browser:browser.version(),errors},null,2))
  console.log({peak:log.peak,created:log.created,ended:log.ended,live:log.live,maxSamples:log.maxSamples,
    themes:log.themes,minDb:Math.min(...log.rms),maxDb:Math.max(...log.rms),elapsed:log.elapsed})
  assert.deepEqual(errors,[])
  assert.ok(log.peak>0&&log.peak<1)
  assert.ok(log.rms.every(v=>Number.isFinite(v)&&v>-65))
  assert.ok(log.live<100&&log.maxSamples<=88)
}finally{await browser.close()}
