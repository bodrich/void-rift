import {Structure} from './port-architecture.js'

const TAU=2*Math.PI,sides=[-1,1]
export const graphite=0x172334,rail=0x35475a,steel=0x586878,alloy=0x9fadb5,ivory=0xe0ded0
export const copper=0xb7612b,ochre=0xea8522,carbon=0x091222
export const ice=[0x8cd6f2,1],bay=[0x3199e9,1],amber=[0xff9637,1],cream=[0xfbdab2,1]
export const foil=[0x223461,2],beacon=[0xff4316,3],path=[0x57e3ff,4],glass=[0x113656,5]
const warmWindow=[0xb37142,1],blueWindow=[0x376584,1]

export class Dock extends Structure{
  // Flat trim, lamp strips and glazing need only one double-sided face.
  face(points,coat){
    const start=this.xyz.length/3
    this.paint(coat)
    for(const point of points)this.vertex(...point)
    this.cap(start,points.length)
  }
  pane(x,y,z,w,h,m){
    this.face([[x-w/2,y-h/2,z],[x+w/2,y-h/2,z],[x+w/2,y+h/2,z],[x-w/2,y+h/2,z]],m)
  }
  stripe(x,y,z,w,l,m){
    this.face([[x-w/2,y,z-l/2],[x+w/2,y,z-l/2],[x+w/2,y,z+l/2],[x-w/2,y,z+l/2]],m)
  }
  // Curved ribbons of individually occupied cabins, with unlit bulkheads.
  windows(r,y,h,start,span,n,shift=0){
    const step=span/n
    for(let i=0;i<n;i++){
      const a=start+(i+.12)*step,b=a+.726*step
      const phase=(i+shift)*37%23
      const color=phase<4?carbon:phase<9?warmWindow:phase<14?blueWindow:phase<18?ice:cream
      const p=(t,k)=>[Math.sin(t)*r,y+h*k,Math.cos(t)*r]
      this.face([p(a,0),p(a,1),p(b,1),p(b,0)],color)
    }
  }
}

// Paired struts meet the feed at the focus of a tilted parabolic reflector.
// The back is ribbed so the telescope also reads in the overhead camera.
export function dish(g,x,y,z,r,tilt){
  g.box(z,y+r*.188,r*1.19,r*.448,r*1.13,steel,x,.071)
  for(const s of sides){
    g.box(z,y+r*.564,.111,r*.916,.204,rail,x+s*r*.367)
    g.rod([x+s*r*.367,y+.073,z-.27],[x+s*r*.367,y+.724*r,z],.067,alloy)
  }
  g.place(x,y+.94*r,z,()=>{
    g.turn([[.04,0],[.47,.064],[.854,.242],[1,.367],[1,.412],[.842,.327],
      [.502,.162],[.047,.079]],ivory,0,TAU,24)
    g.rim(.986,.397,.051,.059,copper,0,TAU,24)
    g.cylinder(-.076,.169,.244,.254,rail,12)
    g.cylinder(.99,.104,.067,.237,steel,8)
    g.cylinder(1.109,.071,.059,.059,amber,8)
    for(let i=0;i<8;i++){
      const a=i*TAU/8,u=Math.cos(a),v=Math.sin(a)
      g.rod([u*.15,-.054,v*.15],[u*.954,.301,v*.954],.051,steel)
      if(i%2===0)g.rod([u*.931,.371,v*.931],[u*.042,.931,v*.042],.031,graphite)
    }
  },{pitch:tilt,sx:r,sy:r,sz:r})
}

export function observatory(g){
  // Three inhabited decks around the lift spindle. The air gap under the
  // outward-sloping bridge roof throws a deep shadow across the windows.
  g.frame(0)
  g.turn([[1.64,2.77],[2.046,3.051],[2.178,3.147],[2.196,3.28],
    [1.706,3.348],[1.529,3.121]],graphite,0,TAU,64)
  g.rim(2.173,3.179,.089,.064,copper,0,TAU,64)
  g.turn([[1.758,3.239],[2.039,3.263],[2.137,3.57],[1.525,3.611]],glass,0,TAU,64)
  g.turn([[1.48,3.492],[2.197,3.561],[2.212,3.642],[2.057,3.753],
    [1.351,3.792],[1.243,3.611]],alloy,0,TAU,64)
  g.rim(1.46,3.801,.204,.096,graphite,0,TAU,64)
  g.rim(1.577,3.83,.039,.043,ice,0,TAU,64)
  g.windows(2.091,3.33,.059,0,TAU,96)
  g.windows(2.128,3.451,.069,0,TAU,96,5)
  g.rim(1.897,-2.139,.43,.326,graphite,0,TAU,48)
  g.windows(2.128,-2.183,.12,0,TAU,72,2)
  g.rim(1.48,-4.986,.261,.231,steel,0,TAU,40)
  g.rim(1.422,-5.367,.17,.092,amber,0,TAU,40)
  g.cylinder(-5.861,1.263,1.634,.65,rail,32)
  for(let i=0;i<16;i++){
    const a=TAU*i/16
    g.frame(a)
    g.rod([0,3.248,2.067],[0,3.594,2.187],.073,steel)
    g.box(1.89,3.759,.571,.149,.473,i%4?ivory:ochre,0,.06)
    g.stripe(0,3.838,1.928,.293,.05,i%3?rail:carbon)
    g.box(1.755,3.834,.289,.104,.162,rail,0,.027)
    g.stripe(0,3.89,1.752,.214,.054,i%4===0?amber:alloy)
    g.rim(1.259,3.874,.179,.098,i%2?steel:copper,.019,.358,5)
    g.box(1.616,-3.883,.241,1.721,.326,i%2?steel:rail)
    g.box(1.768,-3.679,.127,1.12,.096,i%4?alloy:copper)
    g.box(1.47,-5.582,.176,.687,.217,i%2?graphite:steel)
    if(i%2)continue
    g.box(2.224,3.231,.356,.666,.381,rail,0,.063)
    g.box(2.412,3.259,.267,.429,.093,i%4?ochre:ivory)
    g.box(2.457,3.326,.185,.073,.064,i%4?bay:amber)
    g.rod([0,2.726,1.549],[0,3.047,2.31],.144,alloy)
  }
  for(const i of [0,2,4,6]){
    g.frame(TAU*i/8)
    // The large instruments look away from the centre along the free
    // cardinal axes. Power wings travel above the rings on the diagonals.
    g.box(2.389,3.504,.69,.216,1.18,rail,0,.049)
    g.box(2.659,3.653,.57,.153,.562,ochre,0,.047)
    if(i%4===2)dish(g,0,3.691,2.634,.786,.963)
    else{
      for(const s of sides)g.rod([.226*s,3.676,2.719],[0,4.621,2.499],.079,alloy)
      g.box(2.509,4.158,.151,1.001,.221,rail)
      g.box(2.51,4.75,.253,.36,.252,ivory)
      g.box(2.51,5.213,.049,.703,.05,steel)
      g.box(2.51,5.565,.087,.1,.085,beacon)
      for(let j=0;j<3;j++)g.box(2.51,4.681+.095*j,.54-j*.119,.041,.102,graphite)
    }
  }
  g.frame(0)
  // Service collars around the transmission crown and an optical beacon.
  g.turn([[.469,4.091],[.885,4.127],[.819,4.489],[.386,4.637]],glass,0,TAU,48)
  g.windows(.897,4.203,.103,0,TAU,48,4)
  for(const [r,y,w,h,m] of [[1.145,3.934,.143,.074,ivory],[1.041,4.051,.175,.081,copper],
    [.914,4.158,.168,.109,steel],[.88,4.428,.22,.123,graphite],[.871,4.52,.191,.094,ivory],
    [.731,4.609,.127,.079,ochre],[.654,4.657,.141,.118,rail],[.558,4.739,.119,.067,bay]]){
    g.rim(r,y,w,h,m,0,TAU,48)
  }
  g.cylinder(4.65,.535,.507,.213,graphite,36)
  g.cylinder(4.791,.453,.306,.15,glass,36)
  g.cylinder(4.891,.317,.264,.073,ice,36)
  for(let i=0;i<8;i++){
    g.frame(i*Math.PI/4)
    g.box(.851,4.436,.103,.518,.139,rail)
    g.box(.732,4.683,.143,.122,.255,i%2?steel:ivory)
  }
}

// The cantilever is high enough for all eight terminals to pass beneath
// it. Upper rails and wiring leave the central web open to the sky.
export function powerBoom(g,r,y){
  const length=(r+.87-1.42)/9
  g.box(1.359,y,.797,.522,.829,graphite,0,.081)
  g.box(1.636,y+.185,.866,.251,.277,steel,0,.039)
  for(const s of sides){
    g.rod([s*.302,y-.846,1.185],[s*.224,y-.107,2.334],.121,alloy)
    g.box(6.43,y+.107,.079,.117,10.31,s<0?alloy:steel,s*.224)
    g.box(6.429,y-.093,.091,.112,10.25,rail,s*.224)
    g.box(6.519,y+.088,.045,.064,10.2,copper,s*.304)
  }
  for(let j=0;j<9;j++){
    const z=1.42+length*(j+.5)
    const side=j%2===0?1:-1
    g.brace(z,y+.089,side*.236,-side*.236,length,.032,ivory)
    g.brace(z,y-.048,-side*.229,side*.229,length,.027,steel)
    g.box(z+.5*length,y+.02,.61,.336,.122,rail)
    g.box(z+.5*length,y+.214,.269,.053,.091,j%3===2?amber:alloy)
    if(j%3!==1)continue
    g.box(z,y+.058,.761,.513,.66,graphite,0,.076)
    g.box(z,y+.326,.658,.177,.634,ochre,0,.057)
    g.stripe(0,y+.417,z,.497,.222,rail)
    g.stripe(0,y+.42,z,.251,.066,j===4?ice:cream)
  }
  g.box(r+1.053,y,.51,.407,1.018,rail,0,.092)
  g.box(r+2.974,y,.217,.334,5.074,graphite)
  g.box(r+3.15,y+.197,.156,.076,4.72,copper)
  for(const s of sides){
    g.place(s*.321,y,r+3.324,()=>{
      // Split the blanket at its hinge. The gold bus and cell rows continue
      // across each articulated leaf without following the world XZ axes.
      for(let j=0;j<6;j++){
        const z=(j-2.5)*.641
        g.box(z,0,.438,.213,.176,alloy,s*.051)
        g.box(z,0,2.699,.102,.576,foil,s*1.662)
        g.box(z+.303,.006,2.825,.126,.054,j===2?ochre:steel,s*1.681)
        g.stripe(s*1.66,.056,z,.032,.567,alloy)
        g.stripe(s*.453,.055,z,.086,.573,copper)
        g.box(z,.018,.138,.162,.258,steel,.221*s)
      }
      for(const k of [-1,1]){
        g.box(k*1.951,0,2.849,.152,.089,alloy,1.66*s)
        g.box(k*1.874,.026,.192,.148,.172,ochre,3.016*s)
        g.box(k*1.874,.121,.096,.056,.089,amber,3.016*s)
        g.rod([.123*s,-.107,0],[2.921*s,-.054,k*1.855],.049,steel)
      }
      for(const x of [.26,3.062])g.box(0,0,.054,.161,3.914,rail,x*s)
      g.box(0,-.07,.093,.098,3.652,alloy,s*1.674)
    },{roll:s*.132})
    for(const z of [r+1.471,r+3.34,r+5.194])g.place(s*.281,y,z,()=>{
      g.cylinder(0,.177,.177,.58,steel,10)
      g.cylinder(.175,.19,.19,.089,ochre,10)
      g.cylinder(.287,.126,.126,.066,graphite,10)
    },{roll:-s*Math.PI/2})
  }
  g.box(r+5.461,y,.431,.395,.41,steel,0,.088)
  g.box(r+5.461,y+.212,.214,.072,.234,ice)
}

// A transfer loop joins the inhabited arcs. It belongs to that ring's
// geometry, so its clamps, guide lamps and shadow move as one assembly.
export function transferLoop(g,r,y,main){
  g.frame(0)
  const radius=r-(main?1.526:1.242),n=main?144:112
  g.turn([[radius-.132,y-.149],[radius+.137,y-.154],[radius+.155,y+.074],
    [radius+.047,y+.162],[radius-.15,y+.093]],rail,0,TAU,n)
  g.rim(radius-.155,y+.009,.035,.068,main?path:amber,0,TAU,n)
  g.rim(radius+.062,y+.158,.046,.045,alloy,0,TAU,n)
  if(main)g.rim(radius-.396,y-.107,.069,.062,copper,0,TAU,n)
  for(let k=0;k<32;k++){
    g.frame(k*TAU/32)
    if(k%4===0)continue
    if(k%4===2){
      g.box(radius,y+.036,.864,.361,.562,graphite,0,.069)
      g.box(radius,y+.245,.686,.157,.394,k%8===2?ivory:ochre,0,.037)
      g.stripe(0,y+.327,radius,.455,.144,rail)
      g.stripe(-.104,y+.331,radius,.131,.082,path)
    }else{
      g.box((radius+r)*.5,y,.183,.201,r-radius,steel)
      g.box(radius,y,.212,.451,main?.96:.571,graphite)
      g.box(radius,y+.226,.181,.067,.399,k%3?alloy:amber)
    }
  }
}

export function conduitRack(g,z,y,d,x,i){
  g.place(x,y,z,()=>{
    g.cylinder(0,.167,.166,d,graphite,10)
    g.cylinder(0,.142,.143,d*1.056,alloy,10)
    g.cylinder(0,.175,.174,d*.69,i%2?copper:ivory,10)
    for(const s of sides)g.cylinder(s*d*.332,.187,.187,.053,rail,10)
  },{pitch:Math.PI/2})
  g.stripe(x,y+.177,z,.087,d*.461,rail)
  g.stripe(x,y+.18,z-.122,.053,.081,i%2?cream:amber)
}

// The end faces of the partial arcs carry airlocks and wraparound armour.
// The hatch is perpendicular to the arc tangent, not the viewer.
export function bulkhead(g,r,y,side){
  g.place(0,y,r,()=>{
    g.box(.029,-.037,1.329,1.119,.174,rail,0,.086)
    g.box(.133,-.068,1.16,.946,.187,steel,0,.117)
    g.box(.236,-.041,.803,.756,.071,carbon,0,.062)
    g.place(0,-.059,.286,()=>{
      g.cylinder(.026,.347,.31,.117,alloy,12)
      g.cylinder(.093,.246,.234,.041,graphite,12)
      g.cylinder(.128,.151,.151,.061,copper,8)
    },{pitch:Math.PI/2})
    for(const s of sides){
      g.box(.183,-.023,.093,.811,.184,ochre,s*.493)
      g.pane(.491*s,.017,.281,.055,.34,ice)
    }
    g.pane(0,.337,.281,.423,.066,amber)
  },{yaw:side*Math.PI/2})
}

export function district(g,r,y,w,h,i,main){
  const type=i%8
  const height=h-y
  // A splayed two-storey window band breaks up the silhouette of the rim.
  const span=.081
  g.turn([[r+.825,y-.26],[r+1.011,y-.056],[r+1.049,y+.33],
    [r+.833,y+.417]],glass,-span/2,span,3)
  g.windows(r+1.054,y+.166,.075,-span*.48,span*.96,main?6:4,i)
  g.windows(r+1.031,y+.014,.054,-span*.48,span*.96,main?6:4,i+3)
  g.rim(r+.997,y+.351,.234,.091,i%5===0?ochre:alloy,-span*.5,span,3)
  g.box(r+.992,y+.153,.065,.349,.181,rail,-w*.41)
  g.box(r-.804,y-.01,.114,1.214,.247,i%2?alloy:steel,-w*.401)
  g.pane(w*.182,y+.352,r+1.118,.214,.053,i%3?ice:amber)
  if(type===2||type===6){
    // Recessed lift tops with exposed tanks between the housings.
    g.box(r+.069,h+.097,w*.839,.258,.89,graphite,0,.057)
    for(const s of sides){
      conduitRack(g,r+.045,h+.286,.739,w*.218*s,i+(s+1)/2)
      g.box(r+.5,h+.168,w*.31,.203,.114,steel,w*.223*s)
    }
    g.box(r-.379,h+.303,w*.791,.283,.155,rail)
    g.stripe(0,h+.449,r-.39,w*.579,.07,amber)
  }else if(main&&type%3===0){
    g.box(r+.098,h+.227,w*.85,.591,.903,rail,0,.091)
    g.box(r+.11,h+.514,w*.81,.286,.682,glass,0,.046)
    for(let j=0;j<5;j++)g.pane(w*(j-2)*.134,h+.511,r+.457,.083,.109,j%3?cream:blueWindow)
    g.box(r+.084,h+.729,w*.871,.159,.788,ivory,0,.047)
    g.stripe(0,h+.812,r+.103,w*.52,.31,graphite)
    for(const s of sides)g.stripe(s*.17,h+.819,r+.081,.032,.233,copper)
    g.box(r-.31,h+.73,.093,.572,.099,steel,-.27)
    g.box(r-.31,h+1.039,.075,.062,.08,beacon,-.27)
  }else{
    const m=i%5===1?ochre:i%3?alloy:steel
    g.box(r+.04,h+.104,w*.819,.273,.782,m,0,.096)
    g.stripe(0,h+.244,r+.108,w*.531,.42,graphite)
    for(let j=0;j<4;j++)g.stripe(0,h+.25,r-.046+j*.095,w*.449,.046,j===1?steel:rail)
    g.box(r-.28,h+.221,w*.785,.207,.191,rail)
    g.stripe(0,h+.329,r-.281,w*.312,.081,i%4===3?ice:amber)
  }
  if(!main||height<.9)return
  // External storage pods hang on the unlit side of the inhabited ring.
  g.box(r-.04,y-.775,.642,.47,.904,graphite,0,.062)
  g.box(r+.24,y-.969,.55,.272,.726,i%3?steel:ochre,0,.061)
  g.pane(0,y-.961,r+.606,.358,.054,amber)
}

// Large painted yard code on the passenger roof. The strokes and
// adjacent warning strips share the terminal mesh and its lighting.
function portCode(g,r,y){
  const line=(a,b)=>{
    const dx=b[0]-a[0],dz=b[1]-a[1],f=.044/Math.hypot(dx,dz)
    const p=(q,s)=>[q[0]+dz*f*s,y,r+q[1]-dx*f*s]
    g.face([p(a,-1),p(a,1),p(b,1),p(b,-1)],ivory)
  }
  for(const path of [
    [[-.466,.273],[-.466,-.273],[-.171,-.273],[-.078,-.185],[-.078,-.076],[-.166,0],
      [-.077,.095],[-.077,.178],[-.169,.273],[-.466,.273]],
    [[-.466,0],[-.166,0]],
    [[.092,-.168],[.182,-.273],[.401,-.273],[.49,-.17],[.49,-.069],[.098,.219],[.098,.273],[.501,.273]]
  ])for(let i=1;i<path.length;i++)line(path[i-1],path[i])
}

export function landingBay(g,r,y){
  // The sill extends beyond the sealed back wall. Three successive
  // portal frames cast shadows on the floor and guide the shuttle in.
  g.box(r+1.296,y+.125,1.36,.864,.187,carbon)
  g.box(r+2.003,y-.311,1.782,.194,1.949,steel,0,.101)
  g.box(r+2.686,y-.248,1.386,.137,1.441,graphite,0,.068)
  g.box(r+1.839,y+.654,1.799,.253,1.691,ivory,0,.085)
  g.box(r+1.967,y+.784,1.32,.163,1.204,rail,0,.051)
  portCode(g,r+1.981,y+.871)
  g.pane(0,y+.627,r+2.694,1.133,.071,bay)
  g.pane(0,y+.339,r+1.398,.718,.054,cream)
  for(const s of sides){
    g.box(r+1.918,y+.111,.194,.836,1.228,rail,s*.772)
    g.box(r+2.732,y-.242,.184,.296,1.368,steel,s*.686,.042)
    g.box(r+2.988,y-.118,.149,.101,.822,ochre,s*.683)
    g.stripe(s*.652,y-.061,r+3.042,.057,.516,cream)
    g.stripe(s*.423,y-.167,r+2.792,.059,1.121,ochre)
    for(let j=0;j<3;j++){
      const z=r+1.535+j*.499
      g.box(z,y+.153,.174,.783,.122,j===2?ivory:steel,s*.691)
      if(s===1)g.box(z,y+.471,1.361,.094,.15,j===2?alloy:rail)
      g.pane(s*.696,y+.151,z+.067,.073,.496,j===1?amber:ice)
      g.rod([s*.63,y+.232,z],[s*.413,y+.474,z],.079,j===2?ochre:rail)
    }
    for(let k=0;k<7;k++){
      g.stripe(s*.346,y-.169,r+2.393+k*.141,.071,.077,k%3?path:ice)
    }
    for(let j=0;j<3;j++)g.brace(r+3.126+j*.081,y-.175,s*.211,s*.349,.083,.013,ivory)
    g.box(r+1.007,y+1.218,.188,.157,.476,copper,s*.554,.037)
    g.stripe(s*.554,y+1.299,r+1.008,.103,.24,amber)
  }
}
