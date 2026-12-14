// The drawing is a set of independent longitudinal sections. A panel can
// turn a corner within one section, but must never close a fork or a bay.
const ink=0x0b1220,iron=[0x293548,3],nickel=[0x8797a2,3],ceramic=0xc7d3d7
const copper=[0xbf713d,3],wine=[0x60242e,3],jade=[0x135168,3]
const sides=[-1,1]

const mix=(a,b,t)=>a+(b-a)*t
const between=(a,b,t)=>a.map((x,i)=>mix(x,b[i],t))
export function sliceRows(rows,from,to){
  const z=t=>mix(rows[0][0],rows.at(-1)[0],t)
  const start=z(from),end=z(to)
  function at(pos){
    const i=rows.findIndex(r=>r[0]>=pos)
    if(i<=0)return i===0?rows[0]:rows.at(-1)
    const a=rows[i-1],c=rows[i]
    return between(a,c,(pos-a[0])/(c[0]-a[0]))
  }
  return [at(start),...rows.filter(q=>q[0]>start+.0001&&q[0]<end-.0001),at(end)]
}

// Some drawings end the skin at the *exit* plane of a recessed engine.
// Stop narrow pods on the bell's collar instead. On a swept wing the
// inner edge turns outboard around the socket and continues to the tip.
// Keep this local to the rendering loft, separate from the flight profile.
export function sternClearance(p){
  if(!['SA2','SS1','SS2','SS3','FS4','FS5'].includes(p.id))return p
  const strips=p.strips.slice()
  for(const index of [1,2]){
    if(p.id==='SA2'&&index===2)continue
    const [x,,z,r]=p.drives[index],seat=z-r*1.06
    const i=p.id==='SA2'?0:p.id==='SS1'?index+2:index
    const rows=strips[i]
    const top=sliceRows(rows,0,(seat-rows[0][0])/(rows.at(-1)[0]-rows[0][0]))
    if(p.id==='SA2'||p.id==='SS2'){
      const [,w,lo,h,cx]=top.at(-1)
      const sign=Math.sign(x),outer=cx+sign*w,inner=x+sign*r*1.08
      top.push([seat+.057,Math.abs(outer-inner)*.5,lo,h,(outer+inner)*.5])
      top.push(...rows.filter(([t,w,,,c])=>t>seat+.057&&sign*(c-inner)>=w))
    }
    strips[i]=top
  }
  return {...p,strips}
}

// Several front panels used to end exactly on the luminous face of a
// socket, producing alternating black and bright pixels on a fly-by.
// Recess the sheet behind the socket without moving the attachment.
export function bowClearance(p){
  const strips=p.strips.map((rows,i)=>{
    if(i>=p.plateCount)return rows
    const [z,w,lo,h,x]=rows[0]
    // The sail has a pointed centre with a socket on each sloping cheek.
    if(p.id==='CS6'&&i===0){
      const seat=p.bows[0][2]+.027
      return [rows[0],[seat,.33,-.225,.31,x],...rows.slice(1)]
    }
    const socket=p.bows.find(([u,,v])=>v>=z&&v-z<.2&&Math.abs(u-x)<w+.24)
    if(!socket)return rows
    return [[socket[2]+.079,w,lo,h,x],...rows.slice(1)]
  })
  return {...p,strips}
}

// Apply a cut-out plate to a sloped surface. The local normal direction is
// given by the last coordinate of 'at'. No polygons share a coplanar cap.
export function inlay(b,at,path,level,material){
  b.surface(path.map(([u,v])=>at(u,v,level)),material)
}
export function panel(b,at,path,lo,hi,material,bevel=.08){
  let x=0,y=0
  for(const [u,v] of path){x+=u/path.length;y+=v/path.length}
  const foot=path.map(([u,v])=>at(u,v,lo))
  const edge=path.map(([u,v])=>at(u,v,hi-(hi-lo)*.27))
  const top=path.map(([u,v])=>at(mix(u,x,bevel),mix(v,y,bevel),hi))
  b.connect(foot,edge,material)
  b.connect(edge,top,material)
  b.surface(top,material)
}
export const rect=(x1,y1,x2,y2)=>[[x1,y1],[x2,y1],[x2,y2],[x1,y2]]

// Divide a pressure frame into independent panels around the openings.
// Wide transverse beams carry more than one grille, each with its own lip.
function fascia(b,p,rows,style){
  const [z,w,lo,hi,x]=rows[0]
  if(w<.16||hi-lo<.215)return
  let bays=[[x-w*.883,x+w*.883]]
  for(const [u,,v] of p.bows){
    if(Math.abs(z-v)>.41)continue
    bays=bays.flatMap(([l,r])=>[[l,Math.min(r,u-.223)],[Math.max(l,u+.223),r]])
      .filter(([l,r])=>r-l>.139)
  }
  const ice=style.yard==='solveig',hot=style.yard==='cinnabar'
  for(const [l,r] of bays){
    const n=Math.ceil((r-l)/1.37)
    for(let j=0;j<n;j++){
      const width=(r-l)/n
      const at=(u,v,d)=>[l+(u+j)*width,mix(lo,hi,v),z-d]
      const shield=ice?[[.015,.537],[.306,.347],[.683,.347],[.985,.537],[.672,.761],[.317,.761]]:
        [[.017,.38],[.103,.149],[.91,.149],[.983,.35],[.934,.823],[.098,.823]]
      panel(b,at,shield,-.021,.049,ice?jade:hot?wine:nickel)
      if(width<.28){
        inlay(b,at,rect(.27,.441,.73,.57),.053,style.window)
        continue
      }
      if(ice){
        inlay(b,at,[[.18,.541],[.47,.406],[.82,.541],[.47,.598]],.054,style.lamp)
        continue
      }
      panel(b,at,rect(.108,.291,.905,.725),.035,.063,ink)
      const count=Math.max(2,Math.round(width/.141))
      for(let k=0;k<count;k++){
        const a=.159+.689*k/count
        if(hot)inlay(b,at,rect(a,.368,a+.57/count,.64),.066,k%3?copper:style.window)
        else panel(b,at,rect(a,.319,a+.368/count,.688),.056,.082,k===0?style.trim:iron)
      }
      if(width>.5){
        for(const a of [.132,.71])inlay(b,at,rect(a,.202,a+.151,.28),.054,hot?copper:style.window)
      }
    }
  }
}

// Exposed flanks get a dark continuous gallery, glazing, then a stepped
// rubbing strake. Every point follows the local keel, beam and sheer.
function gallery(b,at,len,height,style,phase){
  const {yard,frame,trim,glass,window}=style
  const ice=yard==='solveig',hot=yard==='cinnabar'
  const upper=ice?.73:.83
  const shield=ice?[[.01,.57],[.12,.52],[.97,.59],[.78,.88],[.24,.82]]:
    hot?[[.02,.61],[.12,.56],[.87,.56],[.98,.71],[.95,.86],[.08,.86]]:
      [[.01,.66],[.082,.59],[.94,.59],[.99,.82],[.013,.82]]
  panel(b,at,shield,-.087,.043,phase%3===0?trim:frame)
  if(len<.51||height<.28)return
  panel(b,at,[[.075,.33],[.96,.33],[.98,.47],[.93,.58],[.04,.58]],-.052,.029,ink)
  panel(b,at,[[.05,.29],[.18,.14],[.87,.14],[.96,.32]],-.089,.035,phase%4===1?iron:frame)
  const n=Math.min(9,Math.max(2,Math.round(len/.156)))
  const glassHeight=Math.min(.108,.062/height)
  for(let i=0;i<n;i++){
    const u=.113+.76*i/n,v=u+.56/n
    const live=(phase+i*3)%7
    const light=live<2?glass:live===4?[0xc99053,1]:window
    if(hot&&phase%2){
      panel(b,at,[[u,.36],[v,.36],[v+.077,.54],[u+.077,.54]],.023,.057,i%4===1?copper:iron)
    }else{
      inlay(b,at,rect(u,.47-glassHeight*.5,v,.47+glassHeight*.5),.033,light)
    }
  }
  if(len>.8){
    const v=upper-.127
    inlay(b,at,rect(.18,v,.46,v+.036),.047,ice?ceramic:hot?copper:nickel)
    if(!ice){
      for(let i=0;i<2;i++)panel(b,at,rect(.76+i*.066,.54,.797+i*.066,.79),-.018,.066,nickel)
    }
  }
}

function keel(b,at,style,phase,length){
  const hot=style.yard==='cinnabar'
  const trim=hot?wine:style.yard==='solveig'?jade:iron
  panel(b,at,[[-.62,.02],[.62,.02],[.71,.73],[.46,.97],[-.46,.97],[-.71,.73]],-.042,.062,trim)
  panel(b,at,[[-.5,.096],[.5,.096],[.356,.76],[-.356,.76]],.039,.095,phase%3===1?iron:style.frame)
  if(length<.42)return
  if(phase%2===1){
    for(const s of sides)inlay(b,at,rect(s*.48,.18,s*.368,.43),.099,s===1?nickel:style.trim)
    inlay(b,at,rect(-.205,.32,.205,.69),.099,ink)
    for(let i=0;i<4;i++)inlay(b,at,rect(-.171,.34+i*.079,.171,.38+i*.079),.103,i===0?style.window:iron)
  }else{
    panel(b,at,rect(-.16,.24,.16,.86),.046,.114,iron)
    inlay(b,at,rect(-.081,.33,.081,.731),.118,ink)
  }
}

// At a strip junction only plate the exposed wall. Splitting a long facet
// in metres instead of station count keeps capital ships at the same scale.
export function plateFlanks(b,p,style){
  for(const [i,rows] of p.strips.slice(0,p.plateCount).entries()){
    if(p.yard)b.weld(()=>fascia(b,p,rows,style))
    for(let j=1;j<rows.length;j++){
      const a=rows[j-1],c=rows[j]
      const length=c[0]-a[0],span=Math.hypot(length,c[4]-a[4])
      if(span<.18)continue
      const count=Math.max(1,Math.round(span/1.38))
      for(let k=0;k<count;k++){
        const left=between(a,c,k/count),right=between(a,c,(k+1)/count)
        const [z,w,base,h,x]=between(left,right,.5)
        if(w<.104||h-base<.144)continue
        const phase=i*13+j*5+k
        const covered=(u,y)=>p.strips.some((other,n)=>{
          if(n===i||z<=other[0][0]||z>=other.at(-1)[0])return false
          const t=other.findIndex(row=>row[0]>=z)
          const l=other[t-1],r=other[t]
          const [,w,lo,hi,x]=between(l,r,(z-l[0])/(r[0]-l[0]))
          return Math.abs(x-u)<w&&lo<y&&hi>y
        })
        b.weld(()=>{
          for(const s of sides){
            if(covered(x+s*(w+.026),mix(base,h,.58)))continue
            const side=(u,v,d)=>{
              const [z,w,lo,hi,x]=between(left,right,u)
              return [x+s*(w+d),mix(lo,hi,v),z]
            }
            const len=Math.hypot(length/count,right[4]-left[4]+s*(right[1]-left[1]))
            gallery(b,side,len,h-base,style,phase)
          }
          if(length/count>.24&&w>.22&&!covered(x,base-.034)){
            const bottom=(u,v,d)=>{
              const [z,w,lo,,x]=between(left,right,v)
              return [x+w*u,lo-d,z]
            }
            keel(b,bottom,style,phase,length/count)
          }
        })
      }
    }
  }
}

// A split heat shield disappears into the stern skin. Its retaining bands
// and inspection door stay with the ship if the actual engine is detached.
export function driveCasing(b,[x,y,z,r],style){
  const {frame,trim,window,yard}=style
  const ice=yard==='solveig',hot=yard==='cinnabar'
  const ring=(t,u,n=20)=>Array.from({length:n},(_,i)=>{
    const a=(i+.5)*Math.PI*2/n
    return [x+Math.cos(a)*r*u,y+Math.sin(a)*r*u,z+t*r]
  })
  b.weld(()=>{
    let prev=ring(-2.34,.86)
    for(const [depth,radius,m] of [[-1.81,1.15,frame],[-1.65,1.21,nickel],[-1.59,1.21,ink],
      [-1.17,1.25,i=>i%2?iron:frame],[-1.1,1.27,hot?copper:trim],[-.88,1.27,iron],[-.84,1.15,nickel]]){
      const next=ring(depth,radius)
      b.connect(prev,next,m)
      prev=next
    }
    const cowl=(path,coat)=>b.shell(x,path.map(([t,w,h])=>[z+t*r,w*r,y+.74*r,y+h*r]),coat,.37)
    cowl([[-2.86,.39,.94],[-1.77,.83,1.39],[-.94,.76,1.32],[-.712,.39,1.2]],ink)
    cowl([[-2.89,.31,1.08],[-1.79,.69,1.51],[-.96,.53,1.39],[-.75,.31,1.241]],trim)
    cowl([[-2.61,.19,1.23],[-1.77,.39,1.558],[-1.09,.29,1.449]],frame)
    for(let j=0;j<3;j++){
      const t=-1.742+j*.232
      b.box(x,y+r*(1.574-.036*j),z+r*t,.52*r,.096*r,.117*r,j===2?window:ink)
    }
    if(Math.abs(x)>r*1.6)b.lamps.push({x,y:y+r*1.548,z:z-r*1.278,size:r*.32,
      color:hot?0xff5f12:ice?0x41dfff:0x5ecfff})
    for(const s of sides){
      b.tube(x+s*r*.92,y+r*.79,z-r*2.09,z-r*.81,.113*r,.086*r,hot?copper:nickel,8)
      for(const a of [1.066,1.67])b.tube(x+s*r*.92,y+r*.79,z-r*(a+.166),z-r*a,.142*r,.146*r,frame,8)
      const fin=(t,w,h,d)=>[z+r*t,r*w,y+.17*r,y+r*h,s*r*d]
      b.shell(x,[fin(-2.51,.163,.46,.8),fin(-1.58,.221,.83,1.026),
        fin(ice?-.4:-.87,.121,ice?.98:.55,1.14)],hot?wine:frame,.37)
    }
  })
}
