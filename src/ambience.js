import {Score as Music} from './score.js'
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
  update(active,speed,power,boost,steer,ship,lateral=0){
    const t=this.ctx.currentTime
    const drive=power+.73*boost
    const pitch=({scout:1.32,corvette:.92,cruiser:.83,dreadnought:.74})[ship]??1
    const direction=Math.abs(lateral)>.36?Math.sign(lateral):0
    const impulse=active&&direction&&direction!==this.direction&&t>(this.next??0)
    this.direction=direction
    if(impulse&&(ship==='scout'||ship==='corvette')){
      this.next=t+.22
      for(const {side,amp} of this.paths){
        tone(this.ctx,amp,212*pitch,58*pitch,.139,.16,side===direction?0:ship==='scout'?.063:.124,side*.54,'triangle')
      }
    }
    for(const {side,hum,amp,duct,wash,air} of this.paths){
      const load=drive*(1.-steer*side*.235)
      const inertial=1+.009*side+.016*Math.sin(t*.731+side)
      const rpm=(34.7+.581*speed+10.1*load)*inertial*pitch
      hum.frequency.setTargetAtTime(rpm,t,.289)
      amp.gain.setTargetAtTime(active?.087+.00324*speed+.091*load:0,t,active?.192:.048)
      duct.frequency.setTargetAtTime(152+8.12*speed+227*load,t,.216)
      air.frequency.setTargetAtTime(336+25.1*speed+336*load,t,.148)
      wash.gain.setTargetAtTime(.092+.33*load,t,.194)
    }
  }
}

export class Score extends Music{
  constructor(ctx,out,bank){super(ctx,out,spectrum,bank)}
}

const motifs={
  SB1:[444,666],SB2:[720,540,480],KB1:[88,132],KB2:[110,82,165],SG1:[54,108],KG1:[45,90],
  B1:[540,648],B2:[277,415,554],B3:[96,144],B4:[740,554,659,554],
  P1:[228,220],P2:[925,1100],P3:[128],P4:[311,370,466],
  P5:[185,183,226],P6:[472,485],P7:[284,422,571,568],P8:[659,659,440],
  G1:[54,81]
}
const field=[130,196]

export function nearSources(game,bearing){
  if(!game?.sector)return []
  const p=game.player,near=[]
  for(const o of game.points){
    if(o.type==='patrol')continue
    const x=o.x-p.x,z=o.z-p.z
    const d=Math.hypot(x,z)
    // G1 radiates at the pylons rather than the centre of its aperture.
    const gate=o.id==='G1'
    const reach=gate?Math.hypot(Math.abs(x)-(o.r+o.inner)/2,z):Math.max(0,d-o.r)
    const mix=Math.max(0,1-reach/(gate?72:48))
    if(!mix)continue
    const side=(x*Math.cos(bearing)-z*Math.sin(bearing))/Math.max(8,d)
    near.push({o,level:mix*mix,pan:side*.74})
  }
  return near.sort((a,b)=>b.level-a.level).slice(0,2)
}

export function musicState(game,near,flying,docked){
  if(!game||docked)return 'home'
  if(game.end)return game.end==='lost'?'loss':'home'
  if(!flying)return null
  const signal=game.signals?.active
  if(signal?.phase)return {signal:signal.id,phase:signal.phase,window:signal.window>0}
  if(game.safe)return 'home'
  const groups=game.groups?.filter(o=>o.state==='chase'||o.state==='contact')
  const count=groups?groups.length:Number(game.enemies?.length>0)
  if(count){
    if(count>1||game.enemies.length>=5||game.player.hp<45)return 'B3'
    return 'B1'
  }
  const o=near[0]?.o
  if(o?.type==='gate')return 'A3'
  if(o?.type==='ruin')return 'A2'
  if(o?.type==='field')return 'C3'
  if(o?.type==='station')return 'C1'
  return game.time%154>120?'A1':'C2'
}

export function tone(ctx,out,hz,end,duration,level,delay=0,pan=0,type='sine'){
  const at=ctx.currentTime+delay,osc=ctx.createOscillator(),amp=ctx.createGain(),pos=ctx.createStereoPanner()
  osc.type=type
  osc.frequency.setValueAtTime(hz,at)
  osc.frequency.exponentialRampToValueAtTime(end,at+duration*.72)
  amp.gain.setValueAtTime(0,at)
  amp.gain.linearRampToValueAtTime(level,at+Math.min(.011,duration*.21))
  amp.gain.exponentialRampToValueAtTime(.00004,at+duration)
  pos.pan.value=pan
  osc.connect(amp).connect(pos).connect(out)
  osc.start(at);osc.stop(at+duration+.005)
}

// Reuse oscillators for contact and interrupted transfers. Smooth gains
// survive the change of the nearest landmark without restarting its motif.
function voice(ctx,out,wave){
  const osc=ctx.createOscillator(),amp=ctx.createGain(),pan=ctx.createStereoPanner()
  osc.setPeriodicWave(wave)
  amp.gain.value=0
  osc.connect(amp).connect(pan).connect(out)
  osc.start()
  return (f,g,p=0,time=.07)=>{
    const t=ctx.currentTime
    osc.frequency.setTargetAtTime(f,t,time)
    amp.gain.setTargetAtTime(g,t,time)
    pan.pan.setTargetAtTime(p,t,time)
  }
}
export class Surround{
  cues=new Map()
  constructor(ctx,ambient,effects){
    this.ctx=ctx
    this.out=ambient
    const hull=spectrum(ctx,[.94,.42,.19,.11,.081,.04,.12,.026],1.98)
    const pickup=spectrum(ctx,[.77,.11,.21,.06,.04],3.73)
    this.zones=[voice(ctx,ambient,hull),voice(ctx,ambient,hull)]
    this.pylons=[voice(ctx,ambient,hull),voice(ctx,ambient,hull)]
    this.tug=voice(ctx,ambient,hull)
    this.motor=voice(ctx,effects,hull)
    this.receiver=voice(ctx,effects,pickup)
    this.arc=voice(ctx,effects,pickup)
  }
  ping(id,pan,level=1){
    const fieldSound=id.startsWith('Y'),t=this.ctx.currentTime
    if(this.cues.get(id)>t)return
    this.cues.set(id,t+(fieldSound?2.4:6.7)+Math.random()*5)
    const bells=motifs[id]||field
    bells.forEach((f,i)=>{
      const scratch=id==='P3'||fieldSound
      const low=id==='G1'||id==='B3'
      const hz=scratch?f*(1+Math.random()*.26):f
      tone(this.ctx,this.out,hz,hz*(scratch?2.5:.99),scratch?.061:low?1.7:.73,
        level*(low?.19:scratch?.068:.057),i*(id==='P8'?.36:.19),pan,scratch?'sawtooth':'triangle')
    })
  }
  update(active,game,near,bearing=0){
    const t=this.ctx.currentTime
    this.zones.forEach((set,i)=>{
      const source=near[i]
      if(!source){set(56,0,0,.54);return}
      const {o,level,pan}=source
      const base=(motifs[o.id]||field)[0]
      const f=base/2**Math.floor(Math.log2(base/45))
      const modulation=1+.009*Math.sin(t*(1+i))+(o.id==='P6'?.078*Math.sin(t*2.15):0)
      set(f*modulation,level*(i?.037:.089)*(o.type==='ruin'?.51:1),pan,.46)
      // The first transmission follows the radar event in simulation.js.
      if(level>.18&&(o.type!=='ruin'||o.seen))this.ping(o.id,pan,level)
    })
    const pilot=game?.player
    const side=(x,z,d)=>(x*Math.cos(bearing)-z*Math.sin(bearing))/Math.max(d,4)
    const gate=near.find(s=>s.o.type==='gate')?.o
    this.pylons.forEach((set,i)=>{
      if(!gate){set(54,0,0,.38);return}
      const x=gate.x+(i-.5)*(gate.r+gate.inner)-pilot.x,z=gate.z-pilot.z,d=Math.hypot(x,z)
      set((i?81:54)+Math.sin(t*.62+i),.082*Math.max(0,1-d/44)**2,side(x,z,d),.22)
    })
    // The tug follows the same small ellipse as the model in landmarks.js.
    const station=near.find(s=>s.o.type==='station')?.o
    if(station){
      const a=game.time*.21
      const x=station.x+10*Math.sin(a)-pilot.x,z=station.z+7.3*Math.cos(a)-pilot.z,d=Math.hypot(x,z)
      const base={B1:177,B2:113,B3:68,B4:150,SB1:169,SB2:142,KB1:84,KB2:66}[station.id]??115
      this.tug(base*(1+.057*Math.cos(a)),.051*Math.max(0,1-d/21)**2,side(x,z,d),.18)
    }else this.tug(86,0,0,.32)
    const m=active&&game?.mining,heat=m?.heat||0
    const locked=m?.lock,progress=locked?.progress??0
    const beam=active&&game?.player?.primary
    this.motor(87+heat*(59+9*Math.sin(t*45)),m?.contact?.135:0,.03,.061)
    this.receiver(237+progress*161+(1-progress)*14*Math.sin(t*39),locked?.062:0,-.05,.043)
    this.arc(beam?.kind==='cutter'?172:298,beam?.duration?.073:0,.1,.044)
  }
}
