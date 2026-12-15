import {t} from './i18n.js'
import {designs} from './patrol-designs.js'
import {chapterDesigns} from './chapter-designs.js'
import {engineLayout} from './systems.js'

// Shared sections for the near shell and the projected strips. Each row is
// [Z, half beam, keel Y, deck Y, lateral offset]. The bow is at negative Z.
export const patrolProfiles={
  scout:{
    core:[[-3.04,.14,-.1,.16],[-1.91,.58,-.38,.44],[-.28,.84,-.56,.57],[1.11,.78,-.51,.52],[2.17,.63,-.3,.38]],
    wing:[[-3.474,.046,.14,.26,3.29],[-2.05,.259,.21,.52,3.07],[-.8,.388,.33,.74,2.726],
      [.32,.449,.33,.79,2.295],[1.31,.48,.02,.62,1.64],[1.68,.349,-.05,.48,1.21]],
    bridge:[[-.23,.48,.02,.29,1.13],[.17,.86,-.11,.34,1.42],[.38,.74,-.14,.27,1.34]],
    sections:[[2.51,.63],[1.1,.81],[0,.87],[-1.14,.91],[-1.99,.73]],
    flank:[[2.97,.43,3.21],[1.96,.57,3.02],[.92,.61,2.73],[0,.62,2.37],[-.99,.71,1.86]]
  },
  frigate:{
    core:[[-5.15,.102,-.08,.19],[-3.62,.377,-.28,.36],[-1.89,.73,-.61,.54],[-.51,.956,-.72,.56],
      [1.23,.74,-.64,.65],[2.15,.56,-.38,.46]],
    wing:[[-2.45,.12,-.12,.31,2.31],[-1.16,.62,-.41,.65,2.12],[.19,.83,-.38,.61,1.98],[.46,.37,-.26,.46,1.53],
      [1.54,.36,-.31,.43,1.42],[2.67,.19,-.13,.35,1.69]],
    bridge:[[-1.48,.36,-.21,.32,.93],[-.95,1.02,-.41,.59,1.29],[-.16,.66,-.32,.49,1.13]],
    sections:[[4.65,.5],[3.31,.88],[1.69,.92],[0,1.09],[-1.49,1.21]],
    flank:[[1.83,.58,2.21],[.72,.99,1.78],[-.97,.68,1.47],[-2.03,.63,1.6]]
  },
  corvette:{
    core:[[-1.1,.72,-.32,.48],[-.61,1.49,-.52,.78],[.89,1.78,-.56,.7],[2.2,.7,-.36,.42]],
    wing:[[-4,.48,-.18,.27,1.66],[-3.68,.909,-.47,.46,1.75],[-2.31,1.237,-.65,.754,1.78],
      [-.72,1.46,-.74,.799,1.712],[.73,1.129,-.65,.79,1.887],[1.91,.69,-.58,.56,1.894],[2.52,.55,-.48,.47,1.82]],
    sections:[[.07,1.36],[-1.36,1.34]],
    flank:[[3.21,.884,1.7],[1.91,1.291,1.72],[.14,1.424,1.79],[-1.28,.98,1.96],[-2.38,.737,1.82]]
  },
  cruiser:{
    core:[[-7.09,.15,-.29,.32],[-5.75,.59,-.52,.58],[-3.38,.777,-.67,.77],
      [-1.82,.71,-.84,.64],[1.33,.629,-.71,.69],[2.18,.71,-.56,.4]],
    wing:[[-4.83,.092,-.12,.29,1.99],[-3.04,.61,-.41,.73,2.33],[-1.38,.724,-.57,.96,2.35],
      [.41,.923,-.58,1.08,2.298],[1.95,.817,-.47,.71,2.21],[2.65,.46,-.39,.38,1.89]],
    bridge:[[-3.844,.12,-.29,.39,.733],[-2.74,1.13,-.48,.83,1.37],[-1.74,1.013,-.44,.69,1.22]],
    aft:[[1.318,.97,-.287,.48,1.314],[2.07,.961,-.31,.38,1.322]],
    sections:[[6.37,.72],[5.11,.81],[3.62,.913],[2.41,1.07],[1,.75],[0,.69],[-1.21,.91],[-1.98,.74]],
    flank:[[3.91,.741,2.05],[2.43,1.03,1.84],[.91,.882,2.309],[-.61,1.016,2.28],[-2.16,.97,1.98]]
  }
}
for(const [id,p] of Object.entries(patrolProfiles)){
  const kind=id==='scout'||id==='frigate'?'scout':'heavy'
  p.drives=engineLayout(kind)
  p.nose=Math.min(p.core[0][0],p.wing[0][0])
  p.stern=Math.max(...p.drives.map(([, ,z,r])=>z+.068*r))
  p.length=p.stern-p.nose
  p.beam=2*Math.max(...p.wing.map(([,w,,,x])=>w+x))
  p.contact=[...p.sections,...p.flank.flatMap(([z,r,x])=>[[z,r,x],[z,r,-x]])]
}


const sides=[-1,1]
const seam=(rows,side)=>rows.map(([z,w,,h,x=0])=>[x+side*w*.68,h+.105,z])
for(const p of Object.values(patrolProfiles)){
  p.strips=[p.core,...sides.flatMap(s=>[p.wing,p.bridge,p.aft].filter(Boolean)
    .map(rows=>rows.map(([z,w,lo,hi,x=0])=>[z,w,lo,hi,s*x])))]
  p.seams=sides.map(s=>seam(p.wing.map(([z,w,lo,hi,x])=>[z,w,lo,hi,s*x]),s))
}

// Section intersections, including concave bays. Never span the space
// between two strips (e.g. opposite walls of a dock).
export function crossSection(strips,z){
  const spans=[]
  for(const rows of strips){
    if(z<rows[0][0]||z>rows.at(-1)[0])continue
    let i=1
    while(rows[i][0]<z)i++
    const a=rows[i-1],b=rows[i],t=(z-a[0])/(b[0]-a[0])
    const mix=k=>a[k]+(b[k]-a[k])*t
    const w=mix(1),x=mix(4)
    spans.push([x-w,x+w,mix(2),mix(3)])
  }
  return spans
}

// Inscribed circles on a local distance field. Greedily cover the deepest
// points, then fill uncovered tips. A narrow tolerance on boundary cells
// avoids turning flat transverse beams into one oversized collision disc.
function contactShape(strips,radius){
  const step=.14,n=64,m=80,field=new Float32Array(n*m)
  const left=-n*step*.5,start=-7.3
  for(let j=1;j<m-1;j++)for(const [l,r] of crossSection(strips,start+j*step)){
    for(let i=Math.ceil((l-left)/step);i<=(r-left)/step;i++)field[j*n+i]=100
  }
  for(const d of [1,-1]){
    for(let i=d>0?n+1:n*m-n-2;i>=n+1&&i<n*m-n-1;i+=d){
      if(field[i])field[i]=Math.min(field[i],field[i-d]+1,field[i-n*d]+1,
        field[i-(n+1)*d]+1.414,field[i-(n-1)*d]+1.414)
    }
  }
  const points=[]
  for(let i=0;i<field.length;i++){
    if(!field[i])continue
    const x=left+i%n*step,z=start+Math.floor(i/n)*step
    const r=Math.min(field[i]*step+.059,radius-Math.hypot(x,z))
    if(r>0)points.push({x,z,r})
  }
  points.sort((a,b)=>b.r-a.r)
  const result=[]
  for(const {x,z,r} of points){
    if(result.every(([a,b,c])=>(z+a)**2+(x-c)**2>(b-.105*r)**2))result.push([-z,r,x])
  }
  // Preserve pointed tips between samples. Offset inward on the local
  // radius so the outside of the disc touches the extremity exactly.
  for(const rows of strips)for(const [z,w,,,cx] of rows)for(const side of sides){
    const x=cx+side*w
    if(result.some(([a,b,c])=>(a+z)**2+(c-x)**2<=(b+.024)**2))continue
    const d=Math.hypot(x,z),ratio=1-.104/Math.max(.104,d)
    result.push([-z*ratio,.105,x*ratio])
  }
  return result
}

const classes={S:'scout',F:'frigate',C:'corvette',L:'cruiser'}
const widths={S:.071,F:.089,C:.078,L:.108}
export const patrolProjects={}
export const projectsByClass=Object.fromEntries(Object.keys(patrolProfiles).map(k=>[k,[]]))
export function patrolProfile(body){return patrolProjects[body.projectId]??patrolProfiles[body.classId]}

for(const [id,d] of Object.entries({...designs,...chapterDesigns})){
  const prefix=id[0],classId=classes[prefix],base=patrolProfiles[classId]
  const {length}=base,sx=widths[prefix],sz=length/80
  // Broad or split noses carry their pivot further forward so the tips
  // remain inside the same swept radius as the old pointed hull.
  const nose=base.nose+(d.offset??0),stern=nose+length
  const zAt=z=>nose+(z+40)*sz
  const strips=d.strips.map(rows=>rows.map(([z,l,r,h,lo=-h*.75])=>[zAt(z),(r-l)*sx/2,lo,h,(l+r)*sx/2]))
  const drives=d.drives.map(([x,z,r,y=0])=>[x*sx,y,zAt(z)-.068*r,r])
  const plateCount=strips.length
  for(const [x,y,z,r] of drives){
    strips.push([[z-r*2.25,r*.74,y-r*.86,y+r*.85,x],[z-r*.81,r*1.2,y-r*1.12,y+r*1.12,x]])
  }
  const seat=([u,v])=>{
    const x=u*sx,z=zAt(v)
    const height=Math.max(...crossSection(strips,z).filter(([l,r])=>x>=l-.001&&x<=r+.001).map(a=>a[3]))
    if(!Number.isFinite(height))throw Error(id+' unsupported seat '+[u,v])
    return [x,height,z]
  }
  const bridgeSeat=seat(d.bridge),bows=d.bows.map(([u,v])=>[u*sx,0,zAt(v)])
  const deckTop=Math.max(...strips.flat().map(row=>row[3]),bridgeSeat[1]+.41)
  const mounts=(d.mounts??[]).map(anchor=>{
    const [x,,z]=seat(anchor)
    return [x,deckTop+.043,z]
  })
  let cargoSeat
  if(!d.yard&&(prefix==='C'||prefix==='F')){
    let best=-Infinity
    // Prefer a long, broad service deck, clear of all three turrets.
    for(let v=-29;v<=30;v++){
      const z=zAt(v)
      for(const [l,r,,y] of crossSection(strips,z)){
        for(let x=l+.34;x<r-.31;x+=.16){
          const dist=Math.min(...[bridgeSeat,...mounts].map(([a,,c])=>Math.hypot(x-a,(z-c)*.7)))
          const fit=Math.min(...[-.79,0,.79].map(d=>Math.max(-1,...crossSection(strips,z+d).map(([a,b])=>Math.min(x-a,b-x)))))
          const score=Math.min(fit,.49)+Math.min(dist,1.6)-y*.07
          if(score>best){
            best=score
            cargoSeat=[x,y+.081,z]
          }
        }
      }
    }
  }
  const seams=sides.map(side=>{
    const score=rows=>Math.max(...rows.map(([,w,,,x])=>x*side+w))+(rows.at(-1)[0]-rows[0][0])*.15
    return seam(strips.slice(0,plateCount).reduce((a,b)=>score(a)>score(b)?a:b),side)
  })
  const rcs=sides.flatMap(s=>[-1,1].map(sign=>{
    const z=sign*(classId==='cruiser'?1.52:1.1)
    const spans=crossSection(strips,z)
    const outer=a=>s<0?-a[0]:a[1]
    const q=spans.reduce((a,b)=>outer(a)>outer(b)?a:b)
    return [s*(outer(q)+.044),(q[2]+q[3])/2,z,.138]
  }))
  const radius=d.yard?Infinity:Math.max(...base.contact.map(([z,r,x=0])=>Math.hypot(z,x)+r))
  const contact=contactShape(strips,radius)
  for(const [x,,z,r] of drives)contact.push([r*.65-z,r*1.24,x])
  for(const [x,,z] of rcs)contact.push([-z,.16,x])
  for(const [x,,z] of mounts)contact.push([-z,.49,x])
  const beam=2*Math.max(...contact.map(([,r,x])=>Math.abs(x)+r))
  if(!d.yard)projectsByClass[classId].push(id)
  patrolProjects[id]={id,get name(){return d.yard?t.ships[id].name:d.name},yard:d.yard,classId,sx,sz,zAt,seat,strips,length,nose,stern,beam,plateCount,
    contact,seams,drives,rcs,bridgeSeat,mounts,bows,cargoSeat}
}
