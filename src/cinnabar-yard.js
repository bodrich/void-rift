import {patch,stencil} from './deck-panels.js'

const black=0x100f18,charcoal=[0x302431,3],steel=[0x485366,3],nickel=[0x9c9793,3]
const iron=[0x82251e,3],red=0xce2c1b,rust=0xa92216,copper=[0xcd6c2d,3],gold=[0xe3a75b,3]
const heat=[0xef3606,1],amber=[0xff7512,1],white=[0xffdc6a,1]
const sides=[-1,1]

// Shingled castings. A gap below each overhang shows the heated core and a
// recessed bar behind it. Rivet heads catch the light on the cold edge.
function cast(zone,n,rise){
  const {loft,box,stripAt,bar}=zone
  stripAt(.03,.849,.029,.968,.054,.176,black)
  stripAt(-.05,.618,.147,.888,.134,.192,heat)
  for(let i=0;i<n;i++){
    const t=.031+i*.94/n,dt=.94/n,y=rise*(.77+.23*Math.sin((i+1)*Math.PI/n))
    loft([[t,-.193,.581,.069,.181],[t+dt*.288,-.071,.873,.074,.204+y*.58],
      [t+dt*.721,.048,.891,.103,.194+y],[t+dt*.78,.065,.772,.144,.168+y]],i%2?rust:red)
    loft([[t+dt*.638,.023,.854,.166,.195+y],[t+dt*.74,.047,.82,.177,.214+y]],i%2?steel:copper)
    box(-.616,t+dt*.455,-.092,t+dt*.585,.155,.212+y*.87,iron)
    for(const u of [-.516,-.272])bar(u,t+dt*.481,u+.111,t+dt*.549,.218+y*.87,nickel)
  }
  loft([[.054,.624,.092,.031,.137],[.413,.828,.098,.094,.218],[.927,.878,.075,.083,.16]],steel)
}

// The exchanger is open between its two heat pipes. Segmented collars and
// transverse clamps follow the camber instead of lying flat on the deck.
function exchanger(zone,n){
  const {at,conduit,stripAt,box,bar}=zone
  const r=Math.min(.093,Math.abs(at(.84,.5,0)[0]-at(0,.5,0)[0])*.233)
  stripAt(0,.959,.011,.99,.031,.172,charcoal)
  stripAt(0,.821,.059,.943,.132,.196,black)
  stripAt(0,.451,.117,.881,.172,.203,heat)
  for(const s of sides){
    conduit(s*.607,.042,.959,.224,r,copper)
    conduit(s*.836,.12,.871,.186,r*.46,steel)
    for(const v of [.202,.712])conduit(s*.607,v,v+.069,.224,r*1.239,nickel)
  }
  for(let j=0;j<n;j++){
    const v=.146+j*.713/n
    box(-.38,v,.38,v+.462/n,.171,.274,j===n-2?copper:steel)
    bar(-.28,v+.047/n,.28,v+.174/n,.279,j===1?amber:black)
  }
  for(const v of [.014,.887]){
    box(-.931,v,.931,v+.101,.138,.355,iron)
    box(-.856,v+.022,.856,v+.065,.292,.369,nickel)
  }
}

function wedge(zone,id){
  const {loft,stripAt,box}=zone
  loft([[.006,0,.501,.032,.166],[.33,0,.912,.041,.189],[.777,0,.931,.063,.255],[.994,0,.67,.049,.231]],black)
  for(const s of sides){
    loft([[.038,s*.33,.163,.076,.172],[.42,s*.574,.313,.132,.342],
      [.807,s*.707,.204,.096,.418],[.981,s*.607,.128,.116,.296]],red)
    loft([[.185,s*.486,.044,.119,.262],[.717,s*.771,.11,.143,.412],
      [.857,s*.771,.09,.201,.391]],copper)
    box(s*.501,.43,s*.644,.507,.134,.376,nickel)
  }
  stripAt(0,.273,.106,.822,.141,.28,iron)
  if(id){
    stripAt(0,.368,.217,.78,.195,.343,charcoal)
    stencil(zone,id,.35,gold,.52)
  }
  else{
    stripAt(0,.134,.207,.743,.217,.299,black)
    stripAt(0,.056,.32,.702,.261,.311,amber)
  }
}

function spine(zone){
  const {loft,conduit,stripAt,box}=zone
  stripAt(0,.861,.028,.98,.053,.154,black)
  conduit(-.46,.039,.925,.169,.046,copper)
  loft([[0,.126,.326,.078,.192],[.246,.19,.599,.062,.294],[.673,.33,.549,.052,.354],
    [.836,.323,.511,.157,.462],[1,.397,.243,.031,.222]],iron)
  loft([[.081,.336,.224,.157,.258],[.35,.378,.331,.13,.373],
    [.794,.375,.334,.271,.498],[.917,.434,.153,.196,.381]],red)
  loft([[.294,.096,.101,.097,.344],[.776,.152,.111,.22,.493]],gold)
  for(let i=0;i<4;i++){
    const t=.126+i*.188
    box(-.829,t,-.281,t+.061,.103,.227,i===3?amber:steel)
  }
}

// Laminated shutters around a deep annular furnace. A narrow white centre
// gives way to orange glass, a dark baffle and a separate hot outer race.
export function furnace(b,p,v,r,fine){
  const [x,h,z]=p.seat([0,v]),big=r>1
  const n=fine?48:24,yScale=big?1:.741
  const point=(a,k)=>[x+Math.cos(a)*k*r,z+Math.sin(a)*k*r]
  const circle=(radius,y)=>Array.from({length:n},(_,i)=>{
    const [x,z]=point(i*Math.PI*2/n,radius)
    return [x,h+y*yScale,z]
  })
  b.weld(()=>{
    let ring=circle(.92,-.05)
    for(const [radius,y,mat] of [[1.009,.156,black],[1.029,.26,steel],[1.003,.301,copper],
      [.862,.275,black],[.713,.222,heat],[.603,.28,amber],[.546,.336,steel],
      [.527,.361,nickel],[.476,.356,black],[.423,.262,iron],[.386,.241,heat],
      [.334,.225,i=>i%3?amber:iron],[.315,.302,copper],[.286,.337,black],
      [.251,.28,heat],[.184,.359,amber],[.137,.421,white]]){
      const next=circle(radius,y)
      b.connect(ring,next,mat)
      ring=next
    }
    b.surface(ring,white)
    b.lamps.push({x,y:h+.433*yScale,z,size:r*.293,color:0xff5714})
  })
  for(let i=0;i<8;i++)b.weld(()=>{
    const a=Math.PI*i*.25
    const vane=(path,height,depth,m)=>b.plate(path.map(([t,k])=>point(a+t,k)),h+height*yScale,depth*yScale,m,.088)
    vane([[0,1.042],[.637,1.042],[.783,.691],[.621,.549],[.317,.567]],.394,.181,i%2?iron:steel)
    if(!fine)return
    vane([[.039,.965],[.547,.97],[.663,.74],[.356,.683]],.457,.112,i%2?red:charcoal)
    vane([[.037,.944],[.136,.957],[.404,.649],[.337,.624]],.489,.127,copper)
    vane([[.391,.628],[.679,.662],[.692,.614],[.437,.578]],.441,.081,i%2?gold:heat)
    for(const angle of [.208,.48]){
      const [x,z]=point(a+angle,.902)
      b.hub(x,h+.401*yScale,z,r*.043,.079*yScale,black,8)
      b.hub(x,h+.475*yScale,z,r*.028,.035*yScale,nickel,6)
    }
    if(big){
      vane([[.09,.433],[.221,.442],[.456,.398],[.341,.36]],.376,.172,steel)
      vane([[.385,.998],[.519,.989],[.544,.901],[.414,.906]],.483,.119,amber)
    }
  })
}

export function cinnabarDeck(b,p){
  const fit=(i,a,c,u,w,build)=>b.weld(()=>build(patch(b,p.strips[i],a,c,u,w)))
  const plates=(i,a,c,s,n=3,u=0,w=.878,rise=.127)=>fit(i,a,c,s*u,s*w,z=>cast(z,n,rise))
  const cooler=(i,a,c,n=5,u=0,w=.742)=>fit(i,a,c,u,w,z=>exchanger(z,n))
  const nose=(i,a,c,w=.858,mark=false)=>fit(i,a,c,0,w,z=>wedge(z,mark&&p.id))
  const rails=(i,a,c,u=.734,w=.172)=>{
    for(const s of sides)fit(i,a,c,s*u,s*w,spine)
  }
  switch(p.id){
    case 'SK1':
      rails(0,.086,.713)
      nose(0,.648,.921,.575)
      break
    case 'SK2':
      nose(0,.017,.168)
      rails(0,.329,.884)
      break
    case 'FK3':
      nose(0,.048,.216)
      rails(0,.162,.698,.784,.161)
      break
    case 'FK4':
      nose(0,.078,.307,.823,true)
      rails(0,.327,.821,.787,.161)
      break
    case 'CK5':
      rails(0,.161,.749)
      break
    case 'CK6':
      cooler(0,.088,.314,4)
      rails(0,.306,.688)
      break
    case 'CK10':
      nose(1,.048,.239)
      cooler(1,.437,.748,6)
      plates(1,.729,.922,-1,2)
      plates(2,.542,.796,1,3)
      cooler(3,.134,.783,5)
      break
    case 'CK20':
      rails(0,.131,.739,.799,.184)
      break
    case 'LK30':
      nose(0,.024,.193,.824,true)
      rails(0,.159,.769,.767,.199)
      break
    case 'LK40':
      rails(0,.332,.75,.751,.177)
      nose(0,.017,.122)
      nose(1,.013,.183,.868,true)
      cooler(2,.057,.94,3)
      plates(3,.079,.93,1,3)
      plates(4,.551,.967,-1,3)
      fit(1,.29,.932,.731,.208,spine)
      break
    case 'LK50':
      nose(0,.011,.134,.868,true)
      break
  }
  for(const s of sides){
    const i=s<0?1:2
    switch(p.id){
      case 'SK1':
        plates(i,.082,.583,s,3,0,.889,.178)
        cooler(i,.533,.88,4)
        break
      case 'SK2':
        plates(i,.106,.717,s,3,.211,.62,.219)
        cooler(i,.295,.852,5,-s*.553,.24)
        plates(i+2,.148,.868,s,2)
        break
      case 'FK3':
        plates(i,.346,.596,s,2,.113,.732)
        fit(i,.21,.875,s*.802,s*.165,spine)
        break
      case 'FK4':
        plates(i,.121,.354,s,2)
        cooler(i,.613,.893,4)
        break
      case 'CK5':
        plates(i,.536,.784,s,2)
        cooler(i,.704,.936,4)
        fit(i,.251,.623,s*.736,s*.199,spine)
        break
      case 'CK6':
        fit(i,.131,.527,s*.79,s*.191,spine)
        cooler(i,.763,.953,4)
        break
      case 'CK20':
        nose(i,.036,.173)
        fit(i,.238,.842,-s*.741,s*.212,spine)
        plates(i,.706,.937,s,2)
        break
      case 'LK30':
        plates(i,.749,.982,s,2,.231,.593)
        fit(i,.261,.781,s*.825,s*.17,spine)
        cooler(i+2,.611,.868,5)
        fit(i+2,.338,.866,s*.794,s*.179,spine)
        break
      case 'LK50':
        plates(i,.047,.206,s,3,.08,.767,.23)
        fit(i,.247,.509,-s*.776,s*.186,spine)
        cooler(i,.815,.963,4)
        rails(i+2,.156,.786,.78,.171)
        break
    }
  }
}
