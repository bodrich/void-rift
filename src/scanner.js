import {ROCKS} from './battle.js'

const NS='http://www.w3.org/2000/svg'
const pip=(name,attrs)=>{
  const node=document.createElementNS(NS,name)
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value)
  return node
}

// A planar instrument. Unlike the 3D projection it remains readable with the
// camera near the horizon. The ship points where the bow faces on the screen.
export class Scanner {
  needle=document.getElementById('nose')
  contacts=document.getElementById('contacts')
  constructor(){
    this.rocks=ROCKS.map(()=>this.contacts.appendChild(pip('circle',{fill:'#a2bddc',opacity:'.72'})))
    this.hostiles=Array.from({length:4},()=>this.contacts.appendChild(pip('path',{d:'M0 -4L3.5 3.5 0 2-3.5 3.5Z',fill:'#ff556c',stroke:'#ff94a4','stroke-width':.7})))
  }
  draw(game,bearing){
    const p=game.player,cos=Math.cos(bearing),sin=Math.sin(bearing)
    const heading=(angle)=>180-(angle-bearing)*180/Math.PI
    const place=(node,o,enemy)=>{
      const dx=o.x-p.x,dz=o.z-p.z,d=Math.hypot(dx,dz)
      if(d>31&&!enemy){node.setAttribute('display','none');return}
      const k=35/Math.max(31,d)
      const x=(dx*cos-dz*sin)*k,y=(dz*cos+dx*sin)*k
      node.removeAttribute('display')
      node.setAttribute('transform','translate('+x+' '+y+') rotate('+(enemy?heading(o.angle):0)+')')
      if(!enemy)node.setAttribute('r',Math.max(1.4,o.r*k))
    }
    this.needle.setAttribute('transform','rotate('+heading(p.angle)+')')
    this.needle.setAttribute('fill',p.shield>0?'#92f7ff':'#ffc07f')
    this.rocks.forEach((dot,i)=>place(dot,ROCKS[i],false))
    this.hostiles.forEach((dot,i)=>{
      const e=game.enemies[i]
      if(e)place(dot,e,true)
      else dot.setAttribute('display','none')
    })
  }
}
