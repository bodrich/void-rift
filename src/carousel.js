export function mountCarousel(root,selected,onSelect){
  const events=new AbortController()
  const {signal}=events
  const track=root.querySelector('.planet-track')
  const planets=[...track.querySelectorAll('.planet')]
  const count=planets.length
  const pitch=track.clientWidth/3
  const wrap=x=>x-count*Math.round(x/count)
  const motion=matchMedia('(prefers-reduced-motion: reduce)')
  let frame,drag,skipClick=false
  let lastWheel=-Infinity,lastStep=-Infinity,scroll=0
  let position=selected

  // Each world travels the shortest way around the track. Fade at the
  // back of the orbit so the looping edge never crosses the centre.
  function render(value){
    position=value
    planets.forEach((planet,i)=>{
      const x=wrap(i-position),distance=Math.abs(x)
      const scale=1-.39*Math.min(1,distance)
      planet.style.transform=`translateX(${x*pitch}px) scale(${scale})`
      planet.style.opacity=Math.min(1-.26*distance,Math.max(0,(1.5-distance)*2))
      planet.style.zIndex=distance<.5?2:1
    })
  }
  function settle(step){
    cancelAnimationFrame(frame)
    const from=position
    selected=(selected+step+count)%count
    const nearest=wrap(selected-from)
    const delta=nearest*step<0?nearest+step*count:nearest
    for(const [i,planet] of planets.entries()){
      planet.setAttribute('aria-current',i===selected)
      planet.tabIndex=i===selected?-1:0
    }
    if(step)onSelect(selected,step)
    if(motion.matches||!delta)return render(selected)
    const start=performance.now()
    function tick(now){
      const t=Math.max(0,Math.min(1,(now-start)/430))
      if(t===1)return render(selected)
      render(from+delta*t*t*(3-2*t))
      frame=requestAnimationFrame(tick)
    }
    frame=requestAnimationFrame(tick)
  }
  function move(step){
    if(!drag&&step)settle(step)
  }
  root.addEventListener('pointerdown',e=>{
    if(drag||e.button!==0||!e.isPrimary)return
    skipClick=false
    const button=e.target.closest('button')
    if(button&&!button.matches('.planet,.idship'))return
    // Keep a swipe longer than a tap on small screens.
    const pitch=Math.max(112,track.getBoundingClientRect().width/3)
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,pitch}
    const target=button??root
    target.setPointerCapture(e.pointerId)
  },{signal})
  root.addEventListener('pointermove',e=>{
    if(drag?.id!==e.pointerId)return
    const dx=drag.x-e.clientX
    if(!skipClick){
      const dy=drag.y-e.clientY
      if(Math.max(Math.abs(dx),Math.abs(dy))<6)return
      skipClick=true
      if(Math.abs(dy)>Math.abs(dx)){drag=null;return}
      root.querySelector('.planet:focus,.idship:focus')?.blur()
      cancelAnimationFrame(frame)
      root.classList.add('dragging')
    }
    render(selected+Math.max(-1,Math.min(1,dx/drag.pitch)))
  },{signal})
  function release(e){
    if(drag?.id!==e.pointerId)return
    const dx=(drag.x-e.clientX)/drag.pitch
    drag=null
    root.classList.remove('dragging')
    if(skipClick)settle(e.type==='pointerup'&&Math.abs(dx)>.25?Math.sign(dx):0)
  }
  root.addEventListener('pointerup',release,{signal})
  root.addEventListener('pointercancel',release,{signal})
  root.addEventListener('lostpointercapture',release,{signal})
  root.addEventListener('click',e=>{
    if(skipClick&&e.detail)e.stopPropagation()
    skipClick=false
  },{capture:true,signal})
  root.querySelector('.campaign.summary').addEventListener('wheel',e=>{
    if(e.ctrlKey||e.metaKey)return
    if(root.classList.contains('compact')&&root.scrollHeight>root.clientHeight&&Math.abs(e.deltaY)>=Math.abs(e.deltaX))return
    const amount=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY
    if(!amount)return
    // Allow sustained scrolling while filtering tiny trackpad movements.
    const now=e.timeStamp
    if(now-lastWheel>170||scroll*amount<0)scroll=0
    lastWheel=now
    scroll+=amount*(e.deltaMode===1?24:e.deltaMode===2?track.clientWidth:1)
    if(now-lastStep>280&&Math.abs(scroll)>=28){
      move(Math.sign(scroll))
      lastStep=now
      scroll=0
    }
  },{passive:true,signal})
  function destroy(){
    events.abort()
    cancelAnimationFrame(frame)
    root.classList.remove('dragging')
  }
  settle(0)
  return {move,destroy,select:i=>move(wrap(i-selected)),get position(){return position}}
}
