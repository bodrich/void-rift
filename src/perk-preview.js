import {PERKS} from './perks.js'
import {silhouettes,black,paper,red,sides} from './perk-silhouettes.js'

const frac=x=>x-Math.floor(x)
const clamp=x=>Math.max(0,Math.min(x,1))

// The game owns the frame loop. Opening the modal, including on a restored
// save, starts every scene on a readable frame for reduced motion.
export function perkPreviews(dialog,sky){
  const backdrop=sky.cloneNode()
  backdrop.removeAttribute('style')
  dialog.querySelector('.offer').prepend(backdrop)
  const scenes=Array.from(dialog.querySelectorAll('[data-preview]'),preview)
  let start,last=-Infinity,still=false
  return (time,reduced)=>{
    if((still&&reduced)||time-last<1/30-.001)return
    start??=time
    still=reduced
    last=time
    for(const draw of scenes)draw(reduced?0:time-start)
  }
}

function preview(canvas){
  const key=canvas.dataset.preview
  const ctx=canvas.getContext('2d')
  const {accent,mid,dim,local,mirror,shape,block,ship,scout,rock,bolt,burst}=silhouettes(ctx,PERKS[key].tier)
  ctx.setTransform(canvas.width/460,0,0,canvas.height/300,0,0)
  let t
  const phase=(period,offset=.62)=>frac(t/period+offset)

  function fan(){
    const p=phase(.8),kick=3*Math.exp(-15*p)
    local(112-kick,201+kick*.35,-19,()=>{
      ship()
      for(const side of sides)bolt(74,0,side*22,265,p)
      bolt(74,0,0,265,p,1,paper)
      const flash=3+11*Math.exp(-10*p)
      shape(paper,69,0,74,-flash,79,0,74,flash)
    })
  }

  function twin(){
    const p=phase(.88,.68)
    local(118,209,-29,()=>{
      ship()
      mirror(()=>{
        shape(accent,39,12,63,12,72,18,50,18)
        bolt(69,15,0,261,p)
      })
    })
  }

  function multi(){
    const period=.54,p=phase(period,.86)
    local(110,181,-12,()=>{
      ship()
      // A single lane, with the smaller echo following the original by 180 ms.
      bolt(74,0,0,267,p,1.24,paper,true,57)
      const echo=frac(p-.18/period)
      bolt(74,0,0,267,echo,.9,accent,false,95)
      mirror(()=>{
        const x=74+echo*250
        shape(accent,x-26,16,x+10,13,x,17)
        shape(mid,x-37,22,x-6,20,x-18,23)
      })
    })
  }

  function wings(){
    // Isolate the enhanced fifth volley, with two bending light arcs.
    const p=phase(1.12,.77)
    local(230,209,-90,()=>{
      ship()
      bolt(74,0,0,133,p,1.32,paper)
      mirror(()=>{
        const edge=[]
        for(let j=0;j<=24;j++){
          const u=p*j/24
          edge.push(57+102*u*u,172*u*(2-u))
        }
        for(let j=24;j>=0;j--){
          const u=p*j/24
          edge.push(57+102*u*u-17*Math.sin(u*Math.PI),172*u*(2-u))
        }
        shape(accent,...edge)
        const x=57+102*p*p,y=172*p*(2-p)
        shape(paper,x-18,y-4,x+13,y+1,x-12,y+5)
      })
    },.94)
  }

  function heavy(){
    const p=phase(1.35,.52)
    local(114,199,-20,()=>{
      ship()
      const hit=clamp((p-.66)/.34)
      scout(260+54*(1-(1-hit)**3),0,178)
      if(p<.66){
        const q=p/.66
        bolt(74,0,0,163,q,2.6)
        mirror(()=>shape(mid,70+156*q,32,80+156*q,18,58+156*q,30))
      }else burst(245,0,1.7*(1-hit))
    })
  }

  function damage(doubled){
    const p=phase(doubled?1.2:.91,.71)
    local(124,195,-20,()=>{
      ship()
      const width=doubled?2.25:1.16
      const hit=clamp((p-.64)/.36)
      bolt(74,0,0,175,Math.min(1,p/.64),width)
      for(const side of sides)bolt(9,side*21,-side*5,239,Math.min(1,p/.64),width*.5,accent,false)
      if(hit>0){
        burst(249,0,(doubled?2.6:1.2)*(1-hit))
        if(doubled)mirror(()=>{
          const d=hit*60
          shape(mid,237-d,23+d,217-d,74+d,224-d,44+d)
          shape(accent,292+d,17+d,310+d,42+d,290+d,30+d)
        })
      }
    })
  }

  function armour(doubled){
    const p=phase(2.1,.42)
    local(227,149,-20,()=>{
      ship(.58)
      // Plates slide onto the flanks. A second armoured layer marks double hull.
      mirror(()=>{
        for(let i=0;i<(doubled?2:1);i++){
          const lift=16*(.5+.5*Math.cos(2*Math.PI*(p-i*.15)))**2
          local(0,12*i+lift,0,()=>{
            shape(i?mid:accent,-73,39,-47,45,-21,44,-12,36,22,25,46,24,36,32,-22,53,-52,54,-68,49)
            shape(i?accent:mid,-64,50,-25,51,5,41,-21,54,-52,55)
            shape(black,-39,40,-34,40,-39,56,-44,56)
            shape(black,4,28,8,26,4,44,0,46)
          })
        }
      })
    },1.59)
  }

  function speedLines(p){
    for(let i=0;i<13;i++){
      const x=195-480*frac(p+i*.381)
      const y=(i%2?1:-1)*(47+(i*29)%69)
      shape(i%3?dim:mid,x,y,x+23+i*5,y-1,x+12,y+2)
    }
  }

  function speed(){
    const p=phase(1.72,.35)
    local(270-24*Math.cos(2*Math.PI*p),126,-21,()=>{
      speedLines(p*2)
      ship(2.95+.3*Math.sin(20*t))
    },1.13)
  }

  function glide(){
    const p=phase(2.15,.52)
    // The rock moves past the near wing as the ship slides along the tangent.
    const x=415-798*p
    local(207,130-14*Math.exp(-((x/90)**2)),-26,()=>{
      rock(x,94,1.16)
      ship(1.55)
      if(Math.abs(x+24)<65)burst(x,38,.59*(1-Math.abs(x+24)/65))
    })
  }

  function turrets(rush){
    const p=phase(1.64)
    local(rush?184:123,rush?183:155,rush?-26:-6,()=>{
      if(rush)speedLines(p*2)
      const n=rush?3:9
      for(let i=0;i<n;i++){
        const a=rush?6:Math.sin(i*7)*18
        const q=frac(t*(rush?1.65:1.92)+i/n+.55)
        bolt(6,i%2?21:-21,a,rush?282:322,q,rush?1.1:.48,accent,false)
      }
      ship(rush?2.4:1)
    })
  }

  function field(){
    // Inbound rounds get closer together as soon as they enter the field.
    const p=phase(1.46)
    ctx.beginPath()
    ctx.arc(166,148,119,0,Math.PI*2)
    ctx.fillStyle='#221b37'
    ctx.fill()
    ctx.strokeStyle=mid
    ctx.lineWidth=2
    ctx.stroke()
    local(166,148,-18,()=>ship(.6),.86)
    scout(387+14*Math.cos(2*Math.PI*p),79,161)
    local(166,148,-18,()=>{
      for(let i=0;i<4;i++){
        const q=frac(p+i/4)
        const x=q<.56?220-180*q:119-126*(q-.56)
        const length=x<119?12:25
        shape(red,x,0,x+5,-3,x+length,0,x+5,3)
      }
    })
  }

  function reflect(){
    const p=phase(1.25,.72)
    local(96,205,-32,()=>ship(),.84)
    rock(247,59,.92)
    scout(390,199,-149)
    const hit=clamp((p-.5)*2)
    bolt(108,180,-29,155,p*2,.85,paper)
    if(hit>0){
      shape('#696879',111,179,246,102,242,108)
      burst(244,104,.84*(1-hit))
    }
    bolt(244,104,33,154,hit>0?hit:-1,.77)
  }

  function split(){
    const p=phase(1.2,.84)
    local(99,196,-19,()=>{
      ship()
      scout(161,0,180,.83)
      bolt(16,12,-5,132,p*2,.78,paper)
      if(p<.5)return
      const q=2*p-1
      shape('#848498',16,12,146,-2,146,2)
      burst(161,0,1-q)
      for(const a of [-18,0,18])bolt(175,0,a,176,q,.76)
    },.92)
  }

  function jump(electric){
    const p=phase(electric?1.14:1.36,.76)
    local(99,193,-30,()=>ship(),.9)
    scout(278,88,156,1.1)
    scout(375,209,207,.96)
    bolt(121,179,-30,159,p/.48,.92,paper)
    const hit=clamp((p-.48)/.52)
    if(hit>0)shape('#848498',121,179,265,92,264,97)
    if(!electric){
      if(hit>0)burst(273,97,.94*(1-hit))
      bolt(288,107,50,115,hit>0?hit:-1,.88)
    }else{
      local(278,88,-30,()=>{
        shape(mid,-33,-46,-54,-21,-59,0,-54,21,-33,46,-46,18,-49,0,-46,-18)
      })
      if(!hit)return
      // Jagged connection between the two silhouettes, strongest on contact.
      local(278,88,51,()=>{
        const bend=7*Math.sin(34*t)
        shape(accent,0,0,55,-8+bend,44,8+bend,101,-12,92,4,156,0,79,15,88,0,29,20+bend,40,1+bend)
        shape(paper,0,0,49,-5+bend,40,1+bend)
      })
      burst(371,203,.5+.25*Math.sin(26*t))
    }
  }

  function fire(){
    for(let i=0;i<8;i++){
      const y=i*7-25
      const tip=42+18*Math.sin(10*t+i*2)
      shape(i%2?'#f05536':'#ff963f',-12,y-5,tip,y-12,16,y,3,y+7)
      shape('#ffdc75',-13,y-3,tip*.52,y-4,2,y+4)
      block('#ff9145',tip+8,y-12,3,3)
    }
  }

  function ice(){
    for(let i=0;i<9;i++)local(0,0,i*40,()=>{
      const r=37+(i%3)*8+2*Math.sin(5*t+i)
      shape(mid,12,-11,r,0,23,12)
      shape('#c5f4ff',19,-7,r,0,29,4)
    })
  }

  function status(frozen){
    const p=phase(frozen?1.4:1.68,.88)
    local(104,206,-24,()=>ship(),.94)
    local(351,96,-24,()=>{
      if(frozen)ice()
      scout(0,0,180,1.17)
      if(!frozen)fire()
    })
    bolt(167,178,-24,166,p/.81,1,frozen?accent:'#ff994c')
    if(p>.81){
      shape(frozen?mid:'#d45b33',167,178,324,104,328,110)
      burst(326,107,(1-p)*4,frozen?accent:'#ffbf48')
    }
  }

  function focus(){
    const p=phase(1.18,.78)
    local(75,216,-24,()=>ship(),.73)
    scout(406,69,156,.66)
    local(125,194,-24,()=>{
      // Show the increase in power across the flight path.
      for(let i=1;i<6;i++){
        const x=i*47,w=i*3
        mirror(()=>shape(i/6<p?accent:dim,x,16,x+w,16,x+w,18,x,18))
      }
      bolt(0,0,0,285,p,.43+1.37*p)
    })
  }

  const draw={
    reflect,charge:()=>damage(false),hull:()=>armour(false),speed,glide,
    twin,ricochet:()=>jump(false),heavy,split,thermal:()=>status(false),chain:()=>jump(true),
    cryo:()=>status(true),focus,rush:()=>turrets(true),fan,belt:()=>turrets(false),wings,field,
    multi,doubleDamage:()=>damage(true),doubleHull:()=>armour(true)
  }[key]
  return time=>{
    t=time
    block(black,0,0,460,300)
    draw()
  }
}
