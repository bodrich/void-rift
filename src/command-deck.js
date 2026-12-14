// Command modules sit on the same stations as the original bridge seats.
// The screens are cut into the visor, including on the two rear quarters.
const steel=[0x516175,3],rim=[0x9cabb4,3],black=0x0a1220,seal=[0x253246,3]
const amber=[0xff9a36,1],ice=[0x56d2ff,1],ivory=0xe3dfd0,copper=[0xbc6835,3]
const sides=[-1,1]
const shapes={
  atlas:[[.62,-1],[1,-.56],[1,.53],[.67,.96]],
  solveig:[[.055,-1.27],[.72,-.73],[1,-.21],[.88,.49],[.45,.94],[.18,1.03]],
  cinnabar:[[.51,-1.03],[1,-.54],[.965,.17],[.81,.79],[.47,.97]]
}

function visor(b,lower,upper,style,fine){
  if(!fine)return b.connect(lower,upper,style.glass)
  for(let i=0;i<lower.length;i++){
    const j=(i+1)%lower.length
    const w=Math.hypot(upper[j][0]-upper[i][0],upper[j][2]-upper[i][2])
    const count=Math.ceil(w/.232)
    const point=(u,v)=>lower[i].map((a,k)=>(a+(lower[j][k]-a)*u)*(1-v)+
      (upper[i][k]+(upper[j][k]-upper[i][k])*u)*v)
    const pane=(l,r,y,h,m)=>b.surface([point(l,y),point(r,y),point(r,h),point(l,h)],m)
    for(let n=0;n<count;n++){
      const l=(n+.068)/count,r=(n+.932)/count
      pane(n/count,l,0,1,seal)
      pane(l,r,0,.091,black)
      pane(l,r,.091,.23,(i+n)%4===2?style.glass:style.window)
      pane(l,r,.23,.95,style.glass)
      pane(l,r,.95,1,black)
      pane(r,(n+1)/count,0,1,seal)
    }
  }
}

export function commandDeck(b,p,style,fine){
  const [x,y,z]=p.bridgeSeat
  const small=p.classId==='scout',big=p.classId==='cruiser'
  const relay=style.yard==='solveig',forge=style.yard==='cinnabar'
  const half=shapes[style.yard],path=half.concat(half.map(([x,z])=>[-x,z]).reverse())
  const w=small?.43:big?.712:.557,d=small?.632:big?.891:.75
  // The smelter carries its bridge directly ahead of the port pedestal.
  const h=p.id==='CK6'?.691:small?.87:big?1.11:1
  const loop=(height,scale,offset=0)=>path.map(([u,v])=>[x+u*w*scale,
    y+h*height+(relay?.13:.041)*v,z+d*(v*scale+offset)])
  let ring=loop(-.124,.83)
  const band=(height,scale,m,offset)=>{
    const next=loop(height,scale,offset)
    b.connect(ring,next,m)
    ring=next
  }
  band(.134,1.107,style.frame)
  band(.172,1.087,steel)
  if(fine){
    band(.179,1.028,forge?copper:rim)
    band(.21,.96,black)
  }
  band(.248,.886,seal)
  const brow=loop(.477,relay?.735:.945,relay?.105:-.018)
  visor(b,ring,brow,style,fine)
  ring=brow
  band(.505,relay?.82:1.055,black,relay?.081:-.021)
  band(.552,relay?.8:1.045,forge?copper:rim,relay?.074:-.021)
  band(.638,relay?.607:.836,relay?style.side:forge?style.deck:ivory,.045)
  b.surface(ring,style.frame)
  if(!fine)return
  const box=(u,v,dy,width,length,rise,m)=>b.box(x+w*u,y+h*dy,z+d*v,w*width,h*rise,d*length,m)
  const shell=(u,rows,m)=>b.shell(x+w*u,rows.map(([v,span,lo,hi,shift=0])=>
    [z+d*v,w*span,y+h*lo,y+h*hi,w*shift]),m,.34)
  if(relay){
    shell(0,[[-.97,.042,.45,.513],[-.22,.487,.47,.767],[.28,.57,.49,.877],[1.19,.05,.47,.76]],style.glass)
    shell(0,[[-.68,.063,.523,.652],[.227,.146,.743,.93],[1.198,.039,.68,.819]],style.deck)
    shell(0,[[.063,.039,.84,.926],[.43,.067,.898,.944],[1.07,.032,.778,.856]],style.lamp)
  }else if(forge){
    shell(0,[[-.88,.57,.37,.602],[-.45,.735,.48,.713],[.72,.49,.44,.812]],style.deck)
    shell(0,[[-.55,.324,.576,.737],[.58,.396,.56,.843]],black)
    for(let j=0;j<5;j++)box(0,-.34+j*.177,.753+.016*j,.564,.097,.056,j===1?style.lamp:copper)
  }else{
    shell(0,[[-.59,.38,.568,.69],[-.29,.52,.597,.767],[.39,.55,.56,.774],[.78,.37,.47,.625]],ivory)
    box(.09,.18,.768,.734,.492,.054,seal)
    for(let j=0;j<3;j++)box(.087,.061+j*.131,.81,.539,.063,.037,j===1?amber:steel)
    box(-.611,.16,.657,.162,.774,.106,style.deck)
    for(const s of sides)box(s*.429,-.667,.655,.264,.068,.033,s<0?steel:ice)
  }
  for(const s of sides){
    if(relay){
      shell(.63*s,[[-.87,.038,.191,.391,-.226*s],[-.24,.156,.37,.647,.102*s],
        [.68,.119,.42,.876,.059*s],[1.12,.049,.32,.919,-.122*s]],style.deck)
      shell(.63*s,[[.12,.046,.625,.788,.087*s],[.959,.05,.744,.944,-.081*s]],style.lamp)
    }else if(forge){
      shell(.82*s,[[-.59,.087,.12,.28,.133*s],[.06,.177,.21,.668,.122*s],[.94,.113,.33,.98,-.11*s]],style.frame)
      shell(.82*s,[[.114,.11,.627,.74,.108*s],[.929,.094,.814,.997,-.111*s]],copper)
      box(s*.741,.864,.975,.091,.103,.088,style.lamp)
    }else{
      box(s*.97,.43,.349,.248,.312,.557,seal)
      box(s*.989,.409,.616,.212,.232,.11,rim)
      box(s*.994,.38,.697,.128,.14,.076,s<0?style.lamp:ice)
    }
    const u=relay?.549:forge?.741:.994
    b.lamps.push({x:x+s*w*u,y:y+h*(forge?.981:relay?.936:.697),z:z+d*(relay?.916:forge?.864:.38),
      size:(small?.11:.15)*(relay?.61:1),color:forge||relay||s<0?style.lamp[0]:ice[0]})
  }
  if(!small&&!relay){
    // An offset optical dome and a stepped aerial silhouette the roof.
    const u=x-w*.436,v=z+d*.31
    b.hub(u,y+.611*h,v,.147,.204,seal,12)
    b.hub(u,y+.811*h,v,.13,.048,rim,12)
    b.hub(u,y+.856*h,v,.092,.058,style.glass,12)
    b.hub(u,y+.913*h,v,.057,.019,forge?amber:ice,12)
    if(big){
      box(.463,.496,.741,.139,.19,.369,steel)
      box(.461,.49,1.031,.05,.064,.288,rim)
      box(.463,.493,1.162,.091,.082,.072,style.lamp)
    }
  }
}

// Only the stationary outer bearing is part of the hull. All details stop
// at the rotating assembly's mounting plane.
export function pedestal(b,[x,y,z],drives,style,fine){
  // A seat on top of a short nacelle stops at its collar. Extending it
  // all the way down to the keel would pierce the recessed throat.
  let foot=.035
  for(const [u,v,w,r] of drives){
    if(Math.abs(u-x)<.482+r*.69&&Math.abs(w-z)<.482+r*.32)foot=Math.max(foot,v+r*.77)
  }
  b.hub(x,foot,z,.482,y-.12-foot,style.frame,12)
  b.hub(x,y-.141,z,.51,.083,steel,16)
  b.hub(x,y-.062,z,.467,.063,black,16)
  if(!fine)return
  const ring=(height,r)=>Array.from({length:24},(_,i)=>{
    const a=(i+.5)*Math.PI/12
    return [x+r*Math.sin(a),y+height,z+r*Math.cos(a)]
  })
  let prev=ring(-.367,.479)
  for(const [h,r,m] of [[-.328,.543,steel],[-.21,.533,i=>i%3?seal:style.trim],[-.18,.552,rim],
    [-.138,.556,black],[-.115,.523,steel],[-.087,.545,i=>i%3===1?style.window:steel],[-.047,.522,rim],
    [-.029,.49,seal],[-.029,.462,black]]){
    const next=ring(h,r)
    b.connect(prev,next,m)
    prev=next
  }
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4
    const at=(k,r)=>[x+r*Math.cos(a+k),z+r*Math.sin(a+k)]
    b.plate([at(-.132,.482),at(.132,.482),at(.092,.595),at(-.092,.595)],y-.146,.328,i%2?style.frame:steel,.16)
  }
}
