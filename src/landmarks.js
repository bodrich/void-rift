export {station} from './ports.js'
import {serviceCraft} from './service-craft.js'
import * as T from 'three'
import {Fabricator} from './fabricator.js'
import {miningRig} from './mining-rig.js'
import {surfaceMap} from './finish.js'
import {lighting,lightShader} from './lighting.js'
import {spillShader,driveLamp} from './rays.js'

const tau=2*Math.PI
const dark=0x111825,iron=0x243448,steel=0x506882,white=0xbed1d8,rust=0x853f29,brass=0xbe7040
const cold=[0x29cbff,1],warm=[0xff9b38,1],pink=[0xff1d93,1],green=[0x31fcb0,1],violet=[0xb052ff,1]
const beacon=[0x99faff,2],strobe=[0xcf72ff,3]

export function cladding(clock,port=false){
  return new T.ShaderMaterial({
    defines:port?{PORT:1}:{},
    side:T.DoubleSide,uniforms:{...lighting,...driveLamp,metal:{value:surfaceMap()},clock,cover:{value:new T.Vector4()}},
    vertexShader:`
      attribute vec4 paint;
      varying vec3 p,w;
      varying vec4 coat;
      void main(){
        p=position;w=(modelMatrix*vec4(position,1.)).xyz;
        coat=vec4(paint.rgb/255.,paint.a);
        gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
      }`,
    fragmentShader:lightShader+spillShader+`
      uniform sampler2D metal;
      uniform float clock;
      uniform vec4 cover;
      uniform vec3 bounceSource;
      varying vec3 p,w;
      varying vec4 coat;
      void main(){
        vec3 n=normalize(cross(dFdx(w),dFdy(w)));
        vec3 a=abs(normalize(cross(dFdx(p),dFdy(p))));
        vec2 uv=a.y>max(a.x,a.z)?p.xz:(a.x>a.z?p.zy:p.xy);
        vec4 tile=texture2D(metal,uv*.26);
        vec3 eye=normalize(cameraPosition-w);
        float d=distance(w,cameraPosition);
        // A line of sight through the upper arch can cross the tracking
        // camera. Cut only the foreground, never the navigable rim.
        if(cover.w>0. && w.y>1.){
          vec3 beam=cover.xyz-cameraPosition;
          float u=dot(w-cameraPosition,beam)/dot(beam,beam);
          if(u<1. && length(w-cameraPosition-u*beam)<4.5+max(0.,1.-u)*7.)discard;
        }
        vec3 key=normalize(vec3(.3,.78,-.54)),sun=fromStar(w);
        float edge=pow(1.-abs(dot(eye,n)),3.);
        float flash=pow(max(0.,dot(key,reflect(-eye,n))),21.);
        float light=max(0.,dot(sun,n));
        vec3 col=coat.rgb*(.24+.93*tile.r)*(.11+voidLight()+.54*light*directSun()+
          planetBounce()*(.22+.94*max(0.,dot(key,n))));
        col+=planetBounce()*(edge*.25+flash*.41)*tile.r;
        col+=blueSpill(w,n)*.72;
        col+=pow(max(0.,dot(sun,reflect(-eye,n))),51.)*directSun()*tile.r;
        float haze=smoothstep(55.,354.,d);
        col=mix(col,voidLight(),.7*haze);
        #ifdef PORT
        // Recessed plates, edge catches and short strands of lit portholes
        // on the same indexed surface. Fade subpixel work before it aliases.
        vec2 panel=uv*vec2(.94,1.63);
        panel.x+=floor(panel.y)*.5;
        vec2 fw=max(fwidth(uv)*vec2(.94,1.63),vec2(.001));
        vec2 q=fract(panel);
        float fine=1.-smoothstep(.08,.32,max(fw.x,fw.y));
        if(coat.w<.5){
          vec2 seam=smoothstep(vec2(.009)-fw*.5,vec2(.029)+fw*.5,min(q,1.-q));
          float raised=1.-smoothstep(.012,.043+fw.y,abs(q.y-.058));
          float id=fract(dot(floor(panel),vec2(.293,.716)));
          float cell=1.-smoothstep(.19,.29+fw.x,abs(fract(q.x*6.)-.5));
          float row=1.-smoothstep(.036,.064+fw.y,abs(q.y-.64));
          float block=fract(dot(floor(panel/vec2(4.,2.)),vec2(.583,.317)));
          float shift=.68+.32*smoothstep(-.6,.6,sin(clock*.43+block*29.));
          float cabin=step(.724,block)*shift*step(.128,q.x)*step(q.x,.868)*row*cell;
          col+=coat.rgb*(.071+.164*tile.b)*max(.22,n.y);
          col*=mix(1.,(.52+.57*seam.x*seam.y)*(.68+.44*id),fine);
          col+=fine*(raised*.18*planetBounce()+cabin*(block>.918?vec3(.94,.48,.17):vec3(.17,.71,.94)));
        }else if(coat.w>6.5){
          // Finite overhang on the innermost cowl shades part of the throat.
          vec2 edge=p.xz+normalize(sun.xz)*.81;
          col=coat.rgb*vec3(1.98,1.24,.83)*(1.-.91*smoothstep(1.64,2.12,length(edge)));
        }else if(coat.w>5.5){
          col*=.19+.46*smoothstep(.69,1.69,length(p.xz));
        }else if(coat.w>4.5){
          col=coat.rgb*vec3(1.65,.87,.46)*(.89+.11*cos(clock*1.54));
          col*=1.-.49*fine*smoothstep(.29,.47,abs(fract(uv.y*6.2)-.5));
        }else if(coat.w>3.5){
          vec3 ray=reflect(-eye,n);
          float disc=smoothstep(.68,.85,dot(ray,normalize(bounceSource-w)));
          float horizon=exp(-abs(dot(ray,normalize(bounceSource-w))-.81)*32.);
          float arc=smoothstep(.76,.96,dot(ray,normalize(vec3(.42,.84,-.35))));
          col=col*.63+planetBounce()*(.58*disc+.42*horizon+.71*edge+.27*arc);
          col+=directSun()*pow(max(0.,dot(ray,sun)),89.)*1.9;
          col+=vec3(.23,.62,.86)*pow(max(0.,dot(ray,key)),26.);
        }else
        #endif
        if(coat.w>.5){
          float chase=pow(.5+.5*cos(p.x*1.31-clock*3.4),6.);
          float pulse=pow(.5+.5*cos(abs(p.x)*1.5+p.z*.76+clock*2.5),4.);
          col=pow(coat.rgb,vec3(1.65))*(coat.w<1.5?1.91:.33+2.77*(coat.w<2.5?chase:pulse));
          col*=1.-.48*haze;
        }
        gl_FragColor=vec4(col,1.);
      }`
  })
}
export function flare(parent,map,x,y,z,size,color,w=1){
  const s=new T.Sprite(new T.SpriteMaterial({color,map,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
  s.position.set(x,y,z);s.scale.set(size*w,size,1);parent.add(s)
  return s
}
function model(f,mat,parent,x=0,y=0,z=0){
  const m=new T.Mesh(f.geometry(),mat)
  m.position.set(x,y,z)
  parent.add(m)
  return m
}
function beam(f,x,y,z,length,w,c){
  f.box(z,y,w*.71,w*.65,length,c,x,.15)
  for(const sign of [-1,1]){
    f.box(z,y,w*.1,w,length,iron,x+sign*w*.45,.06)
    f.box(z,y+w*.5,w*.04,.04,length*.97,steel,x+sign*w*.45)
  }
  const count=Math.ceil(length/.85)
  for(let i=0;i<count;i++){
    const pos=z+((i+.5)/count-.5)*length
    f.box(pos,y+.43*w,w*.89,.23*w,length/count*.88,i%4===1?c:steel,x,.04)
    f.box(pos,y+.551*w,w*.33,.024,length/count*.74,dark,x)
    if(i%3)f.box(pos,y+.56*w,w*.06,.033,.21,i%4===0?warm:cold,x+w*.25)
  }
}

// A vertical 1.2 km gate. All bearings, spars and rotor shoes remain
// outside the clear radius. The two service caissons meet the XZ plane.
export function gate(parent,mat,map){
  const base=new T.Group()
  parent.add(base);base.rotation.x=Math.PI*.5
  const ring=new Fabricator(),rotor=new Fabricator(),detail=new Fabricator()
  for(const side of [-1,1]){
    ring.rim(28.66,side*1.4,1.57,.71,iron)
    ring.rim(29.64,side*1.35,.38,.54,steel)
    ring.rim(24.4,side*1.61,2.1,1.34,iron)
    for(const r of [23.4,25.48,28.25])ring.rim(r,side*2.23,.19,.22,steel)
    rotor.rim(22.18,side*.75,1.84,1.41,dark)
    rotor.rim(21.31,side*.84,.12,.32,iron)
    for(let i=0;i<64;i++){
      const angle=tau*i/64
      ring.frame(angle);rotor.frame(angle);detail.frame(angle)
      const cap=i%8===0,y=side*2.23
      ring.box(24.4,y,2.31,.49,1.94,i%4?steel:white,0,.094)
      ring.box(24.53,y+side*.26,2.04,.08,.89,dark)
      ring.box(24.3,y+side*.32,1.85,.071,.091,i%4?dark:i%8?green:cold)
      ring.box(28.7,side*1.8,2.63,.48,1.6,i%4?iron:steel,0,.12)
      rotor.box(22.21,side*1.54,1.97,.39,1.45,i%3?steel:iron,0,.11)
      rotor.box(21.67,side*1.74,1.75,.07,.146,i%8?iron:warm)
      ring.brace(26.72,side*1.42,-1.21,1.21,3,.082,steel)
      if(i%2===0)ring.brace(26.72,side*1.42,1.21,-1.21,3,.082,steel)
      if(i%4===0){
        ring.box(26.42,side*1.6,cap?1.99:.72,1.81,6.7,steel,0,.17)
        ring.box(26.6,side*2.56,cap?1.55:.54,.32,4.78,iron,0,.061)
        ring.box(27.1,side*2.74,.13,.06,3.11,green)
        if(cap){
          ring.box(25.76,side*2.75,2.63,2.47,4.31,iron,0,.46)
          ring.box(25.8,side*4.02,2.27,.16,2.08,steel,0,.076)
          for(const s of [-1,1])ring.box(25.86,side*4.12,.078,.06,1.89,green,s*.76)
          flare(base,map,Math.sin(angle)*26,side*4.22,Math.cos(angle)*26,4.5,0x42ffab)
        }
      }
      for(let j=-3;j<=3;j++){
        detail.box(28.6,side*2.09,.24,.19,.87+(i%3)*.19,j%3?steel:iron,j*.36,.04)
        if((i+j)%3)detail.box(24.85,y+side*.318,.18,.074,.12,j%2?warm:cold,j*.29)
      }
    }
  }
  model(ring,mat,base)
  const core=model(rotor,mat,base),plates=model(detail,mat,base)
  return (t,d)=>{core.rotation.y=t*.021;plates.visible=d<115}
}

export function wreck(parent,mat,map,o){
  const f=new Fabricator(),id=o.id
  const x=o.cache.x-o.x,z=o.cache.z-o.z
  const moving=[]
  let reflection,claw
  const brokenHull=(x,y,z,scale,a)=>{
    const h=new Fabricator()
    beam(h,0,0,.64,6,1.92,rust)
    h.box(-2.27,0,1.34,.98,2.34,steel,0,.36)
    h.box(-3.45,0,.69,.51,.91,white,0,.22)
    for(const s of [-1,1]){
      h.box(1.53,0,.43,.89,3.3,iron,s*1.16,.12)
      h.brace(2.54,.48,s*.98,s*2.41,2.17,.11,brass)
      for(let i=0;i<6;i++)h.box(3.41+i%3*.25,.25,.09,.38,.91+i*.37,steel,s*i*.135)
    }
    const m=model(h,mat,parent,x,y,z)
    m.rotation.set(.16,a,-.19,'YXZ');m.scale.setScalar(scale)
  }
  if(id==='P1'){
    brokenHull(0,-4,-4,1.32,0);brokenHull(1.7,-5,4.5,1.13,2.77)
    for(let j=0;j<12;j++)f.box(j*.81-2,-2.79,.16,.12,.42,warm,j*.13)
  }else if(id==='P2'){
    for(let i=0;i<6;i++){
      const a=i*tau/6,xx=5.19*Math.cos(a),zz=5.19*Math.sin(a)
      const dome=new T.Mesh(new T.SphereGeometry(2.38,32,12,0,i===0?tau:tau*.67,0,Math.PI/2),new T.ShaderMaterial({
        transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
        uniforms:{pulse:{value:0},source:{value:new T.Vector3(x-xx,4,z-zz).normalize()}},
        vertexShader:`
          varying vec3 w,n;
          void main(){
            w=(modelMatrix*vec4(position,1.)).xyz;
            n=mat3(modelMatrix)*normal;
            gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
          }`,
        fragmentShader:`
          varying vec3 w,n;
          uniform float pulse;
          uniform vec3 source;
          void main(){
            vec3 eye=normalize(cameraPosition-w),normal=normalize(n);
            vec3 ray=reflect(-eye,normal);
            float edge=pow(1.-abs(dot(eye,normal)),3.);
            float spec=pow(max(0.,dot(ray,source)),57.)*pulse;
            vec3 col=vec3(.03,.27,.47)*(.38+edge*1.2)+spec*vec3(1.7,.33,3.);
            col+=vec3(.27,.59,.9)*pow(max(0.,ray.y),5.);
            gl_FragColor=vec4(col,min(1.,.29+.7*edge+spec));
          }`}))
      if(!i)reflection=dome.material.uniforms.pulse
      dome.position.set(xx,-4,zz);dome.rotation.y=a
      parent.add(dome)
      const pad=new Fabricator()
      pad.cylinder(0,2.56,1.91,.87,iron,16);pad.rim(2.47,.51,.12,.19,cold)
      pad.rim(2.07,1.61,.068,.072,steel,i, i?4.28:tau,40)
      pad.rim(1.18,2.56,.051,.067,steel,i,i?3.1:tau,30)
      for(let j=0;j<12;j++){
        pad.frame(j*tau/12)
        pad.box(2.42,.26,.35,.64,.22,steel,0,.05)
        pad.box(2.45,.61,.19,.055,.16,j%4?dark:warm)
        pad.box(1.56,.67,.53,.19,.87,iron,0,.064)
        if(j%3===0)pad.box(1.46,.78,.26,.04,.46,beacon)
      }
      pad.cylinder(.77,.58,.71,.37,steel,12)
      if(!i)pad.rim(.47,1,.06,.054,violet)
      model(pad,mat,parent,xx,-4.47,zz)
    }
  }else if(id==='P3'){
    for(let i=-2;i<=2;i++)brokenHull(i*3.43,-3.94-i%2,1.58+Math.cos(i*4)*2,.77+Math.abs(i)*.13,i*.193)
  }else if(id==='P4'){
    f.box(0,-5.53,6.72,1.77,9.72,0x070819,0,.14)
    for(let j=-1;j<=1;j++)for(let k=0;k<23;k++){
      const t=k/23
      f.box(-4.58+t*9.55,-4.61,.079,.053,.391,strobe,j*(2.98-2.81*t))
    }
    for(let i=0;i<8;i++)f.box(0,-5.46,.14,.97,8.7-i*.7,steel,3.49+i*.24)
  }else if(id==='P5'){
    const bucket=miningRig(f,(...args)=>flare(parent,map,...args))
    claw=model(bucket,mat,parent,-6.73)
  }else if(id==='P6'){
    for(let j=0;j<2;j++){
      const dust=new Fabricator()
      for(let i=0;i<880;i++){
        const a=i/879*3.67-1.835
        const radius=.05+.59*Math.sin(2.4*a)**2
        const s=.012+.041*(i%5)/5+(i%23===0?.078:0)
        const spread=radius*(.27+.73*Math.sin(i*17.17)**2)
        const x=(1-Math.cos(a))*3.94+spread*Math.cos(i*2.4)
        dust.box(Math.sin(a)*7.24,Math.sin(1.8*a)*1.38+spread*Math.sin(i*2.4),s,s,s,
          i%17===0?beacon:i%4?strobe:cold,x)
      }
      const m=model(dust,mat,parent,0,-2.64,0)
      m.rotation.y=j*2.04;moving.push(m)
    }
  }else if(id==='P7'){
    for(let j=-1;j<=1;j++){
      const a=j*tau/4-.66
      f.rim(7,-4,1.66,1.53,iron,a,1.32,14)
      f.rim(6.37,-3.21,.11,.11,violet,a,1.32,14)
      for(let i=0;i<17;i++){f.frame(a+i*.081);f.box(7.26,-3.13,.39,.18,1.23,steel)}
    }
    f.frame(0)
  }else{
    brokenHull(2,-4,0,1.37,-.35)
    f.box(2,-3.31,.11,1.99,2.12,dark,-.41)
    for(let i=0;i<11;i++)f.box(1.97+Math.sin(i*2),-2.37+i*.11,.55,.43,.48,i%4?brass:steel,-1-i*.53,.059)
  }
  // Torqued spars, scraps of insulated plating and a separate live archive.
  for(let i=0;i<53;i++){
    const a=i*2.39996,r=4.7+Math.sin(i*1.04)*3.42
    // Keep scrap below the open truss and the bucket's full travel.
    const y=(id==='P5'?-7.1:-5.3)+1.9*Math.sin(i*132)
    f.frame(a);f.box(r,y,.14+(i%4)*.074,.15,.34+(i%5)*.17,i%3?iron:rust)
  }
  model(f,mat,parent)
  const pod=new Fabricator()
  pod.box(0,0,.89,.49,.68,white,0,.088)
  for(const s of [-1,1])pod.box(0,0,.13,.55,.72,dark,s*.31)
  pod.box(0,.263,.42,.035,.32,violet)
  if(id==='P5'){
    for(const s of [-1,1]){
      pod.box(s*.304,.22,.52,.11,.119,steel,0,.03)
      pod.box(s*.35,0,.31,.097,.044,violet)
      for(const k of [-1,1]){
        pod.box(s*.3,0,.154,.62,.168,brass,k*.35,.051)
        pod.box(s*.3,.32,.087,.034,.083,beacon,k*.35)
      }
    }
  }
  model(pod,mat,parent,x,0,z)
  const light=flare(parent,map,x,.34,z,id==='P7'||id==='P6'?1.78:3.13,0xc266ff)
  const echo=flare(parent,map,x,.34,z,.116,0xff7ccc,34)
  const freq=1.6+Number(id.slice(1))*.31
  const restored=new T.Group()
  parent.add(restored)
  const lamps=[]
  function lamp(x,y,z,size=1.58){
    lamps.push(flare(restored,map,x,y,z,size,0x48ffe2,1.4))
    flare(restored,map,x,y,z,.16,0x9bfff7)
  }
  if(id==='P1')for(let i=0;i<12;i++)lamp(i*.13,-2.45,i*.81-2)
  if(id==='P2')lamp(5.19,-2.44,0,5)
  if(id==='P3')lamp(x,.46,z,4)
  if(id==='P4')for(let i=-1;i<=1;i++)lamp(i*.15,-4.38,4.9,3)
  if(id==='P5')lamp(6.16,-2.24,0,3)
  if(id==='P6')lamp(0,-1,0,2)
  if(id==='P7'){
    const ghost=new Fabricator()
    for(const r of [6.37,7.45])ghost.rim(r,-3.23,.065,.058,cold,Math.PI-.66,1.32,32)
    model(ghost,mat,restored)
  }
  if(id==='P8')lamp(1.97,-1.08,-6.1,5)
  return (t,d,g,point)=>{
    const age=t-(point.completedAt??-100)
    restored.visible=point.opened
    if(restored.visible)lamps.forEach((l,i)=>{
      l.material.opacity=id==='P3'?(age<1?2*(1-age):0):id==='P1'?Math.min(1.25,Math.max(0,(age-i*.07)*4)):1.27
    })
    light.material.opacity=echo.material.opacity=point.opened?0:.23+1.58*(.5+.5*Math.sin(t*freq))**6
    if(reflection)reflection.value=light.material.opacity
    if(claw)claw.position.x=point.opened?-6.73-2.5*Math.min(1,age):-6.73
    moving.forEach((m,i)=>{
      m.rotation.y=i*2.04+.31*Math.cos((point.opened?0:t)*.33+i)
      m.position.x=(i?1:-1)*(point.opened?1.4*Math.min(1,age):0)
    })
  }
}
export function rescueTug(parent){
  const tug=serviceCraft('rescue')
  tug.scale.setScalar(4.31)
  parent.add(tug)
  return tug
}
