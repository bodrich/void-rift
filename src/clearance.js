import {hullGeometry,fittingsPositions,planPositions} from './hulls.js'
import {defaultLoadout} from './equipment.js'
import {fittingBanks} from './hardware.js'
export {turretProfile} from './hardware.js'

// Rasterise the upward envelope once from the very triangles used for the
// render. Positions are local to the pressure hull. Keep a separate cached
// base so changing the gun or a generator only adds its own triangles.
const scale=32,cols=8*scale,rows=16*scale
function draw(field,p){
  for(let i=0;i<p.length;i+=9){
    const ax=p[i]*scale+cols*.5,az=p[i+2]*scale+rows*.5,ay=p[i+1]
    const bx=p[i+3]*scale+cols*.5,bz=p[i+5]*scale+rows*.5,by=p[i+4]
    const cx=p[i+6]*scale+cols*.5,cz=p[i+8]*scale+rows*.5,cy=p[i+7]
    if(Math.max(ay,by,cy)<=0)continue
    const id=Math.floor(ax)+cols*Math.floor(az)
    if(ay>field[id])field[id]=ay
    const det=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz)
    if(Math.abs(det)<.0001)continue
    const x0=Math.floor(Math.min(ax,bx,cx)),x1=Math.floor(Math.max(ax,bx,cx))
    const z0=Math.floor(Math.min(az,bz,cz)),z1=Math.floor(Math.max(az,bz,cz))
    for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
      const u=((bz-cz)*(x+.5-cx)+(cx-bx)*(z+.5-cz))/det
      const v=((cz-az)*(x+.5-cx)+(ax-cx)*(z+.5-cz))/det
      if(u<0||v<0||u+v>1)continue
      const height=u*ay+v*by+(1-u-v)*cy
      const k=z*cols+x
      if(height>field[k])field[k]=height
    }
  }
}
function surface(field,kind){
  function height(x,z,radius=0){
    const px=x*scale+cols*.5,pz=z*scale+rows*.5
    if(!radius){
      if(px<0||px>=cols||pz<0||pz>=rows)return 0
      return field[Math.floor(px)+Math.floor(pz)*cols]
    }
    const d=radius*scale
    const z0=Math.max(0,Math.floor(pz-d)),z1=Math.min(rows-1,Math.floor(pz+d))
    let top=0
    for(let j=z0;j<=z1;j++){
      const v=Math.max(0,Math.abs(j+.5-pz)-.5)
      const u=Math.sqrt(Math.max(0,d*d-v*v))
      const left=Math.max(0,Math.floor(px-u)),right=Math.min(cols-1,Math.floor(px+u))
      for(let i=j*cols+left,end=j*cols+right;i<=end;i++)if(field[i]>top)top=field[i]
    }
    return top
  }
  function bridge(x,z,r=0){
    return kind==='player'&&Math.abs(x)<.846+r&&z>-.94-r&&z<1.923+r
  }
  return {height,bridge}
}
export function planDeck(fit){
  const field=new Float32Array(cols*rows)
  draw(field,planPositions(fit))
  draw(field,fittingsPositions(fit))
  return surface(field,'player')
}

// A sector contains hundreds of distant actors. Rasterise a design only
// when one of its turrets actually queries a line of sight. The 24 armed
// designs own at most 12 MiB of immutable height fields, no mesh references.
const projectDecks=new Map()
function projectDeck(kind,classId,projectId){
  if(!projectDecks.has(projectId)){
    let deck
    projectDecks.set(projectId,{
      height(x,z,r){
        if(!deck){
          const field=new Float32Array(cols*rows)
          draw(field,hullGeometry(kind,{classId,projectId}).attributes.position.array)
          deck=surface(field,kind)
        }
        return deck.height(x,z,r)
      },
      bridge:()=>false
    })
  }
  return projectDecks.get(projectId)
}

const hulls=new Map(),fitted=new WeakMap(),standard=defaultLoadout()
export function deckProfile(kind,fit=standard){
  if(fit.projectId&&kind!=='player')return projectDeck(kind,fit.classId,fit.projectId)
  const pilot=kind==='player'
  const key=pilot?(fit.ship??'frigate')+'/'+fit.engine.kind:fit.classId?'patrol/'+fit.classId:kind
  const signature=pilot?key+'/'+[fit.shield,fit.repair,fit.gun,fit.gun2,fit.drill,fit.engine].filter(Boolean)
    .map(item=>item.kind+item.level+'-'+fittingBanks(item)).join('/'):null
  const cached=pilot&&fitted.get(fit)
  if(cached&&cached.signature===signature)return cached.deck
  if(!hulls.has(key)){
    const field=new Float32Array(cols*rows)
    draw(field,hullGeometry(kind,fit).attributes.position.array)
    if(hulls.size>=12)hulls.delete(hulls.keys().next().value)
    hulls.set(key,pilot?field:surface(field,kind))
  }
  if(!pilot)return hulls.get(key)
  const field=hulls.get(key).slice()
  draw(field,fittingsPositions(fit))
  const deck=surface(field,kind)
  fitted.set(fit,{deck,signature})
  return deck
}
