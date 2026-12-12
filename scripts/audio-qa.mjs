// Run against a local Vite server in a fresh Chrome process. The first
// pass uses a real audio clock, the two captures use the same graph offline.
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
const {chromium}=await import(process.env.PLAYWRIGHT_CORE?pathToFileURL(process.env.PLAYWRIGHT_CORE):'playwright-core')
const base=process.env.GAME_URL||'http://127.0.0.1:5289/'
if(!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw Error('Use a local Vite server')
const out=process.env.OUTPUT||'/private/tmp/atlas-sound'
await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--autoplay-policy=no-user-gesture-required']})
try{
  console.log(browser.version())
  for(const mode of ['controls','mix','spatial']){
    const page=await browser.newPage()
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',msg=>console.log(mode,msg.text()))
    await page.route('**/favicon.ico',r=>r.fulfill({status:204}))
    await page.goto(new URL('/src/sound.js',base).href)
    if(mode==='controls'){
      const results=await page.evaluate(controls)
      console.log(results)
      assert.deepEqual(results.failures,[])
    }else{
      const raw=await page.evaluate(render,mode==='spatial')
      await writeFile(out+'/'+mode+'.pcm',Buffer.from(raw,'base64'))
    }
    assert.deepEqual(errors,[])
    await page.close()
  }
}finally{await browser.close()}

async function controls(){
  const {Sound}=await import('/src/sound.js')
  const {SectorBattle}=await import('/src/simulation.js')
  const {getLoadout,createCampaign}=await import('/src/inventory.js')
  const campaign=createCampaign()
  const g=new SectorBattle(()=>{},getLoadout(campaign),campaign)
  const options={enabled:true,ambient:55,music:32,sfx:65,compact:true}
  const failures=[]
  const wait=ms=>new Promise(r=>setTimeout(r,ms))
  const real=AudioContext.prototype.decodeAudioData
  AudioContext.prototype.decodeAudioData=async()=>{throw Error('no decoder')}
  const s=new Sound(options)
  s.start()
  await s.samples.ready
  if(s.samples.buffers.size!==15)failures.push('no synthesis')
  AudioContext.prototype.decodeAudioData=real
  const f=s.ctx.createAnalyser(),arr=new Float32Array(2048)
  s.compressor.connect(f)
  const run=async on=>{s.tick(on,g.player,g,0,false);await wait(60)}
  await run(true)
  for(let i=0;i<10;i++){
    await run(false);await run(true)
  }
  const before=s.ctx
  for(let i=0;i<3;i++){await s.ctx.suspend();s.start();await run(true)}
  if(before!==s.ctx||s.ctx.state!=='running')failures.push('context')
  for(const key of ['music','sfx','ambient']){
    const bus=s[{music:'music',sfx:'effects',ambient:'ambience'}[key]]
    const previous=options[key]
    options[key]=0
    s.volume()
    await wait(295)
    if(bus.gain.value>.0001)failures.push(key)
    options[key]=previous
  }
  options.enabled=false
  s.volume()
  await wait(600)
  f.getFloatTimeDomainData(arr)
  const mute=Math.max(...arr.map(Math.abs))
  if(mute>.0001)failures.push('not muted')
  options.enabled=true
  s.volume()
  await run(true);await wait(800)
  f.getFloatTimeDomainData(arr)
  const peak=Math.max(...arr.map(Math.abs))
  if(peak<.0001)failures.push('inaudible')
  // Finish a flight and engage the lock within one tick.
  s.play('docked')
  s.tick(false,g.player,g,0,true)
  if(!s.samples.active.size)failures.push('lock cut short')
  s.tick(true,g.player,g)
  for(let i=0;i<200;i++)s.play('explosion',.3,2)
  if(s.samples.active.size>88)failures.push('voice budget')
  await run(false)
  if(s.samples.active.size>0)failures.push('stale')
  await s.ctx.close()
  return {failures,mute,peak,compact:s.compressor.threshold.value}
}

async function render(spatial){
  const {Sound}=await import('/src/sound.js')
  const cfg={enabled:true,sfx:spatial?0:65,music:spatial?0:32,ambient:55}
  let seed=19756
  Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  const {SectorBattle}=await import('/src/simulation.js')
  const {getLoadout,createCampaign}=await import('/src/inventory.js')
  const seconds=spatial?30:42,rate=44100
  class Offline extends OfflineAudioContext{
    time=0
    get currentTime(){return this.time}
    get state(){return 'running'}
    constructor(){super(2,seconds*rate,rate)}
  }
  window.AudioContext=Offline
  const sound=new Sound(cfg)
  const start=performance.now()
  sound.start()
  await sound.samples.ready
  if(sound.samples.buffers.size!==30)throw Error("Incomplete audio bank")
  console.log("PCM bytes",Array.from(sound.samples.buffers.values(),buf=>buf.numberOfChannels*buf.length*4).reduce((a,b)=>a+b))
  console.log('bank',sound.samples.buffers.size,'delay',Math.round(performance.now()-start),'ms')
  const c=sound.ctx
  const campaign=createCampaign()
  const game=new SectorBattle((n,o)=>sound.play(n,0,0,o),getLoadout(campaign),campaign)
  const ship=game.player
  const sequence=[]
  if(spatial){
    const route=['B4','Y9','B4','P1','P2','P3','P4','P5','P6','P7','P8','G1','G1','B3','B1']
    for(let f=0;f<20*seconds;f++){
      const t=f/20,i=Math.floor(t/2)
      c.time=game.time=t
      const pt=game.points.find(o=>o.id===route[i])
      const next=game.points.find(o=>o.id===route[i+1])
      let {x,z}=pt
      if(i<2){
        x+=(next.x-x)*(t/2-i)
        z+=(next.z-z)*(t/2-i)
      }
      if(pt.id==='G1')x+=18*(t-24)
      Object.assign(ship,{x,z})
      if(!pt.seen&&pt.type==='ruin'){
        pt.seen=true
        sound.play('signal',0,0,pt)
      }
      sound.tick(true,ship,game,0,false)
    }
  }else{
    let latest
    const log={}
    const at=(time,fn)=>{log[Math.round(time*20)]=fn}
    const cue=(time,name)=>at(time,()=>sound.play(name))
    cue(1.2,'click');cue(2,'launch');cue(5,'scan');cue(6,'drill');cue(8.9,'extract');cue(10,'capture');cue(10.65,'release')
    cue(11,'capture');cue(12.5,'pickup');cue(14,'denied');cue(16,'contact')
    cue(17.8,'hostile');cue(18.8,'shield');cue(19.7,'damage');cue(21,'explosion')
    const guns=['gatling','flak','pulse','beam','cutter','rail','swarm','plasma','emp','salvo','grenade']
    for(const [i,kind] of guns.entries()){
      const when=22+i*.57
      at(when,()=>sound.play(i<5?'gun':'plasma',0,0,{kind}))
      at(when+.15,()=>sound.impact({target:{hp:102},shot:{kind,damage:20},absorbed:i%3!==1,broken:i%3===2,direct:true},i%2?-.5:.5,8))
    }
    at(28.5,()=>{
      cfg.sfx=cfg.music=cfg.ambient=100;sound.volume()
      for(let i=0;i<5;i++)sound.play('explosion',i*.32-.64,3+i)
      sound.play('shield',0,0,{shield:0})
    })
    at(29.6,()=>{cfg.sfx=65;cfg.music=32;cfg.ambient=55;sound.volume()})
    cue(35,'dock');cue(38,'docked');at(39,()=>sound.play('trade',0,0,'buy'))
    for(let f=0;f<20*seconds;f++){
      const t=f/20
      c.time=t;game.time=t
      const battle=t>=16&&t<29.5
      game.groups[5].state=battle?'chase':'patrol'
      game.enemies=battle?game.groups[5].members:[]
      const pt=game.points.find(o=>o.id===(t<16?'Y5':t<29.5?'R6':t<35?'P4':'B2'))
      Object.assign(ship,{x:pt.x,z:pt.z,vx:t<6?4:0,thrust:t>2&&t<5?.8:0})
      game.safe=t>=35?pt:null
      if(t===29.5){pt.seen=true;sound.play("signal",0,0,pt)}
      game.mining={contact:t>=6&&t<8.9,heat:.5,lock:t>=10&&t<10.65||t>=11&&t<12.5?{progress:t<11?(t-10)/2:(t-11)/1.5}:null}
      log[f]?.()
      sound.tick(t>=2&&t<38,t>=2?ship:null,t>=2?game:null,0,t>=38)
      if(latest!==sound.score.active){latest=sound.score.active;sequence.push([t,latest])}
    }
  }
  const ab=await c.startRendering()
  const L=ab.getChannelData(0),R=ab.getChannelData(1)
  const pcm=new Int16Array(ab.length*2)
  let peak=0
  for(let i=0;i<ab.length;i++){
    peak=Math.max(peak,Math.abs(L[i]),Math.abs(R[i]))
    pcm[2*i]=L[i]*32767
    pcm[2*i+1]=R[i]*32767
  }
  if(!(peak>0&&peak<1))throw Error('Invalid peak '+peak)
  console.log('Peak',peak,'Sequence',JSON.stringify(sequence))
  const encode=pcm=>{
    const u8=new Uint8Array(pcm.buffer)
    let chunks=[]
    for(let i=0;i<u8.length;i+=8192)chunks.push(String.fromCharCode(...u8.subarray(i,i+8192)))
    return btoa(chunks.join(''))
  }
  return encode(pcm)
}
