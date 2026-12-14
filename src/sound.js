import {shipSpec} from './fleet.js'
import {Samples} from './samples.js'
import {sounds} from './timbre.js'
import {Reactor,Score,Surround,nearSources,musicState,tone} from './ambience.js'

const steel=['impactMetal_heavy_000','impactMetal_heavy_002','impactMetal_heavy_004']
const breakup=['explosionCrunch_002','explosionCrunch_004']
const vary=(base,span=.061)=>base*(1+span*(Math.random()*2-1))

// Flight is heard through the hull. Attenuate distant contacts and their
// high end, preserve a small centred component of the pressure impulse.
export function perspective(distance,pan){
  return {
    level:1.18/(1+.031*distance),
    lowpass:Math.max(1750,13200/(1+distance*.061)),
    pan:Math.max(-.87,Math.min(.87,pan*.96)),
    delay:Math.min(.082,distance*.0018)
  }
}

export class Sound {
  nextCue=new Map()
  contacts=new WeakMap()
  constructor(options){this.options=options}
  start(){
    if(!window.AudioContext)return
    if(this.ctx){
      if(this.ctx.state==='suspended')this.ctx.resume()
      return
    }
    try{this.ctx=new AudioContext({latencyHint:'interactive'})}
    catch{return}
    const c=this.ctx
    const compressor=this.compressor=c.createDynamicsCompressor()
    compressor.threshold.value=-17
    compressor.knee.value=10
    compressor.ratio.value=5.5
    compressor.attack.value=.002
    compressor.release.value=.226
    this.effects=c.createGain()
    this.music=c.createGain()
    this.ambience=c.createGain()
    this.surround=c.createGain()
    this.surround.connect(this.ambience)
    this.instruments=c.createGain()
    this.instruments.connect(this.effects)
    this.transients=c.createGain()
    this.transients.connect(this.effects)
    this.bed=c.createGain()
    this.background=c.createGain()
    this.bed.connect(this.effects)
    this.background.connect(this.music)
    // A soft ceiling before the compressor catches simultaneous transients
    // without flattening the low-level reactor or the tails of the room.
    const input=c.createGain(),knee=c.createWaveShaper(),trim=c.createGain()
    input.gain.value=.49
    const curve=new Float32Array(2049)
    for(let i=0;i<curve.length;i++){
      const x=i/1024-1
      const limit=.354+.263*Math.tanh((Math.abs(x)-.354)/.263)
      curve[i]=Math.abs(x)<.354?x:Math.sign(x)*limit
    }
    knee.curve=curve
    trim.gain.value=1.48
    this.effects.connect(input)
    this.music.connect(input)
    this.ambience.connect(input)
    input.connect(knee).connect(trim).connect(compressor).connect(c.destination)
    this.samples=new Samples(c,this.transients,this.bed)
    this.world=new Surround(c,this.surround,this.instruments)
    this.reactor=new Reactor(c,this.bed)
    this.score=new Score(c,this.background,this.samples.buffers)
    this.volume()
    this.lastHover=-1
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden)this.samples.release()
    })
  }
  volume(){
    if(!this.ctx)return
    const t=this.ctx.currentTime
    const k=this.options.enabled?.01:0
    this.effects.gain.setTargetAtTime(k*this.options.sfx,t,.017)
    this.music.gain.setTargetAtTime(k*this.options.music,t,.027)
    this.ambience.gain.setTargetAtTime(k*(this.options.ambient??55),t,.027)
    this.compressor.threshold.setTargetAtTime(this.options.compact?-26:-17,t,.048)
    this.compressor.ratio.setTargetAtTime(this.options.compact?9:5.5,t,.048)
  }
  duck(strength){
    // Duck ambience only, never the next pair of shots.
    const t=this.ctx.currentTime
    for(const bus of [this.bed,this.background,this.surround]){
      const g=bus.gain
      g.cancelScheduledValues(t)
      g.setTargetAtTime(Math.min(g.value,1-strength),t,.014)
      g.setTargetAtTime(1,t+.068+strength*.133,.108+strength*.211)
    }
  }
  // Reserve a short gap for the player's instrument panel, even if a
  // rupture coincides with several overlapping reactor explosions.
  warning(){
    this.duck(.44)
    const t=this.ctx.currentTime,g=this.transients.gain
    g.cancelScheduledValues(t)
    g.setTargetAtTime(.225,t+.018,.013)
    g.setTargetAtTime(1,t+.675,.107)
  }
  // Game time advances in many substeps during a slow frame. Sounds queued
  // in one frame share the audio clock, so group overlaps on that clock.
  permit(channel,interval){
    const now=this.ctx.currentTime
    if(this.nextCue.get(channel)>now)return false
    this.nextCue.set(channel,now+interval)
    return true
  }
  impact({target,broken,absorbed,shot,direct},pan,distance){
    if(!this.ctx||!this.options.enabled)return
    this.score.attack()
    const now=this.ctx.currentTime
    // A blast already carries its pressure wave. Keep the first direct
    // impact and any shield rupture, never a separate crash per fragment.
    if(!broken&&(!direct||target.hp<=0||this.contacts.get(target)>now))return
    this.contacts.set(target,now+.098)
    const {level,lowpass,pan:x,delay}=perspective(distance,pan)
    const gain=(direct?1:.57)*level*(broken?1:shot.blast?.46:shot.kind==='rail'?1.15:.85)
    const pitch=vary(.97,.098)
    const layer=(key,vol,rate,at=0,side=x,length=Infinity,cut=lowpass,send=.39)=>
      this.samples.play(key,gain*vol,pitch*rate,side,at+delay,length,cut,send)
    if(broken){
      layer(sounds.arc,.47,.84)
      layer('impactGlass_heavy_002',.48,.493,.009,x,.77,6300)
      layer('impactGlass_medium_000',.31,.72,.057,-x*.5,.59,5810,.86)
      layer('lowFrequency_explosion_001',.33,.99,.029,x*.36)
      layer(sounds.plate,.38,.69,.007,x*.68)
      layer('strain',.106,1.27,.077,x*.47,.91)
      this.duck(.36)
    }else if(absorbed){
      layer(sounds.arc,.324,1.22)
      layer('impactGlass_heavy_002',.25,.54,.013,x,.26,5100)
      layer('latch',.21,1.17,.022,x*.68)
    }else{
      layer(sounds.plate,.438,.811)
      layer(steel,.46,.654,.003,x,.29,lowpass,.24)
      if(!shot.blast&&shot.damage>6)layer('explosionCrunch_000',.205,1.16,.027,x*.74,.32,3390)
    }
  }
  gun(kind){
    const b=this.samples
    switch(kind){
      case 'gatling':case 'bullet':
        if(!this.permit('rotary',.042))return
        b.play(sounds.coil,.195,vary(1.43),-.12,0,.119,8200,.14)
        b.play(steel,.16,vary(1.51),.24,.011,.089,6200,.1)
        break
      case 'beam':case 'cutter':
        if(!this.permit('continuous',.192))return
        b.play('wash',.24,vary(kind==='beam'?1.64:1.18),0,0,.48,4850,.32)
        b.play(sounds.arc,.15,vary(kind==='beam'?1.52:.89),0,0,.32,6700)
        break
      case 'flak':
        b.play(sounds.coil,.39,vary(.82))
        b.play(steel,.23,vary(1.32),-.38,.021,.23)
        b.play('explosionCrunch_000',.29,vary(1.25),.35,.035,.38,6220)
        this.duck(.25)
        break
      case 'pulse':
        b.play(sounds.arc,.26,vary(1.6),0,0,.21,10500,.43)
        b.play(sounds.coil,.21,vary(1.35),0,0,.18)
        break
      case 'missile':
        b.play('latch',.27,vary(.91))
        b.play('wash',.29,vary(1.56),0,.009,.56,2940)
        break
      default:
        if(!this.permit('turret',.065))return
        b.play(sounds.coil,.32,vary(1.01),-.39,0,.337,9300,.418)
        b.play(sounds.coil,.28,vary(.96),.39,.009,.323,8180,.486)
        b.play(steel,.157,vary(.81),vary(.16),.036,.146,3700,.32)
        b.play('latch',.128,vary(1.226),-.15,.093,.158,2750,.48)
        this.duck(.186)
    }
  }
  play(name,pan=0,distance=0,object){
    if(!this.ctx||!this.options.enabled)return
    const b=this.samples
    const {level,pan:x,delay,lowpass}=perspective(distance,pan)
    const ping=(hz,end,len,vol,dt=0,side=0)=>tone(this.ctx,this.instruments,hz,end,len,vol,dt,side,'triangle')
    if(['shield','damage','hostile'].includes(name))this.score.attack()
    switch(name){
      case 'dock':
        ping(92,218,2.7,.19)
        b.play('wash',.24,.64,-.19,0,2.6,2160)
        break
      case 'cancelDock':
        ping(193,68,.71,.16)
        b.play('relay',.19,.62,.21)
        break
      case 'rescue':
        ping(74,131,2.1,.13)
        b.play('wash',.28,.57,.23,0,2.73,1130)
        break
      case 'docked':
        b.play(steel,.41,.48,-.17)
        b.play('latch',.45,.63,.14,.116)
        ping(220,220,.45,.12,.144)
        ping(330,330,.65,.12,.25)
        this.duck(.31)
        break
      case 'trade':
        if(['insert','equip','remove','extract','restore'].includes(object)){
          b.play(steel,.23,.86,-.25,0,.201)
          b.play('latch',.29,1.02,.23,.087)
        }else b.play('latch',.21,1.04)
        ping(392,392,.17,.087)
        ping(String(object).startsWith('sell')?659:523,String(object).startsWith('sell')?659:523,.26,.083,.07)
        break
      case 'contact':
        if(!this.permit('contact',.47))return
        ping(915,590,.16,.24)
        ping(915,480,.19,.24,.145)
        ping(615,245,.38,.17,.297)
        this.duck(.34)
        break
      case 'signal':
        this.world.ping(object.id,this.panTo(object))
        break
      case 'inspect':case 'scan':
        ping(391,785,.23,.106)
        ping(587,784,.24,.089,.077)
        break
      case 'sequence':{
        const note=[293.66,440,587.33][object%3]
        ping(note,note,.24,.095)
        ping(note*2,note*2,.11,.029,.018)
        break
      }
      case 'quest':
        ping(293.66,293.66,.32,.087)
        ping(440,440,.43,.074,.15)
        break
      case 'salvage':
        if(this.permit('salvage',1.4))ping(587,880,.145,.052)
        break
      case 'archive':
        for(let i=0;i<3;i++)ping(392+i*71,621,.097,.078,i*.041)
        break
      case 'reward':
        ping(523,523,.29,.094,this.ctx.currentTime<this.blastUntil?.38:.134)
        ping(784,784,.41,.095,this.ctx.currentTime<this.blastUntil?.485:.239)
        break
      case 'drill':
        ping(84,174,.32,.11)
        b.play('wash',.164,.94,0,0,.44,2190)
        break
      case 'overheat':case 'denied':
        if(!this.permit('denied',.48))return
        for(const delay of [0,.214]){
          ping(name==='overheat'?487:316,186,.286,.228,delay)
          b.play('relay',.115,.89,0,delay,.162,2800)
        }
        this.duck(.27)
        break
      case 'extract':
        b.play('impactMining_002',.49,vary(.68))
        b.play('impactGlass_medium_000',.223,vary(.86),-.21,.063,.47,4200)
        ping(1110,1093,.69,.106,.076)
        this.duck(.32)
        break
      case 'capture':b.play('relay',.106,1.32);break
      case 'pickup':
        b.play('latch',.33,.82)
        b.play(steel,.25,.89,.22,.069)
        ping(392,523,.43,.182,.09)
        ping(658,659,.39,.118,.235)
        this.duck(.28)
        break
      case 'jettison':
        b.play('latch',.23,.92)
        b.play('wash',.213,1.38,0,.047,.66,2870)
        break
      case 'hover':
        if(this.ctx.currentTime-this.lastHover<.12)return
        this.lastHover=this.ctx.currentTime
        b.play('relay',.059,vary(1.18),0,0,.076,3220,.06)
        break
      case 'glide':
        if(!this.permit('glide',.29))return
        // The first gesture can initialise the audio graph and select a
        // chapter in the same event, before the PCM buffers are installed.
        b.synthReady.then(()=>{
          if(this.options.enabled&&!document.hidden)b.play('glide',.065,1,pan*.11,0,.32,1350,.075)
        })
        break
      case 'click':
        b.play('relay',.158,.84,0,0,.12,4000,.05)
        b.play('latch',.087,1.29,.087,.013,.217,2900,.19)
        break
      case 'gun':this.gun(object?.kind);break
      case 'module':
        if(!this.permit('module',.14)||object?.target?.hp<=0)return
        b.play('strain',.19,.82,0,.04,.69,4130)
        b.play('impactMetal_003',.27,.84,Math.sign(object?.part?.x||0)*.6,0,.41)
        if(object?.target?.kind==='player')this.duck(.37)
        break
      case 'hostile':
        b.play(sounds.arc,.198*level,vary(.729),x,delay,.477,lowpass)
        b.play(sounds.coil,.21*level,vary(.718),x,delay+.014,.331,2890,.59)
        break
      case 'charge':
        b.play('tension',.38,.996)
        b.play('latch',.154,.86,-.231,.024,.315)
        break
      case 'plasma':
        if(object?.kind==='swarm'||object?.kind==='salvo'){
          // One stereo sweep per rack, even for simultaneous ignitions.
          const gap=object.kind==='swarm'?.036:.126
          b.play('latch',.26,vary(.9),-.2)
          for(const [i,side] of [-.46,.41,-.16].entries()){
            b.play('wash',.25,vary(1.66),side,i*gap,.5,4280,.24)
            b.play(sounds.coil,.16,vary(1.17),side,i*gap,.19,4080,.19)
          }
          this.duck(.34)
          break
        }
        if(object?.kind==='emp'){
          b.play(sounds.arc,.39,.69,-.41,0,.62,7020,.58)
          b.play(sounds.arc,.34,1.24,.37,.049,.59,8420,.67)
          b.play('strain',.28,.87,0,.061,1.04)
          this.duck(.43)
          break
        }
        if(object?.kind==='rail'||object?.kind==='grenade'){
          const rail=object.kind==='rail'
          b.play(sounds.coil,.44,rail?1.27:.66,0,0,.31)
          b.play(sounds.detonation,.39,rail?1.19:1.62,0,.012,.94,4010,.37)
          b.play(steel,.24,rail?1.48:.71,-.21,.048,.37)
          this.duck(.49)
          break
        }
        b.play(sounds.detonation,.511,1.45,0,.002,.95,5070,.344)
        b.play('explosionCrunch_000',.49,.749,.23,.011,1.06)
        b.play(sounds.arc,.383,.771,-.31,0,.794,6900,.587)
        b.play('lowFrequency_explosion_001',.28,.873)
        b.play('latch',.245,.71,-.45,.214)
        this.duck(.611)
        break
      case 'shield':
        if(object?.shield===0){
          b.play('impactGlass_medium_000',.44,.64,0,.013)
          ping(1360,1110,.35,.32,.071)
          ping(1020,602,.61,.34,.308)
          ping(667,254,.76,.24,.561)
          this.warning()
        }
        b.play(sounds.arc,.318,.677,vary(.22),0,.713,5710,.71)
        b.play('impactGlass_heavy_002',.241,.61,-.17,.019,.718,5060)
        b.play('strain',.26,1.22,0,.012,.75,2510)
        break
      case 'damage':
        b.play('impactMining_002',.482,vary(.68))
        b.play(sounds.plate,.56,vary(.67),-.22)
        b.play('strain',.289,.96,.261,.04,1.32,2800,.61)
        this.duck(.48)
        break
      case 'gate':
        b.play('wash',.29,.68,-.22,0,1.8,3500,.65)
        b.play(sounds.arc,.19,.71,.26,.18,.84,5400,.68)
        ping(73,147,1.38,.17,.13)
        ping(440,442,.95,.072,.49,-.28)
        ping(660,663,1.12,.064,.61,.28)
        break
      case 'warp':
        b.play('tension',.34,1.07)
        b.play('wash',.39,1.22,-.2,.25,.8,7200,.6)
        ping(96,380,1.24,.16)
        this.duck(.45)
        break
      case 'emerge':
        b.play('lowFrequency_explosion_001',.32,.78,0,0,1.4,1160,.41)
        b.play('wash',.48,.89,.23,0,1.2,4300,.62)
        ping(224,55,.91,.17)
        break
      case 'seal':
        b.play(sounds.arc,.17,.81,-.23,.14,.71,4200,.77)
        ping(330,74,.74,.14,.19)
        ping(880,879,.91,.052,.42,.24)
        break
      case 'launch':
        b.play('wash',.416,.882,-.24,.027)
        b.play('wash',.302,.72,.34,.138,1.81,3090)
        b.play('strain',.213,.86,.14,.166,1.61)
        break
      case 'collision':
        b.play(steel,.564,vary(.478),x)
        b.play('strain',.367,vary(.858),x*.56,.019)
        b.play(sounds.plate,.274,.539,x,.051,.837,3600)
        break
      case 'boost':
        b.play('latch',.231,.81)
        b.play('wash',.464,vary(1.04),.157,.013,1.53,4600,.51)
        b.play('wash',.299,.81,-.33,.079,1.71,3200)
        this.duck(.244)
        break
      case 'blast':
        if(object?.blast<=2.6){
          if(!this.permit('rocket',.16))return
          b.play(breakup,.26*level,vary(1.36),x,delay,.44,lowpass)
          b.play(sounds.detonation,.315*level,vary(1.57),x*.53,delay+.017,.72,4210,.31)
          this.duck(.26)
          break
        }
        if(!this.permit('blast',.11))return
        b.play(breakup,.461*level,vary(1.17),x,delay,1.2,lowpass)
        b.play(sounds.detonation,.614*level,vary(1.19),x*.52,delay+.023,1.39,4200,.55)
        b.play(sounds.arc,.31*level,vary(.89),x,delay+.04,.94,4080,.56)
        this.duck(.531)
        break
      case 'explosion':{
        const weight=this.ctx.currentTime<this.blastUntil?.72:1
        this.blastUntil=this.ctx.currentTime+.32
        // An initial breach, moving secondary ruptures, then the lower,
        // broader reactor failure heard through the cockpit structure.
        b.play('impactMining_002',.48*level,vary(.64),x,delay,.64,lowpass)
        b.play(breakup,.548*level,vary(.837),x,delay+.035,1.88,lowpass,.47)
        b.play(sounds.detonation,.813*weight*level,vary(.86),x*.658,delay+.021,2.56,6020,.727)
        b.play(sounds.plate,.336*level,.638,x*.4,delay+.138,1.49,3750)
        b.play('lowFrequency_explosion_000',.472*weight*level,.73,x*.24,delay+.237,1.764,1280,.27)
        b.play('explosionCrunch_000',.316*level,.635,x*.71,delay+.278,1.375,3800,.52)
        b.play('impactMetal_003',.175*level,vary(.539),-.41*x,delay+.38,1.027,3340,.72)
        this.duck(.698)
        break
      }
      case 'wave':b.play('latch',.186,.721,0,.055,.428,2850);break
      case 'clear':b.play('relay',.111,.639,.1,.047);break
      case 'won':case 'lost':
        this.score.cadence(name==='won')
        b.play('strain',.19,name==='won'?1.1:.631,0,.086)
        break
    }
  }
  panTo(o){
    if(!this.listener)return 0
    const dx=o.x-this.listener.x,dz=o.z-this.listener.z
    return (dx*Math.cos(this.bearing)-dz*Math.sin(this.bearing))/Math.max(1,Math.hypot(dx,dz))
  }
  tick(flying,p,game,bearing=0,docked=false){
    if(this.ctx?.state!=='running')return
    const thrust=p?Math.max(Math.abs(p.thrust),(p.feed??0)*.52)+Math.abs(p.lateral)*.28+Math.abs(p.torque)*.15:0
    const speed=p?Math.hypot(p.vx,p.vz):0
    const drive=!!(flying&&p?.hp>0)
    const boost=Number(!!p?.overdrive)
    const steer=p?.torque||0
    this.reactor.update(drive,speed,thrust,boost,steer,shipSpec(p)?.classId,p?.lateral)
    this.samples.fly(drive,speed,thrust,boost,steer)
    // Opening the hangar and engaging its lock happen on the same frame.
    if(this.wasFlying&&!flying&&!docked)this.samples.release()
    this.wasFlying=flying
    this.listener=p
    this.bearing=bearing
    const near=drive||docked?nearSources(game,bearing):[]
    this.world.update(drive,game,near,bearing)
    this.score.tick(musicState(game,near,flying,docked))
    if(this.options.enabled&&drive&&p.hp<.23*p.max&&this.permit('danger',4.4)){
      tone(this.ctx,this.instruments,395,190,.59,.197,.07,0,'triangle')
      this.warning()
    }
    if(drive&&this.boost&&!boost)this.samples.play('wash',.174,.678,.1,0,.72,1890)
    this.boost=drive&&boost
  }
}
