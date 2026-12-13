// Each arrangement owns its harmony, rhythmic cells and register. MIDI
// numbers here are notes, not references to a General MIDI sound bank.
export const themes={
  C1:{bpm:78,bass:[38,34,41,36],voicing:[12,19,26,27],keys:[0,6,11],notes:[3,2,0,1,2,0]},
  C2:{bpm:90,bass:[33,36,31,38,33,29,36,31],voicing:[12,19,22,26],keys:[2,5,8,14],notes:[1,2,3,1,0,3,2,1]},
  C3:{bpm:82,bass:[36,36,32,34],voicing:[12,19,24,31],keys:[3,9,13],notes:[0,3,1,3,2,1]},
  B1:{bpm:114,bass:[38,38,36,41],voicing:[12,15,19],keys:[0,3,6,8,10,14],notes:[0,7,12,0,7,10],drums:'X...x...X..x....'},
  B2:{bpm:130,bass:[33,33,29,31,33,36,31,34],voicing:[12,19,24],keys:[0,2,5,6,8,11,13,14],notes:[0,12,0,7,0,12,7,0],drums:'X...X..xX...X...'},
  B3:{bpm:144,bass:[38,38,38,34,38,38,39,36],voicing:[12,15,19,25],keys:[0,1,3,6,7,9,11,12,15],notes:[0,0,12,0,7,0,-1,0,12],drums:'X..x..X..x.X..x.'},
  A1:{bpm:68,bass:[36,41,34,33],voicing:[12,19,22,31]},
  A2:{bpm:54,bass:[33,34,29,33],voicing:[12,19,25,31]},
  A3:{bpm:60,bass:[31,31,38,36],voicing:[12,19,26,36]}
}
// Not part of the random battle playlist.
export const signalThemes={
  S0:{name:'Виток',bpm:108,bass:[33,36,40],keys:[0,4,8]},
  S1:{name:'Пуск цеха',bpm:124,bass:[28,35,28,35],keys:[0,3,8,11]},
  S2:{name:'Обратный хор',bpm:138,bass:[38,41,45,46,38,35,31,30],keys:[0,2,4,6,8,10,12,14]}
}
const hz=note=>440*2**((note-69)/12)
const pick=(list,rnd)=>list[Math.floor(rnd()*list.length)]

// Hysteresis uses the running audio clock minus UI pauses. It never depends
// on the number of physics substeps, marker selection or the photo camera.
export class Conductor{
  role='C1'
  theme='C1'
  recent={C:['C1'],A:[],B:[]}
  time=0
  hit=-60
  lastDanger=-60
  since=0
  quietUntil=0
  constructor(random=Math.random){this.random=random}
  choose(prefer){
    const role=prefer[0],recent=this.recent[role]
    const remaining=Object.keys(themes).filter(id=>id[0]===role&&!recent.includes(id))
    const id=remaining.includes(prefer)?prefer:pick(remaining,this.random)
    if(recent.length===2)recent.shift()
    recent.push(id)
    return id
  }
  tick(dt,request){
    if(!request)return
    const now=this.time+=dt
    if(request!==this.pending){this.pending=request;this.since=now}
    const battle=request[0]==='B',hot=now-this.hit<2
    const haven=request==='home'||request==='loss'
    if(haven){this.hit=this.lastDanger=-60}
    if(!haven&&(battle||hot)){
      this.lastDanger=now
      if(this.theme[0]!=='B'&&!hot&&now-this.since<1.28)return
      if(this.role==='B3')return
      if(this.role==='B2'&&request!=='B3')return
      if(hot&&request!=='B3')request='B2'
      else if(this.theme[0]==='B'&&now-this.since<1.7)return
    }else if(!haven){
      if(this.theme[0]==='B'){
        if(now-this.lastDanger<7.5)return
      }else if(now-this.since<5)return
    }
    const role=request==='home'?'C1':request==='loss'?'A1':request
    if(role===this.role)return
    this.role=role
    this.quietUntil=0
    this.theme=this.choose(role)
  }
  phrase(){
    // The same scene continues through short passes. After a full sixteen
    // bars the next suite can enter, with occasional space for just the ship.
    if(this.theme[0]==='C'&&this.random()<.34)this.quietUntil=this.time+8+this.random()*12
    this.theme=this.choose(this.role)
  }
}

function percussion(ctx){
  const kit=[]
  for(let n=0;n<3;n++){
    const buffer=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*[.45,.27,.098][n]),ctx.sampleRate)
    const pcm=buffer.getChannelData(0)
    let phase=0,last=0
    for(let i=0;i<pcm.length;i++){
      const t=i/ctx.sampleRate,noise=Math.random()*2-1
      const air=noise-last
      last=noise
      phase+=2*Math.PI*((n?172:49)+136*Math.exp(-t*49))/ctx.sampleRate
      const body=Math.tanh(Math.sin(phase)*1.54)*Math.exp(-t*(n?29:13))
      const hit=n===2?air*Math.exp(-t*67):n===1?.69*noise*Math.exp(-t*23)+.47*body:body+.13*air*Math.exp(-t*196)
      pcm[i]=hit*Math.min(1,t*2300,(pcm.length-i)/100)
    }
    kit.push(buffer)
  }
  return kit
}

export class Score{
  conductor=new Conductor()
  step=0
  next=0
  constructor(ctx,out,spectrum,bank){
    this.bank=bank
    this.ctx=ctx
    this.kit=percussion(ctx)
    this.layers=ctx.createGain()
    this.layers.connect(out)
    // One filtered, tempo-independent echo. Echo and direct voices share
    // the pause and ducking envelopes and cannot bypass a muted music bus.
    const echo=ctx.createDelay(),feedback=ctx.createGain(),filter=ctx.createBiquadFilter()
    this.echo=echo
    echo.delayTime.value=.413
    filter.frequency.value=1820
    feedback.gain.value=.29
    echo.connect(filter).connect(feedback).connect(echo)
    feedback.connect(this.layers)
    this.waves={
      veil:spectrum(ctx,[.69,.59,.34,.118,.26,.06,.09,.12,.061,.08,.06,.02],2.12),
      bass:spectrum(ctx,[1,.75,.38,.08,.28,.16,.07,.13,.19,.04],1.44),
      grit:spectrum(ctx,Array.from({length:27},(_,i)=>(i%2?.76:1)/(i+1)**.6),.714),
      keys:spectrum(ctx,[1,.39,.057,.098,.03,.02,.08,.062],.68),
      glass:spectrum(ctx,[.9,.079,.57,.07,.028,.27,.03,.07,.04,.05,.11],3.9)
    }
    this.change('C1',0)
  }
  change(theme,fade){
    const c=this.ctx,now=c.currentTime
    if(this.bus)this.bus.gain.setTargetAtTime(0,now,fade/4.6)
    this.bus=c.createGain()
    this.bus.connect(this.layers)
    this.bus.gain.setValueAtTime(0,now)
    const trim={C3:1.17,B1:1.095,A2:1.067}[theme]??1
    this.bus.gain.setTargetAtTime(trim,now,theme[0]==='B'?.084:.47)
    this.active=theme
    this.step=0
    this.next=now+(theme[0]==='B'?.052:.23)
  }
  note(sound,n,at,length,gain,pan=0){
    const ctx=this.ctx,f=hz(n),pad=sound==='veil',bass=sound==='bass'
    const pos=ctx.createStereoPanner(),filter=ctx.createBiquadFilter(),amp=ctx.createGain()
    amp.connect(filter).connect(pos).connect(this.bus)
    if(!bass&&!pad)pos.connect(this.echo)
    pos.pan.value=pan
    const attack=pad?length*.29:bass?.007:.012
    filter.frequency.setValueAtTime(pad?f*1.38:f*(bass?12:8),at)
    if(pad)filter.frequency.exponentialRampToValueAtTime(f*6.24,at+length*.51)
    filter.frequency.exponentialRampToValueAtTime(f*(bass?1.56:1.9),at+length)
    filter.Q.value=bass?3.8:.71
    amp.gain.setValueAtTime(0,at)
    amp.gain.linearRampToValueAtTime(gain,at+attack)
    amp.gain.linearRampToValueAtTime(gain*(pad?.72:.25),at+length*(pad?.68:.43))
    amp.gain.exponentialRampToValueAtTime(.00003,at+length)
    for(const sign of pad?[-1,1]:[0]){
      const osc=ctx.createOscillator()
      osc.setPeriodicWave(this.waves[sound])
      osc.frequency.value=f
      osc.detune.setValueAtTime(4.1*sign,at)
      osc.detune.linearRampToValueAtTime(-2.26*sign,at+length)
      osc.connect(amp)
      osc.start(at);osc.stop(at+length+.01)
    }
  }
  // One 14-second, high-passed recording in A. Tune it to a fifth above
  // the current root, then let it dissolve before the next chord.
  shimmer(root,t,duration,level){
    const buffer=this.bank?.get('stellar')
    if(!buffer)return
    const ctx=this.ctx,source=ctx.createBufferSource(),gain=ctx.createGain()
    const rate=2**((((root+7-33+18)%12)-6)/12)
    const len=Math.min(duration,buffer.duration/rate)
    gain.gain.setValueAtTime(0,t)
    gain.gain.linearRampToValueAtTime(level,t+len*.32)
    gain.gain.linearRampToValueAtTime(level*.84,t+len*.67)
    gain.gain.linearRampToValueAtTime(0,t+len)
    source.buffer=buffer
    source.playbackRate.value=rate
    source.connect(gain).connect(this.bus)
    source.start(t)
    source.stop(t+len+.01)
  }
  drum(i,t,level){
    const s=this.ctx.createBufferSource(),gain=this.ctx.createGain()
    s.buffer=this.kit[i]
    gain.gain.value=level
    s.connect(gain).connect(this.bus)
    s.start(t)
  }
  play(t,beat){
    if(this.active[0]==='S')return this.signalBar(t,beat)
    const id=this.active,a=themes[id],combat=id[0]==='B',air=id[0]==='A'
    const i=this.step%16,bar=Math.floor(this.step/16)
    const root=a.bass[Math.floor(bar/(air?3:combat?1:2))%a.bass.length]
    const relief=combat&&this.conductor.time-this.conductor.lastDanger>.56
    if(!i&&(combat||bar%(air?3:2)===0)){
      const len=(air?17:combat?6:11)*beat
      if(air||id==='C1')this.shimmer(root,t,beat*(air?12:8),id==='C1'?.18:id==='A2'?.21:.42)
      this.note('veil',root,t,len,combat?.082:.135)
      a.voicing.forEach((s,j)=>this.note('veil',root+s,t+j*.22,len*(1-j*.055),
        (combat?.045:.074)/(1+j*.57),j%2?-.45:.48))
    }
    if(air){
      if(id==='A2'&&i===9&&bar%2===0)this.note('glass',root+37,t,3.9,.026,-.56)
      if(id==='A3'&&i===3&&bar%3===1)this.note('veil',root+31,t,7.3,.048,.65)
      return
    }
    const j=a.keys.indexOf(i)
    if(combat){
      if(relief)return
      if(j!==-1){
        const n=root+a.notes[j]
        this.note('bass',n,t,beat*.91,.207)
        this.note('grit',n+12,t+.007,beat*.67,id==='B1'?.121:.148,j%2?-.13:.13)
        if(j===0||i===8)this.note('grit',n+19,t,beat*1.92,.078,bar%2?.41:-.41)
      }
      const kick=a.drums[i]
      if(kick!=='.')this.drum(0,t,kick==='X'?.34:.21)
      if(i===12||id!=='B1'&&i===4)this.drum(1,t,.157)
      if(i%4===2||id==='B2'&&i%2)this.drum(2,t,.041)
      if(bar%4===3&&i>12)this.drum(1,t,.033*(i-11))
      if(bar%2&&i===10)this.note('grit',root+31,t,beat*2,.092,.35)
      if(id==='B3'&&i===6)this.note('grit',root+25,t,beat*2,.07,-.32)
    }else{
      if(i===0||id==='C3'&&i===10)this.note('bass',root+12,t,beat*1.26,.137)
      if(j!==-1){
        const note=a.notes[(j+bar*a.keys.length)%a.notes.length]
        this.note(id==='C3'?'glass':'keys',root+a.voicing[note]+(id==='C2'?12:0),
          t,beat*(id==='C3'?.8:2.4),id==='C3'?.052:.093,j%2?.33:-.29)
      }
      if(id==='C3'&&i%4===2)this.drum(2,t,.018)
    }
  }
  signalBar(t,beat){
    const a=signalThemes[this.active],i=this.step%16,j=a.keys.indexOf(i)
    if(!i){
      this.phase=this.signal.phase
      this.note('veil',a.bass[0]+12,t,beat*5,.116)
      this.note('veil',a.bass[0]+19,t,beat*6,.066,.62)
    }
    if(j>=0){
      const root=a.bass[j]
      this.note('bass',root,t,beat*.91,.224)
      if(this.active==='S1'){
        this.drum(j%2,t,.24)
        this.note('glass',root+31,t+.055,beat*1.62,.067,j%2?-.7:.7)
      }else if(this.active==='S2')this.note('keys',root+24,t,beat*1.44,.126,i<8?.36:-.36)
      else this.drum(0,t,.235)
      if(this.phase>=2)this.note('grit',root+12,t,.16,.097,j%2?.21:-.21)
    }
    if(i===12&&this.active==='S0')this.note('glass',76,t,beat*2,.064,-.58)
    if(this.phase===3&&i%4===2)this.drum(2,t,.081)
    if(this.phase===3&&i===12)this.drum(1,t,.146)
  }
  attack(){this.conductor.hit=this.conductor.time}
  tick(request){
    const now=this.ctx.currentTime,dt=Math.max(0,now-(this.last??now))
    this.last=now
    if(this.paused!==!request){
      this.paused=!request
      this.layers.gain.setTargetAtTime(request?1:.17,now,.12)
    }
    if(!request){this.next+=dt;return}
    const c=this.conductor
    if(typeof request==='object'){
      const id='S'+request.signal
      if(this.active!==id)this.change(id,1.1)
      if(request.window&&!this.signal?.window){
        this.note('glass',79,now+.018,.75,.089,-.57)
        this.note('glass',83,now+.155,.97,.074,.57)
      }
      this.signal=request
      this.next=Math.max(this.next,now+.012)
      const beat=60/signalThemes[id].bpm
      while(this.next<now+.128){
        this.play(this.next,beat)
        this.next+=beat/4
        this.step=(this.step+1)%256
      }
      return
    }
    if(this.signal){
      this.signal=null
      c.hit=c.lastDanger=-60
      c.since=c.time-10
      c.pending=request
      c.quietUntil=0
      c.tick(0,request)
      this.change(c.theme,2.8)
    }
    c.tick(dt,request)
    if(c.time<c.quietUntil)return
    if(c.theme!==this.active){
      const threat=c.theme[0]==='B',wasBattle=this.active[0]==='B'
      // A change of region can wait for a bar. Threats enter immediately.
      if(threat!==wasBattle||request==='home'||request==='loss'||!(this.step%(threat?4:16))){
        this.change(c.theme,threat?.71:wasBattle?3.8:2.15)
      }
    }
    if(this.next<now)this.next=now+.012
    const beat=60/themes[this.active].bpm
    while(this.next<now+.128){
      this.play(this.next,beat)
      this.next+=beat/4
      this.step++
      if(this.step===256){this.step=0;c.phrase();break}
    }
  }
  cadence(won){
    const root=won?38:33
    for(const [i,n] of (won?[0,7,14]:[0,1,3]).entries())this.note('veil',root+n,this.ctx.currentTime+i*.14,5.2,.108,i*.39-.39)
  }
}
