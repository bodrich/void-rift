// The same pressure frames are built at both distances. Retain all
// apertures, sockets and emitters when stripping out close-up details.
const dark=0x131926,metal=[0x607086,3],graphite=[0x30394b,3],ceramic=0xb7b7bc
const wine=[0x831638,3],ruby=[0xff1042,1],amber=[0xffb14b,1],glass=[0x5e1537,2]
const sides=[-1,1]

function canopy(b,p){
  const [x,y,z]=p.bridgeSeat
  const small=p.classId==='scout',w=small?.35:.455,d=small?.67:.58
  b.shell(x,[[z-d,w*.55,y-.2,y+.12],[z,w,y-.15,y+.29],[z+d*.85,w*.85,y-.16,y+.22]],dark)
  b.shell(x,[[z-d*.93,w*.43,y+.03,y+.15],[z,w*.92,y+.12,y+.41],[z+d*.68,w*.77,y+.16,y+.27]],glass)
  b.shell(x,[[z-d*.5,w*.39,y+.27,y+.32],[z,w*.89,y+.31,y+.46],[z+d*.84,w*.84,y+.18,y+.29]],metal)
  b.box(x,y+.48,z,.078,.037,.29,ruby)
}

function plating(b,p,fine){
  for(const [i,rows] of p.strips.entries())b.weld(()=>{
    b.shell(0,rows,i===0?dark:graphite,.32)
    const c=i===0?metal:i>=p.plateCount?wine:[metal,graphite,wine][(i-1>>1)%3]
    b.shell(0,rows.map(([z,w,,h,x])=>[z,w*.83,h-.12,h+.066,x]),c,.31)
    if(i>=p.plateCount)return
    for(const s of sides){
      if(i&&Math.sign(rows[0][4])===-s)continue
      b.shell(0,rows.map(([z,w,,h,x])=>[z,Math.min(w*.105,.045),h+.021,h+.085,x+w*s*.68]),ruby)
    }
    if(!fine)return
    // Inset maintenance covers with a bright, worn latch at the trailing edge.
    for(let j=1;j<rows.length;j++){
      const [z,w,,y,x]=rows[j],a=rows[j-1]
      if(z-a[0]<.45||w<.3||a[1]<.22)continue
      const u=(z-a[0])*.15,dx=(x-a[4])*.15,t=(y-a[3])*.15
      b.shell(0,[[z-2*u,w*.47,y-2*t+.057,y-2*t+.085,x-2*dx],
        [z-u,w*.47,y-t+.057,y-t+.085,x-dx]],dark)
      b.box(x-dx,y-t+.096,z-u,Math.min(.22,w*.4),.027,.037,ceramic)
    }
  })
  b.weld(()=>canopy(b,p))
  for(const [x,y,z] of p.mounts)b.weld(()=>{
    b.hub(x,0,z,.47,y-.135,graphite,10)
    b.hub(x,y-.16,z,.5,.121,metal,12)
    b.hub(x,y-.05,z,.45,.05,dark,12)
  })
}

function galleries(b,p){
  if(p.classId==='scout')return
  const cruiser=p.classId==='cruiser'
  for(const side of sides){
    const rows=p.strips.slice(0,p.plateCount)
    const score=r=>r.at(-1)[0]-r[0][0]+(p.classId==='frigate'?0:side*r[0][4]*2)
    const path=rows.reduce((a,b)=>score(a)>score(b)?a:b)
    const n=cruiser?18:p.classId==='frigate'?11:8
    b.weld(()=>{
      for(let j=0;j<n;j++){
        const z=path[0][0]+(path.at(-1)[0]-path[0][0])*(.15+.72*j/n)
        const i=path.findIndex(a=>a[0]>=z)
        const a=path[i-1],c=path[i],f=(z-a[0])/(c[0]-a[0])
        const mix=k=>a[k]+(c[k]-a[k])*f
        const x=mix(4)+side*mix(1)
        for(let deck=0;deck<=(cruiser?1:0);deck++){
          const y=mix(2)+(mix(3)-mix(2))*(deck?.61:.42)
          b.box(x,y,z,.06,.055,.118,j%6===2?dark:j%7?ruby:amber)
        }
      }
    })
  }
}

// Hot copper and ceramic rings surround a recessed throat. The detachable
// ranges follow the combat part order: three main bells then four side jets.
function nozzle(b,x,y,z,r,sign,fine){
  const n=fine?16:8
  const ring=(d,u)=>Array.from({length:n},(_,i)=>{
    const t=i*2*Math.PI/n,c=r*u*Math.cos(t),a=r*u*Math.sin(t)
    return sign?[x+d*r*sign,y+a,z-c*sign]:[x+c,y+a,z+d*r]
  })
  b.piece(()=>{
    let end=ring(-1.42,1.03)
    const band=(depth,radius,paint)=>{
      const next=ring(depth,radius)
      b.connect(end,next,paint)
      end=next
    }
    band(-.63,1.2,metal)
    if(fine){
      band(-.5,1.2,0x996047)
      band(-.43,1.12,0x66334b)
      band(-.23,1.07,graphite)
    }
    band(.068,1.01,i=>i%3?metal:graphite)
    band(.068,.84,dark)
    band(.044,.77,ruby)
    band(-.24,.59,graphite)
    b.surface(end,[0xff3a2b,4])
  })
}
export function projectHull(b,p,fine){
  plating(b,p,fine)
  if(fine){
    galleries(b,p)
    b.weld(()=>details(b,p))
  }
  for(const [x,y,z,r] of p.drives){
    nozzle(b,x,y,z,r,0,fine)
    b.engines.push({x,y,z,r,color:0xff1333})
  }
  for(const [x,y,z,r] of p.rcs){
    const s=Math.sign(x)
    b.box(x-s*r*1.45,y,z,r*1.9,r*2.56,r*2.6,metal)
    nozzle(b,x,y,z,r,s,fine)
  }
}

function details(b,p){
  const {sx,zAt,id}=p
  // All detail coordinates below use the same drawing as the frames.
  // Sample a specific strip so that a diagonal brace follows its own skin.
  function trace(strip,f,across=.5,under=false){
    const rows=p.strips[strip],z=rows[0][0]+(rows.at(-1)[0]-rows[0][0])*f
    const end=Math.max(1,rows.findIndex(q=>q[0]>=z))
    const a=rows[end-1],c=rows[end],u=(z-a[0])/(c[0]-a[0])
    const mix=k=>a[k]+(c[k]-a[k])*u
    return [mix(4)+mix(1)*(across*2-1),under?mix(2)-.026:mix(3)+.086,z]
  }
  const repeat=(n,fn)=>{for(let i=0;i<n;i++)fn(i,i/(n-1))}
  const stud=([x,y,z],r)=>{b.hub(x,y-.046,z,r,.076,metal,8);b.hub(x,y+.03,z,r*.64,.04,dark,8)}
  const conduit=([x,y,z],r,d,paint)=>b.tube(x,y,z-d/2,z+d/2,r,r,paint,8)
  function slat(pt,w,h,d,paint){b.box(...pt,w,h,d,paint)}
  function rail(a,c,width,paint){
    const row=([x,y,z])=>[z,width,y-width,y+width,x]
    b.shell(0,[row(a),row(c)],paint,.34)
  }
  if(id==='S05')repeat(12,(i,t)=>{
    b.box((t-.5)*3.55,.23,zAt(-37),.29,.16,.38,i%4?ceramic:metal)
    b.box((t-.5)*3.55,.31,zAt(-36),.15,.019,.083,dark)
  })
  if(id==='S14')repeat(8,(i,t)=>slat(trace(0,.29+t*.19,.53),.75,.056,.077,i%2?dark:graphite))
  if(id==='F03'){
    rail(trace(1,.18),trace(1,.87),.058,ceramic)
    for(const f of [.38,.84])b.shell(0,[trace(1,f-.043),trace(1,f)].map(([x,y,z],i)=>
      [z,.12,y-.08,y+.16*i,x]),metal)
  }
  if(id==='F04')for(const x of [-1.37,0,1.37]){
    b.box(x,.34,zAt(-16),.58,.48,.11,dark)
    b.box(x,.37,zAt(-16)+.061,.38,.29,.04,graphite)
  }
  if(id==='F09'){
    const [x,y,z]=trace(0,.52)
    stud([x,y,z],.38)
    repeat(3,i=>stud([x+.27*Math.sin(i*2.09),y+.066,z+.27*Math.cos(i*2.09)],.077))
  }
  if(id==='F08')repeat(7,(i,t)=>rail(trace(2,.13,.26,true),trace(2,.48+t*.49,.86,true),.041,i%2?metal:ceramic))
  if(id==='C04')for(const strip of [1,2]){
    const [x,y,z]=trace(strip,.59,.19)
    stud([x,y,z],.29)
    for(const j of sides)b.box(x+.42,y+.05,z+j*.16,.74,.072,.056,metal)
  }
  if(id==='L05')for(let j=1;j<=3;j++){
    repeat(4+j,(i,t)=>{
      const point=trace(j,.42+.52*t,.68)
      slat(point,.68,.082,.153,i===j?ceramic:graphite)
      if(i===j)stud(point,.077*j)
    })
  }
  for(const s of sides){
    const strip=s<0?1:2,edge=s<0?.29:.71
    const point=(f,t=edge,under=false)=>trace(strip,f,t,under)
    if(id==='S01')repeat(15,(i,t)=>slat(point(.27+.47*t,1-edge),.33,.069,.087,i%5?dark:metal))
    if(id==='S02'){
      rail(point(.13,.5,true),point(.84,.5,true),.093,dark)
      for(const f of [.26,.72])slat(point(f,.5,true),.24,.23,.053,metal)
    }
    if(id==='S03'){
      const z=zAt(s===1?12:15)
      b.box(0,.323,z,2.33,.075,.073,0xb47245)
      repeat(5,(i,t)=>b.box((t-.5)*1.98,.34,z,.066,.092,.17,ceramic))
    }
    if(id==='S04')repeat(9,(i,t)=>slat(point(.12+t*.71),.32,.058,.19,i%3?glass:ceramic))
    if(id==='S06')repeat(8,(i,t)=>slat(point(.49+t*.29),.49,.07+i*.019,.087,i%2?graphite:metal))
    if(id==='S07')repeat(4,(i,t)=>{
      const f=s*(11+i*5.7)*sx
      rail([f,.14,zAt(-5)],[f+s*.36,.19,zAt(5)],.048,metal)
      stud([f,.26,zAt(-5)],.083)
    })
    if(id==='S08')repeat(4,(i,t)=>{
      const a=point(.32,.14+.72*t),c=point(.82,.14+.72*t)
      rail(a,c,.025+i*.008,metal)
      conduit(c,.032+i*.008,.11,dark)
    })
    if(id==='S10')for(const f of [.19,.58,.88])stud(point(f,.5),.14)
    if(id==='S11')for(const j of [0,2])repeat(7,(i,t)=>{
      const [x,y,z]=trace(strip+j,.33+t*.33,.5,true)
      b.hub(x,y-.055,z,.091,.083,i%2?graphite:dark,6)
    })
    if(id==='S12')repeat(11,(i,t)=>slat(point(.27+t*.49,.5,true),.65,.097,.106,i%2?0xb58254:graphite))
    if(id==='S13')for(const j of [0,2,4])repeat(4,(i,t)=>{
      const [x,y,z]=trace(strip+j,j===4?.77:.74,.5)
      b.box(x+s*(.11+i*.125),y-.11*t,z,.059,.123,.18+j*.05,metal)
    })
    if(id==='S15')repeat(12,(i,t)=>slat(trace(strip+2,.21+.55*t,edge),.36,.086,.234,i%3?metal:ceramic))
    if(id==='S16'){
      const [x,y,z]=point(.88,.5)
      stud([x,y,z],.27)
      repeat(10,i=>b.box(x+.24*Math.sin(i*.628),y+.071,z+.24*Math.cos(i*.628),.065,.046,.062,ceramic))
    }
    if(id==='F01')for(const k of [.29,.71])rail(point(.52,k,true),point(.96,k,true),.048,metal)
    if(id==='F05')repeat(5,(i,t)=>rail(point(.21+t*.43,.28),point(.29+t*.43,.75),.035,ceramic))
    if(id==='F06')for(const v of [-11,8]){
      const pos=[s*10*sx,.77,zAt(v)]
      conduit(pos,.194,1.33,metal)
      repeat(v<0?8:6,(i,t)=>b.box(pos[0],.93,pos[2]+1.12*(t-.5),.52,.09,.065,graphite))
    }
    if(id==='F07'){
      slat(point(.82,1-edge),.47,.13,.89,metal)
      repeat(6,(i,t)=>slat(point(.77+t*.11,1-edge),.35,.17,.06,0xffae2c))
    }
    if(id==='F10'){
      rail(trace(strip+2,.1,.5,true),trace(strip+2,.94,.5,true),.097,metal)
      for(const f of [.25,.78])slat(trace(strip+2,f,.5,true),.26,.21,.088,ceramic)
    }
    if(id==='C01'){
      const [x,y,z]=point(.28,1-edge)
      stud([x,y,z],.4)
      repeat(8,i=>b.hub(x+.36*Math.sin(i*.785),y,z+.36*Math.cos(i*.785),.055,.08,ceramic,6))
    }
    if(id==='C02')repeat(6,(i,t)=>{
      const x=s*(6+4*t*5)*sx,z=zAt(-25+12*t)
      b.shell(0,[[z,.21,.26,.47,x],[z+.93,.257,.35,.73,x+s*.37]],i%3?metal:graphite)
      b.box(x,.48,z+.09,.17,.039,.088,0xbb6938)
    })
    if(id==='C05')repeat(6,(i,t)=>slat(trace(strip+2,.82+t*.12),.43,.092,.106,i%2?metal:graphite))
    if(id==='C06')repeat(8,(i,t)=>slat(point(.09+t*.31,1-edge),.28,.19,.223,i%3?ceramic:metal))
    if(id==='C07'){
      b.box(s*.69,-.31,zAt(1),1.31,.29,.75,dark)
      repeat(10,(i,t)=>b.box(s*(.17+t),-.32,zAt(1),.036,.42,.85,metal))
    }
    if(id==='C08')for(const offset of [0,2]){
      const [x,y,z]=trace(strip+offset,.71,.52)
      for(const k of sides)b.hub(x+k*.23,y-.05,z,.072,.166,dark,8)
      b.box(x,y+.17,z,.82,.13,.49,ceramic)
    }
    if(id==='L01'){
      const a=point(.73,.51,true),c=trace(strip+2,.38,.51,true)
      rail(a,c,.106,metal)
      for(const f of [.1,.5,.9])slat(a.map((x,i)=>x+(c[i]-x)*f),.32,.26,.174,graphite)
    }
    if(id==='L03')repeat(5,(i,t)=>{
      const [x,y,z]=point(.25+.31*t,1-edge)
      b.box(x,y,z,.58,.22,.36,glass)
      b.box(x,y+.13,z,.62,.09,.39,metal)
    })
    if(id==='L04'){
      const [x,y,z]=point(.55,.5,true)
      b.box(x,y-.11,z,.8,.42,1.07,metal)
      repeat(6,(i,t)=>b.hub(x+.56*(t-.5),y-.92+i%3*.13,z,.033,.65,ceramic,6))
    }
    if(id==='L06'){
      repeat(7,(i,t)=>slat(point(.73+.19*t,.5,true),.35,.39,.124,i%2?metal:graphite))
      rail(point(.67,1-edge,true),point(.78,1-edge,true),.048,amber)
    }
    if(id==='S09'){
      b.hub(.52*s,.21,zAt(3+s*2),.145,.16,metal,10)
      b.hub(.52*s,.37,zAt(3+s*2),.089,.02,dark,8)
      b.shell(0,[[zAt(3+s*2),.041,.34,.411,.52*s],[zAt(6+s*2),.05,.38,.47,.42*s],[zAt(8),.07,.42,.5,0]],wine)
    }
    if(id==='F02'){
      const rows=p.strips[1+Number(s>0)]
      for(const t of [-1,1])b.shell(0,rows.map(([z,w,,h,x])=>[z,.055,h+.04,h+.143,x+t*w*.45]),ceramic)
      for(let i=-9;i<=10;i++)b.box(s*(1.855-i*i*.003),.63-i*i*.001,zAt(i+4),.31,.092,.055,i%3?dark:metal)
    }
    if(id==='C03'){
      for(const j of [-1,1])for(const a of [-1,1]){
        const x=(26+2*a)*sx*s,z=zAt(16*j)
        b.box(x,.85,z,.23,.42,.36,metal)
        b.box(x,1.07,z,.16,.06,.24,[0xe1ecff,1])
      }
    }
    if(id==='L02'){
      for(const [i,z] of [-20,-8,5,18].entries()){
        const x=(8+i*3.75)*sx*s,y=.96-i*.119
        b.box(x,y,zAt(z),.28,.19,.66,dark)
        for(const k of sides)b.box(x+k*.129,y+.07,zAt(z),.072,.131,.81,metal)
        b.box(x,y+.104,zAt(z),.096,.022,.26,amber)
      }
    }
  }
}

// Attach the role to one solid seat instead of spanning its open neighbours.
export function projectRole(b,role){
  if(role==='courier'){
    b.hub(0,0,0,.145,.17,metal,10)
    b.hub(0,.17,0,.105,.14,amber,10)
    return
  }
  if(role==='hauler'){
    b.box(0,-.12,0,.82,.36,1.7,graphite)
    for(let j=-1;j<=1;j++){
      const z=j*.56
      b.box(0,.25,z,.83,.44,.54,0xfa8124)
      b.box(0,.48,z,.45,.06,.26,dark)
      b.box(0,.511,z,.18,.038,.18,amber)
      for(const a of sides)b.box(0,.225,z+.21*a,.88,.53,.054,metal)
    }
    return
  }
  const white=[0xeffdff,1]
  if(role==='brace'){
    for(const s of sides){
      b.box(.37*s,.027,0,.073,.09,.63,white)
      for(const d of sides)b.box(.28*s,.03,.3*d,.24,.089,.08,amber)
    }
  }else if(role==='relay'){
    b.hub(0,.01,0,.081,.42,metal,8)
    for(let i=0;i<3;i++)b.box(0,.09+.15*i,.07,.43-i*.07,.09,.07,i===1?amber:white)
  }else{
    b.shell(0,[[-.38,.063,0,.07],[-.18,.11,0,.48],[.41,.09,0,.25]],metal)
    b.box(0,.41,-.08,.129,.099,.253,amber)
    for(const s of sides)for(const z of [-.19,0,.19])b.box(.22*s,.044,z,.092,.073,.144,white)
  }
}
