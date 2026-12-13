import {clamp} from './flight.js'

// Impact cues and contact labels still follow the projected ship.
export function dialLayout(center,w,h,footer,above=false,header=0){
  const preferred=clamp(center.px*10,Math.min(.33*h,.38*w),Math.min(1.04*h,w-128))
  const pad=Math.max(41,h*.094)
  const room=h-footer-center.y
  const upper=center.y-header
  // Leave a dead band around the switch point to absorb camera shake.
  const flip=room<preferred*.53+pad+(above?6:-12)&&upper>room+(above?-12:12)
  const size=Math.max(74,Math.floor(Math.min(preferred,((flip?upper:room)-pad)/.54)))
  return {x:center.x,y:center.y,size,above:flip,footer}
}

export function createGauge(output){
  let previous
  return (value,max)=>{
    const level=max>0?clamp(value/max,0,1):0
    if(level!==previous){
      output.parentElement.style.setProperty('--level',level*100+'%')
      previous=level
    }
    const text=String(Math.max(0,Math.ceil(value)))
    if(output.textContent!==text)output.textContent=text
  }
}

export class Dial{
  shield=createGauge(document.getElementById('shield-value'))
  hull=createGauge(document.getElementById('hull-value'))
  footer=0
  header=0
  constructor(){
    const subtitles=document.getElementById('transmission')
    new ResizeObserver(([entry])=>{
      this.footer=entry.borderBoxSize[0].blockSize
      subtitles.style.setProperty('--footer-height',this.footer+'px')
    }).observe(document.getElementById('readouts'))
    new ResizeObserver(([entry])=>{
      this.header=entry.target.getBoundingClientRect().bottom
    }).observe(document.getElementById('briefing'))
  }
  draw(view,player){
    this.shield(player.shield,player.shieldMax)
    this.hull(player.hp,player.max)
    const pos=view.project(player.x,player.z)
    pos.px*=player.scale/.505
    const layout=dialLayout(pos,view.w,view.h,this.footer,this.above,this.header)
    this.above=layout.above
    return layout
  }
}
