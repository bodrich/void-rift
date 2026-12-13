// Each mono clip is embedded in the standalone HTML. Keep only four decoded
// messages in memory even after playing back an entire expedition's log.
const bank=import.meta.glob('./audio/voice/*.mp3',{eager:true,query:'?url',import:'default'})
const cache=new Map()

export function speechClip(ctx,line){
  const url=bank['./audio/voice/'+String(line).padStart(2,'0')+'.mp3']
  if(!url)return Promise.resolve(null)
  if(cache.has(line))return cache.get(line)
  const clip=fetch(url).then(r=>r.ok?r.arrayBuffer():null).then(b=>b&&ctx.decodeAudioData(b)).catch(()=>null)
  cache.set(line,clip)
  if(cache.size>4)cache.delete(cache.keys().next().value)
  return clip
}

// The voice goes directly to the shared output compressor, independent of
// the effects slider. Use the configured levels to avoid compounding ducks
// when an urgent transmission immediately replaces an earlier one.
export function playSpeech(audio,opts,line,start,finish){
  const ctx=audio.ctx
  let stopped=false,source,gain
  const mix=low=>{
    const k=(opts.enabled?.01:0)*(low?.708:1)
    for(const [bus,level] of [[audio.music,opts.music],[audio.ambience,opts.ambient??55]]){
      const g=bus.gain,t=ctx.currentTime
      g.cancelScheduledValues(t)
      g.setTargetAtTime(level*k,t,low?.026:.0875)
    }
  }
  function stop(){
    if(stopped)return
    stopped=true
    if(source){
      source.onended=null
      source.stop()
      source.disconnect()
      gain.disconnect()
      mix(false)
    }
    finish()
  }
  speechClip(ctx,line).then(clip=>{
    if(stopped)return
    if(!clip||ctx.state!=='running'||document.hidden||!opts.enabled||!opts.voices){stop();return}
    source=ctx.createBufferSource()
    gain=ctx.createGain()
    gain.gain.value=opts.voices*.009
    source.buffer=clip
    source.connect(gain).connect(audio.compressor)
    source.onended=stop
    mix(true)
    source.start()
    start(clip.duration)
  })
  return stop
}
