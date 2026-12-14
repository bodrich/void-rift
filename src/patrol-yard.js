import {patrolProfiles} from './patrol-profiles.js'
import {plateFlanks} from './patrol-plating.js'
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
const glass=[0xc30f38,2],ceramic=0xcbcbd2
const armour={frame:panel,trim:garnet,glass,window:[0xd83954,1]}
const mirror=(rows,s)=>rows.map(([z,w,l,h,x=0])=>[z,w,l,h,x*s])

// The two simulator hulls use a common inspection cupola but have different
// wing roots. Keep the control jets on their original exposed outriggers.
export function arenaDetails(b,heavy,strips,ports){
  plateFlanks(b,{strips,plateCount:strips.length},armour)
  const h=heavy?1.112:.915
  b.weld(()=>{
    const ring=(r,y)=>Array.from({length:24},(_,i)=>{
      const a=i*Math.PI/12
      return [Math.cos(a)*r,h+y,1.01+Math.sin(a)*r]
    })
    let prev=ring(.376,-.19)
    for(const [r,y,m] of [[.391,.005,panel],[.363,.041,metal],[.316,.041,steel],[.303,.02,carbon],
      [.238,.067,i=>i%3?garnet:ivory],[.189,.031,carbon],[.16,.092,glass],[.087,.119,ruby]]){
      const next=ring(r,y)
      b.connect(prev,next,m)
      prev=next
    }
    b.surface(prev,carbon)
    for(let n=0;n<8;n++){
      const a=n*Math.PI/4
      b.hub(.336*Math.cos(a),h+.038,1.01+.336*Math.sin(a),.024,.021,n%2?carbon:ruby,6)
    }
  })
  for(const [x,y,z,r] of ports)b.weld(()=>{
    const s=Math.sign(x),top=y+1.08*r
    const reach=Math.abs(x)-.51
    b.box(s*(.51+reach*.5),top-.014,z,reach,.054,.263,panel)
    b.box(s*(.51+reach*.5),top+.023,z,reach-.058,.032,.093,metal)
    b.box(x-s*r*1.32,y,z,r*.863,r*2.578,r*2.881,garnet,.31)
    b.box(x-s*r*1.32,top+.039,z,r*.458,.064,r*1.769,steel)
    for(let j=1;j<6;j++){
      const u=s*(.51+(reach-.26)*j/6)
      b.box(u,top+.034,z,.156,.091,.45,j===4?ivory:metal)
      b.box(u,top+.081,z,.077,.02,.224,j===3?ruby:carbon)
    }
  })
  for(const s of side)b.weld(()=>{
    // Split glazing with a sloped mullion and a pair of prow intakes.
    b.shell(0,mirror([[-2.055,.024,.424,.609,.146],[-1.403,.046,.488,.935,.294],
      [-1.108,.035,.704,.956,.276]],s),metal)
    b.shell(0,mirror([[-1.664,.063,.661,.819,.197],[-1.62,.077,.691,.849,.201]],s),ruby)
    b.shell(0,mirror([[-2.911,.059,.103,.231,.212],[-2.493,.142,.241,.466,.229],
      [-2.168,.119,.391,.548,.249]],s),ivory)
    for(let j=0;j<4;j++)b.box(s*.225,.414+j*.029,-2.58+.09*j,.183,.042,.049,j===0?ruby:panel)
    if(heavy){
      b.shell(s*.357,[[-.847,.047,.744,.873],[-.379,.142,.781,1.078],[.461,.089,.682,.987]],panel)
      b.tube(s*.358,1.013,-.48,.332,.049,.049,steel,8)
      for(let i=0;i<4;i++)b.box(s*.348,1.054-i*.017,-.404+i*.208,.289,.098,.117,i===1?ivory:garnet)
      b.shell(s*.094,[[-.92,.069,.763,.839],[-.341,.087,.817,.986],[.451,.063,.823,.925]],metal)
      for(let j=0;j<4;j++)b.box(s*1.831,.496+j*.029,-3.05+j*.106,.48,.041,.068,j===2?ruby:panel)
      b.box(s*1.827,.862,2.044,.372,.104,.438,panel)
      for(let j=0;j<3;j++)b.box(s*1.827,.926,1.917+j*.128,.287,.046,.074,j===2?warm:metal)
    }else{
      b.shell(0,mirror([[-2.92,.061,.039,.163,2.22],[-2.12,.136,.152,.353,2.123],
        [-1.299,.118,.183,.409,1.968]],s),garnet)
      for(let j=0;j<5;j++)b.box(s*(2.141-.033*j),.349+.019*j,-2.204+j*.146,.211,.059,.075,j===2?steel:panel)
      b.box(s*1.227,.492,1.336,.474,.12,.468,metal)
      for(let j=0;j<3;j++)b.box(s*1.227,.562,1.187+j*.123,.331,.039,.062,j===2?ruby:carbon)
    }
  })
}

// A face plate leaves the darker pressure cell below its upper edge.
function armor(b,p,s,paint,start=0,end=p.length){
  const ribs=mirror(p.slice(start,end),s)
  b.shell(0,ribs.map(([z,w,l,h,x])=>[z,w*.86,h-.09,h+.083,x]),paint,.32)
}
function bridge(b,id){
  const heavy=id==='corvette'
  b.shell(0,[[heavy?-.96:-1.81,.21,.38,.61],[-.38,.56,.46,.908],[.84,.527,.48,1.12],[1.24,.36,.46,.89]],carbon)
  b.shell(0,[[heavy?-.91:-1.51,.29,.55,.68],[-.34,.57,.697,.919],[.59,.548,.801,1.118]],glass)
  b.shell(0,[[-.88,.25,.68,.72],[-.04,.58,.839,1.03],[.94,.442,.811,1.246]],metal)
  b.box(0,1.07,.32,.077,.085,.66,ruby)
  b.hub(0,.65,1.71,.62,.65,panel,12)
  b.hub(0,1.29,1.71,.52,.075,metal,16)
}
export function patrolDetails(b,id){
  const p=patrolProfiles[id]
  b.shell(0,p.core,carbon,.34)
  if(id!=='scout')bridge(b,id)
  for(const s of side){
    if(p.bridge)b.shell(0,mirror(p.bridge,s),panel)
    if(p.aft)b.shell(0,mirror(p.aft,s),metal)
    if(id==='corvette'||id==='frigate')hinges(b,s)
    if(id==='scout'||id==='frigate'){
      b.shell(0,mirror([[1.15,.22,-.22,.35,1.44],[1.61,.32,-.23,.55,1.52],[1.98,.192,.23,.54,1.91]],s),metal)
    }
    b.weld(()=>{
      b.shell(0,mirror(p.wing,s),id==='scout'?garnet:panel,.37)
      armor(b,p.wing,s,id==='frigate'?ceramic:id==='cruiser'?metal:garnet)
      if(id==='scout'){
        b.box(s*2.702,.302,-1.88,.634,.196,.298,metal)
        b.box(s*1.41,.233,1.734,1.342,.211,.34,panel)
        // Crescent-shaped radiator. The narrow ribbon follows its inner lip.
        b.shell(0,mirror(p.wing.slice(1,-1).map(([z,w,l,h,x])=>[z,.062,h-.02,h+.09,x-w*.8]),s),ruby)
        for(let j=0;j<6;j++){
          const t=j/5
          b.box(s*(2.757-.523*t),.827,-.79+1.135*t,.363,.042,.091,j===3?ivory:carbon)
        }
        b.box(s*2.935,.631,-1.692,.282,.044,.145,ivory)
        b.box(s*3.19,.388,-2.72,.076,.045,.244,ruby)
      }else if(id==='frigate'){
        b.plate([[1.9,-1.19],[2.27,-1.96],[2.62,-.58],[2.54,-.16]].map(([x,z])=>[s*x,z]),.76,.116,garnet)
        b.box(s*2.303,.796,-.948,.059,.053,.78,ruby)
        for(let j=0;j<5;j++)b.box(s*(1.485+j*.044),.52-j*.012,1.5+j*.178,.34,.093,.078,j===3?ruby:carbon)
      }else if(id==='corvette'){
        b.shell(s*1.65,[[-3.68,.39,.39,.58],[-2.709,.618,.45,.79],[-1.68,.442,.53,.88]],metal)
        windows(b,s*1.74,.895,-2.201,7,.121,ruby)
        b.hub(s*2.08,.72,.73,.56,.204,carbon,18)
        b.hub(s*2.08,.93,.73,.402,.115,metal,18)
        b.hub(s*2.08,1.046,.73,.214,.041,warm,16)
        for(let j=0;j<6;j++)b.box(s*2.73,.845,-1.79+.25*j,.374,.085,.145,j===2?ivory:panel)
      }else{
        // Two rows of portholes and vaulted cross beams. Both decks remain
        // clear of the keel except for the bow and stern bridges.
        b.shell(s*2.4,[[-3.05,.27,.51,.861],[-1.52,.45,.76,1.13],[.65,.35,.82,1.21],[2.17,.23,.38,.73]],garnet)
        for(let j=0;j<13;j++){
          const z=-1.76+j*.211
          b.box(s*2.838,1.09,z,.094,.055,.115,j%4?warm:carbon)
          b.box(s*3.072,.625,z,.097,.049,.111,j%5?ruby:ivory)
        }
        for(let j=0;j<6;j++)b.box(s*2.27,1.234-j*.059,.79+j*.17,.82,.12,.091,j===2?ivory:metal)
      }
    })
  }
  if(id==='scout'){
    b.shell(0,[[-2.94,.15,.076,.28],[-1.42,.58,.241,.77],[.28,.644,.47,.86],[1.14,.27,.321,.56]],metal)
    b.shell(0,[[-2.71,.12,.19,.39],[-1.32,.44,.47,.845],[-.24,.568,.61,.911]],glass)
    b.shell(0,[[-1.073,.19,.84,.88],[.024,.57,.724,1.018],[1.41,.26,.22,.52]],ceramic)
    for(const s of side)b.tube(s*.47,.054,-3.461,-1.92,.075,.17,metal,10)
    return
  }
  if(id==='frigate'){
    b.weld(()=>{
      b.shell(0,[[-4.82,.17,.15,.29],[-3.121,.55,.31,.49],[-1.72,.702,.32,.59]],glass)
      b.shell(0,[[-5.11,.1,.15,.24],[-3.051,.579,.471,.61],[-1.53,.799,.58,.709]],ceramic)
      b.box(0,.668,-2.98,.12,.058,1.81,carbon)
      b.box(0,.704,-3.01,.073,.033,1.729,ruby)
    })
  }
  if(id==='cruiser'){
    b.weld(()=>{
      armor(b,p.core,1,ceramic,0,4)
      b.shell(0,[[-6.51,.11,.31,.53],[-4.121,.24,.58,.96],[-1.76,.33,.631,.805]],garnet)
      windows(b,0,.967,-4.21,11,.13,ruby)
    })
    for(const s of side){
      b.hub(s*1.37,.662,-2.14,.59,.404,metal,16)
      b.hub(s*2.15,.94,.21,.634,.311,panel,16)
      b.hub(s*2.15,1.217,.21,.557,.043,steel,16)
      b.weld(()=>{
        b.box(s*1.377,.896,-2.56,1.68,.094,.213,metal)
        b.box(s*1.37,.959,-2.56,1.34,.025,.049,warm)
        b.box(s*1.18,.59,1.68,1.34,.27,.32,metal)
        b.box(s*1.18,.741,1.68,1.13,.026,.091,ruby)
      })
    }
  }
}

export function courierBeacon(b){
  b.shell(0,[[1.55,.23,.516,.78],[2.15,.148,.512,1.14],[2.4,.11,.43,.71]],metal)
  b.box(0,1.104,2.086,.211,.16,.163,warm)
}

export function transportCrates(b){
  for(const s of side){
    const x=2.88*s
    for(const z of [-.74,1.42])b.weld(()=>{
      for(const sign of side)b.box(x+sign*.579,.46,z,.127,1.5,.154,metal)
      b.box(x,1.247,z,1.25,.17,.162,ivory)
      b.box(x,1.349,z,.68,.026,.093,ruby)
    })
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
  // A recessed lens and a segmented ceramic rim replace the flat light
  // disc. Keep the front plane at the original local origin.
  b.weld(()=>{
    const lamp=emitter?ruby:warm
    const ring=(z,r)=>Array.from({length:16},(_,i)=>{
      const a=(i+.5)*Math.PI/8
      return [size*r*Math.cos(a),size*r*Math.sin(a),z]
    })
    let prev=ring(.037,1.02)
    for(const [z,r,m] of [[.008,.937,metal],[0,.853,steel],[0,.734,carbon],
      [.007,.679,i=>i%4===1?panel:lamp],[.008,.612,metal],[.024,.456,carbon],
      [.019,.278,emitter?glass:metal]]){
      const next=ring(z,r)
      b.connect(prev,next,m)
      prev=next
    }
    b.surface(prev,lamp)
  })
  for(let i=0;i<3;i++)b.tube(0,0,.18+.096*i,.224+.096*i,size*1.05,size*1.17,emitter?ruby:metal,12)
  if(emitter)for(const s of side)b.box(s*size,size*.68,.44,.047,.045,.672,ruby)
}
