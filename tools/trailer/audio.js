const rate=48000

// Snapshot only the data the combat mixer reads. Ships and projectiles
// reference each other, so recording entire events would retain the battle.
export function audioLog(audio){
  const targets=new WeakMap()
  let serial=0,events=[]
  audio.play=(name,pan=0,distance=0,object)=>{
    if(['spark','muzzle','spawn','scrape'].includes(name))return
    const data={kind:object?.kind,blast:object?.blast,shield:object?.shield}
    if(name==='module'){
      data.part={x:object.part.x}
      data.target={kind:object.target.kind,hp:object.target.hp}
    }
    events.push(['play',name,pan,distance,data])
  }
  audio.impact=({target,broken,absorbed,direct,shot},pan,distance)=>{
    if(!targets.has(target))targets.set(target,++serial)
    const {kind,blast,damage}=shot
    events.push(['impact',targets.get(target),target.hp,pan,distance,
      {broken,absorbed,direct,shot:{kind,blast,damage}}])
  }
  audio.tick=(flying,p,game,bearing=0)=>{
    const {ship,hp,max,vx,vz,thrust,torque,lateral,feed,overdrive,primary}=p
    const pilot={ship,hp,max,vx,vz,thrust,torque,lateral,feed,overdrive,
      primary:{kind:primary?.kind,duration:primary?.duration}}
    events.push(['tick',flying,pilot,game.time,game.end,game.enemies.length,bearing])
  }
  return {flush(){
    const frame=events
    events=[]
    return frame
  }}
}

export function audioReplay(audio){
  // Preserve target identity across frames for Sound.impact's per-ship
  // cooldown, including a clip that starts partway through combat.
  const targets=new Map()
  return frame=>{
    for(const [method,...args] of frame){
      if(method==='impact'){
        const [id,hp,pan,distance,hit]=args
        if(!targets.has(id))targets.set(id,{})
        const target=targets.get(id)
        target.hp=hp
        audio.impact({...hit,target},pan,distance)
      }else if(method==='tick'){
        const [flying,player,time,end,count,bearing]=args
        audio.tick(flying,player,{time,end,player,enemies:new Array(count)},bearing)
      }else audio.play(...args)
    }
  }
}

// Run the game's own mixer offline. Advance only as far as the next video
// frame, so the cost of drawing or encoding a frame cannot change the score.
export async function captureAudio(audio,seconds=120){
  if(audio.ctx)throw Error('Start capture before activating the game sound')
  const mix=new OfflineAudioContext(2,Math.round(rate*seconds),rate)
  const original=window.AudioContext
  try{
    // Sound.start builds the graph synchronously. Sound.tick expects a live
    // clock even while the offline renderer waits for the next input frame.
    Object.defineProperty(mix,'state',{value:'running'})
    window.AudioContext=function(){return mix}
    audio.start()
  }finally{
    window.AudioContext=original
  }
  await audio.samples.ready
  if(audio.samples.warned)throw Error('Failed to decode the game sound bank')

  let rendering
  async function advance(){
    if(rendering)await mix.resume()
    else rendering=mix.startRendering()
  }
  return {
    async at(time){
      if(!(time>=0&&time<seconds))throw RangeError('Audio frame outside capture')
      // OfflineAudioContext suspends at Web Audio render quantum boundaries.
      const frame=Math.round(time*rate/128)*128
      if(frame<=mix.currentTime*rate+.5||frame>=mix.length)return
      const paused=mix.suspend(frame/rate)
      await advance()
      await paused
    },
    async finish(skipSeconds=0){
      await advance()
      return wav(await rendering,Math.round(skipSeconds*rate))
    }
  }
}

function wav(buffer,offset){
  const length=buffer.length-offset
  const size=length*4,bytes=new Uint8Array(44+size)
  const header=new DataView(bytes.buffer)
  const text=(i,id)=>bytes.set(new TextEncoder().encode(id),i)
  const short=(i,n)=>header.setUint16(i,n,true)
  const word=(i,n)=>header.setUint32(i,n,true)
  text(0,'RIFF')
  word(4,36+size)
  text(8,'WAVEfmt ')
  word(16,16)
  short(20,1)
  short(22,2)
  word(24,rate)
  word(28,4*rate)
  short(32,4)
  short(34,16)
  text(36,'data')
  word(40,size)
  for(let channel=0;channel<2;channel++){
    const samples=buffer.getChannelData(channel).subarray(offset)
    for(let i=0;i<length;i++){
      // De-click cuts, including exports of individual ten-second clips.
      const gain=Math.min(1,i/240,(samples.length-1-i)/240)
      const value=Math.round(Math.max(-1,Math.min(1,samples[i]*gain))*32767)
      header.setInt16(44+4*i+channel*2,value,true)
    }
  }
  return bytes
}
