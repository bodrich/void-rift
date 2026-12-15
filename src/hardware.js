import {capitalFrame} from './hull-catalog.js'
import {shipSpec} from './fleet.js'
// Equipment meshes use the same fabrication tools and brushed metal finish
// as the pressure hull. Dimensions are in local (unscaled) ship coordinates.
const steel=0x505b69,iron=0x2a3447,black=0x101623,white=0xe5dfd0,ochre=0xef8514
const titanium=[0x687586,3],clad=[0xb0ac9b,3],glass=[0x1c5076,2]

// Bounds are relative to the elevation axis. Each band encloses a section
// of a barrel or pod. The simulation transforms the same profile for deck
// clearance, neighbour checks and muzzle origins.
const pair=(x,start,end,width,r=width)=>[-x,x].map(x=>({x,start,end,width,r}))
const ports=(x,y,z)=>[-x,x].map(x=>({x,y,z}))
const profiles={
  empty:{trunnion:0,muzzle:0,recoil:0,barrels:[]},
  laser:{trunnion:.42,muzzle:1.339,ports:ports(.205,0,-1.339),
    barrels:[...pair(.205,.37,.87,.17,.205),...pair(.205,.87,1.339,.145)]},
  bullet:{trunnion:.426,muzzle:1.413,ports:[{x:0,y:0,z:-1.413}],
    barrels:[{x:0,start:.36,end:.894,width:.272,r:.272},{x:0,start:.894,end:1.413,width:.201,r:.201}]},
  missile:{trunnion:.491,muzzle:.899,ports:[...ports(.184,.1,-.899),...ports(.372,-.1,-.899),
    ...ports(.372,.1,-.899),...ports(.184,-.1,-.899)],
    barrels:[...pair(.278,.33,.759,.26,.334),...pair(.278,.759,.899,.192,.213)]},
  hostile:{trunnion:.29,muzzle:1.21,ports:ports(.178,0,-1.21),
    barrels:[...pair(.178,.31,.74,.137,.15),...pair(.178,.74,1.21,.092,.092)]}
}
// The model and its clearance profile have room for three physical banks.
const bankCount=level=>Math.min(3,level??1)
const variants=new Map()
export function turretProfile(kind,item){
  const style=kind==='player'?item.kind:'hostile'
  if(style==='empty')return profiles.empty
  const power=bankCount(item?.damageLevel),rate=bankCount(item?.rateLevel)
  const key=style+'-'+power+'-'+rate
  if(!variants.has(key)){
    const base=profiles[style],barrels=[...base.barrels]
    for(let i=1;i<power;i++)barrels.push(...pair(.357+i*.069,.36,.668+i*.083,.105,.17))
    const hostile=style==='hostile'
    variants.set(key,{...base,barrels,recoil:.095,
      radius:hostile?.48:Math.max(.58+(rate-1)*.026,power===3?.627:0),
      height:hostile?.56:.737})
  }
  return variants.get(key)
}

export function addTurret(b,item){
  if(item.empty){
    b.hub(0,-.065,0,.45,.115,iron,20)
    b.hub(0,.045,0,.394,.025,black,20)
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4
      b.hub(.406*Math.sin(a),.05,.406*Math.cos(a),.023,.022,titanium,6)
    }
    return
  }
  const {kind,color}=item
  const power=bankCount(item.damageLevel),rate=bankCount(item.rateLevel)
  const lamp=[color,1]
  b.hub(0,-.08,0,.435,.192,black,32)
  b.hub(0,.039,0,.453,.07,titanium,32)
  b.hub(0,.099,0,.393,.092,iron,32)
  for(let i=0;i<16;i++){
    const a=i*Math.PI/8
    b.hub(.405*Math.cos(a),.103,.405*Math.sin(a),.024,.031,i%4?clad:lamp,6)
  }
  const start=b.pos.length
  const launcher=kind==='missile'
  const casing=kind==='bullet'?iron:launcher?steel:white
  b.shell(0,[[-.418,.302,.106,.366],[-.124,.458,.096,.553],[.456,.37,.11,.404]],casing,.38)
  b.box(0,.532,-.084,.236,.083,.312,iron)
  b.box(0,.575,-.102,.172,.036,.182,glass)
  b.box(0,.59,-.128,.138,.034,.059,lamp)
  for(const s of [-1,1]){
    b.box(s*.377,.332,.128,.165,.244,.429,titanium,.29)
    b.box(s*.454,.356,.125,.04,.093,.295,ochre)
    // A second and third bank of cooling fins follow trigger-rate upgrades.
    for(let j=0;j<rate;j++){
      b.box(s*.284,.446-j*.072,.288+j*.071,.194,.142,.133,black)
      b.box(s*.284,.514-j*.072,.29+j*.071,.17,.044,.089,j?lamp:clad)
    }
    if(!launcher&&kind==='bullet'){
      b.shell(s*.27,[[-.48,.096,.17,.402],[-.21,.182,.118,.564],[.209,.119,.146,.531]],steel,.32)
      b.box(s*.298,.518,-.149,.149,.067,.247,ochre)
    }
    // The backs of the feed jackets remain fastened to the upper carriage.
    for(let i=1;i<power;i++){
      const x=s*(.357+i*.069)
      b.tube(x,.328,-.231,.211,.093,.105,i===1?steel:ochre,8)
      b.box(x,.435,-.054,.087,.125,.396,clad)
    }
  }
  // Raise only the carriage, leaving the bolted bearing seated on the deck.
  for(let i=start+1;i<b.pos.length;i+=3)b.pos[i]+=.13
  b.hub(0,.165,0,.346,.135,titanium,32)
  b.hub(0,.178,0,.361,.046,iron,32)
}

// All vertices relative to the axis of elevation. Translating this group
// along its tilted local Z gives the recoil stroke without sliding the ring.
export function addBarrels(b,item){
  if(item.empty){
    // A flush service cap keeps the anchor visible for inspection.
    b.hub(0,.07,0,.31,.028,steel,8)
    for(const s of [-1,1])b.box(s*.089,.1,0,.044,.012,.267,black)
    return
  }
  const {kind,color}=item
  const power=bankCount(item.damageLevel)
  const lamp=[color,1]
  for(const s of [-1,1]){
    if(kind==='missile'){
      const x=s*.278
      b.shell(x,[[-.753,.205,-.242,.217],[-.543,.26,-.248,.309],[.072,.216,-.16,.226]],white,.34)
      b.box(x,.288,-.362,.357,.063,.478,titanium)
      b.box(x,.323,-.338,.297,.022,.143,ochre)
      b.box(x,-.008,-.767,.376,.401,.06,black)
      for(const dx of [-.094,.094])for(const dy of [-.1,.1]){
        b.tube(x+dx,dy,-.827,-.788,.084,.089,titanium,8)
        b.tube(x+dx,dy,-.839,-.829,.064,.066,black,8)
        b.tube(x+dx,dy,-.899,-.839,.023,.049,lamp,8)
      }
    }else if(kind==='laser'){
      const x=s*.205
      b.tube(x,0,-1.24,-.27,.086,.123,black,14)
      b.shell(x,[[-.866,.092,-.114,.128],[-.48,.167,-.138,.191],[-.212,.156,-.114,.204]],titanium,.34)
      b.box(x,.162,-.56,.066,.023,.383,lamp)
      b.tube(x,0,-1.313,-1.069,.108,.145,clad,12)
      b.tube(x,0,-1.339,-1.31,.088,.099,lamp,12)
      b.tube(x,0,-1.039,-.951,.107,.106,lamp,12)
    }
    for(let i=1;i<power;i++){
      const x=s*(.357+i*.069)
      b.tube(x,0,-.668-i*.083,-.136,.073,.102,i===1?steel:ochre,8)
      b.tube(x,0,-.68,-.598,.086,.089,lamp,8)
    }
  }
  if(kind==='bullet')rotor(b,0,-1.4,1.21,.169,6,lamp)
}

// Rotating barrel cluster with separate bores, forward bearing and feed drum.
function rotor(b,y,z,length,r,n,lamp){
  b.tube(0,y,z+.42*length,z+length,r*1.32,r*1.61,titanium,18)
  for(let i=0;i<n;i++){
    const theta=i*2*Math.PI/n
    const x=Math.sin(theta)*r*.72,h=y+Math.cos(theta)*r*.72
    b.tube(x,h,z,z+.61*length,r*.237,r*.31,clad,8)
    b.tube(x,h,z-.013,z,r*.177,r*.182,black,8)
  }
  for(const t of [.108,.351,.436,.501,.661]){
    const front=z+length*t
    b.tube(0,y,front,front+length*.052,r*(t>.42?1.56:1.19),r*(t>.42?1.56:1.19),t===.501?lamp:iron,18)
  }
}

function addPrimary(b,{kind,color,heavy}){
  const y=.39,z=-7.32,lamp=[color,1]
  b.box(0,y,-6.14,.637,.471,1.21,iron,.32)
  b.box(0,.656,-5.897,.408,.145,.764,titanium)
  for(let i=0;i<4;i++)b.box(0,.744,-5.711-i*.122,.368,.042,.064,i===0?lamp:black)
  if(kind==='gatling'){
    rotor(b,y,z,1.54,.188,7,lamp)
  }else if(kind==='rail'){
    for(const s of [-1,1]){
      const x=.229*s
      b.shell(x,[[-7.546,.079,.24,.56],[-6.85,.14,.163,.618],[-5.122,.164,.335,.833]],clad)
      b.box(.116*s,.401,-6.964,.044,.098,1.109,[0x67eaff,1])
      for(let i=0;i<6;i++)b.box(x,.61+.021*i,-6.884+.187*i,.212,.12,.101,i%2?iron:titanium)
    }
  }else if(kind==='salvo'||kind==='swarm'){
    const micro=kind==='swarm',n=micro?5:3,r=micro?.077:.133
    b.box(0,y,-6.429,.99,.69,1.392,steel,.22)
    b.box(0,y,-7.148,.937,.594,.07,black)
    for(let i=0;i<n;i++)for(let j=-1;j<=1;j+=micro?1:2){
      const x=(i-(n-1)/2)*.886/n,h=y+j*(micro?.176:.147)
      b.tube(x,h,-7.244,-7.181,r,r,clad,8)
      b.tube(x,h,z,-7.245,r*.33,r*.76,lamp,8)
    }
  }else if(kind==='flak'||kind==='grenade'){
    const r=heavy?.327:.272
    b.tube(0,y,z,-5.827,r,r*1.19,titanium,16)
    b.tube(0,y,z-.014,z,r*.84,r*.84,black,16)
    for(const step of [.083,.44,.81])b.tube(0,y,z+step,z+step+.108,r*1.12,r*1.16,step===.81?ochre:iron,16)
    if(!heavy)for(let j=-1;j<=1;j++)b.box(0,y+j*.146,z-.018,.304,.055,.04,steel)
  }else{
    const r=kind==='plasma'?.299:kind==='emp'?.26:kind==='beam'?.216:.178
    const tint=[({plasma:0xff711e,cutter:0xffad3a,emp:0xbe8aff,beam:0x58ffff})[kind]||color,1]
    b.tube(0,y,z,-5.891,r,r*1.34,black,16)
    b.tube(0,y,z-.01,z,r*.76,r*.83,tint,16)
    const n=kind==='emp'?6:kind==='cutter'?2:4
    for(let i=0;i<n;i++){
      const a=i*2*Math.PI/n,x=r*Math.cos(a),h=y+r*Math.sin(a)
      b.tube(x,h,z-.039,-6.105,.057,.108,titanium,8)
      b.tube(x,h,z-.046,z-.029,.049,.054,tint,8)
    }
    for(let i=0;i<n;i++){
      const p=z+.22+i*.151
      b.tube(0,y,p,p+.071,r*1.32,r*1.32,i%2?tint:clad,16)
    }
  }
}

export const fittingBanks=item=>bankCount(Math.max(item.level??1,item.moduleLevel??1,item.regenLevel??1,item.delayLevel??1))
function generator(b,item,z){
  const {color}=item,level=fittingBanks(item)
  const repair=item.kind==='nano'
  const emit=[color,1]
  const n=repair?8:6
  const r=repair?.336:.42
  b.hub(0,1.007,z,r,.116,titanium,n*2)
  b.hub(0,1.094,z,r*.82,.073,black,n*2)
  b.hub(0,1.132,z,r*.61,.051,emit,n)
  b.hub(0,1.167,z,r*.419,.041,glass,n)
  for(let i=0;i<n;i++){
    const a=i*Math.PI*2/n,x=r*.946*Math.cos(a),dz=r*.946*Math.sin(a)
    const h=1.117+.054*level
    b.hub(x,1.041,z+dz,r*.214,h-1.041,iron,6)
    b.hub(x,h,z+dz,r*.193,.035,i%2?clad:emit,6)
  }
  for(const s of [-1,1])for(let i=1;i<level;i++){
    const x=s*(r+.086+.115*i)
    b.box(x,.979,z,.051,.273,r*1.42,titanium)
    b.box(x,1.118,z,.033,.024,r*1.25,emit)
  }
}

// Kept outside the precomputed voxel grid, so browsing the hold does not
// rebuild a 10 MiB texture on every change.
export function addFittings(b,loadout){
  const spec=shipSpec(loadout)
  spec.guns.forEach((x,i)=>{
    const start=b.pos.length,gun=i?loadout.gun2:loadout.gun
    if(!gun.empty)addPrimary(b,gun)
    else b.shell(0,[[-6.85,.247,.15,.46],[-6.54,.349,.15,.54],[-5.5,.335,.15,.613]],steel)
    if(x)for(let j=start;j<b.pos.length;j+=3)b.pos[j]+=x
  })
  if(!loadout.shield.empty)generator(b,loadout.shield,-2.22)
  if(!loadout.repair.empty)generator(b,loadout.repair,-1.09)
  if(loadout.drill)addDrillFrame(b)
  const {color,nozzles}=loadout.engine,level=fittingBanks(loadout.engine)
  if(spec.ringDrive){
    for(const side of [-1,1])for(let i=1;i<level;i++){
      const x=side*(.735+i*.185)
      b.box(x,.922,3.87,.134,.194,.86,titanium)
      b.box(x,1.026,3.92,.077,.026,.59,[color,1])
    }
    return
  }
  for(const side of [-1,1]){
    for(let i=1;i<level;i++){
      const x=side*(1.492+.208*i)
      b.shell(x,[[3.216,.077,.92,1.054],[3.813,.093,.83,1.214],[4.777,.081,.56,1.098]],titanium)
      b.box(x,1.096,4.331,.093,.163,.625,[color,1])
    }
    if(nozzles===2){
      const x=.724*side
      b.tube(x,0,4.806,5.079,.698,.659,steel,16)
      b.tube(x,0,5.079,5.139,.582,.584,black,16)
      for(let i=-3;i<=3;i++)b.box(x,i*.146,5.153,1.057-Math.abs(i)*.083,.069,.109,i===0?ochre:titanium)
    }
    if(nozzles===8){
      b.box(side*.823,0,4.978,1.411,.855,.312,titanium)
      b.box(side*(capitalFrame(spec)?2.08:2.298),0,5.123,1.563,.89,.526,iron)
    }
  }
}

// The two forward sockets carry a raised turntable. Coolant pipes run aft
// to a separate finned exchanger in the third socket.
function addDrillFrame(b){
  const amber=[0xffa535,1]
  b.hub(0,1.22,-2.8,.653,.22,iron,24)
  b.hub(0,1.41,-2.8,.607,.064,amber,24)
  b.hub(0,1.47,-2.8,.611,.083,titanium,24)
  for(const side of [-1,1]){
    b.hub(side*1.22,1.06,-2.16,.445,.207,steel)
    b.shell(0,[[-3.021,.31,1.13,1.457,side*.53],[-2.55,.394,1.13,1.42,side*.921],
      [-2.05,.35,1.127,1.34,side*1.203]],ochre)
    b.tube(side*1.353,1.122,-2.33,2.333,.108,.108,iron,10)
    b.tube(side*1.353,1.18,-2.259,2.333,.066,.066,titanium,8)
    for(let i=0;i<9;i++)b.tube(side*1.353,1.122,-2+i*.49,-1.929+i*.49,.143,.143,i%3?black:ochre,10)
    b.box(side*.796,1.12,2.31,1.41,.216,.219,iron)
    b.box(side*.791,1.231,2.31,1.33,.035,.043,amber)
  }
  b.box(0,1.22,2.774,1.165,.301,1.237,iron)
  for(let i=0;i<10;i++){
    b.box(0,1.44,2.239+i*.113,1.072,.242,.071,i%3?steel:titanium)
    b.box(0,1.523,2.239+i*.113,.767,.074,.079,i%3?black:amber)
  }
}

// Local origin is the bearing on the deck. The violet focusing core and its
// animated beam share the same lens centre at (0,0,-1.68).
export function addDrillHead(b){
  const core=[0x89feff,1],rim=[0xb177ff,1]
  b.tube(0,0,-1.51,.612,.277,.409,black,16)
  b.tube(0,0,-.79,.437,.4,.431,ochre,12)
  for(const side of [-1,1]){
    b.box(.411*side,0,-.178,.222,.477,1.06,steel,.26)
    b.box(.526*side,0,-.158,.052,.104,.727,core)
    b.box(.29*side,.31,-.19,.17,.14,.689,titanium)
  }
  for(let i=0;i<8;i++){
    const z=-.83-i*.086
    b.tube(0,0,z-.061,z,.358,.358,i%3?steel:rim,16)
  }
  b.tube(0,0,-1.608,-1.462,.363,.418,titanium,16)
  b.tube(0,0,-1.638,-1.605,.319,.319,black,16)
  b.tube(0,0,-1.659,-1.637,.27,.27,rim,16)
  b.tube(0,0,-1.68,-1.658,.17,.234,core,16)
}
