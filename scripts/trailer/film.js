import {titles} from './titles.js'
import * as T from 'three'
import '../../src/ui.css'
import {cuts,fps,strikes,blow} from './edit.mjs'
import {lens} from './lens.js'
import {effects,v,PI,sin,cos,exp,abs,min,max,sqrt,smooth,sat,mix,rnd,signed,cyan,red,ice,fire} from './fx.js'
import {set} from './set.js'

const W=innerWidth,H=innerHeight
// Repeatable particle and exhaust phases for re-rendering a cut.
let seed=74031
Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
const screen=document.createElement('canvas')
screen.width=W;screen.height=H
const ctx=screen.getContext('2d',{alpha:false})
const renderer=new T.WebGLRenderer({powerPreference:'high-performance',preserveDrawingBuffer:true})
renderer.setSize(W,H,false)
const scene=new T.Scene(),camera=new T.PerspectiveCamera(38,W/H,.18,1900)
const expose=lens(renderer,W,H),fx=effects(scene,camera)
const {world,boat,wreck,lamp,ready}=set(scene,camera,fx)
const left=-PI/2,right=PI/2
const fly=(p,q,u)=>p.clone().lerp(q,u)
let t,u,s,n,shake
function lensAt(p,q,angle,roll=0){
  const kick=shake*.12
  p.x+=kick*sin(126*t);p.y+=kick*sin(77*t)
  camera.position.copy(p);camera.fov=angle;camera.updateProjectionMatrix()
  camera.lookAt(q)
  camera.rotateZ(roll+.004*shake*cos(91*t))
  camera.updateMatrixWorld()
  fx.reset()
}
const bluePlanet=v(285,-177,-562),goldStar=v(-495,156,-861)
function beam(a,b,w,col,k){
  fx.streak(a,b,w*2.3,col,k*.43)
  fx.streak(a,b,w*.68,col,k*3.4)
  fx.streak(a,b,w*.21,ice,k*1.32)
  fx.flare(a,w*12,col,3.4*k)
  fx.flare(b,w*9,fire,2*k)
}
function volley(a,b,w,col,x,tail=.16,k=1){
  if(x<0||x>1+tail)return
  const head=fly(a,b,min(1,x)),end=fly(a,b,max(0,x-tail))
  fx.streak(end,head,w,col,6.8*k)
  fx.streak(end,head,w*2.7,col,.56*k)
  fx.glow(head,w*3.5,col,1.02*k)
  if(x<.14)fx.flare(a,w*13,col,(.14-x)*13*k)
  if(x>1)fx.flare(b,w*9,fire,(1+tail-x)*11*k)
}
// Two ranks curve towards the crossing point at different speeds. A launch
// samples the positions of both hulls, so the salvo follows the same crossing.
function fleet(z,span=1,alt=0,count=16,fireRate=1){
  const rows=[[],[]]
  for(let wing=0;wing<2;wing++){
    const side=wing?-1:1
    for(let i=0;i<count;i++){
      const lead=i<2,seed=i*23+wing*85
      const phase=(rnd(seed+73)+(u-.5)*.41)
      const x=lead?-(33+26*i)+sin(t*.54+seed)*8:mix(-88,21,phase)
      const y=lead?(i?8:-4):signed(seed+4)*18+sin(t*1.24+i)*2
      const depth=lead?(-i*24):signed(seed+8)*43
      const scale=lead?(wing?2.62:1.52):(.24+pow2(rnd(seed+5))*.36)*(wing?1.3:1)
      const pos=v(x*side*span,alt+y*span,z+depth*span)
      const b=boat(wing?(lead?'heavy':'scout'):(lead?'cruiser':'frigate'),pos,scale*span,side*left+sin(seed)*.36,sin(t*.67+seed)*.26,cos(seed)*.12,lead?.72:1.05)
      rows[wing].push(b)
    }
  }
  for(let i=0;i<count*fireRate*2;i++){
    const side=i%2,j=i*49.1
    const a=rows[side][Math.floor(i/2)%count],b=rows[1-side][Math.floor(rnd(j+23)*count)]
    const from=a.local(0,.66,a.enemy?-3.2:-6),to=b.p.clone().addScaledVector(v(signed(j+44),signed(j+75),0),b.extent*.24)
    const phase=(t*(1.12+rnd(j)*.6)+rnd(j+15))%1.36
    const w=(a.scale>.8*span?.21:.115)*span
    if(phase<1.14)volley(from,to,w,a.color,phase,.065+rnd(j+16)*.073,.81)
    if(phase>1&&i%5===0)fx.burst(to,span*(1+rnd(j+81)*3),(phase-1)*2.77,j,0)
  }
  // Long, sustained discharges only on the two full-fleet wides.
  if(n===2||n===5){
    for(const [i,offset] of [.27,1.16,1.92,2.55].entries()){
      const age=s-offset
      if(age<0||age>.73)continue
      const side=i%2,a=rows[side][i===2?1:0],b=rows[1-side][0]
      const muzzle=a.local(0,.46,side?-3.9:-7.42)
      const contact=b.local(0,.45,side?-6.95:-3.16)
      const power=sat(age*11)*sat((.51-age)*7)
      if(power>0)beam(muzzle,contact,.24*span,a.color,power)
      fx.burst(contact,3.2*span,age/.73,93+i,.4)
      lamp(contact,fire,1+214*exp(-age*7),6)
    }
  }
  return rows
}
function pow2(x){return x*x}
function crossfire(num,z,depth,half,flak=1){
  for(let i=0;i<num;i++){
    const k=117*i+74,dir=i%2?-1:1
    const start=v(dir*half,signed(k+2)*half*.31,z+depth*signed(k+3))
    const end=v(-dir*half,signed(k+5)*half*.26,z+depth*signed(k+4))
    const col=dir>0?red:cyan
    const d=(t*(1.04+.685*rnd(k))+rnd(k+8))%1
    volley(start,end,.047+flak*.056*rnd(k+1),col,d,.051+flak*.074*rnd(k+7))
  }
}
function bombard(c,scale,begin,end,seed=0){
  let i=0
  for(const [j,hit] of strikes.entries()){
    const d=t-hit
    if(hit<begin||hit>end||d<-.63||d>1.6)continue
    const r=seed+j,side=j%2?-1:1
    const p=c.clone().add(v(signed(r*19)*scale*2.9,signed(r)*scale,signed(r+5)*scale*1.7))
    volley(p.clone().add(v(side*54,7,-57)),p,.19,side<0?cyan:red,(d+.59)/.59,.28)
    if(d<0)continue
    const size=scale*(.55+.8*rnd(r+27))
    fx.burst(p,size,d/(.99+rnd(j)*.61),j+3,1)
    if(i<5)lamp(p,fire,size*size*4*exp(-d*6),i++)
  }
}
function rupture(o,spot,age,col=cyan){
  const scale=o.scale
  const radii=v(4.12,2.44,7.88).multiplyScalar(scale)
  const p=spot.clone().normalize().multiply(radii).applyQuaternion(o.q).add(o.p)
  fx.shield(o.p,radii,o.q,age/.8,col,spot)
  if(age>=0){
    fx.flare(p,4.2*scale,col,exp(-age*13)*4)
    lamp(p,col,1+scale*scale*32*exp(-age*8),6)
  }
  return p
}
function stars(speed,quantity=128){
  for(let i=0;i<quantity;i++){
    const r=(rnd(i+45)-.5)*48,x=sin(i*2.76)*r,y=cos(i*2.76)*r
    const a=((rnd(i)*74+t*speed)%74)
    const p=v(x,y,-74+a).applyQuaternion(camera.quaternion).add(camera.position)
    const q=v(x,y,-74+a-.015*speed).applyQuaternion(camera.quaternion).add(camera.position)
    if(a<71)fx.streak(p,q,.016,ice,.82*rnd(i+99)*sat((70-a)/12))
  }
}
function sequence(){
  // An armada on the sunward side of the ring.
  if(n===0){
    const x=-10+19*u
    lensAt(v(x-7+15*u,3.1+7*u,5+22*u),v(x+1.6,.64,-4*u),35,.12-.17*u)
    world(t,0,v(364,-333,-533),v(-626,315,-749),[-50,-2,-125,1.6,.73])
    boat('frigate',v(x,0,0),1,left+.09,.12-.1*u,0,1.23,true)
    for(let i=0;i<17;i++){
      const capital=i===0||i===4
      boat(capital?'dreadnought':'frigate',v(x+signed(i)*35-4,i===0?2:signed(i+1)*10,-18-(i%6)*8),capital?1.98:.4+rnd(i)*.35,left+.08,sin(i)*.14,0,.91)
    }
    stars(11,48)
  }else if(n===1){
    lensAt(v(-10+10*u,5-3*u,17-4*u),v(1,1,-23),38,-.24+.28*u)
    world(t,-1,v(320,-160,-520),goldStar,[0,5,-75+26*u,1.12,-.31])
    boat('frigate',v(-1+2*u,-.2,-3-12*u),1,0,.38*sin(6*u),.055,1.66,true)
    for(const side of [-1,1]){
      boat('cruiser',v(side*22,4,-21-12*u),1.64,-side*.11,-side*.12,0,.86)
      for(let j=0;j<9;j++){
        const z=22-j*8-41*u+side*4
        boat('frigate',v(side*(6+4*(j%3))+sin(j+u*3),signed(j+14)*6+2,z),.43+.075*(j%3),side*.05,side*(.17+.28*sin(j+3*u)),.023,1.6)
      }
    }
    stars(44)
    for(let i=0;i<12;i++){
      const a=v(signed(4*i+14)*17,signed(i+3)*16,-82),b=v(signed(i+17)*39,signed(i+19)*20,22)
      volley(a,b,.16,red,(2.6*u-1.67-rnd(i)*.83)*1.51)
    }
  }else if(n===2){
    lensAt(v(-19+29*u,19-9*u,64-23*u),v(0,0,-14),39,-.12+.07*u)
    world(t,0,bluePlanet,goldStar,[5,1,-116,1.54,-.37])
    fleet(-21,.93,0,22,1.2)
    bombard(v(-3,1,-13),6,6,9)
    for(const side of [-1,1])boat(side>0?'heavy':'cruiser',v(side*(66-39*u),-6+side,19),side>0?3.1:2.02,side*right+side*.37,side*.2,0,.87,true)
    crossfire(19,-1,37,84,1.55)
  }else if(n===3){
    lensAt(v(4-7*u,4.1,15.5),v(0,-.58,-3),40,.38*sin(u*6.2)-.14)
    world(t,-1,v(-358,-160,-531),v(476,99,-843),[61,21,-137,2.2,-.48],true)
    const h=boat('frigate',v(sin(u*6)*1.8,-.91+.52*sin(u*8),.8-2*u),.85,sin(u*6-1)*.12,.7*sin(u*6.1),.064*sin(u*7),1.57,true)
    boat('heavy',v(26-42*u,3,-67+46*u),3.96,right-.21,.16,0,.89,true)
    fleet(-96+u*27,.96,0,11)
    for(const side of [-1,1]){
      boat('scout',v(side*(7+u*5),side*2.4,-53+76*u-side*12),.84,PI-.12*side,side*.76,.08,1.45)
      for(let j=0;j<7;j++){
        const a=h.local(side*1.38,1.1,-3),b=v(side*2-2,3,-56+29*u)
        volley(a,b,.09,cyan,(s-.32-j*.23)*2.4,.27)
        volley(v(side*14,-3,-66),v(-7*side,signed(j)*6,26),.15,red,(s-.25-j*.37)*1.86,.21)
      }
    }
    bombard(v(5,1,-36+u*21),4.6,9,11.5,17)
    stars(54)
  }else if(n===4){
    lensAt(v(17-13*u,9-1.8*u,14+5*u),v(1.7,0,0),35,.16-.3*u)
    world(t,0,null,v(444,63,-839),null)
    const h=boat('frigate',v(0,0,0),1.44,-.82,.1-.28*u,0,1.22,true)
    fleet(-85,.9,4,10)
    for(const [i,hit] of [11.97,12.32,12.98].entries()){
      const age=t-hit,side=i===1?-1:1
      const p=rupture(h,v(side*.75,.84,-.97+i*.93),age)
      volley(v(36-i*7,12+i*4,-61),p,.3,red,1+age*1.8,.28)
      if(age>0)fx.burst(p,1.54,age*1.55,32+i,0)
    }
    crossfire(12,-23,21,41)
    stars(29,55)
  }else if(n===5){
    lensAt(v(-6+14*u,88-31*u,27),v(0,0,0),44,.59-.76*u)
    world(t,0,v(537,-515,-231),v(-536,321,-700),null,true)
    fleet(0,.94,0,24,1.4)
    crossfire(14,0,23,80,1.5)
    bombard(v(1,6,4),9.1,13.5,16,62)
    for(let j=0;j<6;j++)boat('frigate',v(-47+96*u-j*6,33+2*j,5+j*3-31*u),.67,left+.37,.39,.11,1.55)
  }else if(n===6){
    lensAt(v(-7+9*u,6.2,16-3*u),v(3,-.55,-2),39,.18-.31*u)
    world(t,1,v(365,-238,-505),v(-371,92,-930),null,true)
    const h=boat('dreadnought',v(-9+4*u,-3.6,0),2.14,-1.16,.14,0,.73,true)
    const f=boat('heavy',v(23-14*u,-3.4,-40),2.73,1.4,-.2,0,.82)
    fleet(-90,1,5,13)
    for(let i=0;i<5;i++){
      const a=h.local(1.91,1.34,3.4-i*1.87),b=f.local(0,.93,-1+i*.4)
      const age=s-.19-i*.33
      const k=sat(age*14)*sat((.33-age)*8)
      if(k>0){
        beam(a,b,.32,cyan,k)
        lamp(a,cyan,1+k*39,6)
      }
      volley(b,a,.2,red,age*1.4,.12)
    }
    crossfire(18,-34,39,60)
    bombard(v(15,-3,-34),6.3,16,18.5,55)
  }else if(n===7){
    lensAt(v(7-12*u,2.4+u,9),v(-1,0,-1),38,-.34+.74*u)
    world(t,1,v(-291,-183,-460),v(512,151,-847),null,true)
    boat('scout',v(-3+6*u,.5,-5+8*u),1.03,PI-.59,-.81+1.26*u,-.06,1.43,true)
    for(let i=0;i<9;i++)boat(i%4?'scout':'heavy',v(signed(i)*26,signed(i+7)*9,-21-i*3+18*u),i%4?.69:2.24,PI-.31,sin(i)*.72,0,1.03)
    bombard(v(-3,1,-14),5.7,18.5,20,83)
    crossfire(18,-11,19,39,1.3)
    stars(48)
  }else if(n===8){
    lensAt(v(27-9*u,-6+16*u,43-11*u),v(0,0,-5),39,.19-.36*u)
    world(t,1,v(-151,-132,-592),v(603,143,-810),[-19,16,-114,1.73,.33])
    fleet(-28,1.18,4,18)
    const y=.18+u*.42
    boat('heavy',v(4-u*8,0,0),4.02,right+.31,y,0,.96,true)
    for(let i=0;i<6;i++){
      const age=s-i*.145
      const p=v(12-i*4,-1+cos(i*2.7)*4,1)
      volley(v(-55,14,-17),p,.24,cyan,age*1.83,.18)
      if(age>.55)fx.burst(p,6.2,(age-.55)*.8,i+31,.5)
    }
    stars(20,65)
  }else if(n===9){
    lensAt(v(-4+6*u,3,13-2*u),v(0,-.6,-5),43,-.52+.97*u)
    world(t,1,v(302,-151,-497),v(-495,167,-812),[0,2,-65+80*u,1.14,-.16])
    boat('frigate',v(-.4+sin(u*5),-1,.3-2*u),.74,.17*sin(u*6),.49-.93*u,.09,1.72,true)
    fleet(-116+u*43,1,0,14)
    for(let i=0;i<18;i++){
      const side=i%2?1:-1
      const z=-74+u*80-i*2
      const a=PI*2*rnd(i)
      const pos=v(sin(a)*22,cos(a)*22,z)
      volley(pos,v(side*16,signed(i*32)*7,23),.124,red,(s+.61-rnd(3*i)*2.32)*1.28)
      if(i<7)boat('scout',v(side*(5+i*3),i*2-6,z+11*i),.71,PI+.22*side,.36*i,0,1.2)
    }
    bombard(v(4,-2,-43+u*38),5,22,24,15)
    stars(80)
  }else if(n===10){
    lensAt(v(-5+5*u,5.3-1.6*u,15),v(1,-.59,-.7),31-.8*u,.03-.15*u)
    world(t,0,v(456,-212,-601),v(-696,103,-897),null)
    const h=boat('frigate',v(0,.1,-4+u*1.7),1,PI-.42,.07+.14*u,0,.82,true)
    const point=h.local(0,.42,-7.35)
    const f=smooth((u-.11)*1.2)
    fx.glow(point,.22+2.48*f,cyan,3*f)
    fx.flare(point,3.22*f,ice,2.3*f)
    lamp(point,cyan,1+53*f,1)
    for(let i=0;i<110;i++){
      const phase=(rnd(i)+s*.91)%1,dir=v(signed(i+6),signed(i+13),signed(i+26)).normalize()
      const offset=(1-phase)**2*5.93
      fx.streak(point.clone().addScaledVector(dir,offset+.44),point.clone().addScaledVector(dir,offset),.016,cyan,phase*4*f)
    }
    stars(5,96)
  }else if(n===11){
    const age=t-blow
    lensAt(v(-17+31*u,9+9*u,48-19*u),v(1,1,-5),34+7*u,.12-.21*u)
    world(t,0,v(371,-316,-629),goldStar,[-49,9,-103,1.82,.51])
    fleet(-66,1,0,12)
    const p=v(3-3*u,0,-5)
    if(age<0)boat('heavy',p,4.45,1.21,.16,0,.7,true)
    else wreck(p,4.45,1.21,.16,age*1.27,73)
    if(age<.12){
      const a=v(-33,-6,21)
      const b=fly(a,p,sat(s/.5))
      beam(a,b,.66,cyan,sat((.12-age)*6))
    }
    if(age>=0){
      const a=p.clone().add(v(-4,2,5))
      fx.wave(a,61,age/2.1,ice,v(.14,.94,.31).normalize())
      fx.burst(a,16,age/2.77,32,2)
      lamp(a,fire,1+1174*exp(-age*2),2)
      for(let i=0;i<6;i++){
        const dt=age-.116-i*.26
        if(dt<0)continue
        const b=p.clone().add(v(signed(i+7)*12,signed(i+11)*4,4+signed(i+13)*8))
        fx.burst(b,7.2+4*rnd(i),dt/1.83,17+i,.75)
      }
    }
    const x=s-3.15
    boat('frigate',v(1+21*x,10.5+5.2*x,15+11*x),.82,left-.5,.45-.84*x,.21,1.62,true)
    crossfire(18,-53,32,110)
    stars(21,65)
  }else return
  fx.flush()
  expose(scene,camera,t,n===10?.56:.70,shake*.24)
}
await Promise.all([document.fonts.load('800 154px "VR Shift"','VOID RIFT'),document.fonts.load('600 30px Unbounded','ДЕВЯТЫЙ ГОЛОС')])
while(!ready.image)await new Promise(r=>setTimeout(r,25))
window.capture=(frame,samples=1)=>{
  for(let i=0;i<samples;i++){
  t=(frame+i*.54/samples)/fps;n=cuts.findLastIndex(c=>t>=c)
  s=t-cuts[n];u=s/(cuts[n+1]-cuts[n])
  shake=strikes.reduce((k,h)=>max(k,t>=h?exp((h-t)*9)*(h===blow?2:1):0),0)
  sequence()
  ctx.globalAlpha=1/(i+1)
  if(n<12)ctx.drawImage(renderer.domElement,0,0,W,H)
  ctx.globalAlpha=1
  if(n===12)break
  }
  titles(ctx,frame/fps,W,H)
  return screen.toDataURL('image/jpeg',.965).split(',')[1]
}
