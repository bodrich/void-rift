import {capitalFrame} from './hull-catalog.js'

// Plate, shell and fixture dimensions are in the same local frame as the
// canonical frigate. The yard bakes all fixed details into one mesh.
const charcoal=0x101626,under=0x252e43,titanium=[0x69798d,3],alloy=[0x424e67,3]
const ceramic=0xc8d0d8,bone=0xe1dcc9,glass=[0x095778,2],ochre=0xe47914
const ice=[0x69e9ff,1],sky=[0x128bff,1],amber=[0xffad46,1],pink=[0xfe2478,1]
const both=[-1,1]

// Raised service spines carry the staggered lighting and exposed conduits.
// Keep the end bevel clear of the thin luminaires.
function strip(b,x,y,z,w,l,light){
  b.box(x,y,z,w,.084,l,charcoal)
  b.box(x,y+.046,z,w*.47,.018,l*.89,light)
}
function grille(b,x,y,z,w,n,step=.102){
  b.box(x,y,z,w,.045,n*step+.034,charcoal)
  for(let j=0;j<n;j++)b.box(x,y+.034,z+(j-(n-1)/2)*step,w*.89,.049,.047,j%4?alloy:titanium)
}
function ring(b,x,y,z,r,accent){
  b.hub(x,y-.08,z,r,.12,charcoal,16)
  b.hub(x,y+.04,z,r*.91,.05,titanium,16)
  b.hub(x,y+.09,z,r*.78,.025,accent,16)
  b.hub(x,y+.112,z,r*.59,.04,under,16)
  for(let j=0;j<6;j++){
    const angle=j*Math.PI/3
    b.hub(x+Math.sin(angle)*r*.84,y+.083,z+Math.cos(angle)*r*.84,.026,.018,bone,6)
  }
}
function spine(b,bridge,colour){
  b.shell(0,[[-3.03,.27,.23,.78],[-2.78,.51,.26,1.01],[-.63,.51,.3,1.01],[.3,.54,.23,1.03]],titanium)
  b.shell(0,[[-1,.44,.67,1.01],[-.27,.61,.66,1.39],[.46,.65,.48,bridge],[1.27,.56,.41,bridge-.19],[1.84,.45,.41,1.05]],under)
  b.shell(0,[[-.54,.48,1.05,1.16],[.22,.604,1.24,bridge+.012],[.66,.54,1.17,bridge+.03]],glass,.39)
  b.shell(0,[[.12,.57,bridge-.14,bridge+.04],[.58,.65,bridge-.09,bridge+.1],[1.34,.52,1.03,bridge-.1]],ceramic)
  for(const s of both){
    b.box(s*.55,1.05,-1.76,.092,.098,1.98,alloy)
    b.box(s*.55,1.103,-1.76,.053,.021,1.46,colour)
    b.box(s*.576,bridge-.238,.56,.19,.153,.74,charcoal)
    b.box(s*.676,bridge-.225,.56,.025,.046,.66,ice)
    b.box(s*.38,bridge+.093,.61,.048,.023,.36,colour)
  }
  grille(b,0,bridge+.103,.51,.49,3)
}
function engineRoom(b,w,height,colour){
  b.shell(0,[[1.54,.76,-.85,.64],[2.7,1.49,-.9,height],[4.92,1.4,-.73,.63]],alloy)
  for(const s of both){
    b.shell(0,[[1.21,.42,-.42,.51,s*1.81],[2.32,.76,-.68,.7,s*1.95],
      [3.73,w,-.75,height,s*2],[4.93,.78,-.62,.59,s*2.07]],under)
    b.tube(s*2.07,0,3.03,4.89,.7,.81,titanium,12)
    for(let j=0;j<6;j++){
      const z=3.16+j*.274
      b.tube(s*2.07,0,z,z+.098,.774,.784,j===4?colour:charcoal,12)
    }
    b.box(s*.72,.47,4.22,.92,.361,1.1,under)
    grille(b,s*.72,.671,4.18,.72,8)
    b.box(s*1.32,.72,3.67,.15,.121,1.87,alloy)
    strip(b,s*1.32,.79,4.16,.119,.78,ice)
    b.shell(0,[[3.77,.372,.58,.76,s*2.03],[4.31,.51,.55,.914,s*2.056],[4.88,.477,.46,.77,s*2.06]],ceramic)
    b.box(s*2.06,.915,4.303,.58,.051,.168,ochre)
    b.lamp(s*2.52,.774,4.79,.082,0xff933c)
  }
}
function foundations(b,spec){
  for(const [x,y,z] of spec.mounts){
    b.hub(x,y-.44,z,.648,.36,alloy,12)
    b.hub(x,y-.095,z,.583,.057,charcoal,20)
    b.hub(x,y-.038,z,.537,.038,titanium,20)
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4
      b.box(x+Math.cos(a)*.55,y-.026,z+Math.sin(a)*.55,.083,.032,.085,i%2?ice:bone)
    }
  }
  // Visible recessed cargo lock on the underside.
  b.hub(0,-1.014,1,.52,.34,under)
  b.hub(0,-1.026,1,.436,.032,ice)
  b.hub(0,-1.04,1,.338,.024,charcoal)
  for(const s of both)b.box(.19*s,-1.04,1,.17,.036,.54,titanium)
}

// Interceptor. Two nacelles reach forward around the cockpit. The swept
// blades taper back into paired fins and a narrow concave tail.
function scout(b){
  b.shell(0,[[-6.914,.087,-.18,.12],[-4.5,.6,-.42,.621],[-1.76,.86,-.71,.818],
    [1.25,1.46,-.89,.76],[3.82,1.24,-.56,.6],[4.8,.67,-.35,.31]],alloy,.4)
  b.shell(0,[[-4.54,.124,.52,.66],[-3.14,.42,.42,.991],[-2.58,.407,.69,1.02]],glass,.34)
  spine(b,1.57,sky)
  engineRoom(b,.82,.65,sky)
  for(const s of both){
    const rail=s*.921
    b.shell(rail,[[-6.64,.294,-.21,.29],[-5.78,.532,-.4,.49],[-2.3,.693,-.61,.64],
      [1.12,.78,-.735,.65,s*.428],[3.57,.583,-.536,.58,s*1.02]],charcoal,.35)
    b.shell(rail,[[-5.87,.282,.13,.481],[-4.9,.407,.32,.68],[-2.14,.56,.4,.83],[.71,.58,.52,.791,s*.371]],ceramic)
    b.tube(s*1.507,.029,-3.17,1.43,.223,.474,titanium)
    for(let i=0;i<7;i++){
      const z=-3.721+.47*i
      b.box(s*(1.23+i*.033),.8,z,.23,.071,.268,i===0?ochre:alloy)
    }
    strip(b,s*.939,.812,-2.943,.158,3.12,sky)
    b.plate([[1.07,-2.89],[2.08,-1.14],[3.24,1.71],[3.02,2.57],[1.36,1.98]].map(([x,z])=>[s*x,z]),.345,.663,alloy)
    b.plate([[1.58,-1.98],[2.67,.41],[3.15,1.75],[2.05,1.34]].map(([x,z])=>[s*x,z]),.419,.108,bone)
    b.plate([[2.38,.187],[2.62,.708],[3.03,1.61],[2.82,1.54]].map(([x,z])=>[s*x,z]),.45,.043,sky)
    b.shell(s*2.36,[[1.25,.083,.31,.51],[2.74,.183,.48,1.56],[3.47,.143,.54,1.41],[4.31,.074,.59,.79]],ceramic)
    b.box(s*2.369,1.495,2.94,.204,.098,.39,ochre)
    grille(b,s*1.94,.794,.36,.581,6)
    b.lamp(s*3.096,.416,1.77,.099,0xff204f)
  }
  ring(b,0,.798,2.77,.584,ice)
}

// Ore runner. Broad, armoured holds between the engines and open forebay.
// The mounting bridge is shared with the frigate's industrial assembly.
function corvette(b){
  b.shell(0,[[-3.44,1.514,-.48,.468],[-2.88,1.914,-.698,.671],[-.9,2.34,-.87,.719],
    [2.95,2.89,-.94,.83],[4.65,2.61,-.62,.57]],alloy)
  spine(b,1.47,amber)
  engineRoom(b,1,.716,amber)
  for(const s of both){
    b.shell(s,[[-6.914,.357,-.29,.27],[-6.308,.55,-.61,.43],[-3.27,.72,-.759,.738],[-1.33,.94,-.78,.743,s*.23]],under)
    b.shell(s,[[-5.67,.46,.35,.562],[-5.16,.534,.391,.793],[-3.23,.651,.49,.831]],bone)
    b.tube(s*1.52,0,-5.94,-2.98,.137,.28,titanium)
    grille(b,s,.797,-4.01,.65,8)
    b.box(s,.804,-4.82,1.04,.052,.253,ochre)
    strip(b,s*.574,.692,-4.28,.087,2.24,amber)
    for(let i=0;i<4;i++){
      const left=s*(2.27+.122*i)
      const z=-.976+i*1.074
      b.box(left,0,z,1.382,1.59,.992,under,.218)
      b.box(left,.8,z,1.24,.185,.929,i===0||i===3?ochre:ceramic)
      b.box(left,.918,z,.899,.046,.704,titanium)
      for(const side of both){
        b.box(left+side*.47,.948,z,.089,.082,.881,charcoal)
        b.box(left+side*.47,.989,z,.059,.021,.293,ice)
        b.box(left+s*.659,0,z+side*.318,.151,1.287,.132,alloy)
      }
      grille(b,left,.938,z,.619,4)
      b.box(left+s*.703,.22,z,.074,.123,.42,amber)
    }
    b.shell(s*2.943,[[2.32,.217,.43,.91],[3.29,.398,.17,1.02],[4.78,.265,.4,.8]],titanium)
    for(let j=0;j<4;j++)b.box(s*2.972,1.012,3.29+j*.19,.424,.071,.119,j%2?charcoal:ochre)
    b.lamp(s*2.927,1.048,3.15,.071,0xff4342)
  }
}

function capital(b,flag){
  const neon=flag?pink:sky
  const width=flag?2.88:2.91
  b.shell(0,[[-6.914,flag?.822:.411,-.286,.22],[-5.41,flag?1.31:.904,-.619,.516],
    [-3.19,1.81,-.84,.827],[2.67,1.94,-.927,.888],[4.91,1.25,-.605,.51]],under)
  b.shell(0,[[-6.523,.35,-.316,.231],[-4.68,.59,-.346,.767],[-2.44,.827,-.61,.882]],titanium)
  spine(b,1.799,neon)
  engineRoom(b,.872,.683,neon)
  // Beacon mast and stacked command decks above the central citadel.
  b.box(0,1.935,.73,.789,.08,.62,alloy)
  b.box(0,1.998,.841,.507,.069,.319,glass)
  b.lamp(0,2.077,.83,.086,0xff3950)
  for(const s of both){
    b.shell(0,[[-6.35,.156,-.28,.196,s*.891],[-4.6,.534,-.42,.644,s*1.046],
      [-2.96,.56,-.496,.806,s*.94],[-1.39,.654,-.563,.861,s*.84]],alloy)
    strip(b,s*.96,.717,-4.31,.128,1.618,neon)
    grille(b,s*.967,.835,-3.385,.556,6)
    b.shell(0,[[flag?-5.16:-3.98,.221,-.219,.43,s*1.87],
      [-2.89,.65,-.701,.77,s*1.95],[3.23,.85,-.741,.818,s*1.946],[4.449,.689,-.497,.681,s*1.945]],alloy)
    b.box(s*.854,1.301,.64,.426,.672,1.854,charcoal)
    for(let i=0;i<3;i++){
      const y=1.109+i*.212
      b.box(s*.842,y,.659,.524,.118,1.86-i*.21,i===2?bone:titanium)
      b.box(s*1.108,y-.044,.53,.029,.041,1.18-i*.231,i===2?neon:ice)
    }
    b.box(s*.528,1.877,.48,.163,.12,.637,alloy)
    b.box(s*.517,1.957,.667,.052,.201,.083,titanium)
    const count=flag?5:3,start=flag?-4.9:-3.55,len=(3.91-start)/count
    for(let i=0;i<count;i++){
      const z=start+i*len+.052,l=len-.109
      const side=i?width:width-.193
      const at=s*(side-.294)
      // Segmented cruisers carry continuous gunwales. The flagship has
      // separated armour belts, illuminated ribs and recessed launch bays.
      b.shell(at,[[z,.18,-.27,.452],[z+.24,.286,-.526,.781],[z+l-.157,.286,-.546,.802],
        [z+l,.201,-.314,.489]],i%2?alloy:titanium)
      b.box(at,.819,z+l*.55,.381,.067,l*.667,flag?alloy:ceramic)
      strip(b,at,.864,z+l*.496,.099,l*.582,i%2?ice:neon)
      b.box(s*side,.039,z+l*.535,.031,.457,l*.734,charcoal)
      b.box(s*side,.338,z+l*.53,.039,.059,l*.626,neon)
      for(let j=0;j<8;j++){
        const dz=z+l*(.23+.081*j)
        b.box(s*(side+.016),.121,dz,.022,.041,.06,j%4?ice:amber)
        if(flag)b.box(s*(side+.016),-.094,dz,.025,.039,.096,j%3?amber:ice)
      }
      if(!i||i===count-1)b.lamp(at,.924,z+.33,.07,0xff3149)
      b.box(s*1.68,.779,z+l*.5,1.33,.128,l*.901,under)
      for(const flank of both)b.box(s*1.68+flank*.504,.869,z+l*.51,.055,.068,l*.816,titanium)
    }
    if(flag){
      for(const z of [-2.9,-.38,2.14]){
        b.box(s*1.915,.83,z,.989,.127,.7,titanium)
        grille(b,s*1.914,.907,z,.831,5)
        strip(b,s*1.243,.91,z,.139,.994,amber)
      }
    }else{
      for(let i=0;i<11;i++){
        const z=-1.26+i*.223
        b.box(s*1.87,.983,z,1.061,.334,.147,i%3?alloy:titanium)
        b.box(s*1.87,1.162,z,.784,.022,.049,i%4?charcoal:ice)
      }
      ring(b,s*1.853,.849,3.625,.368,neon)
    }
  }
  if(flag){
    for(let i=0;i<4;i++){
      const z=1.82+i*.299
      b.box(0,1.084-i*.024,z,1.41,.294,.244,alloy)
      b.box(0,1.229-i*.024,z,1.16,.031,.057,i%2?charcoal:neon)
    }
    strip(b,0,.789,-4.39,.246,1.73,ice)
  }
}

export function buildFrame(b,spec){
  if(spec.key==='frigate-rocinante')rocinante(b)
  else if(spec.project)seriesFrame(b,spec)
  else if(spec.key==='scout')scout(b)
  else if(spec.key==='corvette')corvette(b)
  else capital(b,spec.key==='dreadnought')
  foundations(b,spec)
}

// The shroud stays on the hull when a nozzle breaks away. Only the back
// plate is solid, leaving the individual engines visible through the lip.
function driveBell(b){
  const rim=(z,r)=>Array.from({length:32},(_,i)=>{
    const a=(i+.5)*Math.PI/16
    return [r*Math.sin(a),r*Math.cos(a),z]
  })
  b.weld(()=>{
    let prev=rim(4.06,.96)
    for(const [z,r,material] of [
      [4.39,1.13,titanium],[4.49,1.13,charcoal],[4.61,1.31,alloy],
      [4.66,1.34,titanium],[4.74,1.34,charcoal],[4.85,1.43,under],
      [5.23,1.49,i=>i%4?alloy:under],[5.26,1.51,titanium],[5.35,1.51,charcoal],
      [5.51,1.54,i=>i%4?under:alloy],[5.6,1.54,charcoal],[5.631716,1.5,titanium],
      [5.631716,1.432,alloy],[5.61,1.413,charcoal],[5.19,1.399,under]
    ]){
      const next=rim(z,r)
      b.connect(prev,next,material)
      prev=next
    }
    b.surface(prev,charcoal)
  })
}

// Stencil in the same mesh as its backing plate, readable from either side.
function nameplate(b,s){
  const top=[0,0,1,0],mid=[0,1,1,1],bottom=[0,2,1,2]
  const left=[0,0,0,2],right=[1,0,1,2],center=[.5,0,.5,2]
  const strokes={
    R:[left,top,[1,0,1,1],mid,[0,1,1,2]],O:[top,right,bottom,left],
    C:[top,left,bottom],I:[center],N:[left,[0,0,1,2],right],
    A:[left,top,right,mid],T:[top,center],E:[top,left,bottom,mid]
  }
  b.weld(()=>{
    b.box(s*1.984,-.03,-.352,.184,.91,1.896,titanium,.26)
    b.box(s*2.069,-.03,-.352,.078,.621,1.786,charcoal,.19)
    b.box(s*2.111,-.219,-.352,.024,.061,1.642,0xf23721)
    for(const [i,letter] of [...'ROCINANTE'].entries()){
      for(const [x,y,u,v] of strokes[letter]){
        const a=Math.atan2(v-y,u-x)
        const p=(x,y,d)=>[s*2.115,.17-.12*y+d*Math.cos(a),
          -.352-s*((i-4)*.185+(x-.5)*.12+d*Math.sin(a))]
        b.surface([p(x,y,-.017),p(x,y,.017),p(u,v,.017),p(u,v,-.017)],[0x817f79,1])
      }
    }
  })
}

function rocinante(b){
  const red=0xf23721,graphite=0x3c4450,ash=0x949da6
  // Octagonal pressure hull, narrow keel and stepped foredeck.
  b.shell(0,[[-6.914,.37,-.31,.09],[-5.69,.88,-.87,.34],[-3.34,1.36,-1.16,.76],
    [-1.48,1.53,-1.29,.79],[.76,1.45,-1.32,.89],[1.55,1.31,-1.18,.81],
    [3.82,1.43,-1.17,.87],[4.39,1.07,-.99,.84]],under,.42)
  b.shell(0,[[-6.76,.19,-.52,-.11],[-4.87,.56,-1.22,-.38],[-2.72,.61,-1.37,-.66],
    [1.01,.5,-1.42,-.86],[2.64,.34,-1.16,-.68]],alloy,.36)
  b.shell(0,[[-5.74,.34,.11,.37],[-4.81,.62,.21,.77],[-3.2,.81,.41,.94],
    [-2.84,.67,.34,1.01],[-.64,.64,.49,1.016]],ash,.39)
  b.shell(0,[[-4.95,.29,.52,.81],[-3.66,.39,.72,.968],[-3.02,.33,.73,1.023]],graphite)
  grille(b,0,1.012,-3.39,.54,5)
  for(const z of [-2.22,-1.09])b.hub(0,.962,z,.46,.052,charcoal,16)

  // Recessed bridge between the armoured shoulders, with an octagonal hatch.
  b.shell(0,[[-.96,.51,.58,1.012],[-.42,.78,.54,1.37],[.87,.82,.58,1.47],
    [1.58,.63,.56,1.03],[2.02,.42,.44,.86]],graphite,.37)
  b.shell(0,[[-.68,.59,1.09,1.26],[-.23,.74,1.194,1.432],[.58,.78,1.3,1.46]],glass,.32)
  b.shell(0,[[-.53,.57,1.329,1.41],[-.19,.745,1.39,1.54],[.91,.71,1.37,1.54],
    [1.42,.55,1.07,1.26]],ash,.38)
  ring(b,0,1.52,.37,.494,red)
  b.box(0,1.689,.37,.46,.043,.083,ceramic)
  b.box(0,.853,2.58,1.26,.173,1.64,graphite)
  grille(b,0,.946,3.75,.73,5)

  for(const s of both){
    const plate=(path,y,h,m)=>b.plate(path.map(([x,z])=>[s*x,z]),y,h,m)
    // Paired sensor spars, high-contrast forebody panels and red doglegs.
    b.shell(s*.77,[[-6.82,.108,-.11,.26],[-5.63,.335,-.51,.45],
      [-4.44,.476,-.79,.674,.082*s],[-3.03,.53,-.69,.78,.22*s]],graphite,.4)
    b.tube(s*.72,-.14,-6.91,-5.49,.043,.104,titanium,8)
    b.shell(s*.81,[[-5.81,.156,.14,.52],[-4.54,.32,.24,.765],
      [-3.13,.451,.38,.826,.214*s]],ceramic,.36)
    b.shell(s*.81,[[-5.72,.08,.46,.551],[-4.53,.126,.7,.785],[-3.14,.158,.73,.849,.214*s]],red)
    b.box(s*.82,.786,-4.61,.49,.074,.17,under)
    b.box(s*.82,.831,-4.61,.34,.03,.046,ice)
    b.tube(s*1.01,-.183,-5.14,-3.28,.105,.232,alloy,8)
    b.shell(0,[[-4.64,.123,-.357,.338,s*1.18],[-3.16,.312,-.61,.654,s*1.376],
      [-2.44,.398,-.83,.719,s*1.462]],titanium,.33)

    b.shell(0,[[-3.06,.377,-.46,.56,s*1.336],[-2.14,.598,-.918,.812,s*1.384],
      [-1.34,.684,-1.012,.885,s*1.34],[.46,.657,-.98,.914,s*1.32],
      [1.35,.364,-.687,.656,s*1.179]],graphite,.38)
    plate([[.74,-1.57],[1.53,-1.56],[1.828,-1.19],[1.794,.435],[1.268,1.12],[.818,.923]],.942,.31,ash)
    plate([[.796,-1.41],[1.466,-1.426],[1.671,-1.162],[1.648,.383],[1.209,.969],[.87,.817]],.968,.067,graphite)
    plate([[1.373,-1.419],[1.552,-1.409],[1.71,-1.179],[1.705,.29],[1.491,.29]],.991,.048,red)
    plate([[1.491,.279],[1.705,.279],[1.202,.954],[.993,.897]],.992,.048,red)
    strip(b,s*1.021,.981,-.68,.097,1.052,ice)
    b.lamp(s*1.894,.66,-1.18,.072,s<0?0xff3025:0x25eab2)
    nameplate(b,s)
    b.shell(0,[[-4.46,.044,-.12,.001,s*1.35],[-3.13,.039,-.246,-.114,s*1.674],
      [-2.46,.041,-.25,-.11,s*1.854]],red)
    b.shell(s*.88,[[-2.21,.265,-1.063,-.66],[-1.58,.482,-1.27,-.614],
      [.24,.512,-1.269,-.61],[1.27,.213,-1.018,-.74]],ash,.32)
    b.box(s*.99,-1.267,-.652,.146,.054,1.632,red)

    // Open service channels separate the forward armour from the engine collar.
    b.tube(s*1.161,.41,.73,3.999,.301,.384,alloy)
    b.box(s*.924,.746,2.163,.496,.198,2.294,charcoal)
    b.box(s*.88,.85,2.147,.136,.038,2.021,red)
    b.tube(s*1.113,.806,1.004,3.66,.049,.084,titanium,8)
    for(const z of [1.348,1.52,2.76,2.933])b.box(s*.954,.902,z,.533,.083,.092,alloy)
    b.shell(s*1.372,[[1.14,.053,-.384,.262],[1.91,.251,-.831,.664],
      [3.122,.44,-.916,.878],[3.811,.394,-.756,.826],[4.348,.17,-.584,.596]],graphite,.38)
    b.shell(s*1.365,[[1.61,.071,.264,.738],[2.08,.195,.33,.831],
      [2.91,.232,.383,.921],[3.79,.201,.48,.926],[4.26,.08,.25,.74]],ash,.29)
    grille(b,s*1.366,.942,3.391,.343,7)
    b.box(s*1.342,.936,2.825,.463,.066,.163,red)
    b.shell(0,[[1.92,.047,-.164,.029,s*1.616],[2.728,.063,-.164,.029,s*1.756]],ash)
    for(let i=0;i<4;i++)b.box(s*(1.61+i*.034),.113,2.017+i*.18,.09,.038,.096,ice)
    b.box(s*1.672,-.04,3.894,.167,1.192,.323,red)
    b.lamp(s*1.377,.807,4.101,.078,0xff843c)
  }
  driveBell(b)
}

// The five yards use different bows on the same coupler plane. Keep the
// top of each bow below the gun beds and retain the full-length reference.
function foredeck(b,spec,light,paint){
  const id=spec.yard.id
  const breadth=capitalFrame(spec)?1.94:1.36
  const nose={ray:.16,forge:.74,delta:.25,arc:.42,pole:1.79}[id]
  b.shell(0,[[-6.914,nose,-.21,.17],[-5.72,id==='pole'?1.5:.81,-.49,.31],
    [-4.6,breadth*.84,-.61,.49],[-2.24,breadth,-.73,.72]],alloy,.4)
  for(const side of both){
    if(id==='delta'||id==='arc'){
      const fork=id==='delta'
      const tip=fork?1.16:1.67
      b.shell(0,[[-6.88,.11,-.17,.14,side*tip],[-5.64,.31,-.33,.49,side*(fork?1.1:1.52)],
        [-4.3,.46,-.46,.62,side*(fork?1.06:1.09)],[-3.12,.48,-.52,.68,side*.89]],under)
      b.plate([[tip-.075,-6.59],[tip+.088,-6.59],[1.33,-4.3],[.98,-4.3]].map(([x,z])=>[side*x,z]),.52,.32,paint)
      b.box(side*tip,.23,-6.55,.11,.063,.36,light)
    }else if(id==='pole'){
      b.box(side*1.37,.272,-6.38,.99,.388,.93,titanium,.29)
      b.box(side*1.37,.485,-6.38,.793,.042,.65,paint)
      strip(b,side*1.74,.444,-6.42,.09,.61,light)
    }else if(id==='forge'){
      b.shell(0,[[-6.89,.223,-.13,.21,side*.713],[-5.09,.482,-.53,.55,side*1.026],
        [-4.54,.377,-.44,.6,side*1.089],[-3.66,.17,-.42,.41,side*1.13]],paint)
      b.box(side*1.19,.563,-5,.398,.121,.233,charcoal)
    }else{
      b.shell(side*.49,[[-6.81,.068,-.184,.156],[-4.66,.24,-.3,.57],[-3.02,.57,-.6,.6]],ceramic)
      strip(b,side*.49,.58,-4.22,.122,.98,light)
    }
    // Independent primary cradles and reverse thrusters.
    b.box(side*.69,-.156,-6.179,.65,.41,.914,under)
    b.box(side*.736,.391,-5.27,.315,.149,.323,paint)
  }
  for(const x of spec.guns)b.box(x,.088,-6.03,.68,.28,1.507,titanium)
  grille(b,0,.739,-3.6,.697,8)
  b.box(0,.673,-4.41,.44,.128,.332,paint)
}

// The shoulder, waist and stern all change with the project. Stepped
// outboard plates break up the silhouette without moving the mount centres.
function seriesFrame(b,spec){
  const {project,width:[front,waist,rear],classId}=spec
  const light=[spec.yard.paint,1],paint=spec.yard.paint
  const capital=capitalFrame(spec),scout=classId==='scout',flag=classId==='dreadnought'
  const deck=capital?2.12:scout?.94:1.51
  const bow=flag?-4.97:capital?-3.89:-3.07
  foredeck(b,spec,light,paint)
  b.shell(0,[[bow,deck*.91,-.57,.55],[-2.29,deck,-.78,.73],
    [.27,deck,-.91,.78],[2.76,deck,-.83,.81],[4.87,1.05,-.41,.44]],alloy)
  engineRoom(b,.84,.68,light)
  spine(b,flag?1.94:capital?1.77:scout?1.43:1.61,light)
  for(const s of both){
    const edge=(z,x,h)=>[z,(x-.74)/2,-h,h,s*(x+.74)/2]
    const wing=scout?.36:capital?.79:.65
    b.shell(0,[edge(bow,deck*.86+.19,.36),edge(-2.24,front,wing),
      edge(0,waist,wing+.032),edge(2.21,rear,wing),edge(4.63,2.69,.42)],under)
    const panels=[[bow,deck*.86+.19],[-2.24,front],[0,waist],[2.21,rear],[4.63,2.69]]
    for(let i=1;i<panels.length;i++){
      const [z,x]=panels[i-1],[end,out]=panels[i]
      const path=(lo,hi)=>[[x-lo,z+.061],[x-hi,z+.061],[out-hi,end-.061],[out-lo,end-.061]]
        .map(([u,v])=>[s*u,v])
      b.plate(path(.038,.56),wing+.115,.37,i%2?titanium:ceramic)
      b.plate(path(.142,.249),wing+.129,.034,i===1||i===4?paint:light)
      if(!capital)b.plate(path(.613,.839),wing+.047,.29,alloy)
    }
    // Outboard sockets are welded with the common propulsion block.
    if(scout){
      b.shell(0,[[.29,.063,.23,.467,s*1.329],[2.571,.167,.32,1.528,s*2.023],
        [3.719,.091,.54,1.192,s*2.288]],ceramic)
      b.lamp(s*2.02,1.498,2.6,.078,spec.yard.paint)
    }else if(classId==='corvette'||project==='freight'){
      // Independent cargo hatches, recessed between the fore and aft beds.
      for(let i=0;i<3;i++){
        const x=s*(capital?1.29:1.43),z=-.81+i*.86
        b.box(x,.78,z,capital?.52:1.07,.345,.81,i===1?paint:ceramic,.27)
        grille(b,x,.978,z,capital?.38:.71,5)
      }
    }else if(!capital){
      ring(b,s*1.488,.761,.21,.459,light)
      for(let i=0;i<5;i++)b.box(s*1.347,.794,1.01+i*.17,.77,.097,.102,i%2?titanium:ceramic)
    }
    if(capital){
      const n=flag?9:5
      for(let i=0;i<n;i++){
        const z=-2.968+i*5.92/(n-1)
        b.box(s*1.13,.837,z,.453,.181,flag?.537:.841,i%3?alloy:paint)
        b.box(s*1.13,.937,z,.309,.038,.091,ice)
      }
      for(let i=0;i<(flag?4:2);i++){
        const y=1.074+i*.192
        b.box(s*.817,y,.549,.427,.18,1.821-i*.193,i%2?titanium:alloy)
        b.box(s*1.036,y,.549,.029,.055,1.57-i*.219,i%2?light:ice)
      }
      strip(b,s*1.177,.76,-3.838,.142,1.245,light)
    }
    if(project==='guard'||project==='line'){
      b.shell(0,[[-4.155,.091,-.24,.276,s*(front-.43)],[-2.39,.246,-.37,.653,s*(front-.26)],
        [-1.517,.179,-.33,.621,s*(front-.44)]],paint)
    }
    b.lamp(s*(waist-.18),wing+.16,0,.092,spec.yard.paint)
    strip(b,s*.755,.865,2.651,.16,1.549,light)
  }
  if(scout)ring(b,0,.829,2.68,.511,light)
}
