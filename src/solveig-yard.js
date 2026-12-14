import {patch} from './deck-panels.js'

const night=0x0a142a,marine=[0x0b3d58,3],jade=[0x0d7285,3],steel=[0x435676,3]
const silver=[0x9fb9c8,3],pearl=0xd7edf0,ice=[0x36cfe9,1],frost=[0x67ffe3,1],iris=[0x9666ff,1]
const crystal=[0x10678e,2],sides=[-1,1]

// Swept, overlapping ceramic leaves. The two sides peak at different
// stations to leave a curved slot open above the buried conductor.
function feather(zone,rise=.25,tint=pearl){
  const {loft}=zone
  const spine=[[0,-.39,.11,.04],[.21,-.167,.7,.48],[.49,.031,.895,.81],
    [.721,.13,.791,1],[.888,.218,.46,.858],[1,.32,.052,.466]]
  const leaf=(offset,span,base,top,material,bevel)=>{
    loft(spine.map(([t,x,w,y])=>[t,x+w*offset,w*span,.075+y*rise*base,.116+y*rise*top]),material,bevel)
  }
  leaf(0,1,-.67,.518,night,.44)
  leaf(-.465,.435,-.06,.808,marine,.42)
  leaf(.515,.41,.012,1,tint,.46)
  leaf(.564,.081,.947,1.035,silver)
  leaf(-.779,.084,.435,.82,jade)
  leaf(-.131,.097,.38,.675,ice)
  for(let j=0;j<3;j++){
    const t=.263+j*.129,x=-.345+j*.047,h=.108+rise*(.58+j*.128)*.812
    loft([[t,x,.166,h-.043,h+.022],[t+.053,x+.009,.161,h-.018,h+.029]],j===2?iris:silver)
  }
}

function vanes(zone,count){
  const {loft,conduit}=zone
  loft([[0,-.172,.597,.037,.133],[.271,0,.918,.069,.182],
    [.803,.03,.866,.028,.167],[1,.42,.327,.061,.12]],night)
  const step=.734/count
  for(let i=0;i<count;i++){
    const v=.077+step*i,h=.21+.107*Math.sin((i+.36)*Math.PI/count)
    const m=i===0?pearl:i%3?jade:steel
    loft([[v,-.719,.091,.092,.179],[v+step*.413,-.353,.399,.104,h],
      [v+step*1.218,.36,.462,.123,h-.031],[v+step*1.824,.76,.077,.112,.18]],m,.42)
    loft([[v+step*.332,-.535,.153,.164,h+.011],[v+step*1.137,.28,.196,.148,h-.012],
      [v+step*1.422,.62,.109,.164,h-.061]],i===count-1?ice:silver)
  }
  conduit(-.813,.161,.789,.181,.027,silver)
  conduit(-.733,.17,.746,.179,.022,ice)
}

function crest(zone){
  const {stripAt,loft,fill}=zone
  loft([[0,0,.091,.049,.117],[.346,.021,.775,.039,.196],[.774,0,.891,.061,.221],
    [1,0,.26,.052,.16]],marine,.43)
  for(const s of sides){
    loft([[.139,s*.242,.065,.083,.157],[.47,s*.534,.232,.128,.264],
      [.806,s*.614,.277,.054,.311],[.974,s*.281,.087,.087,.197]],pearl,.37)
    loft([[.445,s*.239,.074,.154,.23],[.772,s*.235,.077,.116,.275],[.931,s*.109,.05,.146,.214]],jade)
    fill([[s*.5,.623],[s*.747,.712],[s*.767,.779],[s*.495,.689]],
      v=>.268+.047*(v-.47)/(.806-.47),steel)
  }
  stripAt(0,.082,.304,.835,.147,.232,crystal)
  stripAt(0,.047,.483,.783,.208,.244,frost)
}

// The optical stack is a series of annuli with a recessed convex lens.
// Model the six iris petals individually to alternate lit and dark facets.
export function lens(b,p,u,v,r){
  const [x,h,z]=p.seat([u,v])
  const location=(a,k)=>[x+Math.cos(a)*r*k,z+Math.sin(a)*r*k]
  const circle=(k,y)=>Array.from({length:36},(_,i)=>{
    const [x,z]=location(i*Math.PI/18,k)
    return [x,h+y,z]
  })
  b.weld(()=>{
    let ring=circle(.887,-.039)
    for(const [radius,height,material] of [[1.07,.147,steel],[1.032,.221,night],
      [.968,.271,silver],[.857,.295,marine],[.792,.211,steel],[.721,.182,ice],
      [.629,.201,night],[.544,.266,iris],[.503,.293,jade],[.338,.366,crystal],[.237,.391,ice]]){
      const next=circle(radius,height)
      b.connect(ring,next,material)
      ring=next
    }
    b.surface(ring,frost)
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3
      const sector=(u,v,r,s)=>[location(a+u,r),location(a+v,r),location(a+v+.329,s),location(a+u+.393,s)]
      b.plate(sector(.02,.741,1.085,.824),h+.348,.154,i%2?pearl:jade,.067)
      b.plate(sector(.109,.217,1.03,.856),h+.369,.053,i%2?marine:frost,.113)
    }
    b.lamps.push({x,y:h+.398,z,color:0x48b9ff,size:r*.37})
  })
}

// The receiver is split along its whole length. Both cheek pieces have
// an inner rail and individual, prismatic ribs tied into the mounting foot.
export function receiver(b,p,u,v,span,width,rise){
  const [x,y,z]=p.seat([u,v])
  const stations=[[-1,.047,.07],[-.541,.524,.294],[-.097,.91,.73],[.24,1,1],
    [.508,.847,.91],[.832,.48,.579],[1,.071,.134]]
  b.weld(()=>{
    const curve=(offset,w,bottom,top,mat,bevel=.39)=>{
      b.shell(x,stations.map(([t,k,h])=>[z+span*t,width*w*k,y+.044+bottom*rise*h,
        y+.142+top*rise*h,width*k*offset]),mat,bevel)
    }
    curve(0,1.046,-.541,.376,night)
    curve(0,.196,.046,1.071,crystal)
    curve(0,.069,.734,1.09,frost)
    for(const s of sides){
      curve(.607*s,.399,-.036,.966,pearl,.469)
      curve(.745*s,.219,.369,.99,jade)
      curve(.308*s,.071,.576,1.002,ice)
      for(let i=1;i<stations.length-1;i++){
        const [t,k,h]=stations[i]
        const xx=x+width*k*s*.924
        b.box(xx,y+rise*.36*h+.127,z+span*t,width*.193,rise*h*.71,span*.112,steel)
        b.box(xx,y+rise*.716*h+.127,z+span*t,width*.217,.051,span*.069,i%2===0?iris:silver)
      }
    }
    b.lamps.push({x,y:y+.16+rise*1.09,z:z+span*.24,color:0x2defff,size:.074+rise*.129})
  })
}

export function solveigDeck(b,p){
  const fit=(i,a,c,u,w,build)=>b.weld(()=>build(patch(b,p.strips[i],a,c,u,w)))
  const bow=(a,c,w=.741)=>fit(0,a,c,0,w,crest)
  const foil=(i,a,c,s,height,u=0,w=.885,coat=pearl)=>fit(i,a,c,s*u,s*w,z=>feather(z,height,coat))
  const gills=(i,a,c,s,n,u=0,w=.78)=>fit(i,a,c,s*u,s*w,z=>vanes(z,n))
  // The raised signal crowns are confined to the centreline. Forks have
  // separate outer relay fins even where their projected edges overlap.
  switch(p.id){
    case 'SS1':bow(.053,.219);gills(0,.486,.829,1,5);break
    case 'SS2':bow(.021,.162);lens(b,p,0,8,.351);break
    case 'SS3':bow(.019,.129);break
    case 'FS4':bow(.025,.239);break
    case 'FS5':bow(.057,.209);break
    case 'CS6':bow(.057,.232);break
    case 'CS10':bow(.055,.352);break
    case 'CS20':bow(.016,.259,.668);break
    case 'LS30':bow(.057,.229);break
    case 'LS40':bow(.019,.095);break
    case 'LS50':break
  }
  for(const s of sides){
    const i=s<0?1:2
    switch(p.id){
      case 'SS1':
        foil(i,.076,.98,s,.374,.339,.479)
        gills(i,.22,.67,s,5,-.305,.328)
        break
      case 'SS2':
        foil(i,.026,.559,s,.272)
        gills(i,.469,.748,s,5,.39,.462)
        foil(i,.767,.989,s,.332,-.112,.761,jade)
        break
      case 'SS3':
        foil(i,.06,.834,s,.331,-.391,.368)
        gills(i,.163,.739,s,7,.345,.495)
        foil(i,.496,.896,s,.229,.749,.204)
        break
      case 'FS4':
        foil(i,.053,.401,s,.326)
        gills(i,.636,.93,s,4)
        foil(0,.341,.827,s,.187,.721,.244)
        break
      case 'FS5':
        foil(i,.029,.354,s,.371)
        gills(i,.554,.797,s,5,.169,.597)
        foil(i,.535,.966,s,.272,.789,.188)
        break
      case 'CS6':
        foil(i,.131,.967,s,.539,.685,.247)
        gills(i,.492,.786,s,6,-.143,.473)
        foil(i+2,.108,.946,s,.217)
        break
      case 'CS10':
        foil(i,.084,.728,s,.237,.742,.191)
        gills(i,.539,.854,s,5,-.094,.577)
        foil(0,.324,.817,s,.271,.665,.218)
        break
      case 'CS20':
        foil(i,.08,.371,s,.239)
        gills(i,.629,.911,s,4)
        foil(i+2,.114,.898,s,.371)
        foil(0,.131,.719,s,.163,.771,.215)
        break
      case 'LS30':
        foil(i,.041,.223,s,.271)
        gills(i,.438,.788,s,7,.248,.519)
        foil(i+2,.069,.94,s,.311)
        foil(0,.521,.904,s,.304,.652,.246)
        break
      case 'LS40':
        foil(0,.289,.762,s,.404,.71,.248)
        gills(i,.21,.804,s,6,-.648,.266)
        foil(i+2,.451,.929,s,.353,-.454,.371)
        foil(i+4,.036,.93,s,.367)
        break
      case 'LS50':
        foil(i,.069,.353,s,.381)
        gills(i,.413,.691,s,6,-.181,.505)
        foil(i+2,.025,.88,s,.333)
        foil(i+4,.031,.967,s,.439,.59,.356)
        gills(i+4,.648,.922,s,4,-.224,.421)
        foil(0,.247,.875,s,.407,.701,.282)
        break
    }
  }
}
