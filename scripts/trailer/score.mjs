// 17 bars, 120 BPM. D minor. The only recorded layers are the game's
// engine, metal and explosion effects. No capture from the browser.
import {spawnSync} from 'node:child_process'
import {writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {blow,cuts,duration,strikes} from './edit.mjs'
const out=process.argv[2],ff=process.env.FFMPEG||'ffmpeg'
const rate=48000,len=duration*rate
const {sin,cos,exp,PI,pow,tanh,min,max,abs,sqrt}=Math,tau=2*PI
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
const bars=[
 [26,45,50,53,64],[26,45,50,53,64],[22,41,50,53,60],
 [26,45,50,53,64],[26,45,50,53,65],[22,41,50,53,65],[24,43,48,52,62],[29,41,48,57,60],
 [26,45,50,53,64],[22,41,50,53,60],[24,43,48,52,64],[21,40,49,52,64],
 [26,45,50,53,64],[26,38,45,50,65],[22,41,50,53,60],[26,45,50,53,64],[26,45,50,53,64]]
for(const [i,[root,...chord]] of bars.entries()){
  const at=i*2,beat=i>=3&&i<12,hard=i>=7
  if(i!==12&&i!==16)pad(at,i===15?3.45:1.97,chord,i===15?.046:.029)
  if(beat){
    for(let j=0;j<8;j++){
      const start=at+j*.25,f=tau*hz(root+(j===7||j===3&&hard?24:12))
      hit(music,start,.25,t=>{
        const w=t*f
        return .144*sat(74*t)*exp(-8.6*t)*tanh(sin(w)+.52*sin(2*w)+.21*sin(3*w)+.12*sin(5*w))
      },.08*sin(j),.1)
      if(hard||j%2===1)pluck(start,chord[[1,2,1,3,0,1,2,3][j]]+12,(j%3?.053:.089),.59*cos(j*3))
      if([0,3,4,7].includes(j))drum(start,48,.38)
      if(j===4||i>8&&j===2)snap(start,.37)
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
  }else if(i<3){
    for(let k=0;k<4;k++)pluck(at+.5*k,chord[[1,2,1,3][k]]+12,.079,.34*sin(k*4))
  }
}
// The low brass motif comes back an octave higher at the second approach.
for(const row of [[.06,38,2.84,.087],[3.5,34,1.8,.084],[6,38,1.18,.101],[7.5,45,.7,.068],[8.5,50,1.31,.073],
  [10,46,.98,.094],[11,48,.53,.067],[12,43,1.46,.09],[13.5,48,.41,.075],[14,53,1.7,.069],
  [16,50,1.18,.091],[17.5,57,.66,.063],[18.5,62,1.35,.06],[20,60,.73,.063],[21,55,.81,.084],
  [22,57,1.63,.097],[26.5,38,2,.119],[28,46,1.41,.073],[30,38,2.89,.111],[30,57,2.36,.04]])horn(...row)
for(const at of [.03,3.5,6,10,13.5,16,18.5,20,22,26,26.5,30]){
  bassDrop(at,at===blow?.76:.4,at===30?3.15:1.81)
  if(at>0)drum(at,55,.33)
}
for(const at of [5,5.375,5.625,5.75,5.875,15.5,15.75,15.875,23,23.25,23.5,23.625,23.75,23.875]){
  drum(at,84,.29,random()*.45)
}
for(const at of cuts.slice(1,-1))swish(at,.72,.215,random()*.4)
for(const at of [3.4,5.96,15.96,21.92,26.49,30])swish(at,1.6,.45)
for(const [at,n] of [[30,74],[30.5,69],[31,65],[31.75,76]])pluck(at,n,.11,.3)
function zap(at,pan,heavy=false){
  const f=(heavy?114:277)*(1+.27*random())
  let n=0
  hit(effects,at,heavy?.58:.29,t=>{
    const w=f*tau*(t*.62+.065*(1-exp(-43*t)))
    n=.49*n+.51*random()
    return (heavy?.178:.103)*(sin(w)+.53*sin(w*1.026)+.24*sin(w*2.48)+.5*n)*exp(-t*(heavy?7.2:19))
  },pan,.23,.165)
}
for(const [at,pan] of [[5.42,-.4],[5.67,.41],[6.27,-.52],[7.16,.5],[7.92,-.39],[8.55,.6],[9.38,.3],[10,-.73],
   [10.49,-.28],[11.64,.42],[11.99,.3],[12.6,-.23],[13.77,-.42],[14.66,.39],[15.42,-.65],
   [16.19,-.37],[16.52,-.24],[16.85,-.48],[17.18,-.52],[17.51,-.26],[18.71,.45],[19.24,-.65],[20.13,.24],
   [20.65,-.22],[21.34,.52],[22.22,.66],[22.72,-.4],[23.32,-.62]]){
  const heavy=at>16&&at<18||at>=11.64&&at<13||at===6.27||at===14.66
  zap(at,pan,heavy)
  if(!heavy)zap(at+.092,pan*.88)
}
for(const [i,at] of strikes.entries()){
  if(at>24&&at<26)continue
  const last=at>=blow,shield=at>11.5&&at<13.5
  if(shield){
    sample('impactMetal_heavy_002',at,.57,.69,random()*.52,.41)
    const f=tau*(379+random()*35)
    hit(effects,at,.79,t=>.14*sin(t*f+2.66*sin(f*1.422*t)*exp(-t*9))*exp(-t*7),.21,.52,.24)
  }else{
    sample('explosionCrunch_00'+[0,2,4][i%3],at,at===blow?.68:1+random()*.23,last?.48:.317,random()*.65,.32)
  }
  sample('lowFrequency_explosion_00'+i%2,at+.018,last?.93:1.17,last?.49:.26,.15*random(),.18,.81)
}
for(const [at,pan,gain] of [[0,.07,.078],[3.41,-.41,.065],[9,.31,.088],[13.49,-.22,.046],[18.5,.33,.058],[22,.24,.09],[28.75,-.24,.09]]){
  const d=max(1,min(4.5,at>26?1.25:24-at))
  sample('spaceEngineLarge_001',at,.8+random()*.15,gain,pan,.082,d)
  sample('thrusterFire_002',at,1.07,.2,-pan,.14,d)
}
for(const [at,pan] of [[1.82,.23],[3.98,-.78],[4.78,.75],[9.9,-.77],[10.84,.62],[14.39,.57],[18.94,-.63],[19.77,.62],[22.53,.73],[23.54,-.75],[29.24,.66]]){
  const amp=at>29?.79:.46
  swish(at,.6,amp,pan)
  hit(effects,at-.6,1.53,t=>{
    const w=tau*((152+38*pan)*t-29*t*t)
    return amp*(sin(w)+.73*sin(w*.52)+.33*sin(w*3.08))*exp(-abs(t-.6)*5.74)*.16
  },pan,.22)
}
// Drop the rhythm out at 24 s. Let the rising coil resolve into the breach.
for(const side of [-1,1])hit(effects,24,2,t=>{
  const x=t*.5,w=tau*(91*t+42*t*t+25*t*t*t)*(1+side*.004)
  return (sin(w)+.37*sin(2.02*w)+.63*sin(.49*w))*x*.094*sat((2-t)*9)
},side*.62,.19)
swish(25.86,.78,.74)
zap(26,0,true)
sample('impactMetal_heavy_002',26,.33,.7)
sample('explosionCrunch_004',blow,.57,.73)
sample('lowFrequency_explosion_000',30,.74,.45)
sample('impactMetal_heavy_002',30,.45,.58,0,.5)
for(let i=0;i<13;i++)sample('impactMetal_heavy_002',26.83+Math.abs(random())*2,.45+Math.abs(random()),.08+abs(random())*.12,.85*random(),.38)

// A high, bowed synth doubles the descending three-note call.
for(const [when,key,span] of [
  [6,69,1.26],[7.5,67,.39],[8,65,1.67],[10,65,.86],[11,62,.94],
  [12,64,1.33],[13.5,67,.4],[14,69,1.68],[16,74,1.24],[17.5,72,.46],
  [18,70,1.43],[19.5,69,.42],[20,67,1.34],[21.5,64,.43],[22,61,1.23],
  [23.5,64,.34],[26.5,62,1.4],[28,65,1.47],[30,57,2.5]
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
  const dropout=1-.91*sat((t-23.98)/.31)*sat((26.61-t)/.14)
  for(let ch=0;ch<2;ch++){
    const echo=i>=18000?delay[1-ch][i-18000]:0
    delay[ch][i]+=echo*.58
    const a=(music[ch][i]*1.15+wet[ch][i]+echo)*dropout
    const y=a+drums[ch][i]*.88+effects[ch][i]*.85
    mix[i*2+ch]=.91*tanh(y*1.07)*room
  }
}
if(!mix.every(Number.isFinite))throw Error('Invalid PCM')
writeFileSync(join(out,'battle.f32'),Buffer.from(mix.buffer))
