// A bank of partials with fixed random phases avoids the mechanical reset
// of a sawtooth. Slightly different spectra for steel-string pads and rotors.
function spectrum(context,amplitudes,phase){
  const a=new Float32Array(amplitudes.length+1)
  const b=new Float32Array(a.length)
  for(let i=0;i<amplitudes.length;i++){
    const phi=Math.sin((i+1)*phase)*Math.PI
    a[i+1]=Math.cos(phi)*amplitudes[i]
    b[i+1]=Math.sin(phi)*amplitudes[i]
  }
  return context.createPeriodicWave(a,b)
}
export class Reactor{
  constructor(ctx,out){
    this.ctx=ctx
    const rotor=spectrum(ctx,[.69,.86,.13,.29,.064,.15,.045,.09,.14,.043,.073,.08,.13],2.729)
    // Different offsets and filter bands for port and starboard. The noise
    // itself is stationary so no discontinuity builds up across loop points.
    const bed=ctx.createBuffer(1,Math.floor(ctx.sampleRate*3.7),ctx.sampleRate)
    const data=bed.getChannelData(0)
    for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1
    this.paths=[-1,1].map(side=>{
      const pan=ctx.createStereoPanner(),amp=ctx.createGain()
      amp.gain.value=0
      pan.pan.value=.56*side
      amp.connect(pan).connect(out)
      const hum=ctx.createOscillator(),level=ctx.createGain()
      hum.setPeriodicWave(rotor)
      hum.frequency.value=38
      level.gain.value=.352
      hum.connect(level).connect(amp)
      hum.start()
      const turbulence=ctx.createBufferSource(),duct=ctx.createBiquadFilter()
      turbulence.buffer=bed
      turbulence.loop=true
      duct.type='lowpass'
      duct.frequency.value=169
      duct.Q.value=3.54
      turbulence.connect(duct).connect(amp)
      const air=ctx.createBiquadFilter(),wash=ctx.createGain()
      air.type='bandpass'
      air.Q.value=.743
      air.frequency.value=286
      wash.gain.value=0
      turbulence.connect(air).connect(wash).connect(amp)
      turbulence.start(0,side>0?1.822:.119)
      return {side,hum,amp,duct,wash,air}
    })
  }
  update(active,speed,power,boost,steer){
    const t=this.ctx.currentTime
    const drive=power+.73*boost
    for(const {side,hum,amp,duct,wash,air} of this.paths){
      const load=drive*(1.-steer*side*.235)
      const inertial=1+.009*side+.016*Math.sin(t*.731+side)
      const rpm=(34.7+.581*speed+10.1*load)*inertial
      hum.frequency.setTargetAtTime(rpm,t,.289)
      amp.gain.setTargetAtTime(active?.087+.00324*speed+.091*load:0,t,active?.192:.048)
      duct.frequency.setTargetAtTime(152+8.12*speed+227*load,t,.216)
      air.frequency.setTargetAtTime(336+25.1*speed+336*load,t,.148)
      wash.gain.setTargetAtTime(.092+.33*load,t,.194)
    }
  }
}

// Overlapping bowed textures. The chord changes outlast a typical pass of
// two ships. No click track or repeated high notes competing with impacts.
export class Score{
  count=0
  constructor(ctx,out){
    this.ctx=ctx
    this.out=out
    this.next=ctx.currentTime+.31
    this.bow=spectrum(ctx,[.54,.65,.32,.114,.19,.163,.07,.128,.053,.09,.075,.052,.034,.046,.025,.02],2.114)
    this.bass=spectrum(ctx,[1,.71,.257,.086,.111,.043,.066],1.434)
    this.chords=[
      [36.708,73.416,110.,164.81,220.],[32.703,65.406,98.,146.832,220.],
      [43.654,65.406,110.,164.81,196.],[41.203,82.406,110.,146.832,174.61],
      [36.708,73.416,110.,146.832,174.61],[29.135,58.27,87.307,146.832,220.],
      [32.703,65.406,98.,146.832,196.],[36.708,73.416,110.,164.81,246.942]
    ]
  }
  pad(hz,delay,length,level,pan,low=false){
    const ctx=this.ctx,at=ctx.currentTime+delay
    const pos=ctx.createStereoPanner(),filter=ctx.createBiquadFilter(),amp=ctx.createGain()
    amp.connect(filter).connect(pos).connect(this.out)
    pos.pan.value=pan
    pos.pan.linearRampToValueAtTime(pan*.66,at+length)
    const detune=low?2.89:4.33
    const open=low?3.69:7.71
    filter.type='lowpass'
    filter.frequency.setValueAtTime(hz*1.71,at)
    filter.frequency.exponentialRampToValueAtTime(hz*open,at+length*.53)
    filter.frequency.exponentialRampToValueAtTime(hz*1.61,at+length)
    filter.Q.value=.18
    const gain=amp.gain
    gain.setValueAtTime(0,at)
    gain.linearRampToValueAtTime(level*.59,at+length*.185)
    gain.linearRampToValueAtTime(level,at+length*.32)
    gain.linearRampToValueAtTime(level*.71,at+length*.611)
    gain.setTargetAtTime(0,at+length*.68,length*.063)
    for(const sign of [-1,1]){
      const osc=ctx.createOscillator()
      osc.setPeriodicWave(low?this.bass:this.bow)
      osc.frequency.value=hz
      osc.detune.setValueAtTime(detune*sign,at)
      osc.detune.linearRampToValueAtTime(-detune*sign*.46,at+length*.64)
      osc.detune.linearRampToValueAtTime(detune*sign*.69,at+length)
      osc.connect(amp)
      osc.start(at);osc.stop(at+length)
    }
  }
  tick(){
    const t=this.ctx.currentTime
    if(this.next>t+.44)return
    const delay=Math.max(.01,this.next-t)
    const i=this.count++%this.chords.length
    const [root,fifth,inner,upper,colour]=this.chords[i]
    this.pad(root,delay,13.08,.15,.07,true)
    this.pad(fifth,delay+.26,12.62,.096,-.49,true)
    this.pad(inner,delay+.49,12.85,.071,.568)
    this.pad(upper,delay+1.57,11.35,.039,-.67)
    this.pad(colour,delay+2.11,11.79,.034,.77)
    this.next=t+delay+8.6
  }
  cadence(won){
    const root=won?73.416:55
    this.pad(root,0,5.11,.288,0,true)
    this.pad(root*(won?1.5:1.0594),.092,5.19,.184,-.57)
    this.pad(root*(won?2.5:1.1892),.121,5.66,.124,.61)
  }
}
