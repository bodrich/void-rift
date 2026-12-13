import {Fabricator} from './fabricator.js'

const tau=2*Math.PI
const black=0x0b111d,iron=0x223349,steel=0x536981,alloy=0x9cabb5,ivory=0xdce4de
const copper=0xc26230,ochre=0xff9e2a
const cyan=[0x27ddff,1],ice=[0xadfaff,1],amber=[0xff7523,1],red=[0xff2355,3]
const relay=[0x26eaff,2],violet=[0xd64aff,1]

// Build the rotary assemblies in their own radial frame, but keep all
// stationary parts, including pipes and lights, in the wreck's single batch.
function hub(f,x,z,build){
  const start=f.xyz.length
  build()
  f.frame(0)
  for(let i=start;i<f.xyz.length;i+=3){
    f.xyz[i]+=x
    f.xyz[i+2]+=z
  }
}

// Sleeves and suspended lines along the conveyor. Each section shares the
// previous ring, including the curved sections of the power cables.
function line(f,x1,x2,y,z,r,m,sag=0){
  f.paint(m)
  const steps=sag?16:1,n=10
  for(let i=0;i<=steps;i++){
    const t=i/steps,x=x1+(x2-x1)*t,center=y-4*sag*t*(1-t)
    const k=f.xyz.length/3
    for(let j=0;j<n;j++){
      const a=tau*j/n
      f.vertex(x,center+Math.sin(a)*r,z+Math.cos(a)*r)
    }
    if(i)f.connect(k-n,k,n)
    if(!i||i===steps)f.cap(k,n)
  }
}

function turntable(f){
  hub(f,-5,0,()=>{
    f.cylinder(-3.42,2.06,1.77,1.84,iron,16)
    f.rim(1.96,-2.66,.11,.14,amber,0,tau,32)
    f.cylinder(-2.38,1.65,2.11,.49,steel,16)
    f.cylinder(-2.09,1.47,1.52,.18,black,32)
    f.rim(1.31,-1.98,.078,.07,cyan)
    f.rim(1.18,-1.96,.078,.14,alloy)
    f.cylinder(-1.98,.97,1.03,.25,iron,16)
    f.rim(.87,-1.81,.15,.23,steel,0,tau,16)
    f.rim(.64,-1.82,.057,.12,ice,0,tau,32)
    f.cylinder(-1.86,.54,.57,.09,[0x0771c0,1],24)
    for(let i=-3;i<=3;i++)f.box(0,-1.76,.077,.098,1.13-.061*i*i,black,i*.148)
    for(let i=0;i<16;i++){
      f.frame(i*tau/16)
      f.box(1.68,-2.14,.56,.35,.55,i%4?alloy:ochre,0,.085)
      f.box(1.68,-1.95,.29,.069,.23,iron,0,.031)
      f.box(1.68,-1.91,.16,.03,.08,i%4?steel:amber)
      f.box(1.07,-1.83,.084,.096,.18,i%2?copper:ivory)
      if(!(i%4))f.box(1.3,-1.91,.17,.19,.34,iron)
    }
  })
}

function outrigger(f,s,glow){
  const z=s*3.92
  f.box(z,-4.04,3.16,1.5,3.83,iron,-5,.62)
  f.box(z,-3.24,2.84,.38,3.54,steel,-5,.37)
  f.box(z,-3.01,2.55,.28,3.28,black,-5,.26)
  // Exposed heat exchangers, an armoured power cell and two small feeders.
  for(let i=0;i<9;i++)f.box(z+(i-4)*.27,-2.69,.79,.47,.118,i%3?steel:alloy,-5.77,.044)
  for(const x of [-5.22,-5.02])f.box(z,-2.74,.105,.21,3.26,copper,x,.05)
  f.box(z,-2.61,1.08,.92,2.88,alloy,-4.18,.31)
  f.box(z,-2.12,.85,.14,1.91,iron,-4.18,.066)
  for(let i=-2;i<=2;i++)f.box(z+i*.315,-2.03,.58,.057,.114,i===s?ice:cyan,-4.18)
  for(const k of [-1,1]){
    f.box(z+k*1.09,-2.54,1.23,1,.19,steel,-4.18,.08)
    f.box(z+k*1.18,-2.46,.19,.38,.45,ochre,-6.17,.05)
    f.box(z+k*1.09,-2.021,.62,.065,.09,black,-4.18)
    f.box(z+k*1.09,-2.005,.13,.056,.062,amber,-4.4)
    f.box(z+k*1.38,-3.92,.34,1.91,.28,steel,-3.44,.09)
    f.box(z+k*1.38,-3.54,.37,.43,.31,copper,-3.44,.06)
  }
  // Recessed inspection hatches, hydraulic feeds and manifold clamps.
  for(let i=-1;i<=1;i++){
    const zz=z+i*.79
    f.box(zz,-4.18,.23,1.08,.68,steel,-3.41,.077)
    f.box(zz,-4.17,.085,.81,.52,black,-3.27)
    for(let j=0;j<4;j++)f.box(zz,-4.44+j*.17,.073,.066,.42,j===3&&i===0?cyan:alloy,-3.2)
    f.box(zz,-2.68,.13,.44,.58,iron,-3.62,.05)
    for(const k of [-1,1])f.box(zz+k*.14,-2.62,.077,.072,.16,k===1?ice:amber,-3.53)
    f.box(zz,-2.63,.43,.08,.095,steel,-5.12)
  }
  // Heat radiator fins stand proud of the body. Navigation lights mark
  // their corners so the silhouette stays legible at flight distance.
  for(let i=0;i<6;i++){
    const zz=z+(i-2.5)*.38
    f.box(zz,-3.5,1.46-i*.09,.68,.23,steel,-6.74+i*.044,.08)
    f.box(zz,-3.15,.54,.042,.083,i%2?black:amber,-6.74)
  }
  f.box(s*5.62,-3.5,2.67,1.17,.48,alloy,-5,.15)
  f.box(s*5.87,-3.45,1.76,.57,.13,black,-5)
  for(let i=0;i<7;i++)f.box(s*5.95,-3.39,.14,.175,.058,i===1?amber:ice,-5.66+i*.22)
  const x=s>0?-5.88:-3.99
  f.box(s*5.43,-2.66,.45,.95,.5,copper,x,.1)
  f.box(s*5.43,-1.58,.072,1.52,.072,alloy,x)
  for(let i=0;i<3;i++)f.box(s*5.43,-1.32-i*.16,.33-i*.063,.04,.064,steel,x)
  f.box(s*5.43,-.84,.14,.17,.14,red,x)
  glow(x,-.72,s*5.43,1.45,0xff174b)
  glow(-4.18,-1.95,z,1.76,0x009aff)
}

function conveyor(f,s){
  // Two open trusses flank the moving belt. The upper guide rail carries
  // a travelling light, while the lower one stays dark between the ribs.
  const z=s*1.06
  for(const y of [-4.24,-3.18]){
    f.box(z,y,10.8,.24,.27,steel,1.93,.055)
    f.box(z+s*.145,y,10.42,.095,.065,copper,1.83)
  }
  for(let i=0;i<10;i++){
    const x=-3+i*1.04
    const y=i%2?-3.27:-4.15
    const k=f.xyz.length/3
    f.paint(i%3?alloy:ochre)
    for(const sign of [-1,1]){
      const X=x+.52*sign,Y=sign===1?y:-7.42-y
      for(const [dy,dz] of [[-1,-1],[-1,1],[1,1],[1,-1]])f.vertex(X,Y+dy*.09,z+dz*.066)
    }
    f.connect(k,k+4,4)
    f.box(z,-3.04,.78,.041,.095,relay,x)
    f.box(z,-3.1,.16,.25,.41,iron,x+.52,.037)
    f.box(z,-2.97,.073,.034,.22,alloy,x+.52)
    if(!(i%3))f.box(z+s*.19,-3.17,.12,.12,.07,amber,x+.52)
  }
  line(f,-3.6,6.8,-3.13,s*.78,.071,alloy)
  line(f,-3.05,5.92,-2.08,s*1.24,.055,black,.94)
  line(f,-3.05,5.92,-2.08,s*1.33,.032,copper,.72)
  for(const x of [-3.05,5.92]){
    f.box(z,-2.69,.41,1.6,.59,iron,x,.12)
    f.box(z+s*.31,-2.68,.27,.56,.09,steel,x,.04)
    for(let i=0;i<3;i++)f.box(z+s*.36,-2.82+.15*i,.158,.059,.045,i?black:ice,x)
    f.box(z,-2.06,.47,.42,.66,ochre,x,.11)
    f.box(z,-1.82,.24,.09,.39,amber,x)
  }
}

function controlCabin(f){
  f.box(0,-3.48,2.12,1.37,1.53,iron,1.57,.32)
  f.box(0,-2.82,1.87,.49,1.33,steel,1.58,.18)
  f.box(.11,-2.51,1.72,.27,1.18,black,1.59,.12)
  for(let i=0;i<6;i++){
    f.box(.62,-2.49,.184,.148,.19,i===2?ice:cyan,1.02+i*.225)
    f.box(-.34,-2.21,.095,.14,.46,steel,1.32+i*.154)
  }
  f.box(.17,-2.32,1.79,.13,1.21,alloy,1.59,.089)
  f.box(.32,-2.24,1.34,.065,.36,iron,1.59,.034)
  for(let i=0;i<5;i++)f.box(.32,-2.194,.136,.039,.21,i<2?amber:steel,1.13+i*.227)
}

export function miningRig(f,glow){
  f.box(0,-4.24,2.59,1.73,9.51,steel,-5,.34)
  f.box(0,-3.9,10.8,.53,1.59,black,1.93,.15)
  for(let i=0;i<26;i++){
    const x=-3.05+i*.38
    f.box(0,-3.53,.339,.19,1.32,i%5?steel:iron,x,.037)
    if(i%5===0){
      for(const s of [-1,1])f.brace(s*.29,-3.41,x-s*.084,x+s*.084,.52,.052,amber)
    }else f.box(0,-3.42,.19,.043,.62,iron,x)
  }
  // Conveyor drive and the receiving cradle below the floating archive.
  f.box(0,-3.76,1.94,1.41,2.76,iron,6.08,.38)
  f.box(0,-3.01,1.68,.52,2.39,alloy,6.18,.25)
  for(const s of [-1,1]){
    conveyor(f,s)
    outrigger(f,s,glow)
    f.box(s*.76,-3.31,1.8,.59,.41,steel,7.28,.12)
    f.box(s*.76,-3.14,.38,.67,.52,ochre,8.05,.08)
    f.box(s*.76,-2.78,.19,.09,.32,violet,8.05)
    f.box(s*.77,-2.69,.98,.16,.21,iron,6.38,.054)
    for(let i=0;i<3;i++)f.box(s*.77,-2.59,.14,.08,.12,ice,6.11+i*.25)
    line(f,-8.89,-5.4,-3.92,s*.87,.2,steel)
    line(f,-7.55,-5.4,-3.92,s*.87,.31,iron)
  }
  // Offset operator's cab is carried by the far outrigger.
  hub(f,-4.22,-4.17,()=>controlCabin(f))
  hub(f,6.16,0,()=>{
    f.cylinder(-2.7,.62,.77,.32,iron,12)
    f.rim(.47,-2.49,.074,.12,violet,0,tau,24)
    f.cylinder(-2.46,.29,.34,.18,steel,8)
  })
  glow(6.16,-2.28,0,2.1,0xa026ff)
  turntable(f)
  glow(-5,-1.58,0,3.8,0x009aff)

  // The bucket slides out along two fixed pistons when the belt restarts.
  const bucket=new Fabricator()
  bucket.box(0,-3.53,.91,1.62,3.17,iron,-.72,.17)
  for(const s of [-1,1]){
    bucket.box(s*.87,-3.92,1.2,.77,.77,alloy,-.11,.15)
    bucket.box(s*1.42,-3.08,1.42,.98,.31,ochre,-.94,.12)
    bucket.box(s*1.42,-2.55,.67,.08,.13,amber,-1.04)
  }
  for(let i=-2;i<=2;i++){
    const z=i*.51
    bucket.box(z,-3.12,1.36,.83,.44,steel,-1.38,.14)
    bucket.box(z,-2.66,.64,.28,.39,copper,-1.88,.11)
    bucket.box(z,-2.46,.39,.19,.32,ivory,-2.1,.08)
    bucket.box(z,-2.65,.43,.11,.15,black,-1.19)
  }
  return bucket
}
