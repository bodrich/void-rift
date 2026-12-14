import * as T from 'three'
import {Dock,dish} from './dock-works.js'
import {surfaceMap} from './finish.js'
import {lighting,lightShader} from './lighting.js'

const iron=0x202d3e,frame=0x405164,armour=0x607489,porcelain=0xb0b7b1
const brass=0xb37b43,black=0x0e1825
const warm=[0xffb650,1],cold=[0x37caff,1],runway=[0x02bbef,2]
const oxide=0xcf642f,glaze=0x153959

// The carriage rides inside a pair of box girders. Leave the triangular
// webs open, including the gap below the suspended spreader.
function crane(g,x,h,z,s){
  const tip=s*5.54
  g.box(z,h*.35,.416,h*1.28,.931,brass,x,.064)
  g.box(z,1.03,.76,1.14,1.22,iron,x,.118)
  g.box(z,1.61,.69,.177,1.11,oxide,x)
  g.box(z,h-.126,.93,.52,1.16,armour,x,.096)
  g.box(z+s*.59,h,.86,.697,.84,iron,x,.127)
  g.box(z+s*1.02,h,.64,.141,.091,warm,x)
  g.box(tip,h-.16,.76,.78,.63,armour,x,.082)
  g.box(tip,h+.171,.551,.223,.468,oxide,x)
  g.box(tip,h-.799,.96,.17,.521,brass,x)
  g.box(tip,h-.893,.617,.059,.273,cold,x)
  const length=(z-tip)/6
  for(const sign of [-1,1]){
    const a=x+.277*sign
    for(const b of [-1,1])g.box((z+tip)/2,h+b*.173,.114,.103,Math.abs(tip-z),armour,a)
    for(let j=0;j<6;j++){
      const dy=j%2?.171:-.171
      g.rod([a,h+dy,tip+j*length],[a,h-dy,tip+(j+1)*length],.069,j%3?porcelain:brass)
    }
    g.rod([a,h-.14,z],[a,1.21,z+s*.51],.096,frame)
    g.rod([a,h-.441,tip],[a,h-.781,tip],.058,porcelain)
    g.box(tip,h-.847,.186,.37,.451,iron,x+.436*sign)
  }
  g.rod([x,h*.546,z],[x,h-.253,z-s*.99],.161,armour)
}

// A spine with two open building slips and staggered pressure hulls. Use
// actual recesses between the ribs: stars and the planet show through them.
function works(){
  let seed=6741
  const rand=()=> (seed=seed*16807%2147483647)/2147483647
  const g=new Dock(),lights=[],signals=[]
  const block=(x,y,z,w,h,l,c=iron,b=.14)=>g.box(z,y,w,h,l,c,x,b)
  const lamp=(x,y,z,k=1,size=1)=>{
    lights.push(x,y,z)
    signals.push(k,size,rand())
  }
  function cabins(x,y,z,len,pitch,kind){
    for(let a=-len*.46;a<len*.49;a+=pitch){
      if(rand()>.69)continue
      lamp(x+a,y,z,rand()>.9?3:kind,.45+rand()*.53)
    }
  }
  function spire(x,y,z,h,s){
    block(x,y+h*.37,z,s*.81,h*.78,s,frame)
    block(x,y+h*.72,z,s*1.17,.24*h,s*1.36,armour)
    block(x,y+h*.811,z,s*1.22,.21,s*1.38,black)
    block(x,y+h*.91,z,s*.71,.22*h,s,porcelain)
    block(x,y+h*1.097,z,.072,h*.36,.072,armour,0)
    lamp(x,y+h*1.28,z,4,1.28)
    block(x,y+h*.778,z,1.32*s,.127,1.52*s,brass,.044)
    block(x,y+h*.856,z,1.33*s,.183,1.51*s,porcelain,.068)
    block(x,y+h*1.027,z,.46*s,.137,.629*s,iron,.032)
    for(const sign of [-1,1]){
      cabins(x,y+h*.813,z+sign*s*.697,s*1.15,.25,1)
      block(x+s*.394*sign,y+h*.52,z+.04,.127,h*.58,.577,brass,.01)
      const a=x+sign*.531*s
      g.rod([a,y+.71,z],[a,y+.74*h,z],.12*s,armour)
      g.rod([a,y+.428*h,z],[a,y+.615*h,z+.59*s],.114*s,porcelain)
      block(a,y+.646*h,z+.498*s,.113*s,.267*h,.212*s,frame,0)
      block(a,y+.638*h,z+.608*s,.077*s,.099*h,.054,sign===1?cold:warm,0)
    }
  }
  block(0,-.72,0,53.6,2.07,5.82,iron,.72)
  block(-1.8,-1.75,0,34,2.22,3.46,black,.53)
  block(-1.4,1.26,0,38.5,1.03,2.31,frame,.187)
  for(let i=0;i<16;i++){
    const x=(i-7.5)*3.26,y=Math.sin(i*.44)*.21
    const width=2.56+rand()*.49,rise=.65+rand()*1.55
    block(x,y+.23,0,width,1.73,5.16,frame,.27)
    block(x,y+1.06,0,width*.79,rise,3.83,i%4?armour:brass,.287)
    block(x+.23,y+rise*.5+1.096,0,width*.5,.13,2.3,i%3?iron:porcelain,.057)
    const roof=Math.max(1.775,y+rise*.5+1.161)
    if(i===4||i===13){
      g.place(x,roof,0,()=>dish(g,0,0,0,1.584,1.046),{yaw:i===4?-.811:1.476})
    }else if(i%4===0||i%4===3){
      block(x,roof+.012,0,width*.786,.19,2.381,black,.074)
      for(let j=0;j<7;j++)block(x,roof+.13,j*.294-.882,width*.59,.134,.171,j===2?brass:armour,0)
    }
    for(const sign of [-1,1]){
      const z=sign*2.933
      block(x,-.34,z,2.94,1.596,.59,black,.12)
      block(x,-.59,z+sign*.321,2.44,.44,.116,frame,.03)
      cabins(x,.057,z+sign*.308,2.79,.242,i%5?1:2)
      block(x-1.47,.017,z,.374,2.5,.846,armour,.089)
      block(x+.36,y+1.18,z*.71,1.38,.294,.964,iron)
      block(x+.338,y+1.357,z*.71,1.211,.106,.718,i%3?porcelain:oxide,.042)
      g.stripe(x+.3,y+1.413,z*.71,.741,.323,frame)
      block(x,.417,z,2.651,.481,.54,i%4?frame:armour,.095)
      g.pane(x,.458,z+sign*.276,1.881,.16,glaze)
      for(let k=-1;k<=1;k++)g.pane(x+k*.576,.458,z+sign*.287,.319,.069,(i+k)%5?armour:warm)
      lamp(x-1.47,1.284,z,2,.68)
      if(i%3===0)block(x-.24,.82,z,1.34,.09,.114,cold,0)
    }
  }
  // High-contrast silhouette in the middle, staccato window rows on the
  // flanks and lights at the tips of each radio mast.
  for(const [x,z,h] of [[-19,.1,2.95],[-9,-.5,3.46],[-6,.48,6.74],[-4,-.83,4.73],[8,-.54,3.1],[14,0,3.41],[22,.6,2.85]]){
    spire(x,1.19,z,h,1.42)
  }
  for(const sign of [-1,1]){
    const shift=sign<0?4:-4
    const edge=sign*8.67
    block(shift,-.34,edge,42,1.46,1.84,iron,.25)
    block(shift,-.31,edge+sign*1.08,35,.47,.442,frame)
    for(let i=-4;i<=4;i++){
      const x=shift+i*4.69
      const h=1.9+1.46*rand()
      block(x,-1.04,sign*5.47,.64,.792,6.29,frame)
      block(x-.46,-1.43,sign*5.47,.22,.21,6.29,armour,.038)
      block(x+.46,-1.43,sign*5.47,.22,.21,6.29,armour,.038)
      if(i%2)g.brace(sign*5.8,-1.22,x-sign*4.69,x,5.45,.173,iron)
      block(x,.01,edge,2.55,2.02,2.23,frame,.34)
      block(x,.6,edge,1.55,h,1.85,i%4?armour:porcelain,.25)
      const roof=.6+h*.5
      block(x,roof-.346,edge,1.722,.37,2.008,black,.067)
      g.pane(x,roof-.324,edge+sign*1.012,1.427,.163,glaze)
      for(let j=-2;j<=2;j++)g.pane(x+j*.273,roof-.321,edge+sign*1.023,.172,.109,(i+j)%4?armour:cold)
      for(const a of [-1,1]){
        block(x+a*.723,roof-.321,edge, .173,.842,1.697,i%3===0?oxide:frame,.064)
        g.rod([x+a*1.18,.157,edge+sign*.99],[x+a*.647,roof-.61,edge+sign*.93],.174,armour)
      }
      block(x+.11,.61+h*.5,edge-.22,.81,.22,.87,i%4?black:brass)
      block(x,.19,edge+sign*1.29,1.51,.442,.65,iron)
      block(x,.451,edge+sign*1.48,.9,.097,.13,i%3?warm:cold,0)
      if(i%3===1||i===-4)spire(x+.4,.73,edge-.1,3.5+rand()*3.7,.72)
      cabins(x,-.61,edge+sign*1.124,2.28,.29,1)
      if(i<4)cabins(x+2.33,.42,edge+sign*.765,2.65,.411,2)
      lamp(x,.5,edge+sign*1.51,i%3?1:2,1.22)
      cabins(x,.98,edge+sign*.91,1.26,.264,1)
      if(i<4){
        cabins(x+2.32,-.35,edge+sign*1.341,1.84,.31,i%3===0?2:1)
        const a=edge-sign*.66
        g.rod([x+.94,.39,a],[x+2.39,1.462,a],.144,armour)
        g.rod([x+2.39,1.462,a],[x+3.74,.39,a],.144,armour)
        block(x+2.39,.696,edge,.493,1.749,1.644,iron,.101)
        block(x+2.39,1.536,edge,.679,.256,1.712,brass,.087)
        g.stripe(x+2.39,1.668,edge,.359,.859,porcelain)
      }
      // Paired loading cranes and suspended approach rails over the slip.
      if(i%2===0){
        const H=3.25+rand()*1.18
        crane(g,x-1.32,H,edge,sign)
        lamp(x-1.32,H+.31,edge,4,1.18)
        lamp(x-1.32,H-.57,sign*5.54,3,1.36)
      }
      for(const side of [-1,1]){
        block(x+side*.998,.58,sign*8.22,.186,1.77,1.28,black,.012)
      }
    }
    for(const i of [-1,1]){
      const x=shift+i*21.79
      block(x,-.26,edge,2.59,1.81,2.793,armour,.357)
      for(const k of [0,1,2]){
        const X=x+i*(1.4+k*.43)
        block(X,-.28,edge,.22,1.54-k*.17,2.05-k*.2,iron,.096)
        lamp(X,.496-k*.064,edge,2,.92)
      }
      block(x+i*1.84,-.32,edge,1.43,.83,1.44,black)
      lamp(x+i*2.58,-.31,edge,4,1.36)
    }
    const z=sign*5.79
    // Transverse C-frames opening upwards, unlike the closed navigation
    // gate. Link the cut ends lengthwise; both slips stay open to space.
    for(let i=0;i<4;i++){
      const x=shift+(i-1.5)*9.38
      g.place(x,.65,z,()=>{
        g.rim(3.52,0,.51,.74,armour,-.69,4.52,18)
        g.rim(3.24,0,.14,.31,brass,-.69,4.52,18)
        for(const side of [-1,1]){
          g.rim(3.55,side*.38,.35,.12,iron,-.69,4.52,18)
        }
      },{roll:-Math.PI/2})
      for(const side of [-1,1]){
        const end=z+side*2.72
        block(x,2.94,end,1.14,.91,.72,porcelain)
        if(i<3)block(x+4.69,2.81,end,9.41,.18,.28,frame,.02)
        lamp(x,3.45,end,3,.91)
      }
    }
    for(let i=0;i<4;i++)block(shift,-.88,z+.49*(i-1.5),35,.138,.079,i%3===0?runway:iron,0)
    for(let i=0;i<29;i++)lamp(shift-17+i*1.24,-.761,z-.745,5,.923)
  }
  // Services, radiator cassettes and ballast pods hang below the berths.
  // Keep an open gap between the keel and the short external catwalks.
  for(let i=-6;i<=6;i++){
    const x=i*3.91
    const y=Math.abs(i)<5?-2.74:-1.48
    const d=.59+rand()*.55
    block(x,y-.173,0,3.612,.72,3.62,frame,.22)
    block(x,y-.61,0,2.92,.276,3.19,black)
    block(x+.41,y-.72,0,1.58,.65,2.38,i%4?armour:brass,.17)
    for(const sign of [-1,1]){
      block(x-.82,y-.91,sign*1.62,.33,1.3,1.17,armour)
      block(x-.68,y-1.536,sign*1.62,.77,.196,.74,black)
      lamp(x-.72,y-1.64,sign*1.63,2,1.07)
      for(let j=0;j<5;j++)block(x+.22+j*.32,y-.874,sign*1.57,.14,.35,.91,frame,.038)
      cabins(x,y-.36,sign*1.834,3.29,.282,1)
      if(i%3===0){
        block(x+.16,y-1.59,sign*1.79,1.33,2.17,1.33,frame,.123)
        block(x+.16,y-2.84,sign*1.79,1.565,.85,1.81,armour)
        block(x+.16,y-3.59,sign*1.79,.16,1.62,.16,porcelain)
        lamp(x+.16,y-4.42,sign*1.79,4,1.18)
      }
      // Vapour-cooled lines between the lower decks.
      block(x+.08,-1.895,sign*2.39,3.983,.496,.52,iron,.07)
      block(x,-2.247,sign*2.41,2.896,.2,.629,i%3?frame:brass,.023)
      block(x+.16,-2.36,sign*2.442,d,.064,.129,i%4?cold:warm,0)
    }
  }
  const lamps=new T.BufferGeometry()
  lamps.setAttribute('position',new T.Float32BufferAttribute(lights,3))
  lamps.setAttribute('signal',new T.Float32BufferAttribute(signals,3))
  return {frame:g.geometry(),lamps}
}

const cladding=lightShader+`
  uniform sampler2D metal;
  uniform float clock;
  varying vec3 p,w;
  varying vec4 coat;
  void main(){
    vec3 dx=dFdx(w),dy=dFdy(w);
    vec3 n=normalize(cross(dx,dy));
    vec3 axes=abs(normalize(cross(dFdx(p),dFdy(p))));
    vec2 uv=axes.y>max(axes.x,axes.z)?p.xz:(axes.x>axes.z?p.zy:p.xy);
    vec4 plate=texture2D(metal,uv*.14);
    float near=1.-smoothstep(.063,.261,max(length(dx),length(dy)));
    vec3 slope=normalize(dx)*dFdx(plate.g)+normalize(dy)*dFdy(plate.g);
    n=normalize(n-.85*near*slope);
    vec3 eye=normalize(cameraPosition-w);
    vec3 sun=fromStar(w);
    vec3 key=normalize(vec3(.31,.48,-.84));
    float k=max(0.,dot(key,n));
    float grazing=1.-max(.0,dot(n,eye));
    float rim=grazing*grazing*grazing;
    float lit=max(0.,dot(sun,n));
    float sky=pow(max(0.,dot(reflect(-eye,n),key)),23.);
    float glint=pow(max(0.,dot(reflect(-eye,n),sun)),39.);
    float cavity=smoothstep(-1.3,2.4,p.y);
    vec3 albedo=coat.rgb*(.192+1.01*plate.r+.14*plate.a);
    vec3 col=albedo*(directSun()*lit+planetBounce()*(k*.546+rim*.19)+voidLight());
    col+=plate.r*(planetBounce()*(sky*.481+.12*rim)+directSun()*glint*.61);
    // Cool work light falls across the upper slip and the edges of its
    // girders. Keep the distant menu background well below the hero ship.
    vec3 work=normalize(vec3(-.55,.894,.28));
    vec3 fill=mix(vec3(.651,.744,.954),planetBounce(),.33);
    float steel=pow(max(0.,dot(reflect(-eye,n),work)),32.);
    float strength=isOrthographic?.163:.841;
    col+=fill*strength*(albedo*(.236+max(0.,dot(work,n)))+steel*plate.r*.75+plate.b*.121);
    col*=.54+.64*cavity;
    col+=vec3(.144,.062,.029)*strength*exp(-abs(abs(p.z)-2.456)*1.12-abs(p.y-.83)*.81);
    col+=vec3(.047,.119,.214)*smoothstep(.72,4.14,-p.y)*(.45+plate.r);
    float side=exp(-abs(abs(p.z)-8.79)*1.032)*(.52+.41*sin(2.678*p.x));
    col+=vec3(.034,.098,.186)*side*(.69+plate.r)*exp(-abs(p.y-.91)*.826);
    col+=vec3(.284,.112,.038)*exp(-abs(abs(p.z)-9.82)*3.)*side;
    col+=vec3(.024,.152,.273)*exp(-abs(abs(p.z)-5.66)*.92-abs(p.y)*.61);
    if(coat.a>.5){
      float pulse=pow(.5+.5*cos(p.x*1.28-clock*2.8),9.);
      col=coat.rgb*(coat.a>1.5?(.17+.51*pulse):1.44);
    }
    float haze=smoothstep(22.,148.,distance(cameraPosition,w));
    vec3 fog=mix(vec3(.008,.069,.196),vec3(.159,.052,.024),warmth);
    gl_FragColor=vec4(mix(col+voidLight()*.183,fog,.04+haze*.62),1.);
  }`

function cluster(clock){
  const uniforms={...lighting,metal:{value:surfaceMap()},clock}
  const {frame,lamps}=works()
  const siding=new T.ShaderMaterial({
    side:T.DoubleSide,uniforms,fragmentShader:cladding,
    vertexShader:`
      attribute vec4 paint;
      varying vec3 p,w;
      varying vec4 coat;
      void main(){
        p=position;
        w=(modelMatrix*vec4(p,1.)).xyz;
        coat=vec4(paint.rgb/255.,paint.a);
        gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
      }`
  })
  const lights=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms,blending:T.AdditiveBlending,premultipliedAlpha:true,
    vertexShader:`
      uniform float clock;
      attribute vec3 signal;
      varying vec3 hue;
      void main(){
        vec4 view=modelViewMatrix*vec4(position,1.);
        float scale=length(modelViewMatrix[0].xyz);
        float k=signal.x;
        hue=k<1.5?vec3(1.,.472,.129):(k<2.5?vec3(.069,.697,1.):vec3(.73,.921,1.));
        float intensity=mix(.48,1.16,signal.z);
        if(k>3.5){
          float phase=position.x*1.28-clock*2.8;
          float flash=pow(.5+.5*cos(clock*3.5+signal.z*4.),15.);
          intensity=k<4.5?.25+flash*2.:.11+pow(.5+.5*cos(phase),8.);
          hue=k<4.5?vec3(1.57,.034,.012):vec3(.026,.735,1.183);
        }
        float span=clamp(isOrthographic?2.41*scale:62.*scale/max(1.,-view.z),.17,2.9);
        hue*=intensity*(.83+min(1.,span));
        view.z+=.03*scale;
        gl_Position=projectionMatrix*view;
        gl_PointSize=max(2.2,signal.y*10.4*span);
      }`,
    fragmentShader:`
      varying vec3 hue;
      void main(){
        vec2 uv=gl_PointCoord-.5;
        float q=dot(uv,uv);
        gl_FragColor=vec4(hue*(1.85*exp(-q*67.)+.35*exp(-q*17.)),0.);
      }`
  })
  const yard=new T.Group()
  yard.add(new T.Mesh(frame,siding),new T.Points(lamps,lights))
  return yard
}

// Industrial tugs fly on clear circuits above and under the loading cranes.
// Align both hull and illuminated thrusters with the derivative of the path.
function tug(){
  const g=new Dock()
  g.box(0,0,.66,.508,1.71,iron,0,.136)
  g.box(.579,.119,.627,.365,.71,porcelain,0,.145)
  g.box(.784,.25,.481,.112,.28,black,0,.09)
  g.box(.905,.247,.387,.056,.071,cold)
  g.box(.135,.274,.565,.127,.672,frame,0,.064)
  for(let i=0;i<4;i++)g.stripe(0,.342,.27-.106*i,.399,.067,i===3?brass:armour)
  for(const sign of [-1,1]){
    g.box(-.129,.03,.393,.313,1.06,armour,sign*.411,.072)
    g.box(-.085,.189,.232,.047,.693,brass,sign*.419)
    g.box(-.224,0,.158,.131,.683,black,sign*.584)
    g.rod([sign*.28,.11,.669],[sign*.548,.103,.114],.08,porcelain)
    g.box(-.515,.21,.061,.314,.244,porcelain,sign*.539,.037)
    g.box(-.537,.352,.07,.054,.167,brass,sign*.539)
    g.place(sign*.411,0,-.785,()=>{
      g.cylinder(0,.158,.197,.363,frame,12)
      g.cylinder(.033,.182,.17,.092,porcelain,12)
      g.cylinder(.164,.168,.156,.099,black,12)
      g.cylinder(.217,.114,.136,.034,warm,12)
      g.cylinder(.237,.063,.063,.027,iron,10)
    },{pitch:-Math.PI/2})
  }
  return g.geometry()
}
function traffic(site,glow){
  const geometry=tug()
  const mat=new T.SpriteMaterial({map:glow,color:0xff8d38,blending:T.AdditiveBlending,transparent:true,depthWrite:false})
  const schedule=[[.79,10.5,21,19,.089,.32],[1.17,12,35,14,-.064,4.24],[.88,-7.8,27,14,.119,2.86]]
  const routes=schedule.map(([scale,y,rx,rz,f,initial])=>{
    const car=new T.Mesh(geometry,site.children[0].material)
    car.scale.setScalar(scale)
    for(const sign of [-1,1]){
      const flare=new T.Sprite(mat)
      flare.scale.set(1.23,1.23,1)
      flare.position.set(sign*.411,0,-1.053)
      car.add(flare)
    }
    site.add(car)
    return t=>{
      const a=t*f+initial,s=Math.sin(a),c=Math.cos(a)
      car.position.set(s*rx,y+1.07*Math.sin(a*2.),rz*c)
      const dx=c*rx*f,dz=-s*rz*f,dy=Math.cos(a*2.)*2.14*f
      car.rotation.set(-Math.atan2(dy,Math.hypot(dx,dz)),Math.atan2(dx,dz),.194*c,'YXZ')
    }
  })
  return t=>routes.forEach(move=>move(t))
}

export function shipyard(clock,glow){
  const site=cluster(clock)
  site.rotation.set(-.79,.46,-.024,'YXZ')
  site.position.set(30,-57,-12.27)
  site.scale.setScalar(1.23)
  site.userData.animate=traffic(site,glow)
  return site
}

// On the title screen the cruiser is framed by a shallow-focus view over
// the same shipyard. Its local frame follows the lens, not the player ship.
export function titleDocks(glow){
  const clock={value:0}
  const scene=new T.Group(),a=cluster(clock),b=a.clone()
  const runA=traffic(a,glow),runB=traffic(b,glow)
  a.rotation.set(-.16,.23,.389,'ZXY')
  b.rotation.set(.273,-.06,.318,'ZXY')
  scene.add(a,b)
  scene.userData.update=(t,x,y,width,height,angle)=>{
    clock.value=t
    scene.rotation.x=-angle
    a.scale.setScalar(width*.00925)
    b.scale.setScalar(width*.0139)
    a.position.set(width*(-.117+.012*Math.cos(t*.114)-.029*x),height*(.259+.012*y),-34)
    b.position.set(width*(.502+.021*Math.sin(t*.095)-.041*x),height*(-.343+.024*y),-22)
    runA(t);runB(t-8.3)
  }
  return scene
}
