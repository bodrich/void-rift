import {clamp} from './flight.js'

const point=(r,deg)=>{
  const a=deg*Math.PI/180
  return (r*Math.cos(a)).toFixed(2)+' '+(r*Math.sin(a)).toFixed(2)
}
const arc=(r,a,b)=>'M'+point(r,a)+' A'+r+' '+r+' 0 0 1 '+point(r,b)
const stroke=(d,w,cls)=>'<path class="'+cls+'" d="'+d+'" stroke-width="'+w+'"/>'

// Each plate has unit path length, so damage can expose a fraction of it.
function gauge(field){
  const w=field?3.7:5
  const band=field?[arc(102,-6,84)]:Array.from({length:12},(_,i)=>
    arc(102,i*7.5-4.55,i*7.5+1.5))
  let ticks=''
  for(let k=0;k<=20;k++){
    const a=84-4.5*k
    ticks+='M'+point(108,a)+' L'+point(k%5?110:114,a)
  }
  return '<g class="'+(field?'field':'plating')+'" transform="scale('+(field?-1:1)+' 1)">'+
    stroke(arc(102,-6.5,84.5),w+2.8,'under')+stroke(band.join(''),w,'rail')+
    '<g class="lit">'+band.map(d=>
      '<path d="'+d+'" stroke-width="'+w+'" pathLength="1" stroke-dasharray="1 1"/>'
    ).join('')+'</g>'+stroke(ticks,1.2,'scale')+
    stroke(arc(95,-6,30),1.2,'verge')+stroke('M'+point(96,-6)+' L'+point(108,-6),1.6,'limit')+'</g>'
}

// Follow the projected ship, even when the camera leads it. On close-ups
// reserve enough space for the numbers against the edge of the screen.
export function dialLayout(center,w,h,footer,above=false,header=0){
  const preferred=clamp(center.px*10,Math.min(.33*h,.38*w),Math.min(1.04*h,w-128))
  const pad=Math.max(41,h*.094)
  const room=h-footer-center.y
  const upper=center.y-header
  // Leave a dead band around the switch point to absorb camera shake.
  const flip=room<preferred*.53+pad+(above?6:-12)&&upper>room+(above?-12:12)
  const size=Math.max(74,Math.floor(Math.min(preferred,((flip?upper:room)-pad)/.54)))
  const inset=Math.min(w/2,size*.47+Math.max(57,Math.min(w*.105,h*.085)))
  const x=clamp(center.x,inset,w-inset)
  const margin=Math.min(w/2,Math.max(134,Math.min(w*.29,h*.215)))
  return {x,y:center.y,size,above:flip,caption:clamp(x,margin,w-margin)-x}
}

export class Dial{
  root=document.getElementById('dial')
  footer=0
  header=0
  constructor(){
    const svg=document.getElementById('arcs')
    svg.innerHTML=gauge(true)+gauge(false)
    this.shield=svg.querySelector('.field .lit path')
    this.plates=[...svg.querySelectorAll('.plating .lit path')]
    new ResizeObserver(([entry])=>{this.footer=entry.borderBoxSize[0].blockSize}).observe(document.getElementById('readouts'))
    new ResizeObserver(([entry])=>{
      this.header=entry.target.getBoundingClientRect().bottom
    }).observe(document.getElementById('briefing'))
  }
  draw(view,player){
    const pos=view.project(player.x,player.z)
    pos.px*=player.scale/.505
    const {x,y,size,above,caption}=dialLayout(pos,view.w,view.h,this.footer,this.above,this.header)
    if(this.caption!==caption){
      this.root.style.setProperty('--caption-offset',caption+'px')
      this.caption=caption
    }
    if(above!==this.above){
      this.root.classList.toggle('above',above)
      this.above=above
    }
    if(size!==this.size||this.height!==view.h){
      this.root.style.width=size+'px'
      this.root.style.setProperty('--weight',clamp(view.h*.43/size,.4,1.2))
      this.size=size
      this.height=view.h
    }
    this.root.style.transform='translate3d('+Math.round(x-size/2)+'px,'+Math.round(y-size/2)+'px,0)'
    const shield=player.shieldMax?clamp(player.shield/player.shieldMax,0,1):0
    if(this.charge!==shield){
      this.shield.style.strokeDashoffset=shield-1
      this.charge=shield
    }
    const hull=clamp(player.hp/player.max,0,1)
    if(this.hp!==hull){
      this.plates.forEach((piece,i)=>piece.style.strokeDashoffset=clamp(hull*this.plates.length+i-this.plates.length,-1,0))
      this.hp=hull
    }
    return {x,y,size,above,caption,footer:this.footer}
  }
}
