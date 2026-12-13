// Place the menu wordmark in open space to the left of the ship, underneath
// both HUD layers. The final frame is still an ordinary, moving flight view.
export function wordmark(){
  const group=document.createElement('div')
  group.style.cssText='position:absolute;left:6%;top:57%;text-align:center;filter:drop-shadow(0 3px 10px #030519)'
  const logo=document.querySelector('#home .logo').cloneNode(true)
  logo.style.cssText='font-size:7.2vw;margin:0 auto .25em'
  const name=document.createElement('div')
  name.style.cssText='font:600 1.14vw Unbounded;letter-spacing:.37em;color:#cffaff;text-shadow:0 1px 5px #000,0 0 12px #4265a6'
  name.textContent='ДЕВЯТЫЙ ГОЛОС'
  group.append(logo,name)
  document.querySelector('#universe').append(group)
  return t=>{
    group.hidden=t<0
    if(t<0)return
    group.style.opacity=Math.min(1,t*6)
    group.style.transform='translateY(-50%) scale('+(1+.08*Math.exp(-12*t)+.009*t)+')'
    name.style.opacity=Math.min(1,Math.max(0,(t-.15)*3))
    name.style.letterSpacing=(.32+.05*Math.min(1,t))+'em'
  }
}
