import BankWorker from './timbre.worker.js?worker&inline'
import {renderTransients} from './timbre.js'

// Prepare sound data on the title screen. Audio playback still requires a
// gesture. The inline worker works without any external URL in the release.
const transients=new Promise(resolve=>{
  const data=new Map()
  let worker
  const fallback=()=>{
    worker?.terminate()
    renderTransients((name,pcm,rate)=>data.set(name,{pcm,rate}))
    resolve(data)
  }
  try{
    worker=new BankWorker()
    worker.onmessage=({data:clip})=>{
      if(clip)data.set(clip.name,clip)
      else {worker.terminate();resolve(data)}
    }
    worker.onerror=event=>{event.preventDefault();fallback()}
  }catch{fallback()}
})

// CC0 samples by Kenney and Synth-thetic. See docs/sound.md for sources.
// Keep the synthesized layer available even on browsers without Vorbis.
const sources=import.meta.glob(['./audio/*.ogg','!./audio/laser*.ogg','!./audio/forceField*.ogg'],{eager:true,query:'?url',import:'default'})
const records=Object.entries(sources).map(([path,url])=>{
  // Request each asset once, before a flight can visit its first landmark.
  const bytes=fetch(url).then(res=>res.ok?res.arrayBuffer():null).catch(()=>null)
  return [path,bytes]
})
export class Samples{
  buffers=new Map()
  engines=[]
  last=new Map()
  active=new Set()
  constructor(ctx,bus,engineBus=bus){
    this.engineBus=engineBus
    this.ctx=ctx
    this.bus=bus
    const room=ctx.createConvolver(),level=ctx.createGain()
    const ir=ctx.createBuffer(2,Math.ceil(ctx.sampleRate*2.12),ctx.sampleRate)
    for(let i=0;i<2;i++){
      const wave=ir.getChannelData(i)
      let lp=0,body=0,power=0
      for(let j=0;j<wave.length;j++){
        const t=j/ir.sampleRate
        const speed=.133+.34*Math.exp(-t*4.26)
        lp+=(Math.random()*2-1-lp)*speed
        body+=(lp-body)*.2
        wave[j]=(lp-.64*body)*Math.min(1,t*24)*Math.exp(-t*3.56)
      }
      for(const [k,delay] of [.019,.041,.076,.112,.17].entries()){
        wave[Math.round((delay+i*.0052)*ir.sampleRate)]+=2.94/(k+1)
      }
      for(const sample of wave)power+=sample*sample
      const norm=.78/Math.sqrt(power)
      for(let j=0;j<wave.length;j++)wave[j]*=norm
    }
    room.normalize=false
    room.buffer=ir
    // Filter out low-frequency energy before it reaches the stereo room.
    const damp=ctx.createBiquadFilter()
    damp.type='highpass'
    damp.frequency.value=182
    level.gain.value=.74
    this.room=room
    room.connect(damp).connect(level).connect(bus)
    const pcm=transients.then(data=>{
      for(const [key,{pcm,rate}] of data){
        const clip=ctx.createBuffer(1,pcm.length,rate)
        clip.copyToChannel(pcm,0)
        this.buffers.set(key,clip)
      }
    })
    const recorded=Promise.all(records.map(async([path,bytes])=>{
      const key=path.split('/').at(-1).slice(0,-4)
      try{
        const clip=await ctx.decodeAudioData((await bytes).slice(0))
        this.buffers.set(key,clip)
        if(key.startsWith('spaceEngine')||key.startsWith('thruster'))this.engine(clip,key.startsWith('thruster'))
      }catch{
        if(!this.warned)console.warn('Аудиосэмплы недоступны. Включён синтез звука.')
        this.warned=true
      }
    }))
    this.ready=Promise.all([recorded,pcm])
  }
  engine(buffer,burn){
    // Offset the two hull microphones on the loop rather than delaying a
    // copy of one channel, which would cause strong combing on mono devices.
    for(const side of [-1,1]){
      const c=this.ctx,source=c.createBufferSource(),amp=c.createGain()
      const filter=c.createBiquadFilter(),pos=c.createStereoPanner()
      pos.pan.value=side*(burn?.68:.51)
      source.buffer=buffer
      source.loop=true
      source.playbackRate.value=.57
      amp.gain.value=0
      filter.type='lowpass'
      filter.frequency.value=220
      source.connect(filter).connect(amp).connect(pos).connect(this.engineBus)
      source.start(0,buffer.duration*(side>0?.49:.11))
      this.engines.push({source,amp,filter,burn,side})
    }
  }
  fly(active,speed,thrust,boost,steer){
    const t=this.ctx.currentTime
    for(const {source,amp,filter,burn,side} of this.engines){
      const v=burn?.147*thrust+.106*boost:.042+.014*thrust+speed*.0023
      amp.gain.setTargetAtTime(active?v*(1-side*steer*.34):0,t,active?.15:.055)
      filter.frequency.setTargetAtTime(burn?290+550*thrust+550*boost:264+speed*14,t,.16)
      const rate=(burn?.49:.437)+.107*thrust+speed*.011
      source.playbackRate.setTargetAtTime(rate*(1+side*.009),t,.23)
    }
  }
  release(){
    const t=this.ctx.currentTime
    for(const v of this.active){
      v.amp.gain.cancelScheduledValues(t)
      v.amp.gain.setTargetAtTime(0,t,.01)
      v.source.stop(t+.055)
    }
    this.active.clear()
  }
  // Shape the transient and the tail independently. Long one-shots can be
  // shortened for salvos without a hard cut in the middle of a waveform.
  play(key,gain,rate,pan=0,delay=0,duration=Infinity,cutoff=10500,send=.27){
    if(Array.isArray(key)){
      const other=key.filter(name=>name!==this.last.get(key[0]))
      const id=other[Math.floor(Math.random()*other.length)]??key[0]
      this.last.set(key[0],id)
      key=id
    }
    const clip=this.buffers.get(key)
    if(!clip)return
    const c=this.ctx,t=c.currentTime+delay
    // Avoid dropping a nearby break-up for an older, quieter debris layer.
    for(const v of this.active)if(v.end<=c.currentTime)this.active.delete(v)
    if(this.active.size>=88){
      let weakest
      for(const v of this.active)if(!weakest||weakest.level>v.level)weakest=v
      if(weakest.level>=gain)return
      weakest.amp.gain.cancelScheduledValues(c.currentTime)
      weakest.amp.gain.setTargetAtTime(0,c.currentTime,.008)
      weakest.source.stop(c.currentTime+.04)
      this.active.delete(weakest)
    }
    const source=c.createBufferSource(),amp=c.createGain(),filter=c.createBiquadFilter(),pos=c.createStereoPanner()
    const wet=c.createGain()
    source.buffer=clip
    source.playbackRate.value=rate
    pos.pan.value=Math.min(.93,Math.max(-.93,pan))
    filter.type='lowpass'
    filter.frequency.value=Math.min(c.sampleRate*.449,cutoff)
    wet.gain.value=send
    const len=Math.min(duration,clip.duration/rate)
    amp.gain.setValueAtTime(0,t)
    amp.gain.linearRampToValueAtTime(gain,t+.0009)
    amp.gain.setValueAtTime(gain,t+len*(len<clip.duration/rate?.22:.74))
    amp.gain.exponentialRampToValueAtTime(.0001,t+len)
    source.connect(filter).connect(amp).connect(pos).connect(this.bus)
    if(send>0)pos.connect(wet).connect(this.room)
    source.start(t)
    const end=t+len+.004
    source.stop(end)
    const note={amp,source,level:gain,end}
    this.active.add(note)
    source.onended=()=>this.active.delete(note)
  }
}
