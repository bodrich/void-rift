import {serviceCraft} from './service-craft.js'
import {Dock,powerBoom,observatory,transferLoop,conduitRack,bulkhead,district,landingBay,
  graphite,rail,steel,alloy,ivory,copper,ochre,carbon,
  ice,bay,amber,cream,foil,beacon,path,glass} from './dock-works.js'
import * as T from 'three'
import {surfaceMap} from './finish.js'
import {lighting,lightShader} from './lighting.js'

const TAU=2*Math.PI
const extent=17,res=512

// Rasterise the top envelope of each assembly into its own texture channel.
// Rotating the UVs independently in the shader lets the two rings cast shadows
// on each other without rebuilding the maps or rendering extra depth passes.
function castMap(layers){
  const out=new Uint8Array(res*res*4)
  for(const [channel,g] of layers.entries()){
    const pos=g.attributes.position.array,idx=g.index.array
    const p=new Float32Array(pos.length)
    for(let v=0;v<pos.length;v+=3){
      p[v]=(pos[v]/(2*extent)+.5)*res-.5
      p[v+1]=(pos[v+1]+8)*255/16
      p[v+2]=(pos[v+2]/(2*extent)+.5)*res-.5
    }
    for(let i=0;i<idx.length;i+=3){
      const a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3
      const x=p[a],z=p[a+2],dx=p[b]-x,dz=p[b+2]-z,ex=p[c]-x,ez=p[c+2]-z
      const det=dx*ez-dz*ex
      if(Math.abs(det)<.0001)continue
      const loX=Math.max(0,Math.ceil(Math.min(x,p[b],p[c]))),hiX=Math.min(res-1,Math.floor(Math.max(x,p[b],p[c])))
      const loZ=Math.max(0,Math.ceil(Math.min(z,p[b+2],p[c+2]))),hiZ=Math.min(res-1,Math.floor(Math.max(z,p[b+2],p[c+2])))
      for(let k=loZ;k<=hiZ;k++)for(let j=loX;j<=hiX;j++){
        const u=((j-x)*ez-(k-z)*ex)/det,v=((k-z)*dx-(j-x)*dz)/det
        if(u<0||v<0||u+v>1)continue
        const o=4*(j+k*res)+channel
        const height=p[a+1]+u*(p[b+1]-p[a+1])+v*(p[c+1]-p[a+1])
        if(height>out[o])out[o]=Math.min(255,height)
      }
    }
  }
  const map=new T.DataTexture(out,res,res)
  map.minFilter=map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

const vertexShader=`
  attribute vec4 paint;
  varying vec4 coat;
  varying vec3 world,local;
  void main(){
    coat=vec4(paint.rgb/255.,paint.a);
    world=(modelMatrix*vec4(position,1.)).xyz;
    local=position;
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
  }`
const fragmentShader=lightShader+`
  varying vec4 coat;
  varying vec3 world,local;
  uniform sampler2D heights,metal;
  uniform mat4 inverseDock;
  uniform vec4 turns;
  uniform float seconds;
  vec2 polar(vec2 p,vec2 angle){
    return vec2(p.x*angle.x-p.y*angle.y,p.x*angle.y+p.y*angle.x);
  }
  float reach(vec2 p){
    p/=${2*extent}.;
    float a=texture2D(heights,p+.5).r;
    float b=texture2D(heights,polar(p,turns.xy)+.5).g;
    float c=texture2D(heights,polar(p,turns.zw)+.5).b;
    return max(a,max(b,c))*16.-8.;
  }
  float transmission(vec3 p,vec3 sun){
    float shade=0.;
    for(int k=0;k<18;k++){
      float i=float(k);
      float t=.126+.122*i+.022*i*i;
      vec3 q=p+sun*t;
      float dz=reach(q.xz)-q.y;
      shade=max(shade,smoothstep(.015,.143+t*.062,dz)*(1.-.042*t));
      if(shade>.95)break;
    }
    return 1.-shade*.84;
  }
  void main(){
    vec3 p=(inverseDock*vec4(world,1.)).xyz;
    vec3 dx=dFdx(world),dy=dFdy(world);
    vec3 lx=dFdx(local),ly=dFdy(local);
    vec3 n=normalize(cross(dx,dy));
    vec3 N=normalize(cross(lx,ly));
    vec3 sun=fromStar(world);
    vec3 view=normalize(cameraPosition-world);
    float angle=atan(local.x,local.z+.0001);
    vec3 axes=abs(N);
    vec2 uv=axes.y>max(axes.x,axes.z)?local.xz:(axes.x>axes.z?local.zy:local.xy);
    vec4 material=texture2D(metal,uv*.154);
    float footprint=max(length(dx),length(dy));
    vec2 relief=vec2(dFdx(material.g),dFdy(material.g));
    if(abs(coat.a-1.)<.25||(coat.a>2.5&&coat.a<4.5)){
      float power=1.;
      if(coat.a>3.5)power=.29+.92*pow(.5+.5*cos(8.*angle-4.1*seconds),8.);
      else if(coat.a>2.5)power=.24+1.39*pow(.5+.5*cos(4.5*seconds+angle*2.),14.);
      gl_FragColor=vec4(coat.rgb*power*1.56,1.);
      return;
    }
    if(coat.a<.5){
      // The rolling highlight on raised panel lips drops out before an
      // entire service tile shrinks to a single pixel in the flight view.
      vec3 slope=normalize(dx)*relief.x+normalize(dy)*relief.y;
      n=normalize(n-slope*.96*(1.-smoothstep(.031,.104,footprint)));
    }
    float NoL=max(0.,dot(n,sun));
    vec3 reflected=normalize(vec3(.72,1.,-.49));
    float facing=max(0.,dot(n,reflected));
    float light=facing>0.?transmission(p,mat3(inverseDock)*reflected):.18;
    float bounce=facing*light;
    vec3 r=reflect(-view,n);
    float spec=clamp(dot(r,sun),0.,1.);
    float grazing=pow(clamp(1.-dot(view,n),0.,1.),3.);
    float rim=max(0.,dot(n,normalize(vec3(.81,.28,.6))));
    vec3 paint=coat.rgb*max(.17,.91+1.39*(material.r-.655)+.23*(material.a-.5))+material.b*.167;
    if(abs(coat.a-2.)<.25){
      // Resolve azimuth in the local frame of each of the four solar
      // booms. Cell edges follow the hinge even as the station tilts.
      vec2 radial=sign(local.xz)*.70710678;
      mat2 axes=mat2(radial.y,-radial.x,radial);
      vec2 pitch=vec2(4.435,6.24);
      vec2 cell=(abs(local.xz*axes)-vec2(.631,13.904))*pitch;
      vec2 width=(abs(lx.xz*axes)+abs(ly.xz*axes))*pitch;
      vec2 gap=abs(fract(cell)-.5);
      vec2 grid=smoothstep(vec2(.41)-width*.5,vec2(.49)+width*.5,gap);
      float m=max(grid.x,grid.y)*(1.-smoothstep(.2,.8,max(width.x,width.y)));
      float shimmer=.5+.5*sin(dot(view,n)*17.+1.43*local.y);
      paint=mix(coat.rgb*vec3(.58,.72,.94),vec3(.196,.234,.462),shimmer);
      paint=mix(paint,vec3(.56,.602,.71),m*.57);
      paint+=vec3(.032,.093,.154)*pow(max(0.,dot(r,normalize(vec3(-.2,1.,-.35)))),19.);
    }
    vec3 sky=voidLight()*(.83+.61*abs(n.y))+vec3(.117,.148,.209);
    vec3 fill=mix(vec3(1.,.96,.924),planetBounce(),.31);
    vec3 c=paint*(sky+directSun()*NoL+fill*bounce+planetBounce()*.168*rim);
    c+=pow(spec,18.+material.r*41.)*(.21+material.r*.74)*directSun();
    float coating=coat.a==2.?.19:.56;
    c+=pow(max(0.,dot(r,reflected)),23.)*fill*coating*light;
    c+=grazing*(planetBounce()*.197+directSun()*NoL*.48);
    if(coat.a>4.5){
      float horizon=exp(-abs(r.y+.173)*12.);
      c=paint*(.33+.42*bounce)+planetBounce()*(.36*grazing+.63*horizon);
      c+=pow(spec,95.)*directSun()*1.27;
    }
    float elevated=smoothstep(-5.,2.,p.y);
    c*=.69+.42*elevated;
    float pool=exp(-abs(length(p.xz)-10.09)*2.5)*smoothstep(-.56,1.2,p.y);
    c+=vec3(.014,.054,.106)*pool;
    // Blue spill falls along the illuminated sill, with a warm return
    // inside the hangar. The angular coordinate follows the moving ring.
    float port=length(local.xz)-12.56;
    float lane=abs(fract(angle*.63662)-.5)*19.73;
    float bayLight=exp(-abs(port)*1.23-abs(p.y-.14)*1.43-lane*.837);
    c+=mix(vec3(.369,.109,.035),vec3(.049,.39,.73),smoothstep(-.67,.6,port))*bayLight;
    c+=vec3(.039,.112,.177)*exp(-.84*length(p-vec3(0.,3.64,0.)));
    gl_FragColor=vec4(c+vec3(.01,.018,.046),1.);
  }`

// Fixed spindle, stacked observation decks, ribs and radio crown.
function spindle(lod){
  const g=new Dock()
  // The power booms are cantilevered above both moving rings. Their
  // diagonal headings keep the stationary west approach clear.
  for(let i=0;i<4;i++){
    g.frame((i+.5)*TAU/4)
    if(lod===2){powerBoom(g,10.58,2.587);continue}
    g.box(6.8,2.41,.41,.24,11.27,graphite)
    g.box(6.82,2.57,.19,.128,11.23,alloy)
    for(const s of [-1,1])g.box(13.87,2.43,2.59,.17,3.82,foil,1.61*s)
    if(lod)for(let j=0;j<7;j++){
      g.box(2.18+j*1.51,2.48,.66,.52,.34,j%2?rail:ochre)
      g.box(2.18+j*1.51,2.79,.14,.09,.14,ice)
    }
  }
  g.frame(0)
  if(lod<2){
    const n=lod?28:12
    g.cylinder(-2.16,1.7,1.12,8.12,graphite,n)
    g.cylinder(-.71,2.42,2.18,2.72,rail,n)
    g.cylinder(1.67,1.36,1.96,2.49,steel,n)
    g.cylinder(3.23,1.68,1.49,.97,alloy,n)
    g.cylinder(4,.34,1.52,.77,graphite,n)
    g.cylinder(4.43,.34,.37,.19,ice,n)
    if(lod){
      g.rim(2.42,-.61,.14,.16,bay,0,TAU,n)
      g.rim(1.66,3.27,.16,.25,graphite,0,TAU,n)
      g.rim(1.74,3.27,.073,.071,ice,0,TAU,n)
      for(let i=0;i<8;i++){
        g.frame(i*TAU/8)
        const h=i%4===0?2.1:1.14
        g.box(1.21,3.61+h*.5,.18,h,.18,steel)
        g.box(1.21,3.61+h,.1,.17,.1,beacon)
      }
    }
    return g.geometry()
  }
  g.cylinder(-2.1,1.61,.88,8.2,graphite)
  g.cylinder(-4.59,1.44,1.29,.78,rail)
  g.cylinder(-2.71,1.92,2.18,1.04,steel)
  g.cylinder(-.82,2.33,2.51,1.42,rail)
  g.cylinder(.45,1.99,2.37,1.18,alloy)
  g.cylinder(.91,1.61,1.94,.78,graphite)
  g.cylinder(1.91,1.13,1.52,1.73,steel)
  g.cylinder(2.84,1.75,1.1,.55,graphite)
  g.cylinder(3.25,1.62,1.74,.41,steel)
  g.cylinder(3.56,1.31,1.63,.28,ivory)
  g.cylinder(3.87,.71,1.19,.44,graphite)
  g.cylinder(4.21,.38,.71,.38,rail)
  g.cylinder(4.39,.38,.44,.13,ice)
  g.cylinder(4.51,.19,.37,.16,steel)
  for(const [r,y,w,h,m] of [
    [1.46,-4.39,.15,.12,ochre],[2.08,-2.7,.19,.13,amber],[2.39,-1.06,.31,.23,carbon],
    [2.52,-.93,.08,.07,bay],[2.44,-.63,.17,.19,alloy],[2.42,-.32,.19,.08,ochre],
    [1.91,1.05,.17,.12,steel],[1.76,1.24,.15,.084,path],[1.48,1.51,.14,.094,rail],
    [1.22,2.46,.13,.11,amber],[1.74,3.05,.12,.18,carbon],[1.71,3.19,.13,.085,ice],
    [1.74,3.33,.12,.078,rail],[1.08,3.86,.16,.074,bay]
  ])g.rim(r,y,w,h,m,0,TAU,48)
  for(let i=0;i<16;i++){
    g.frame(i*TAU/16)
    const major=i%2===0
    g.box(1.24,-3.33,.28,4.66,.33,major?steel:rail)
    g.box(2.24,.11,.47,1.48,.52,major?graphite:steel,0,.087)
    g.box(2.43,.19,.22,1.24,.23,major?alloy:rail)
    g.box(2.39,.891,.14,.05,.25,major?amber:bay)
    g.box(1.87,1.17,.24,.57,.61,major?alloy:rail,0,.064)
    g.box(1.38,1.92,.17,1.45,.23,major?graphite:steel)
    g.box(1.516,2.1,.094,.72,.041,major?bay:rail)
    g.box(1.773,3.154,.073,.52,.112,graphite)
    g.box(1.37,3.627,.249,.105,.37,major?steel:alloy)
    g.box(.78,4.067,.163,.46,.16,alloy)
    if(!major)continue
    const h=i%8===0?2.17:i%4===0?1.04:.61
    g.rim(1.91,1.105,.13,.058,i%4===0?amber:ice,.112,.159,4)
    g.box(1.25,3.7,.18,.27,.24,graphite)
    g.box(1.25,3.81+h/2,.051,h,.068,alloy)
    g.box(1.25,3.82+h,.095,.095,.095,beacon)
    g.box(.65,4.44,.095,.73,.111,graphite)
    g.box(.65,4.89,.05,.37,.06,steel)
  }
  observatory(g)
  return g.geometry()
}

function spine(g,main,r,y,index){
  const span=r-2.27,length=span/8
  const width=main?.416:.33
  for(const side of [-1,1]){
    const x=width*side
    g.box(2+span*.5,y-.1,.142,.4,span,graphite,x)
    g.box(2+span*.5,y+.14,.072,.085,span,alloy,x)
    g.box(2+span*.5,y-.31,.116,.084,span,steel,x)
    if(main)g.box(2+span*.5,y-.248,.052,.052,span,copper,x+side*.109)
  }
  g.box(2+span*.5,y-.255,.142,.13,span,rail)
  for(let i=0;i<8;i++){
    const z=2+length*(.5+i),offset=width*(i%2?1:-1)
    g.brace(z,y+.07,offset,-offset,length,.053,steel)
    g.rod([offset,y-.273,z-length*.49],[offset,y+.138,z+length*.49],.079,alloy)
    g.rod([-offset,y+.138,z-length*.49],[-offset,y-.273,z+length*.49],.072,steel)
    if(main&&(i===2||i===5))conduitRack(g,z,y+.12,length*.928,offset*1.167,i+index)
    g.box(z+length*.5,y,width*2.34,.433,.113,rail)
    if(i===1||i===6||i===4&&index%2===0){
      g.box(z,y+.21,width*2.74,.395,length*.84,steel,0,.076)
      g.box(z,y+.39,width*1.79,.139,length*.67,i===1?ochre:alloy)
      g.box(z,y+.464,width*.95,.052,length*.33,graphite)
      g.box(z,y+.495,width*.47,.026,length*.13,i===6?path:cream)
      for(const s of [-1,1]){
        g.box(z,y+.306,width*.38,.237,length*.743,s<0?rail:alloy,s*width)
        g.stripe(s*width,y+.431,z,width*.19,length*.496,i===6?copper:graphite)
      }
    }else {
      g.box(z,y+.214,.074,.059,length*.91,index%2?rail:ivory,width+.041)
    }
  }
}

function terminal(g,r,y,wing){
  // Reinforced transfer caisson. A dark inset mouth and illuminated sill
  // separate passenger docks from the long power-array attachments.
  g.box(r,y+.174,1.69,1.39,2.49,graphite,0,.217)
  g.box(r+.32,y+.818,1.62,.62,2.12,alloy,0,.172)
  g.box(r+.34,y+1.137,.889,.178,1.97,rail,0,.064)
  g.box(r+.316,y+1.237,.416,.063,1.78,graphite)
  g.box(r+.52,y+1.273,.159,.018,.423,wing?bay:path)
  for(const s of [-1,1]){
    g.box(r+.071,y+.68,.197,.57,2.22,steel,s*.814)
    g.box(r+.126,y+.943,.117,.096,1.51,wing?ochre:ivory,s*.764)
    g.box(r-.809,y+.59,.273,.85,.651,copper,s*.587,.058)
    g.box(r-.893,y+1.008,.169,.109,.119,amber,s*.587)
    g.box(r+.79,y+.027,.31,.796,1.65,rail,s*.753,.061)
    g.box(r+.948,y+.492,.273,.18,1.22,wing?steel:ochre,s*.745)
  }
  if(wing){
    for(const s of [-1,1]){
      g.box(r+.579,y+1.189,.271,.296,1.173,rail,s*.514,.062)
      for(let j=0;j<5;j++)g.stripe(s*.514,y+1.344,r+.207+j*.182,.169,.096,j===1?amber:steel)
      g.rod([s*.627,y+.621,r+1.48],[s*.467,y+1.269,r+.913],.126,copper)
    }
    g.box(r+1.564,y+.173,1.12,.707,.986,rail,0,.081)
    g.box(r+1.676,y+.654,1.044,.373,.796,glass,0,.061)
    g.box(r+1.694,y+.851,1.128,.184,.871,ivory,0,.072)
    for(let j=0;j<6;j++)g.pane((j-2.5)*.143,y+.635,r+2.078,.078,.113,j%3?cream:bay)
    g.stripe(0,y+.947,r+1.69,.718,.301,graphite)
    g.stripe(0,y+.951,r+1.694,.296,.102,ochre)
    g.box(r+.14,y+1.47,.187,.56,.207,graphite)
    g.box(r+.14,y+1.867,.052,.694,.049,alloy)
    g.box(r+.14,y+2.21,.101,.085,.106,beacon)
  }else landingBay(g,r,y)
}

function habitat(main,lod){
  const g=new Dock(),r=main?10.58:7.32,y=main?0:-3.12
  const segment=TAU/64
  if(lod===2)transferLoop(g,r,y,main)
  // Alternating long and short districts. Each spoke enters a solid
  // section. All underplating, trim and windows stop at the open ends.
  for(let j=0;j<8;j++){
    const wide=(j%2===0)===main,half=wide?3.39:2.47
    const start=(j*8-half)*segment,span=segment*half*2
    const n=lod===2?(wide?18:13):lod===1?8:4
    g.frame(0)
    g.turn([[r-.77,y-.69],[r+.63,y-.69],[r+.84,y-.43],[r+.84,y+.31],
      [r+.55,y+.62],[r-.59,y+.62],[r-.82,y+.34],[r-.82,y-.47]],graphite,start,span,n)
    if(lod)for(const [dr,dy,w,h,m] of [
      [-.83,-.31,.12,.146,steel],[-.825,.13,.067,.07,bay],
      [.817,-.334,.085,.096,copper],[.84,.27,.092,.084,steel],
      [-.47,.62,.14,.19,steel],[.62,.556,.105,.066,wide?ice:amber]
    ])g.rim(r+dr,y+dy,w,h,m,start,span,n)
    if(lod===2)for(const side of [-1,1]){
      g.frame(side<0?start:start+span)
      bulkhead(g,r,y,side)
    }
    if(lod===1)for(const sign of [-1,1]){
      const phase=j*8*segment+(sign<0?-half+.14:.74)*segment
      g.rim(r+.84,y,.12,.17,wide?cream:amber,phase,span*.31,3)
      g.rim(r,y+.63,.91,.38,wide?alloy:rail,phase,span*.34,3)
    }
    if(lod<2){
      g.frame(j*8*segment)
      g.box(r/2,y,.68,.46,r,steel)
      g.box(r,y+.31,1.28,1.72,2.62,wide?alloy:steel)
      if(lod)for(const sign of [-1,1]){
        g.box(r/2,y+.29,.14,.13,r,alloy,sign*.38)
        for(let k=0;k<6;k++)g.brace(r*(k+.5)/6,y+.27,sign*.39,-sign*.39,r/6,.041,rail)
      }
    }
  }
  if(lod<2)return g.geometry()
  for(let i=0;i<64;i++){
    const a=i*segment,b=i%8,W=r*segment
    g.frame(a)
    const nearSpoke=Math.round(i/8)
    if(Math.abs(i-8*nearSpoke)>((nearSpoke%2===0)===main?3:2))continue
    const wide=main&&nearSpoke%2===0
    if(b===0){
      spine(g,main,r,y,i/8)
      if(main)terminal(g,r,y,wide)
      else{
        g.box(r,y+.18,1.09,1.46,2.29,rail,0,.137)
        g.box(r+.19,y+.931,.74,.341,1.7,alloy,0,.091)
        g.box(r+.19,y+1.12,.172,.084,1.478,path)
      }
      continue
    }
    const height=wide&&b%2===1?.98:.776
    const color=b%3===0?steel:wide?alloy:rail
    g.box(r,y+.618,W*.926,(height-.618)*2,1.012,color,0,.068)
    g.box(r+.874,y-.095,W*.914,.097,.066,carbon)
    g.box(r-.825,y+.074,.093,.93,.193,rail,-W*.435)
    g.box(r+.804,y+.24,.083,.439,.269,steel,-W*.44)
    district(g,r,y,W,y+height,i,main)
    if(b%2===0)g.box(r+.886,y+.065,.191,.904,.319,alloy,-W*.43,.056)
    if(b%2===1)g.rim(r-.83,y+.383,.058,.074,wide?path:bay,-segment*.375,segment*.75,3)
  }
  return g.geometry()
}

export function dock(glow){
  const station=new T.Group()
  station.position.set(-20.4,-18,1)
  station.rotation.set(.24,0,-.18)
  station.updateMatrix()
  const layers=[spindle(2),habitat(true,2),habitat(false,2)]
  const turns=new T.Vector4(1,0,1,0),seconds={value:0}
  const material=new T.ShaderMaterial({
    vertexShader,fragmentShader,side:T.DoubleSide,
    uniforms:{...lighting,metal:{value:surfaceMap()},heights:{value:castMap(layers)},
      inverseDock:{value:station.matrix.clone().invert()},turns:{value:turns},seconds}
  })
  const [hub,outer,inner]=layers.map(geometry=>new T.Mesh(geometry,material))
  const sets=[0,1].map(level=>[spindle(level),habitat(true,level),habitat(false,level)]
    .map(geometry=>new T.Mesh(geometry,material)))
  sets.push([hub,outer,inner])
  // Keep the primary hub first: Orbit.sector updates its shared inverse.
  station.add(hub,outer,inner,...sets[0],...sets[1])
  const flare=(parent,x,y,z,w,h,color,opacity)=>{
    const m=new T.Sprite(new T.SpriteMaterial({
      color,opacity,map:glow,blending:T.AdditiveBlending,depthWrite:false,transparent:true
    }))
    m.position.set(x,y,z);m.scale.set(w,h,1)
    parent.add(m)
    return m
  }
  flare(hub,0,4.958,0,5.2,5.2,0x27adff,.57)
  flare(hub,0,4.958,0,8.6,.155,0x89e2ff,.73)
  for(let i=0;i<8;i++){
    const a=i*TAU/8,r=i%2?12.83:11.08
    const x=Math.sin(a)*r,z=Math.cos(a)*r,h=i%2?.802:1.356
    flare(outer,x,h,z,2.33,2.33,0x2688ff,.58)
    if(i%2===1)flare(outer,x,h,z,3.36,.085,0x61dcff,.63)
  }
  const traffic=[1.28,1.09].map(scale=>{
    const m=serviceCraft('shuttle')
    m.name='shuttle'
    m.scale.setScalar(scale)
    station.add(m)
    return m
  })
  station.userData.detail=(level,pixels=Infinity)=>{
    for(let i=0;i<3;i++)for(const part of sets[i])part.visible=i===level
    const fade=T.MathUtils.smoothstep(pixels,86,135)
    for(let i=0;i<2;i++){
      traffic[i].visible=level>0&&fade>0
      traffic[i].scale.setScalar((i?1.09:1.28)*fade)
    }
    station.userData.lod=level
  }
  station.userData.detail(2)
  // The outer shuttle passes *below* the descending west rails. The
  // inner one takes the open slot between the counter-rotating spokes.
  // Follow the derivative so heading, pitch and exhaust remain coincident.
  function route(m,a,x,z,direction){
    const c=Math.cos(a),s=Math.sin(a)
    m.position.set(s*x,(direction>0?-2.78:-1.47)+.19*Math.sin(a*2),c*z)
    const vx=c*x*direction,vz=-s*z*direction
    const pitch=-Math.atan2(.38*Math.cos(a*2)*direction,Math.hypot(vx,vz))
    m.rotation.set(pitch,Math.atan2(vx,vz),Math.sin(a)*.18,'YXZ')
  }
  station.userData.animate=time=>{
    seconds.value=time
    const a=time*.029,b=-time*.039
    for(const [,outer,inner] of sets){outer.rotation.y=a;inner.rotation.y=b}
    turns.set(Math.cos(a),Math.sin(a),Math.cos(b),Math.sin(b))
    route(traffic[0],time*.146+1.36,13.98,15.83,1)
    route(traffic[1],-time*.213+.81,4.84,5.84,-1)
  }
  station.userData.animate(0)
  return station
}
