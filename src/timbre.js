// Original PCM transients. A short pressure impulse excites resonant plates
// and bands of turbulence. Render them once and vary the layers at playback.
// No reliance on particular sample decoders, including in the file:// build.
const rate=32000
const tau=2*Math.PI
function generator(seed){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2147483648)-1
}
function voice(length,seed){
  const wave=new Float32Array(Math.ceil(rate*length))
  const rand=generator(seed)
  // Band-pass at constant peak gain, scaled for noise bandwidth. Decay is
  // an exponential time constant. Attack can also be used for slow swells.
  function air(hz,q,power,decay,start=0,attack=.0006,depth=0){
    const w=tau*hz/rate,alpha=Math.sin(w)/(2*q)
    const a=alpha/(1+alpha),b=2*Math.cos(w)/(1+alpha),c=(alpha-1)/(alpha+1)
    const amp=power*Math.sqrt(2.97/Math.max(.0001,a))
    let u=0,v=0,h=0,k=0
    const begin=Math.round(start*rate)
    const end=Math.min(wave.length,begin+Math.ceil((attack+decay*6.4)*rate))
    const fall=Math.exp(-1/(decay*rate))
    let m=amp
    for(let j=begin;j<end;j++){
      const t=(j-begin)/rate
      const x=rand(),y=a*(x-k)+b*u+c*v
      v=u;u=y;k=h;h=x
      const env=t<attack?(t/attack)**1.44:1
      const churn=depth?1+depth*(Math.sin(t*31)+.64*Math.sin(t*53.3)+.31*Math.sin(t*147)):1
      wave[j]+=m*env*churn*y
      if(t>attack)m*=fall
    }
  }
  function mode(hz,power,decay,start=0,attack=.001,stress=0){
    const begin=Math.round(start*rate)
    const end=Math.min(wave.length,begin+Math.ceil((attack+decay*7)*rate))
    const fall=Math.exp(-1/(rate*decay))
    let m=power
    const phi=(rand()+1)*.32
    for(let j=begin;j<end;j++){
      const t=(j-begin)/rate
      // A few cycles of extra tension at the leading edge of a membrane.
      const angle=tau*hz*t+phi+stress*(1.-Math.exp(-t*103))
      wave[j]+=Math.sin(angle)*m*Math.min(1,t/attack)
      if(t>attack)m*=fall
    }
  }
  function metal(base,power,decay,start=0){
    const ratios=[1,1.428,2.317,2.577,3.973,5.41,6.37,8.043]
    for(const ratio of ratios){
      const hz=base*ratio*(1+rand()*.048)
      if(hz<12500) mode(hz,power/ratio**.5,decay*(1+rand()*.37),start+.0009*(1+rand()))
    }
  }
  function grains(start,span,count,gain){
    for(let i=0;i<count;i++){
      const delay=start+span*Math.abs(rand())**1.9
      air(2310+rand()*1590,.84+Math.abs(rand())*2,
        gain*(1-delay/length)*(.16+.78*Math.abs(rand())),.002+.011*Math.abs(rand()),delay)
    }
  }
  function finish(drive=1){
    // DC rejection followed by modest odd-harmonic saturation so the body
    // survives laptop playback without needing a giant sub channel.
    let mean=0,peak=.0001
    for(let i=0;i<wave.length;i++){
      mean+=(wave[i]-mean)*.0039
      const taper=Math.min(1,(wave.length-1-i)/Math.min(wave.length*.12,912))
      wave[i]=Math.tanh(drive*(wave[i]-mean))*taper
      peak=Math.max(peak,Math.abs(wave[i]))
    }
    for(let i=0;i<wave.length;i++)wave[i]/=peak
    return wave
  }
  return {air,mode,metal,grains,finish}
}

// Gain, density and decay are chosen independently for each material.
// A salvo is a pair of short transients, a breaching sound is a longer
// irregular train. Avoid a periodic tone that tracks the repetition rate.
function coil(i){
  const v=voice(.467,22361+i)
  v.mode(78+i*4,.61,.047,.002,.0014,4.66)
  v.mode(123+i*8,.41,.041,0,.001,3.52)
  v.air(157+i*13,1.34,.354,.063,0,.0017,.18)
  v.air(417,1.13,.369,.029,.001)
  v.air(1300+i*301,1.79,.258,.018)
  v.air(4529,1.12,.27,.009)
  v.air(708,.81,.102,.069,.021,.004,.24)
  v.metal(311+i*9,.083,.044,.004)
  v.metal(176+i*13,.056,.096,.026)
  v.grains(.006,.107,11,.113)
  return v.finish(1.22)
}
function arc(i){
  const v=voice(.74,6023+i)
  v.air(212,1.93,.291,.089,.001,.005)
  v.air(642+i*71,2.28,.41,.057,0,.004,.21)
  v.air(1599,3.65,.19,.041,.017,.003,.33)
  v.air(2860,1.21,.104,.138,.028,.015,.19)
  v.metal(564,.067,.088,.009)
  v.grains(0,.24,28,.38)
  return v.finish(1.15)
}
function plate(i){
  const v=voice(.81,8341+i)
  v.mode(91+i*3,.66,.068,.008,.002,4.3)
  v.air(143,1.7,.51,.06,.003)
  v.air(342+i*41,.98,.61,.047)
  v.air(1357,.9,.39,.024)
  v.metal(244+i*39,.18,.092,.003)
  v.metal(779,.105,.038,.001)
  v.grains(.024,.33,21,.29)
  return v.finish(1.32)
}
function detonation(i){
  const v=voice(2.342,96363+i)
  v.mode(52+i*4,.82,.144,.019,.008,4.2)
  v.mode(77+i*6,.47,.086,.003,.004,5.91)
  v.air(63,1.47,.46,.366,.012,.019,.24)
  v.air(156,.72,.49,.177,0,.009,.35)
  v.air(307,1.28,.41,.107,.018,.006,.31)
  v.air(439,.85,.24,.23,.114,.061,.43)
  v.air(2314,.66,.33,.045,0,.001)
  v.air(1263,1.08,.092,.37,.051,.021,.36)
  v.grains(.019,1.34,111,.28)
  return v.finish(1.37)
}
const recipes={
  glide(){
    // Soft attack and a falling band of air, with no mechanical impact.
    const v=voice(.32,803)
    v.air(790,1.6,.065,.031,0,.039)
    v.air(368,1.5,.16,.043,.007,.055)
    v.air(172,1.27,.26,.052,.014,.063)
    v.mode(220,.13,.055,.003,.047)
    v.mode(146.83,.22,.063,.009,.060)
    return v.finish(.72)
  },
  relay(){
    const v=voice(.133,474)
    v.air(632,2.1,.372,.007)
    v.air(1470,1.58,.331,.005,.009)
    v.air(317,1.3,.326,.016,.013)
    v.metal(381,.12,.012)
    return v.finish(.94)
  },
  latch(){
    const v=voice(.39,986)
    v.air(223,1.3,.332,.032,.004)
    v.metal(132,.175,.055)
    v.grains(.003,.117,7,.25)
    v.air(553,1.14,.317,.018,.086)
    return v.finish(1.46)
  },
  tension(){
    const v=voice(.481,68499)
    v.air(92,2.1,.427,.033,0,.39,.17)
    v.air(257,3.66,.204,.033,.027,.35,.27)
    v.air(565,3.112,.19,.026,.164,.247,.32)
    v.air(1270,.76,.144,.019,.209,.213,.21)
    v.grains(.286,.142,19,.283)
    return v.finish(1.21)
  },
  wash(){
    const v=voice(1.93,9931)
    v.air(83,1.1,.51,.37,0,.171,.16)
    v.air(189,.9,.31,.23,.064,.069,.12)
    v.air(586,.63,.26,.257,.043,.138,.18)
    v.air(1568,.7,.17,.228,.027,.077,.22)
    v.grains(.124,.74,35,.17)
    return v.finish(1.18)
  },
  strain(){
    const v=voice(1.84,690)
    v.air(119,1.3,.31,.272,.057,.048,.32)
    v.metal(85,.36,.24)
    v.metal(128,.14,.276,.14)
    v.grains(.164,.39,16,.173)
    return v.finish(1.61)
  }
}
export const sounds={
  coil:['coil0','coil1','coil2'],
  arc:['arc0','arc1'],
  plate:['plate0','plate1','plate2'],
  detonation:['detonation0','detonation1']
}
for(const [type,render] of Object.entries({coil,arc,plate,detonation})){
  sounds[type].forEach((name,i)=>{recipes[name]=()=>render(i)})
}
export function renderTransients(accept){
  for(const [name,render] of Object.entries(recipes))accept(name,render(),rate)
}
