// Cast over the same modular propulsion block as the old arena ships.
// Long red apertures in dark ceramic armour form the fleet insignia.
const carbon=0x161929,metal=[0x51596a,3],panel=[0x34364c,3],steel=0x8994a8
const garnet=0x8a193b,ruby=[0xff0541,1],warm=[0xffad48,1],ivory=0xd1babe
const side=[-1,1]
function windows(b,x,y,z,n,spacing,colour){
  b.box(x,y,z,.163,.06,n*spacing,carbon)
  for(let i=0;i<n;i++){
    const lamp=i%5===2?panel:i%3?colour:ivory
    b.box(x,y+.037,z+(i-n/2+.5)*spacing,.106,.023,spacing*.63,lamp)
  }
}
function hinges(b,s){
  b.box(s*1.49,.68,-.94,1.03,.41,.99,panel)
  b.hub(s*1.49,.85,-.94,.56,.205,metal,12)
  b.hub(s*1.49,1.01,-.94,.489,.062,carbon,16)
}
export function patrolDetails(b,id){
  if(id==='scout'){
    // Thin sweep wings and a fiery, exposed aperture between two cowlings.
    for(const s of side){
      b.plate([[s*2.41,-1.33],[s*3.01,-.92],[s*2.38,1.54],[s*1.66,1.03]],.26,.19,carbon)
      b.box(s*2.61,.282,-.39,.077,.05,.87,ruby)
      b.shell(s*.56,[[-.91,.12,.49,.84],[.3,.24,.34,1.17],[1.33,.13,.37,.89]],garnet)
      b.box(s*.47,1.07,.39,.055,.065,.52,warm)
    }
    return
  }
  b.hub(0,.82,1.71,.62,.51,panel,12)
  b.hub(0,1.29,1.71,.52,.075,metal,16)
  for(const s of side)hinges(b,s)
  if(id==='frigate'){
    // Needle prow, inset red backbone, narrow gull wings.
    b.shell(0,[[-5.15,.23,-.16,.27],[-4.37,.52,-.36,.46],[-1.95,.85,-.49,.6]],carbon)
    b.box(0,.489,-3.43,.13,.043,1.82,ruby)
    for(const s of side){
      b.shell(s*.32,[[-4.95,.108,-.05,.312],[-4.08,.19,.14,.645],[-2.64,.28,.26,.63,.23*s]],metal)
      b.shell(s*.55,[[-4.26,.069,-.25,.09],[-3.15,.19,-.24,.36],[-2.11,.25,-.31,.47]],garnet)
      windows(b,s*.315,.682,-3.55,9,.115,ruby)
      b.box(s*1.98,.39,-.45,.132,.096,1.01,ivory)
      b.hub(s*.644,.664,.345,.204,.22,carbon,10)
      b.hub(s*.644,.889,.345,.128,.03,ruby,10)
    }
    return
  }
  if(id==='corvette'){
    // Vented cheeks wrap the two exposed forward gun rails.
    for(const s of side){
      b.shell(s*.84,[[-3.49,.17,-.19,.16],[-2.55,.29,-.33,.6],[-1.5,.42,-.3,.67]],carbon)
      b.box(s*.84,.636,-2.03,.46,.075,.93,metal)
      windows(b,s*.85,.71,-2.02,8,.108,ruby)
      b.box(s*2.64,.581,.27,.19,.128,1.44,panel)
      b.box(s*2.64,.656,.27,.076,.023,1.09,warm)
    }
    return
  }
  // Cruiser. A continuous keel runs under two terraced outriggers. Trace
  // its scale with repeating access lights and fine ribs along the spine.
  b.shell(0,[[-7.09,.412,-.36,.35],[-5.1,.71,-.62,.64],[-1.21,1.33,-.82,.67]],carbon)
  b.shell(0,[[-6.92,.24,.18,.45],[-4.49,.483,.48,.82],[-2.1,.44,.48,.66]],metal)
  b.box(0,.832,-4.25,.34,.074,1.72,carbon)
  b.box(0,.883,-4.25,.06,.038,1.58,ruby)
  for(const s of side){
    b.shell(s*.73,[[-6.72,.091,-.25,.36],[-4.5,.35,-.51,.74],[-1.2,.51,-.44,.91]],garnet)
    b.shell(s*1.41,[[-5.41,.15,-.22,.13],[-4.12,.46,-.39,.59],[-2.13,.76,-.41,.94]],metal)
    b.box(s*1.37,.911,-2.14,.98,.26,.97,carbon)
    b.hub(s*1.37,.998,-2.14,.56,.08,steel,16)
    b.hub(s*2.15,.87,.21,.65,.334,panel,12)
    b.hub(s*2.15,1.2,.21,.557,.06,steel,16)
    windows(b,s*.726,.862,-3.71,14,.131,ruby)
    windows(b,s*1.595,.7,-3.4,11,.127,warm)
    windows(b,s*2.67,.633,-.88,9,.135,ruby)
    for(let i=0;i<8;i++){
      const z=-5.96+i*.174
      b.box(s*.39,.62+i*.019,z,.216,.072,.086,i===3?warm:panel)
    }
    for(let i=0;i<7;i++){
      b.box(s*2.84,.51-i*.024,.73+i*.168,.18,.116,.128,i===3?ruby:metal)
    }
    b.plate([[s*1.86,-2.6],[s*2.48,-3.11],[s*2.92,-2.48],[s*2.71,-.66],[s*1.8,-.46]],-.16,.29,panel)
    b.box(s*2.58,-.11,-2.28,.115,.031,1.12,ruby)
  }
}

export function transportCrates(b){
  for(const s of side){
    const x=2.88*s
    b.box(s*1.82,-.16,.36,2.23,.49,1.88,metal)
    b.box(x,.45,.33,1.09,1.23,2.58,carbon)
    for(let j=0;j<3;j++){
      const z=-.46+j*.8
      b.box(x,.59,z,1,1.24,.74,0xf68d23)
      b.box(x,1.231,z,.49,.047,.36,carbon)
      b.box(x,1.265,z,.144,.026,.288,warm)
      for(const dz of [-.31,.31])b.box(x,.6,z+dz,1.06,1.29,.084,metal)
    }
  }
}

export function bowBarrel(b,kind){
  const emitter=kind==='pulse'||kind==='beam',size=kind==='plasma'||kind==='flak'?.24:.14
  b.tube(0,0,.04,.96,size,size*1.16,carbon,12)
  b.tube(0,0,.03,.16,size*1.08,size*1.09,steel,10)
  b.tube(0,0,0,.031,size*.69,size*.72,emitter?ruby:warm,12)
  for(let i=0;i<3;i++)b.tube(0,0,.18+.096*i,.224+.096*i,size*1.05,size*1.17,emitter?ruby:metal,12)
  if(emitter)for(const s of side)b.box(s*size,size*.68,.44,.047,.045,.672,ruby)
}
