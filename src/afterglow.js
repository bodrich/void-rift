// Flight samples live outside save data. Fixed steps record the bends even if
// several steps fall between two renders. A paused render never appends a point.
const paths=new WeakMap()
export const rocket=kind=>kind==='missile'||kind==='salvo'||kind==='swarm'
export const solid=kind=>kind==='bullet'||kind==='gatling'||kind==='flak'||kind==='grenade'
export const trailLife=kind=>rocket(kind)||kind==='plasma'?.22:solid(kind)?.1:.18
export function sampleTrail(b){
  let path=paths.get(b)
  if(!path){path=[];paths.set(b,path)}
  if(path[0]?.age!==b.age||!path.length){
    const sample=path.length===17?path.pop():{}
    sample.x=b.x;sample.y=b.height??.41;sample.z=b.z;sample.age=b.age
    path.unshift(sample)
  }
  return path
}
const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x)
export function intensity(b,time){
  if(b.stopped!==undefined){
    const t=Math.max(0,time-b.stopped)
    const trim=smooth(t/b.duration)
    return {light:0,head:.65*(1-smooth(t/.05)),tail:.55*(1-trim),trim}
  }
  if(!(b.life>=0)||b.contact)return {light:1,head:1,tail:1,trim:0}
  const duration=b.lifetime??b.life+b.age
  const k=smooth(b.life/Math.max(1e-8,Math.min(.09,duration*.25)))
  return {light:k,head:.65+.35*k,tail:.55+.45*k,trim:0}
}
export function beamPower(b,time){
  if(b.kind==='rail')return Math.max(0,1-b.age/.16)**1.2
  return b.released===undefined?1:1-smooth((time-b.released)/.08)
}

// Traces have no collision shape, guidance, damage or live object references.
// Renderers can supply a visibility score for eviction without affecting play.
export const MISS_LIMIT=96
export class Afterglow {
  misses=[]
  beams=new Map()
  clear(){
    this.misses.length=0
    this.beams.clear()
    this.visible=undefined
  }
  cancelSignal(){
    this.misses=this.misses.filter(b=>!b.signal)
    for(const [id,b] of this.beams)if(b.signal)this.beams.delete(id)
  }
  miss(shot,stopped,eye){
    const {x,height,z,vx,vy,vz,age,angle,kind,color,friend,signal,shooter}=shot
    const b={x,height,z,vx,vy,vz,age,angle,kind,color,friend,signal,shooter,stopped,duration:trailLife(kind)}
    if(rocket(kind))b.path=sampleTrail(shot).map(({x,y,z})=>({x,y,z}))
    const list=this.misses
    if(list.length<MISS_LIMIT){list.push(b);return}
    const rank=s=>{
      const d=Math.hypot(s.x-eye.x,s.z-eye.z)
      const {head,tail}=intensity(s,stopped)
      return (this.visible?.(s)===false?0:1)*(head+tail)/(1+.04*d)
    }
    let victim=-1,least=rank(b)
    for(let i=0;i<list.length;i++){
      const score=rank(list[i])
      if(score<=least){victim=i;least=score}
    }
    if(victim>=0)list[victim]=b
  }
  advance(now,beams){
    for(let i=this.misses.length-1;i>=0;i--){
      const b=this.misses[i]
      if(now>=b.stopped+b.duration-1e-10)this.misses.splice(i,1)
    }
    for(const beam of beams){
      if(beam.kind==='rail')continue
      const {x,z,height,kind,age,power,color,source,friend,endX,endZ,endHeight,surface,signal,rockId}=beam
      this.beams.set(source,{x,z,height,kind,age,power,color,source,friend,endX,endZ,endHeight,surface,signal,rockId,seen:now})
    }
    for(const [id,b] of this.beams){
      if(b.seen===now)continue
      b.released??=now
      if(now>=b.released+.08-1e-10)this.beams.delete(id)
    }
  }
}
