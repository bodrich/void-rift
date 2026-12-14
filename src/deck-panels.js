import {inlay,panel,rect,sliceRows} from './patrol-plating.js'

const ink=0x0c1422,aluminium=[0xa8b5bd,3],seal=[0x29364a,3]
const sides=[-1,1]
const lerp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t)

// A working patch on a single pressure vessel. v spans its length and u is
// a fraction of the beam. Split long fittings at every change of rake.
export function patch(b,strip,start,end,offset=0,width=1){
  const rows=sliceRows(strip,start,end)
  const length=rows.at(-1)[0]-rows[0][0]
  const cuts=rows.slice(1,-1).map(q=>(q[0]-rows[0][0])/length)
  function at(u,v,h){
    const z=rows[0][0]+length*v
    const j=Math.min(rows.length-1,Math.max(1,rows.findLastIndex(q=>q[0]<z)+1))
    const a=rows[j-1],c=rows[j],t=(z-a[0])/(c[0]-a[0])
    const x=a[4]+(c[4]-a[4])*t,w=a[1]+(c[1]-a[1])*t
    const rise=typeof h==='function'?h(v):h
    return [x+w*(offset+width*u),a[3]+(c[3]-a[3])*t+rise,z]
  }
  function loft(path,m,bevel=.32){
    const stations=[]
    const append=([v,u,w,lo,hi])=>{
      const [x,y,z]=at(u,v,lo)
      stations.push([z,Math.abs(at(u+w,v,lo)[0]-x),y,y+hi-lo,x])
    }
    append(path[0])
    for(let i=1;i<path.length;i++){
      const a=path[i-1],c=path[i]
      for(const v of cuts)if(v>a[0]+.001&&v<c[0]-.001)append(lerp(a,c,(v-a[0])/(c[0]-a[0])))
      append(c)
    }
    b.shell(0,stations,m,bevel)
  }
  const stripAt=(u,w,l,r,y,top,m)=>loft([[l,u,w,y,top],[r,u,w,y,top]],m)
  const fill=(path,level,m)=>inlay(b,at,path,level,m)
  const bar=(u,v,x,y,level,m)=>fill(rect(u,v,x,y),level,m)
  const cover=(path,lo,hi,m,bevel)=>panel(b,at,path,lo,hi,m,bevel)
  const box=(u,v,x,y,lo,hi,m)=>cover(rect(u,v,x,y),lo,hi,m)
  // These conduits bend with the plating. Their local cross sections
  // remain circular even as the drawing tapers into the bow.
  function conduit(u,v1,v2,h,r,m,n=8){
    const stations=[v1,...cuts.filter(v=>v>v1&&v<v2),v2]
    let prev
    for(const v of stations){
      const [x,y,z]=at(u,v,h)
      const ring=Array.from({length:n},(_,i)=>{
        const a=(i+.5)*2*Math.PI/n
        return [x+r*Math.cos(a),y+r*Math.sin(a),z]
      })
      if(prev)b.connect(prev,ring,m)
      if(!prev||v===v2)b.surface(ring,m)
      prev=ring
    }
  }
  return {at,loft,stripAt,fill,bar,cover,box,conduit,length}
}

// Yard stencils are cut from paint, with no canvas, atlas or extra mesh.
// Coordinates are shared with their cover so the code stays on the slope.
const digits=[
  [[1,0],[4,0],[5,1],[5,6],[4,7],[1,7],[0,6],[0,1],[1,0]],
  [[.6,1.5],[2.9,0],[2.9,7]],
  [[0,1],[1,0],[4,0],[5,1],[5,2.8],[0,6.5],[0,7],[5,7]],
  [[0,0],[4,0],[5,1],[5,2.5],[4,3.5],[5,4.5],[5,6],[4,7],[0,7],null,[2,3.5],[4,3.5]],
  [[3,0],[0,4.4],[5.7,4.4],null,[4.3,0],[4.3,7]],
  [[5,0],[0,0],[0,3.4],[4,3.4],[5,4.4],[5,6],[4,7],[0,7]],
  [[4.8,0],[1,0],[0,1],[0,6],[1,7],[4,7],[5,6],[5,4.3],[4,3.3],[0,3.3]],
  [[0,0],[5,0],[5,1],[1.2,7]],
  [[1,0],[4,0],[5,1],[5,2.5],[4,3.5],[1,3.5],[0,2.5],[0,1],[1,0],
    null,[1,3.5],[0,4.5],[0,6],[1,7],[4,7],[5,6],[5,4.5],[4,3.5]],
  [[5,3.6],[1,3.6],[0,2.6],[0,1],[1,0],[4,0],[5,1],[5,6],[4,7],[.2,7]]
]
export function stencil(zone,id,level,material=ink,width=1){
  const code=String(Number(id.slice(2))).padStart(2,'0')
  const {at,length}=zone
  const centre=at(0,.5,0)[0],beam=at(1,.5,0)[0]-centre
  const unit=Math.min(.043,Math.abs(beam)*.079*width,length*.058)
  function xy(x,y){
    const v=.5+(y-3.5)*unit/length
    const mid=at(0,v,0)[0]
    return [(centre+x*unit-mid)/(at(1,v,0)[0]-mid),v]
  }
  for(let i=0;i<2;i++){
    const points=digits[code[i]]
    for(let j=1;j<points.length;j++){
      if(!points[j-1]||!points[j])continue
      const [x,y]=points[j-1],[a,c]=points[j]
      const mag=.53/Math.hypot(a-x,c-y)
      const u=(a-x)*mag,v=(c-y)*mag
      const shift=i*7-6
      zone.fill([xy(shift+x+v-u*.41,y-u-v*.41),xy(shift+a+v+u*.41,c-u+v*.41),
        xy(shift+a-v+u*.41,c+u+v*.41),xy(shift+x-v-u*.41,y+u-v*.41)],level,material)
    }
  }
}

export function louvres(zone,count,style,hot){
  const {loft,stripAt,box,bar}=zone
  const metal=style.yard==='solveig'?style.deck:aluminium
  stripAt(0,.932,.014,.986,.054,.167,ink)
  stripAt(0,.77,.041,.959,.132,.174,hot?style.lamp:seal)
  for(let j=0;j<count;j++){
    const v=.031+.94*j/count,step=.94/count
    loft([[v,0,.821,.144,.195],[v+step*.5,0,.823,.158,.258],
      [v+step*.636,0,.815,.191,.247]],hot?seal:[0x566577,3])
    box(-.742,v+step*.462,.742,v+step*.553,.228,.266,hot?[0xa95629,3]:aluminium)
  }
  for(const s of sides){
    stripAt(s*.859,.086,.011,.989,.042,.274,style.frame)
    stripAt(s*.862,.039,.107,.896,.238,.287,metal)
    for(const v of [.073,.8]){
      box(s*.769,v,s*.997,v+.091,.178,.296,seal)
      bar(s*.817,v+.017,s*.949,v+.067,.301,v<.5?metal:style.window)
    }
  }
}

export function hatch(zone,paint,top,id){
  const {loft,box,bar}=zone
  loft([[0,0,.69,.033,top-.016],[.19,0,.96,.05,top-.016],[.81,0,.96,.05,top-.016],
    [1,0,.65,.033,top-.016]],ink)
  loft([[.054,0,.6,top-.053,top],[.174,0,.856,top-.053,top],[.919,0,.856,top-.053,top]],paint)
  if(id)stencil(zone,id,top+.006)
  else for(let j=0;j<4;j++)box(-.55,.244+j*.141,.55,.322+j*.141,top-.018,top+.024,j===3?seal:ink)
  for(const s of sides){
    bar(s*.737,.27,s*.791,.74,top+.007,seal)
    for(const v of [.11,.815])box(s*.22,v,s*.53,v+.07,top-.025,top+.025,aluminium)
  }
}
