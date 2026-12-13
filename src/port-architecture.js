import * as T from 'three'
import {Fabricator} from './fabricator.js'

const tau=2*Math.PI
const graphite=0x101a27,iron=0x27354a,steel=0x506282,pearl=0x9aaec0,white=0xc8d8dc
const copper=0xbf683a,oxide=0x8f4732,patina=0x328e88
const cyan=[0x40dfff,1],ice=[0xa8f0ff,1],amber=[0xffa754,1],red=[0xff3e63,1]
const lens=[0x0b2440,4],mirror=[0x6a9fb9,4],kiln=[0xff6119,5],shade=[0x312434,6]

// Bake whole subassemblies into one indexed batch. The lathe in Fabricator
// uses +Y as its axis, so bearings and optical heads need a local frame.
export class Structure extends Fabricator{
  place(x,y,z,build,{pitch=0,yaw=0,roll=0,sx=1,sy=1,sz=1}={}){
    const start=this.xyz.length,c=this.c,s=this.s
    this.frame(0)
    build()
    this.c=c;this.s=s
    const rot=new T.Euler(pitch,yaw,roll,'YXZ'),v=new T.Vector3()
    const m=new T.Matrix4().makeRotationFromEuler(rot).scale(new T.Vector3(sx,sy,sz)).setPosition(x,y,z)
    for(let i=start;i<this.xyz.length;i+=3){
      v.fromArray(this.xyz,i).applyMatrix4(m)
      this.xyz[i]=c*v.x+s*v.z;this.xyz[i+1]=v.y;this.xyz[i+2]=c*v.z-s*v.x
    }
  }
  rod(a,b,w,m){
    const start=this.xyz.length/3
    const d=new T.Vector3().subVectors(new T.Vector3(...b),new T.Vector3(...a)).normalize()
    const u=new T.Vector3(Math.abs(d.y)>.9?1:0,Math.abs(d.y)>.9?0:1,0).cross(d).normalize().multiplyScalar(w/2)
    const v=new T.Vector3().crossVectors(d,u)
    this.paint(m)
    for(const [x,y,z] of [a,b])for(const [i,j] of [[1,1],[1,-1],[-1,-1],[-1,1]]){
      this.vertex(x+i*u.x+j*v.x,y+i*u.y+j*v.y,z+i*u.z+j*v.z)
    }
    this.connect(start,start+4,4)
  }
}

function spine(g,lod,z1,z2,width){
  const n=lod===2?15:8
  for(const sign of [-1,1]){
    const x=sign*width*.5
    g.box((z1+z2)/2,-.45,.32,.53,z2-z1,steel,x)
    if(!lod)continue
    g.box((z1+z2)/2,-.14,.155,.12,z2-z1,pearl,x)
    g.box((z1+z2)/2,-.82,.15,.24,z2-z1,iron,x)
    if(lod===2)g.box((z1+z2)/2,-.54,.13,.16,z2-z1,copper,x+sign*.18)
  }
  if(lod)for(let i=0;i<n;i++){
    const step=(z2-z1)/n,x=(i%2?1:-1)*width*.5
    g.brace(z1+(i+.5)*step,-.35,x,-x,step,.084,pearl)
    if(lod===2)g.box(z1+i*step,-.41,width+.36,.64,.142,iron)
  }
}

// Two transverse furnaces. The hot side of each radiator faces the drum.
// The tips of the copper loops return under a dark, cold outer plate.
function foundry(g,lod){
  const n=[10,12,16][lod]
  spine(g,lod,-9,9,1.74)
  for(const z of [-4.23,4.23])g.place(0,0,z,()=>{
    g.cylinder(0,2.65,2.65,5.38,steel,n)
    g.cylinder(0,1.06,1.06,19.7,iron,n)
    for(const s of [-1,1]){
      g.cylinder(s*2.85,s>0?1.55:2.74,s>0?2.74:1.55,1.43,pearl,n)
      if(lod){
        for(const y of [1.91,2.51]){
          g.rim(2.68,s*y,.22,.25,graphite,0,tau,n)
          g.rim(2.806,s*y,.051,.083,copper,0,tau,n)
        }
        g.cylinder(s*5.82,1.33,1.33,4.95,kiln,n)
      }
      for(let j=0;j<3;j++){
        const r=3.12-j*.24,y=s*(4.7+1.96*j)
        g.cylinder(y,r,r,.57,j===2?steel:iron,n)
        if(!lod)continue
        g.rim(r,y,.19,.34,j===2?pearl:oxide,0,tau,n)
        g.rim(r-.22,y-s*.305,.41,.18,copper,0,tau,n)
        g.rim(r-.56,y-s*.39,.23,.1,kiln,0,tau,n)
        if(lod===2)for(let i=0;i<6;i++){
          g.frame(i*tau/6)
          const tip=r-.28
          g.box((tip+1.27)*.5,y-s*.41,.109,.14,tip-1.27,copper)
          g.box(tip,y,.19,.61,.79,steel)
          if(i%3===0)g.box(r+.131,y,.145,.19,.061,amber)
        }
      }
      if(lod){
        g.cylinder(9.51*s,1.48,1.48,.83,graphite,n)
        g.rim(1.16,s*10,.24,.23,pearl,0,tau,n)
        g.rim(.86,s*10,.094,.067,cyan,0,tau,n)
        if(lod===2){
          g.cylinder(10.04*s,.634,.634,.19,steel,10)
          for(let j=0;j<8;j++){
            g.frame(j*tau/8)
            g.box(1.166,10.12*s,.17,.18,.476,j%2?iron:copper)
            g.box(2.34,8.98*s,.31,.14,.33,j%2?white:amber)
          }
        }
      }
    }
    if(lod)for(let i=0;i<12;i++){
      g.frame(i*tau/12)
      g.box(2.66,0,.84,3.41,.18,i%4===0?copper:i%3?steel:pearl)
      g.box(2.786,0,.55,1.83,.08,iron)
      if(lod===2)for(const side of [-1,1]){
        g.box(2.83,side*1.49,.7,.46,.155,iron)
        g.box(2.912,side*1.45,.49,.097,.033,i%4===0?amber:pearl)
      }
    }
  },{roll:Math.PI/2})
  g.cylinder(.6,1.65,2,2.52,oxide,n)
  g.cylinder(1.96,1.45,1.61,.37,graphite,n)
  g.rim(1.12,2.22,.38,.26,kiln,0,tau,n)
  if(lod)for(const z of [-8.58,8.58])g.box(z,.11,2.66,1.35,1.53,pearl,0,.21)
}

function spectrometer(g,lod){
  const n=[12,24,44][lod],R=7.22
  for(let i=0;i<3;i++){
    g.frame(i*tau/3+Math.PI)
    g.place(0,0,R,()=>{
      g.cylinder(-.74,3.55,2.49,1.72,steel,n)
      g.rim(3.44,.29,.53,1.41,white,0,tau,n)
      g.cylinder(.52,3.08,3.23,.92,lens,n)
      if(!lod)return
      g.cylinder(1.086,2.49,3.11,.29,lens,n)
      g.cylinder(1.274,1.52,2.52,.1,lens,n)
      // Dichroic filter under the lip. Its crescent reflects only on one side.
      g.rim(2.71,1.22,.082,.063,ice,2.13,1.78,18)
      g.rim(2.53,1.254,.047,.049,cyan,2.49,1.31,14)
      g.rim(3.15,1.032,.26,.217,graphite,0,tau,n)
      g.rim(3.51,1.003,.064,.048,ice,0,tau,n)
      g.rim(3.69,.14,.2,.18,iron,0,tau,n)
      g.rim(3.74,.04,.19,.083,amber,0,tau,n)
      for(let j=0;j<12;j++){
        g.frame(j*tau/12)
        g.box(3.52,.13,.52,1.827,.53,j%3?pearl:steel)
        if(lod===2){
          g.box(3.54,1.1,.38,.149,.415,iron)
          g.box(3.59,1.21,.234,.07,.058,j%3?white:amber)
          g.box(3.77,-.227,.173,.61,.128,graphite)
        }
      }
    })
    // Centre of the triangle stays empty, including through the dock.
    g.place(0,-.44,-R/2,()=>spine(g,lod,-6.45,6.45,.82),{yaw:Math.PI/2})
  }
}

function threshold(g,lod){
  g.frame(-.28)
  const n=[10,24,48][lod]
  for(const side of [-1,1]){
    const a=side<0?Math.PI:0
    g.place(side*4.19,side*.49,side*1.91,()=>{
      const start=-.58,span=3.83
      g.rim(5.44,0,1.84,1.83,oxide,start,span,n)
      g.rim(3.98,0,.43,.57,steel,start,span,n)
      if(lod){
        for(const [r,y,w,h,mat] of [[6.29,.6,.43,.24,copper],[5.88,1,.21,.21,graphite],[5.4,.92,.65,.12,iron],
          [5.33,1,.114,.069,cyan],[4.55,-.57,.43,.34,patina],[3.92,.34,.11,.12,ice]]){
          g.rim(r,y,w,h,mat,start,span,n)
        }
        for(let i=1;i<13;i++){
          g.frame(start+span*i/13)
          g.box(5.33,0,.31,2.23,2.52,iron)
          g.box(4.28,0,.188,.59,.89,copper)
          if(lod===2){
            g.box(5.98,1.073,.52,.36,.81,patina,0,.097)
            g.box(5.98,1.273,.23,.069,.31,i%3?cyan:red)
            g.box(6.52,.067,.235,.29,.35,pearl)
          }
        }
      }
      for(const angle of [start,start+span]){
        g.frame(angle)
        g.place(0,.33,5.32,()=>{
          g.cylinder(.053,1.24,1.065,1.97,copper,lod?18:8)
          g.cylinder(1.09,.89,.97,.25,lens,lod?18:8)
          g.rim(.736,1.24,.169,.072,ice,0,tau,lod?18:8)
          if(lod)g.cylinder(1.29,.39,.63,.21,cyan,16)
        })
      }
    },{yaw:a})
    g.rod([0,0,0],[side*8.16,side*.49,side*1.91],1.32,steel)
    if(lod)g.rod([0,.68,0],[side*8.16,.68+side*.49,side*1.91],.14,patina)
  }
  g.cylinder(0,1.91,1.41,2.43,oxide,lod?22:8)
  g.cylinder(1.3,1.29,1.6,.32,graphite,lod?22:8)
  if(lod)g.rim(1.27,1.47,.11,.13,cyan,0,tau,24)
}

function dish(g,lod){
  const n=[12,24,40][lod],r=4.36
  const wall=[[.21,.04],[1.63,.32],[3.22,1.09],[r,2.17]]
  // Closed shells for each convex part of the parabola, with a separate
  // rear lattice. The focus rides on the same trunnion as the reflector.
  for(let i=0;i+1<wall.length;i++){
    const [x,y]=wall[i],[u,v]=wall[i+1]
    g.turn([[x,y],[x,y-.21],[u,v-.21],[u,v]],mirror,0,tau,n)
  }
  g.rim(r,2.13,.162,.38,white,0,tau,n)
  g.cylinder(3.95,.24,.49,.66,graphite,n)
  g.cylinder(4.32,.27,.27,.16,cyan,n)
  for(let i=0;i<3;i++){
    g.frame(i*tau/3)
    g.rod([0,2.03,r],[0,3.93,.19],.128,pearl)
  }
  if(!lod)return
  g.rim(4.46,2.16,.085,.125,iron,0,tau,n)
  g.rim(4.5,2.1,.062,.064,cyan,0,tau,n)
  g.rim(3.25,.78,.158,.289,steel,0,tau,n)
  g.rim(1.65,.031,.2,.24,steel,0,tau,n)
  g.cylinder(-.23,.58,.94,.57,iron,18)
  g.cylinder(3.63,.41,.28,.15,ice,16)
  for(let j=0;j<18;j++){
    g.frame(j*tau/18)
    g.rod([0,-.41,.44],[0,.58,3.22],.149,iron)
    g.rod([0,.58,3.22],[0,2,r],.149,pearl)
    g.box(r,2.22,.21,.47,.31,j%3?steel:copper)
    if(lod===2){
      g.rod([0,-.42,.44],[0,1.77,r],.057,copper)
      g.rod([0,.59,3.22],[1.48,1.91,r*.938],.062,steel)
      for(let i=0;i+1<wall.length;i++){
        const [x,y]=wall[i],[u,v]=wall[i+1]
        g.rod([0,y+.024,x],[0,v+.024,u],.047,pearl)
      }
      g.box(r,2.49,.11,.105,.14,j%3?ice:amber)
    }
  }
}

function sentry(g,lod){
  g.place(0,0,0,()=>spine(g,lod,-10.18,10.18,1.56),{yaw:Math.PI/2})
  g.cylinder(.21,1.47,2.16,2.62,iron,lod?24:10)
  g.cylinder(1.56,1.14,1.44,.41,pearl,lod?24:10)
  if(lod)g.rim(1.36,1.17,.43,.136,cyan,0,tau,24)
  for(const s of [-1,1]){
    const x=s*5.74,h=s>0?5.65:6.23
    g.box(0,.23,1.05,3.29,1.41,steel,x,lod?.24:0)
    g.box(0,1.12,.28,1.12,.45,pearl,x)
    g.box(0,h/2,.3,h,.35,pearl,s*1.84)
    g.box(0,h,.31,.21,.29,red,s*1.84)
    if(lod){
      g.box(0,1.77,.83,4.13,.76,steel,1.84*s,.096)
      g.box(0,3.46,.43,2.09,.36,white,1.84*s)
      g.box(0,4.47,.31,.12,.4,cyan,1.84*s)
      for(let j=0;j<9;j++){
        g.box(0,2.15+j*.18,1.17,.09,1.23,j%3?iron:pearl,s*1.84)
        if(lod===2)g.box(.64,2.15+j*.18,.45,.078,.066,j%3?ice:graphite,s*1.84)
      }
      g.rod([s*8.89,-.18,0],[x,1.46,0],.24,steel)
      g.rod([s*3.35,-.18,0],[x,1.46,0],.24,steel)
      g.box(0,-.36,1.28,1.66,2.36,copper,s*9.82,.18)
      g.box(0,.52,.37,.154,1.02,cyan,s*9.82)
    }
  }
  g.place(5.74,1.36,0,()=>dish(g,lod),{pitch:.44,roll:-.24,sx:.71,sy:.71,sz:.71})
}

function meridian(g,lod){
  // Each pressure gallery has its own course. The outer elbows turn back
  // inwards; a round observation lounge caps the end of every gallery.
  for(let j=-2;j<=2;j++){
    const k=Math.abs(j),s=Math.sign(j)
    g.frame(j*.615)
    const elbow=k===2?7.79:8.76,reach=[13.28,11.4,10.39][k]+.19*s
    const w=1.94-.21*k
    g.box((elbow+1)/2,0,w,1.74,elbow-1,pearl,0,lod?.32:0)
    const wing=k===2?-.85*s:0,len=reach-elbow
    if(lod){
      for(const side of [-1,1]){
        g.box((elbow+1)/2,.08,.21,.59,elbow-1,iron,w*.48*side)
        g.box((elbow+1)/2,.2,.072,.086,elbow-1,k===2?amber:cyan,(w*.48+.116)*side)
      }
      g.box((elbow+1)/2,.897,w*.53,.26,elbow-1,steel)
      for(let i=0;i<7;i++){
        const z=2.1+i*.8
        g.box(z,1.09,w*.61,.16,.68,i%3?white:iron)
        if(lod===2){
          for(const side of [-1,1]){
            g.box(z,1.01,.16,.12,.63,graphite,.39*w*side)
            for(let a=-1;a<=1;a++)g.box(z+a*.19,1.098,.098,.067,.144,i%3?k===1?amber:ice:steel,.39*w*side)
          }
        }
      }
    }
    g.place(0,0,elbow,()=>{
      g.box(len/2-.32,0,w,1.74,len+.93,pearl,0,lod?.31:0)
      g.place(0,0,len,()=>{
        g.cylinder(.17,1.55,1.12,2.36,white,lod?18:9)
        if(lod){
          g.rim(1.28,.9,.72,.47,graphite,0,tau,18)
          g.rim(1.635,.87,.046,.133,j===0?amber:cyan,0,tau,18)
        }
        g.cylinder(1.39,1.2,1.26,.29,graphite,lod?18:9)
        if(lod)g.cylinder(1.654,.63,1.08,.34,lens,18)
        if(lod===2)for(let i=0;i<14;i++){
          g.frame(i*tau/14)
          g.box(1.58,.91,.089,.781,.28,pearl)
          g.box(1.231,1.53,.37,.06,.102,i%4?ice:copper)
        }
      })
    },{yaw:wing})
  }
  g.frame(0)
  g.cylinder(.19,2.62,2.12,2.7,iron,lod?32:10)
  if(lod){
    g.cylinder(1.74,1.59,2.2,.74,white,24)
    g.rim(1.91,1.97,.2,.15,cyan,0,tau,24)
    for(const [r,y] of [[5.15,1.61],[6.76,-1.96]]){
      g.rim(r,y,.49,.44,steel,-1.23,2.46,28)
      g.rim(r,y+.24,.19,.062,ice,-1.23,2.46,28)
      for(let i=-2;i<=2;i++){
        g.frame(i*.615)
        g.box(r,y/2,.26,Math.abs(y),.45,iron)
      }
      g.frame(0)
    }
  }
}

function thaw(g,lod){
  const n=[6,12,20][lod]
  const start=-3.03,span=4.9,r=7.55
  g.rim(r,0,1.91,2.58,steel,start,span,n*2)
  for(const a of [start,start+span]){
    g.frame(a);g.box(r*.5,0,.52,.48,r,pearl)
  }
  g.frame(0)
  g.rod([r*Math.sin(start),.5,r*Math.cos(start)],[r*Math.sin(start+span),.5,r*Math.cos(start+span)],.248,amber)
  for(let i=0;i<11;i++){
    g.frame(start+i*span/10)
    g.place(0,0,r,()=>{
      g.cylinder(.08,1.69,1.28,3.07,white,n)
      g.cylinder(1.61,1.09,1.29,.22,lens,n)
      if(lod){
        g.rim(1.49,1.62,.32,.39,white,0,tau,n)
        g.rim(1.16,1.73,.104,.08,steel,0,tau,n)
        g.rim(1.58,.62,.24,.57,iron,0,tau,n)
        g.rim(1.63,.617,.22,.066,i%4?ice:amber,0,tau,n)
      }
      if(lod===2)for(const s of [-1,1]){
        g.box(s*1.58,-.18,.48,2.7,.32,pearl,0,.092)
        g.box(s*1.758,.19,.081,1.46,.088,steel)
        g.box(s*1.74,1.19,.41,.21,.167,i%4?cyan:amber)
      }
    },{sz:1.5,roll:.168*Math.sin(2*i)})
  }
  g.frame(0)
  g.cylinder(0,2.15,1.63,2.26,steel,n)
  g.cylinder(1.11,1.34,1.63,.32,white,n)
  if(lod)g.rim(1.68,.98,.33,.19,ice,0,tau,n)
}

function forge(g,lod){
  const n=[12,28,52][lod]
  // The narrow flared cowl overhangs the central throat.
  for(let i=0;i<4;i++){
    const r=3.18+i*1.93,y=2.81-i*1.56
    g.turn([[r-.46,y-.84],[r+.63,y-.84],[r-.36,y+.58],[r-.89,y+.58]],i%2?oxide:iron,0,tau,n)
    g.rim(r-.69,y+.62,.62,.14,copper,0,tau,n)
    if(lod){
      g.rim(r-.84,y-.28,.59,.18,kiln,0,tau,n)
      g.rim(r+.48,y-.79,.57,.15,patina,0,tau,n)
      if(lod===2)for(let j=0;j<18;j++){
        g.frame(j*tau/18)
        g.rod([0,y+.66,r-.31],[0,y-.78,r+.73],.24,graphite)
        g.box(r+.733,y-.68,.14,.078,.088,j%3?steel:ice)
      }
    }
  }
  g.cylinder(0,1.97,3.23,2.89,shade,n)
  g.cylinder(1.46,1.59,1.83,.22,[0xff671d,7],n)
  for(let i=0;i<3;i++){
    g.frame(i*tau/3-.17)
    g.rod([0,-3.35,10.43],[0,3.33,2.29],.79,steel)
    g.rod([0,-3.35,10.43],[0,-1.31,2.13],.57,iron)
    if(lod){
      g.rod([0,-2.88,10.69],[0,3.72,2.55],.17,patina)
      g.box(10.12,-3.02,1.14,1.96,1.11,oxide,0,.19)
      g.box(10.12,-2,1.03,.18,.89,cyan)
    }
  }
}

// Return the static batch and at most one independently animated assembly.
export function architecture(id,lod,material){
  const root=new T.Group(),g=new Structure()
  root.name=id
  const build={B3:foundry,SB2:spectrometer,KB2:threshold,B1:sentry,B4:meridian,SB1:thaw,KB1:forge}[id]
  build(g,lod)
  root.add(new T.Mesh(g.geometry(),material))
  if(id==='B1'){
    const head=new Structure()
    dish(head,lod)
    const mirror=new T.Mesh(head.geometry(),material)
    mirror.position.set(-5.74,1.35,0)
    root.add(mirror)
    root.userData.move=t=>mirror.rotation.set(-.41+.17*Math.sin(t*.193),0,.21+.13*Math.cos(t*.193))
  }
  if(id==='B4'&&lod){
    const cab=new Structure()
    cab.box(0,0,1.44,.72,.74,white,0,.16)
    cab.box(.03,.154,1.49,.29,.78,lens)
    cab.box(.03,.363,.81,.068,.39,amber)
    const train=new T.Mesh(cab.geometry(),material)
    root.add(train)
    root.userData.move=t=>{
      const a=Math.sin(t*.36)*1.16
      train.rotation.y=a
      train.position.set(5.15*Math.sin(a),2.23,5.15*Math.cos(a))
    }
  }
  return root
}
