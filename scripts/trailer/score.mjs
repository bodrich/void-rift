// 30 bars at 120 BPM, with time and pan from the actual flight events.
import {spawnSync} from 'node:child_process'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {cuts,duration,shots} from './edit.mjs'
const out=process.argv[2],ff=process.env.FFMPEG||'ffmpeg'
const rate=48000,len=duration*rate
const {sin,cos,exp,PI,tanh,min,max,abs,sqrt}=Math,tau=2*PI
let seed=871
const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2147483648)-1
const hz=n=>440*2**((n-69)/12),sat=x=>max(0,min(1,x))
function stem(){return [new Float32Array(len),new Float32Array(len)]}
const music=stem(),drums=stem(),effects=stem(),reverb=stem(),delay=stem()
function hit(bus,at,dur,fn,pan=0,send=.1,echo=0){
  const index=Math.round(at*rate),frames=Math.floor(dur*rate)
  const a=sqrt((1-pan)/2),b=sqrt((1+pan)/2)
  for(let i=max(0,-index);i<min(frames,len-index);i++){
    const j=index+i
    const amp=fn(i/rate,i)*min(1,(frames-i)/465,i/49)
    const l=a*amp,r=b*amp
    bus[0][j]+=l;bus[1][j]+=r
    if(send){reverb[0][j]+=l*send;reverb[1][j]+=r*send}
    if(echo){delay[0][j]+=l*echo;delay[1][j]+=r*echo}
  }
}
const samples=new Map()
function sample(name,at,speed,gain,pan=0,send=.23,short=10){
  if(!samples.has(name)){
    const r=spawnSync(ff,['-loglevel','error','-i','src/audio/'+name+'.ogg','-ar','48000','-ac','1','-f','f32le','pipe:1'],{maxBuffer:5000000})
    if(r.status!==0)throw Error(r.stderr?.toString()||'No FFmpeg')
    samples.set(name,new Float32Array(r.stdout.buffer,r.stdout.byteOffset,r.stdout.byteLength/4))
  }
  const clip=samples.get(name),d=min(short,(clip.length-2)/(rate*speed))
  hit(effects,at,d,(t,i)=>{
    const u=i*speed,k=u|0
    return (clip[k]+(clip[k+1]-clip[k])*(u-k))*gain*sat((d-t)*7.2)
  },pan,send)
}
function bassDrop(at,amp,dur=2){
  hit(drums,at,dur,t=>amp*sin(tau*36.71*t+10*(1-exp(-16*t)))*exp(-t*3.9/dur),0,.09)
}
function drum(at,f,amp,pan=0){
  let body=0
  hit(drums,at,.89,t=>{
    const w=tau*f*t+6.8*(1-exp(-49*t))+.84*(1-exp(-492*t))
    body=body*.78+.22*random()
    return amp*(tanh(1.5*sin(w)+.23*sin(2*w))*exp(-8.1*t)+body*exp(-39*t)*1.82)
  },pan,.23)
}
function snap(at,amp){
  let band=0,air=0
  hit(drums,at,.71,t=>{
    const q=random()
    band=.67*band+.33*q;air=.93*air+.07*band
    return amp*((band-air)*exp(-14*t)*(1+.41*cos(t*233))+.54*sin(1118*t+3.7*(1-exp(-117*t)))*exp(-23*t))
  },-.075,.51,.08)
  sample('impactMetal_heavy_002',at+.019,.77,.26*amp,.28)
}
function swish(at,width,strength,pan=0){
  let lo=0,mid=0
  hit(effects,at-width,width*2.6,t=>{
    const u=(t-width)/width,a=exp(-abs(u)*3.41)
    mid+=(random()-mid)*(.018+.42*a)
    lo+=(mid-lo)*.042
    return strength*((mid-lo)*.74+lo*3+.13*sin(498*t-96*width*u*u))*a*min(1,t*7)
  },pan,.29)
}
function pad(at,dur,notes,level){
  for(const [k,n] of notes.entries()){
    for(const side of [-1,1]){
      const f=tau*hz(n+.061*side),phi=PI*random()
      hit(music,at,dur+.66,t=>{
        const w=phi+f*t+.049*sin(t*14.9+phi)
        const env=sat(t/.42)*sat((dur+.66-t)/.79)
        return level*env*(sin(w)+.4*sin(2*w)+.21*sin(3*w)+.095*sin(4*w))*(.78+.19*sin(t*3+phi))
      },side*(.6+.08*k),.46)
    }
  }
}
function horn(at,n,dur,amp){
  for(const side of [-1,1]){
    const f=hz(n)*tau*(1+.0027*side)
    hit(music,at,dur+.56,t=>{
      const a=sat(t*13)*exp(-.46*t)*sat((dur+.56-t)*1.58)
      const w=t*f-1.64*(1-exp(-19*t))+.027*sin(33*t+side)
      const harmonics=sin(w)+.6*sin(2*w)+.36*sin(3*w)+.21*sin(4*w)+.15*sin(5*w)+.11*sin(6*w)
      return amp*a*tanh(1.4*harmonics+sin(w*1.003)*.3)
    },side*.38,.48,.13)
  }
}
function pluck(at,n,amp,pan){
  const f=hz(n)*tau
  hit(music,at,1.4,t=>amp*exp(-t*6.8)*sat(128*t)*(sin(f*t+1.36*sin(2.001*f*t)*exp(-t*9))+.26*sin(f*3.002*t)),pan,.37,.36)
}

// D minor. The port and belt build the pulse, with room for the drill
// and the archive chime before the patrols take over the rhythm.
const D=[26,45,50,53,64],Bb=[22,41,50,53,60],C=[24,43,48,52,62]
const Gm=[31,43,50,58,65],F=[29,41,48,57,60],A=[21,40,49,55,64]
const bars=[D,D,Bb,C,D, Bb,F,C, Gm,D, Bb,C,A, D,Bb,
  D,D,Bb,C,Gm,Bb,A, D,A, D,Bb,C,F, D,D]
if(bars.length*2!==duration)throw Error('Score length')
for(const [i,[root,...chord]] of bars.entries()){
  const at=i*2,hard=i>=15&&i<22
  const beat=(i>=2&&i<=4)||(i>=10&&i<=21)||i===25||i===26
  if(i!==24&&i!==29)pad(at,i===28?3.42:1.96,chord,i===28?.044:beat?.028:.036)
  if(beat){
    for(let j=0;j<8;j++){
      const start=at+j*.25,f=tau*hz(root+(j===7||j===3&&hard?24:12))
      hit(music,start,.25,t=>{
        const w=t*f
        return .144*sat(74*t)*exp(-8.6*t)*tanh(sin(w)+.52*sin(2*w)+.21*sin(3*w)+.12*sin(5*w))
      },.08*sin(j),.1)
      if(hard||j%2===1)pluck(start,chord[[1,2,1,3,0,1,2,3][j]]+12,(j%3?.053:.089),.59*cos(j*3))
      if([0,3,4,7].includes(j))drum(start,48,.38)
      if(j===4||hard&&j===2)snap(start,.37)
      let prev=0
      hit(drums,start+.124,.124,t=>{
        const q=random(),v=q-prev;prev=q
        return .043*v*exp(-t*(j%2?34:70))
      },.38*cos(j*2),.32)
    }
    if(hard)for(const k of [0,3,6])drum(at+k*.25+.015,72+9*k,.192,k/6-.5)
    for(let j=0;j<4;j++){
      const f=tau*hz(root)
      hit(music,at+.5*j,.54,t=>.225*sin(f*t)*sat(t*26)*sat((.54-t)*12)*exp(-1.5*t))
    }
  }else if(i<10||i===27){
    for(let j=0;j<4;j++){
      const n=chord[[1,2,1,3][j]]
      pluck(at+j*.5,n+(i===8?0:12),.074,.4*sin(j*4))
      if(i===5||i===6)pluck(at+j*.5+.25,n,.04,-.4*sin(j*4))
    }
  }
}
const motif=[
  [.04,38,2.93],[3.5,45,.63],[4,46,1.44],[6,48,.88],[7,43,.6],[8,38,1.68],
  [16,43,1.5],[18,38,1.87],[20,46,1.37],[21.5,50,.39],[22,48,1.4],[24,45,1.58],
  [26,38,1.21],[27.5,45,.58],[28,46,1.67],
  [30,38,1.27],[31.5,45,.56],[32,50,1.69],[34,46,1.33],[35.5,53,.42],[36,48,1.65],
  [38,43,1.35],[39.5,50,.43],[40,46,1.39],[41.5,50,.44],[42,45,1.84],
  [44,38,1.16],[46.5,45,1.21],[49,38,.85],[50,46,1.65],[52,48,1.64],[54,53,1.81],
  [56.5,38,2.56],[56.5,57,2.16]]
for(const [at,n,d] of motif)horn(at,n,d,at>=49?.099:at>=30?.087:.077)
for(const at of [.03,3.5,7,10,13,16,20,23,26,30,32,34,38,40.5,44,46.5,49,51,54,56.5]){
  bassDrop(at,at===49?.65:.38,at===56.5?3.1:1.83)
  drum(at,55,.31)
}
for(const at of [6.5,6.75,6.875,22.5,22.75,25,25.375,25.625,25.75,25.875,
  29.25,29.5,29.625,29.75,29.875,37.5,37.75,40,40.25,43,43.25,43.5,43.625,43.75,43.875,53,53.5,53.75,53.875]){
  drum(at,84,.28,random()*.45)
}
for(const at of cuts.slice(1,-1))swish(at,.72,.193,random()*.4)
for(const at of [3.41,6.93,15.98,25.94,29.96,33.9,43.97,50.95,53.92,56.5])swish(at,1.55,.41)
for(const [at,n] of [[16.1,74],[17.65,81],[18,77],[54,72],[55,69],[56.5,74],[57,69],[57.5,65],[58.25,76]])pluck(at,n,.11,.3)
function zap(at,pan,heavy=false){
  const f=(heavy?114:277)*(1+.27*random())
  let n=0
  hit(effects,at,heavy?.58:.29,t=>{
    const w=f*tau*(t*.62+.065*(1-exp(-43*t)))
    n=.49*n+.51*random()
    return (heavy?.178:.103)*(sin(w)+.53*sin(w*1.026)+.24*sin(w*2.48)+.5*n)*exp(-t*(heavy?7.2:19))
  },pan,.23,.165)
}

// Thin out dense simultaneous cues, preserving every destroyed hull.
// Sustained sounds use the actual interval between corresponding events.
const recent=new Map()
function audible(kind,time,gap){
  if(time-(recent.get(kind)??-10)<gap)return false
  recent.set(kind,time)
  return true
}
function rise(at,duration,pitch,level,pan=0){
  const f=tau*pitch
  hit(effects,at,duration,t=>{
    const u=t/duration,w=f*t*(1+u*(.42+u*.52))
    return (sin(w)+.43*sin(2.01*w)+.7*sin(.49*w))*level*sat(u*5)*sat((1-u)*14)
  },pan,.26,.07)
}
for(const [i,[name,start]] of shots.entries()){
  const end=cuts[i+1]
  const {cues}=JSON.parse(readFileSync(join(out,'frames',name+'.json')))
  const quiet=['ore','wreck','spinner','platform'].includes(name)
  sample('spaceEngineLarge_001',start,.85+random()*.1,quiet?.039:.094,random()*.22,.08,end-start)
  for(const c of cues){
    const {event,at,pan,kind}=c
    if(event==='boost')sample('thrusterFire_002',at,1.04,.23,-.17,.1,end-at)
    if(event==='drill'){
      const cut=cues.find(q=>q.event==='extract').at
      rise(at,cut-at,114,.054,pan)
      for(let t=at;t<cut;t+=.24)sample('impactMining_002',t,1.3+.24*random(),.13,pan,.1,.34)
    }
    if(event==='extract'){
      sample('impactMining_002',at,.68,.52,pan,.23)
      sample('impactGlass_medium_000',at+.025,.86,.41,pan,.34)
    }
    if(event==='capture')rise(at,cues.find(q=>q.event==='pickup').at-at,178,.06,pan)
    if(event==='pickup'||event==='inspect'){
      sample('impactMetal_003',at,.87,.32,pan)
      for(const [j,n] of [69,76,81].entries())pluck(at+j*.09,n,.082,pan)
    }
    if(event==='charge')rise(at,.46,94,.13)
    if(event==='muzzle'&&audible('zap',at,.117)){
      const heavy=['beam','rail','missile','plasma','salvo'].includes(kind)
      zap(at,pan,heavy)
      if(kind==='rail')sample('impactMetal_heavy_004',at,.56,.48,pan,.36)
    }
    if(event==='impact'&&(c.broken||audible('hit',at,.15))){
      if(c.shield){
        const f=tau*(364+random()*30)
        hit(effects,at,.67,t=>.093*sin(t*f+2.66*sin(f*1.422*t)*exp(-t*9))*exp(-t*8),pan,.49,.2)
        if(c.broken)sample('impactGlass_heavy_002',at,.63,.49,pan)
      }else sample('impactMetal_heavy_002',at,.77+random()*.15,.22,pan)
    }
    if(event==='explosion'||event==='blast'&&audible('blast',at,.32)){
      const big=event==='explosion'||name==='platform'
      sample(big?'explosionCrunch_004':'explosionCrunch_000',at,big?.77:1.22,big?.51:.2,pan,.29)
      sample('lowFrequency_explosion_00'+(big?0:1),at+.012,big?.92:1.27,big?.46:.17,pan*.45,.18)
      if(big)for(let j=0;j<5;j++)sample('impactMetal_heavy_002',at+.07+j*.135,.57+abs(random()),.106,random()*.91,.37)
    }
  }
}
for(const [at,pan] of [[2.3,-.69],[4.7,.48],[7.9,-.6],[9.44,.73],[20.43,.36],[22.58,-.7],
  [23.68,.59],[30.22,.58],[33.07,-.65],[38.7,.72],[42.92,-.62],[52.91,.59],[55.39,-.53]]){
  swish(at,.62,.41,pan)
  hit(effects,at-.6,1.53,t=>{
    const w=tau*((152+38*pan)*t-29*t*t)
    return .072*(sin(w)+.73*sin(w*.52)+.33*sin(w*3.08))*exp(-abs(t-.6)*5.74)
  },pan,.22)
}
rise(23,2.97,66,.061,-.26)
rise(44,2.49,62,.071,.23)
for(const side of [-1,1])rise(51,2.91,86+side*.45,.079,side*.66)
sample('lowFrequency_explosion_000',54,.72,.43)
sample('impactMetal_heavy_002',56.5,.4,.51,0,.52)

// The lead returns an octave higher as the gate fills the screen.
for(const [when,key,span] of [
  [4,65,1.3],[5.5,62,.42],[6,64,1.3],[7.5,67,.39],[8,69,1.45],
  [20,65,1.27],[21.5,62,.42],[22,64,1.34],[23.5,67,.37],[24,69,1.66],
  [26,69,1.3],[27.5,67,.36],[28,65,1.48],[30,74,1.28],[31.5,72,.41],[32,69,1.61],
  [34,70,1.3],[35.5,69,.39],[36,67,1.5],[38,67,1.25],[39.5,65,.41],
  [40,62,1.37],[41.5,64,.43],[42,61,1.23],[43.5,64,.34],[46.5,69,1.25],
  [49,62,.94],[50,65,1.33],[51.5,69,.42],[52,67,1.33],[53.5,72,.41],[54,77,1.88],[56.5,74,2.13]
]){
  for(const side of [-1,1]){
    const f=hz(key+side*.084)*tau
    hit(music,when,span+.24,t=>{
      const rise=sat(t/.14),end=sat((span+.24-t)/.38)
      const w=f*t+.14*sin(31*t)*sat(t*2.6)-1.56*(1-exp(-t*17))
      const bright=1-.47*sat(t/.61)
      return .048*rise*end*(sin(w)+.58*sin(w*.5)+bright*(.46*sin(w*2)+.24*sin(w*3)+.17*sin(w*4)+.065*sin(w*5)))
    },side*.59,.4,.17)
  }
}
// Stereo cross-feedback and short damped room returns.
const wet=stem()
for(let ch=0;ch<2;ch++){
  for(const [j,m] of [1771,2357,3119,4111,4793,5801,7013,8291].entries()){
    const lag=m+ch*(j*47+89),buf=new Float32Array(lag)
    let low=0
    for(let k=0;k<len;k++){
      const l=k%lag
      low+=.48*(buf[l]-low)
      wet[ch][k]+=low*.154
      buf[l]=reverb[j%2?ch:1-ch][k]+low*(.78-.021*j)
    }
  }
}
const mix=new Float32Array(len*2)
for(let i=0;i<len;i++){
  const t=i/rate,room=sat((duration-t)/1.1)*sat(t/.12)
  const dropout=1-.89*sat((t-47.73)/.32)*sat((49.07-t)/.15)
  for(let ch=0;ch<2;ch++){
    const echo=i>=18000?delay[1-ch][i-18000]:0
    delay[ch][i]+=echo*.58
    const a=(music[ch][i]*1.15+wet[ch][i]+echo)*dropout
    const y=a+drums[ch][i]*.88+effects[ch][i]*.85
    mix[i*2+ch]=.91*tanh(y*1.07)*room
  }
}
if(!mix.every(Number.isFinite))throw Error('Invalid PCM')
writeFileSync(join(out,'flight.f32'),Buffer.from(mix.buffer))
