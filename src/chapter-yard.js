import {cinnabarDeck,furnace} from './cinnabar-yard.js'
import {lens,receiver,solveigDeck} from './solveig-yard.js'
import {atlasDeck} from './atlas-yard.js'
import {patch,louvres} from './deck-panels.js'
import {commandDeck,pedestal} from './command-deck.js'
import {sliceRows} from './patrol-plating.js'

// Each fleet has its own construction and paint. Hull panels follow their
// actual stations, so service markings never bridge an opening in the ship.
const alloy=[0x8a96a2,3],steel=[0x4b576a,3],carbon=0x111928,ivory=0xf4ead6
const orange=0xf66512,pearl=0xc9e5ed,jade=[0x0b5467,3],oxide=0xce2918,brass=[0xd7803b,3]
const yards={
  atlas:{yard:'atlas',trim:orange,window:[0x6eb2cd,1],frame:[0x243042,3],deck:orange,side:ivory,glass:[0x14334b,2],lamp:[0xff4321,1],drive:0xff4d21},
  solveig:{yard:'solveig',trim:pearl,window:[0x358dab,1],frame:[0x192441,3],deck:pearl,side:jade,glass:[0x116486,2],lamp:[0x52f5eb,1],drive:0xa256ff},
  cinnabar:{yard:'cinnabar',trim:oxide,window:[0xcc4911,1],frame:[0x301c26,3],deck:oxide,side:[0x482731,3],glass:[0x82220c,2],lamp:[0xff7019,1],drive:0xff3214}
}
const sides=[-1,1]

// Cut a continuous panel from a deck, interpolating the two new ends.
// Width and lateral offset are fractions of the local half-beam.
function skin(b,rows,from,to,offset,width,top,coat,depth=.046){
  const panel=sliceRows(rows,from,to)
  b.shell(0,panel.map(([z,w,,h,x])=>[z,w*width,h+top-depth,h+top,x+w*offset]),coat,.32)
}

function deck(b,p,paint,fine){
  const {yard,strips,plateCount}=p
  for(const [i,rows] of strips.entries())b.weld(()=>{
    const main=i===0,side=Math.sign(rows[0][4])||1
    b.shell(0,rows,paint.frame,yard==='solveig'?.45:.29)
    if(i>=plateCount){
      skin(b,rows,0,1,0,.82,.061,steel,.17)
      return
    }
    const cut=(...args)=>skin(b,rows,...args)
    const length=rows.at(-1)[0]-rows[0][0]
    if(yard==='atlas'){
      // Bolted covers stop short of the frame. Leave the cross beams bare.
      const narrow=length<1.65
      const coat=main||i>2?paint.side:paint.deck
      cut(.02,.98,0,.86,.063,narrow?steel:coat,.16)
      if(narrow){
        if(fine)for(const s of sides)cut(.12,.87,s*.61,.034,.089,alloy)
        return
      }
      cut(.12,.15,0,.84,.078,carbon)
      cut(.162,.18,0,.84,.079,main?orange:ivory)
      cut(.65,.97,0,.53,.081,steel)
      if(fine){
        cut(.41,.426,0,.78,.074,steel)
        cut(.66,.955,0,.38,.092,carbon)
        for(const s of sides)cut(.67,.92,s*.48,.038,.112,alloy)
      }
    }else if(yard==='solveig'){
      // Offset the ceramic skin to expose a curved dark leading edge.
      cut(.008,.99,0,.87,.063,main?paint.side:paint.deck,.145)
      cut(.045,.947,-side*.39,.36,.09,main?pearl:jade)
      cut(.16,.64,-side*.74,.034,.104,paint.lamp)
      if(!main&&length>2){
        cut(.14,.88,side*.65,.19,.083,paint.frame)
        cut(.23,.65,side*.78,.037,.103,jade)
      }
      if(fine&&length>2){
        cut(.3,.88,side*.39,.023,.081,steel)
        cut(.66,.825,-side*.4,.16,.106,paint.frame)
        cut(.685,.774,-side*.4,.047,.117,paint.lamp)
      }
    }else{
      // Cast armour in two steps with an exposed copper pressure rib.
      const coat=main?paint.side:paint.deck
      cut(.015,.96,0,.87,.069,coat,.17)
      cut(.08,.64,side*.14,.59,.121,coat,.094)
      cut(.665,.931,0,.75,.104,steel,.079)
      cut(.18,.59,side*.62,.054,.137,brass)
      if(fine){
        cut(.26,.28,side*.14,.56,.145,carbon)
        cut(.687,.88,0,.6,.124,carbon)
        for(const s of sides)cut(.7,.87,s*.46,.052,.142,oxide)
      }
    }
  })
}

// Recessed rubber bumpers on Atlas' loading jaws. The diagonal bands are
// physical inlays so both halves remain legible in the flight camera.
function bumper(b,p,u,v,w,d,sign){
  const [x,h,z]=p.seat([u,v])
  b.weld(()=>{
    b.box(x,h+.132,z,w,.33,d,carbon,.26)
    const step=d/5
    for(let i=-2;i<=1;i++){
      const a=z+step*i
      const path=s=>[x+s*sign*w*.4,a+s*step*.38]
      b.plate([path(-1),path(1),[path(1)[0],a+step*.9],[path(-1)[0],a+step*.14]],h+.31,.024,0xffb12b)
    }
    b.box(x-sign*w*.48,h+.292,z,.063,.058,d*.88,alloy)
  })
}

function fittings(b,p,paint,fine){
  b.weld(()=>commandDeck(b,p,paint,fine))
  for(const point of p.mounts)b.weld(()=>pedestal(b,point,p.drives,paint,fine))
  const vent=(i,a,c,n,heat=false)=>{
    const rows=p.strips[i]
    const offset=p.yard==='solveig'?.28:0
    if(fine){
      b.weld(()=>louvres(patch(b,rows,a,c,offset,.539),n,paint,heat))
      return
    }
    skin(b,rows,a,c,offset,.48,.16,carbon,.1)
    if(heat)skin(b,rows,a,c,offset,.36,.17,paint.lamp)
    const step=(c-a)/n
    for(let j=0;j<n;j++){
      const start=a+step*j
      skin(b,rows,start,start+step*.56,offset,.45,.215,heat?steel:alloy,.068)
    }
  }
  function swivel(u,v,r){
    if(fine&&p.yard==='solveig')return lens(b,p,u,v,r)
    const [x,h,z]=p.seat([u,v])
    b.weld(()=>{
      b.hub(x,h+.035,z,r,.123,steel,16)
      b.hub(x,h+.157,z,r*.85,.04,carbon,16)
      b.hub(x,h+.195,z,r*.67,.026,paint.lamp,16)
      b.hub(x,h+.218,z,r*.5,.054,paint.frame,8)
      if(fine)b.box(x,h+.28,z,r*.71,.024,r*.16,alloy)
    })
  }
  function strut(u,v1,v2,h,r,material){
    const x=u*p.sx,a=p.zAt(v1),c=p.zAt(v2)
    b.tube(x,h,a,c,r,r,material,10)
    for(const z of [a,c])b.tube(x,h,z-.087,z+.087,r*1.34,r*1.34,steel,10)
  }
  function bars(i,a,c,count,mat){
    if(fine&&p.yard==='solveig')return
    const step=(c-a)/count
    for(let j=0;j<count;j++){
      const t=a+j*step
      skin(b,p.strips[i],t,t+.49*step,0,.78,.151,mat,.086)
    }
  }
  function pipes(u,v1,v2,y,r){
    const z1=p.zAt(v1),z2=p.zAt(v2),x=u*p.sx
    b.weld(()=>{
      b.box(x,y-.123,(z1+z2)/2,r*6.68,.26,z2-z1,carbon)
      for(const s of [-1,0,1])b.tube(x+s*r*2.16,y,z1,z2,r,r,s?steel:brass,8)
      for(const z of [z1+r,z2-r])b.box(x,y+.018,z,r*7.23,2.23*r,r*1.41,alloy)
    })
  }
  // The larger assemblies are specific to one drawing. Use the same station
  // coordinates as its turrets and engines rather than floating attachments.
  switch(p.id){
    case 'SA1':vent(0,.63,.88,4);break
    case 'SA2':strut(25,-20,10,.38,.14,alloy);bars(0,.17,.29,2,orange);break
    case 'SA3':swivel(0,22,.31);break
    case 'FA4':bars(0,.61,.75,2,orange);break
    case 'FA5':vent(1,.61,.88,5);strut(-24,-28,-20,.52,.12,brass);break
    case 'CA6':vent(0,.44,.75,6);break
    case 'CA10':pipes(0,-8,17,1.05,.126);bars(0,.04,.22,2,orange);break
    case 'CA20':swivel(-18,12,.47);vent(1,.58,.9,7);bumper(b,p,-36,1,1.01,.65,-1);break
    case 'LA30':{
      if(fine){vent(0,.075,.21,6);break}
      const [x,h,z]=p.seat([0,-13])
      b.weld(()=>{
        b.hub(x,h-.11,z,.602,.38,steel,8)
        b.hub(x,h+.27,z,.46,.18,orange,8)
        b.hub(x,h+.45,z,.32,.42,[0xff9925,1],8)
        b.hub(x,h+.87,z,.41,.135,carbon,8)
        b.hub(x,h+1.005,z,.29,.064,ivory,8)
        for(const s of sides)b.box(s*.33,h+.66,z,.088,.46,.14,steel)
      })
      vent(0,.075,.21,6)
      break
    }
    case 'LA40':bars(0,.1,.26,2,orange);break
    case 'LA50':bumper(b,p,0,-3,1.82,.68,1);break
    case 'SS1':bars(0,.61,.73,2,pearl);break
    case 'SS2':vent(0,.65,.89,4);break
    case 'SS3':receiver(b,p,0,4,.83,.33,.31);break
    case 'FS4':swivel(0,8,.45);break
    case 'FS5':bars(0,.09,.21,2,pearl);break
    case 'CS6':receiver(b,p,0,2,.76,.44,.52);break
    case 'CS10':vent(0,.66,.89,5);break
    case 'CS20':vent(0,.586,.747,5,true);break
    case 'LS40':swivel(0,3,.62);break
    case 'LS50':receiver(b,p,0,-9,1.38,.614,.92);break
    case 'SK1':vent(0,.17,.38,4,true);break
    case 'SK2':vent(0,.5,.87,6,true);break
    case 'FK3':pipes(0,-25,-8,1.02,.151);break
    case 'FK4':vent(0,.65,.92,5,true);bars(0,.118,.249,2,brass);break
    case 'CK5':furnace(b,p,-6,.73,fine);break
    case 'CK6':pipes(15,-25,-6,.882,.118);vent(0,.3,.61,5,true);break
    case 'CK10':vent(2,.08,.32,6,true);break
    case 'CK20':vent(0,.293,.638,7,true);break
    case 'LK30':vent(0,.4,.74,9,true);break
    case 'LK40':vent(1,.41,.63,5,true);pipes(-11,1,16,1.09,.19);break
    case 'LK50':furnace(b,p,-1,1.49,fine);break
  }
  for(const s of sides){
    const i=s<0?1:2
    switch(p.id){
      case 'SA1':bars(i,.26,.39,2,carbon);break
      case 'SA3':strut(s*25,-36,-8,.37,.146,alloy);bars(i,.05,.17,2,carbon);break
      case 'FA4':vent(i+2,.37,.83,5);break
      case 'CA6':bars(i,.34,.4,1,ivory);vent(i,.57,.9,6);break
      case 'CA10':
        bumper(b,p,s*12,-27,1.18,.85,s)
        strut(s*19,-11,20,.37,.11,alloy)
        break
      case 'LA30':bars(i,.56,.8,2,ivory);break
      case 'LA40':
        strut(s*15,-14,17,.38,.142,brass)
        vent(i,.75,.96,5)
        bumper(b,p,s*23,0,.85,1.32,s)
        break
      case 'LA50':
        bumper(b,p,s*11,-27,.783,1.08,s)
        bumper(b,p,s*24,-31,1.39,1.13,-s)
        strut(s*21,-12,1,.93,.182,alloy)
        strut(s*21,-10,-4,.93,.245,steel)
        skin(b,p.strips[i+2],.16,.77,-s*.88,.081,.169,paint.lamp)
        skin(b,p.strips[i],.54,.79,s*.8,.058,.177,ivory)
        pipes(s*11,0,12,1.102,.108)
        vent(i,.796,.958,6)
        break
      case 'SS2':bars(i,.31,.38,2,pearl);break
      case 'SS3':bars(i,.34,.52,3,pearl);break
      case 'FS4':skin(b,p.strips[i],.22,.72,s*.53,.073,.138,paint.lamp);break
      case 'FS5':skin(b,p.strips[i],.05,.36,s*.4,.099,.12,pearl);break
      case 'CS6':skin(b,p.strips[i],.59,.93,s*.32,.16,.13,jade);break
      case 'CS10':swivel(s*27,-28,.32);break
      case 'CS20':bars(i,.61,.79,3,jade);break
      case 'LS30':
        receiver(b,p,s*3,-12,1.23,.218,.49)
        skin(b,p.strips[i],.47,.88,s*.42,.082,.124,paint.lamp)
        break
      case 'LS40':
        bars(i+4,.22,.58,4,jade)
        receiver(b,p,s*13,7,.62,.29,.43)
        break
      case 'LS50':
        skin(b,p.strips[i+4],.07,.94,s*.36,.084,.127,paint.lamp)
        receiver(b,p,s*31,7,1.01,.33,.323)
        bars(i+2,.24,.57,4,jade)
        skin(b,p.strips[i],.035,.23,s*.06,.096,.14,paint.lamp)
        skin(b,p.strips[i+2],.04,.68,s*.61,.083,.181,paint.lamp)
        break
      case 'SK1':bars(i,.39,.52,2,brass);break
      case 'SK2':bars(i+2,.48,.76,2,brass);break
      case 'FK3':vent(i,.61,.9,5,true);break
      case 'FK4':vent(i+2,.17,.77,6,true);break
      case 'CK5':bars(i+2,.11,.77,4,brass);break
      case 'CK6':vent(i,.09,.32,5,true);break
      case 'CK20':
        vent(i+2,.09,.84,8,true)
        pipes(s*18,-27,-8,.933,.135)
        break
      case 'LK30':vent(i+2,.12,.38,4,true);break
      case 'LK50':
        vent(i+2,.22,.69,8,true)
        bars(i,.085,.21,2,brass)
        pipes(s*7,-21,-11,1.022,.13)
        strut(s*17,-9,9,.92,.147,brass)
        strut(s*17,-5,6,.92,.196,steel)
        skin(b,p.strips[i],.84,.944,0,.38,.172,oxide)
        break
    }
  }
}

export function chapterHull(b,p,fine){
  const paint=yards[p.yard]
  deck(b,p,paint,fine)
  fittings(b,p,paint,fine)
  if(fine&&p.yard==='atlas')atlasDeck(b,p)
  if(fine&&p.yard==='solveig')solveigDeck(b,p)
  if(fine&&p.yard==='cinnabar')cinnabarDeck(b,p)
  return paint
}
