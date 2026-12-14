import {patch,hatch} from './deck-panels.js'

const ink=0x0c1421,iron=[0x303b4e,3],alloy=[0x96a7b6,3],steel=[0x54667a,3]
const copper=[0xbd6534,3],ivory=0xe9e3d3,orange=0xf26012
const blue=[0x53ceff,1],amber=[0xff701e,1],red=[0xff2712,1]
const sides=[-1,1]

// Raised two-piece crash guard with a deep intake under the trailing lip.
function hood(zone,coat,sign){
  const {loft,stripAt,bar,box}=zone
  loft([[0,0,.45,0,.1],[.19,0,.87,.01,.158],[.7,0,.91,.01,.216],[1,0,.62,.01,.136]],iron)
  loft([[.034,0,.373,.07,.124],[.22,0,.74,.08,.261],[.56,0,.815,.117,.35],
    [.644,0,.74,.12,.344]],coat)
  stripAt(0,.67,.66,.93,.106,.218,ink)
  for(let i=0;i<4;i++){
    const v=.67+.068*i
    box(-.61,v,.61,v+.04,.143,.312-i*.02,i===3?alloy:steel)
  }
  for(const s of sides){
    loft([[.143,s*.53,.09,.073,.144],[.49,s*.81,.119,.091,.287],[.91,s*.734,.1,.084,.193]],alloy)
    bar(s*.424,.487,s*.59,.57,.359,sign===s?amber:ink)
    box(s*.589,.182,s*.777,.319,.073,.235,iron)
  }
  loft([[.128,0,.137,.101,.214],[.486,0,.149,.2,.348],[.604,0,.149,.233,.366]],iron)
  bar(-.081,.504,.081,.587,.372,sign<0?blue:amber)
}

function ram(zone,colour=orange){
  const {length,at,loft,box,stripAt,conduit}=zone
  const r=Math.min(.083,Math.abs(at(.8,.5,0)[0]-at(0,.5,0)[0])*.182)
  const h=.171+r*.47
  stripAt(0,.828,0,1,.02,.156,ink)
  for(const u of [-.53,0,.53]){
    const radius=u?r*.71:r
    conduit(u,.046,.95,h,radius,u?alloy:copper)
    conduit(u,.102,.35,h,radius*1.26,u?steel:colour)
    conduit(u,.31,.345,h,radius*1.37,iron)
    if(length>1.24){
      conduit(u,.677,.89,h,radius*1.27,iron)
      conduit(u,.68,.717,h,radius*1.39,alloy)
    }
  }
  for(const s of sides)loft([[.061,s*.842,.069,.057,h-.052],[.173,s*.795,.143,.065,h+.048],
    [.753,s*.792,.126,.092,h+.04],[.94,s*.798,.088,.056,h-.015]],colour)
  for(const v of [.016,.864]){
    box(-.962,v,.962,v+.119,.066,h+r+.063,steel)
    box(-.704,v+.012,.704,v+.094,h+r,h+r+.088,alloy)
    for(const s of sides)box(.744*s,v+.022,.872*s,v+.083,h+r+.02,h+r+.081,ink)
  }
}

// Narrow cross members carry depth in the transverse direction. A pair of
// continuous top rails and alternating diagonal ties join the two hulls.
function gantry(zone){
  const {box,cover,bar,stripAt}=zone
  for(const v of [.06,.743]){
    box(-.948,v,.948,v+.197,.05,.161,iron)
    box(-.812,v+.03,.812,v+.099,.087,.183,alloy)
    bar(-.54,v+.041,-.31,v+.092,.188,orange)
  }
  for(let i=0;i<6;i++){
    const u=(i-3)*.258,low=i%2?.199:.794,high=.993-low
    cover([[u-.044,low],[u+.044,low],[u+.321,high],[u+.23,high]],.093,.147,i%3?steel:copper)
  }
  for(const s of sides){
    stripAt(s*.607,.095,.039,.95,.081,.214,steel)
    box(s*.53,.24,s*.68,.71,.17,.24,orange)
    bar(s*.559,.282,s*.644,.419,.245,blue)
  }
}

function guardRail(zone,side,hot){
  const {loft,stripAt,box,bar,conduit}=zone
  stripAt(0,.78,0,1,.063,.147,iron)
  conduit(-side*.274,.047,.95,.154,.034,copper)
  loft([[.013,side*.36,.199,.053,.146],[.168,side*.36,.306,.05,.217],
    [.741,side*.36,.306,.053,.242],[.997,side*.36,.209,.065,.152]],hot?ivory:steel)
  for(let i=0;i<3;i++){
    const v=.094+i*.275
    box(-side*.829,v,-side*.173,v+.116,.117,.208,hot?steel:ivory)
  }
  bar(side*.197,.591,side*.461,.679,.249,ink)
  box(side*.07,.723,side*.67,.866,.068,.255,iron)
  box(side*.2,.731,side*.54,.834,.217,.283,hot?red:amber)
}

// Open-sided cable drum with two flanges, a copper winding and lift dogs.
function windlass(b,p,u,v,r){
  const [x,y,z]=p.seat([u,v])
  b.weld(()=>{
    b.hub(x,y-.062,z,r,.233,ink,16)
    b.hub(x,y+.153,z,r*.94,.09,alloy,16)
    b.hub(x,y+.236,z,r*.764,.173,copper,20)
    for(let j=0;j<3;j++)b.hub(x,y+.263+j*.053,z,r*.793,.022,iron,16)
    b.hub(x,y+.406,z,r*.931,.087,orange,16)
    b.hub(x,y+.493,z,r*.67,.028,ink,16)
    b.hub(x,y+.518,z,r*.43,.084,steel,8)
    b.hub(x,y+.602,z,r*.237,.027,blue,8)
    for(let j=0;j<8;j++){
      const a=j*Math.PI/4
      const at=(da,rad)=>[x+r*rad*Math.sin(a+da),z+r*rad*Math.cos(a+da)]
      b.plate([at(-.156,.941),at(.156,.941),at(.248,.63),at(-.248,.63)],y+.563,.096,j%2?ivory:iron)
      if(j%2)b.hub(x+Math.sin(a)*r*.79,y+.558,z+Math.cos(a)*r*.79,r*.058,.027,steel,6)
    }
  })
}

function lighthouse(b,p){
  const [x,h,z]=p.seat([0,-13])
  b.weld(()=>{
    b.hub(x,h-.15,z,.592,.361,iron,12)
    for(const [y,r,d,m] of [[.178,.56,.089,steel],[.262,.486,.117,orange],[.366,.462,.094,ink],
      [.424,.41,.078,alloy],[.488,.343,.467,amber],[.934,.398,.081,ink],
      [1.013,.449,.077,steel],[1.081,.333,.082,ivory],[1.16,.239,.086,iron],
      [1.233,.164,.098,blue]])b.hub(x,h+y,z,r,d,m,16)
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4,u=Math.cos(a),v=Math.sin(a)
      b.box(x+u*.373,h+.715,z+v*.373,.057,.472,.057,iron)
      b.box(x+u*.477,h+.328,z+v*.477,.126,.278,.135,i%2?steel:ivory)
      b.box(x+u*.453,h+.474,z+v*.453,.091,.062,.069,i%2?amber:ink)
      if(i%4===0){
        b.box(x+u*.519,h+.81,z,.063,.94,.081,alloy)
        b.box(x+u*.519,h+1.295,z,.079,.059,.085,red)
      }
    }
  })
}

export function atlasDeck(b,p){
  const fit=(i,from,to,fn,offset=0,width=1)=>b.weld(()=>fn(patch(b,p.strips[i],from,to,offset,width)))
  const code=(i,a,c,u=0,w=.68)=>fit(i,a,c,z=>hatch(z,ivory,.175,p.id),u,w)
  const cover=(i,a,c,u=0,w=.85)=>fit(i,a,c,z=>hatch(z,steel,.153),u,w)
  const pipe=(i,a,c,u=0,w=.71)=>fit(i,a,c,ram,u,w)
  const nose=(i,a,c,coat=ivory)=>fit(i,a,c,z=>hood(z,coat,Math.sign(p.strips[i][0][4])))
  const rails=(i,a,c,u=.741,w=.175)=>{
    for(const s of sides)fit(i,a,c,z=>guardRail(z,s,i>0),u*s,w)
  }
  const cross=(...indices)=>{
    for(const i of indices)fit(i,.021,.979,gantry)
  }
  switch(p.id){
    case 'SA1':
      nose(0,.016,.216)
      rails(0,.24,.647)
      code(0,.51,.634)
      break
    case 'SA2':
      nose(0,.016,.284)
      code(0,.297,.415,0,.82)
      pipe(0,.648,.901,.22,.68)
      rails(0,.292,.664,.858,.126)
      cross(2,3)
      nose(1,.019,.264,orange)
      rails(1,.266,.843)
      break
    case 'SA3':
      rails(0,.127,.803,.71,.186)
      code(0,.491,.619,-.421,.245)
      cover(0,.491,.619,.421,.245)
      break
    case 'FA4':
      nose(0,.009,.192)
      rails(0,.167,.563)
      pipe(0,.417,.596)
      code(0,.754,.883,0,.883)
      break
    case 'FA5':
      nose(0,.012,.204)
      cover(0,.457,.672,-.287,.403)
      code(0,.711,.857,-.553,.363)
      pipe(0,.634,.892,.163,.295)
      fit(0,.222,.715,z=>guardRail(z,1,true),.826,.133)
      cross(2,3)
      rails(1,.437,.895)
      pipe(1,.47,.601)
      break
    case 'CA6':
      nose(0,.007,.155)
      rails(0,.191,.706,.777,.156)
      code(0,.383,.444,0,.43)
      break
    case 'CA10':
      rails(1,.236,.72,.772,.165)
      code(1,.701,.819,0,.46)
      break
    case 'CA20':
      nose(0,.008,.106)
      rails(0,.323,.824,.821,.156)
      code(0,.563,.689,.23,.423)
      pipe(0,.732,.925,-.504,.31)
      nose(1,.012,.237,orange)
      cross(2,3)
      break
    case 'LA30':
      lighthouse(b,p)
      rails(0,.136,.528,.791,.172)
      code(0,.419,.502)
      break
    case 'LA40':
      cross(3)
      for(const s of sides)fit(0,.29,.969,z=>hood(z,steel,s),s*.66,.302)
      break
    case 'LA50':
      code(0,.487,.635,0,.416)
      break
  }
  for(const s of sides){
    const i=s<0?1:2
    switch(p.id){
      case 'SA1':
        nose(i,.025,.298,orange)
        pipe(i,.413,.812,0,.728)
        break
      case 'SA3':
        nose(i,.058,.32,orange)
        rails(i,.24,.634,.697,.176)
        pipe(i,.608,.875)
        break
      case 'FA4':
        fit(i,.38,.89,z=>guardRail(z,s,true),s*.768,.194)
        nose(i+2,.058,.383)
        break
      case 'CA6':
        rails(i,.281,.893,.767,.152)
        pipe(i,.398,.564)
        break
      case 'CA10':
        fit(0,.207,.907,z=>guardRail(z,s,false),s*.509,.086)
        fit(i+1,.051,.683,z=>guardRail(z,s,false),s*.116,.641)
        nose(i+1,.642,.971,orange)
        break
      case 'LA30':
        nose(i+3,.124,.51)
        pipe(i+3,.469,.897)
        rails(i,.29,.738,.777,.173)
        break
      case 'LA40':
        nose(i,.023,.196,orange)
        code(i,.367,.445,0,.684)
        rails(i,.255,.811,.811,.158)
        fit(i,.531,.618,z=>hood(z,orange,s))
        break
      case 'LA50':
        rails(i,.13,.871,.835,.151)
        fit(i,.36,.461,z=>guardRail(z,s,true),s*.496,.177)
        windlass(b,p,s*27,0,.445)
        fit(i,.368,.581,z=>guardRail(z,s,false),-s*.481,.118)
        fit(i+2,.13,.93,z=>guardRail(z,s,true),s*.697,.214)
        break
    }
  }
}
