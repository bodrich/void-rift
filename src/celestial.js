import * as T from 'three'
import {rayState} from './rays.js'
import {atmosphere} from './atmosphere.js'

import {globe,moonCenter,lighting,lightShader} from './lighting.js'
const vs=`
uniform vec3 starPosition;
varying vec3 p,world,n,sun;
void main(){
  sun=normalize(starPosition-modelMatrix[3].xyz);
  p=normal;
  world=(modelMatrix*vec4(position,1.)).xyz;
  n=mat3(modelMatrix)*normal;
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`

// Textured 3D value noise using two neighbouring slices of a packed field.
export const terrain=`
uniform sampler2D field;
float noise(vec3 x) {
  vec3 p=floor(x),f=fract(x);
  f=f*f*(3.-2.*f);
  vec2 uv=p.xy+vec2(37.,17.)*p.z+f.xy+.5;
  return mix(texture2D(field,uv/512.).r,texture2D(field,(uv+vec2(37.,17.))/512.).r,f.z);
}
float fbm(vec3 p){
  float h=.0,a=.5;
  for(int i=0;i<6;i++){h+=noise(p)*a;p=p.yzx*2.097+3.44;a*=.51;}
  return h;
}`
const planetFs=terrain+lightShader+`
varying vec3 p,world,n,sun;
uniform vec3 ringAxis;
uniform sampler2D rings;
uniform float clock;

// Bend the noise coordinates around a local storm axis, without a seam
// on the longitude meridian or stretching at the poles.
vec3 spin(vec3 v,vec3 axis,float angle){
  float c=cos(angle);
  return v*c+cross(axis,v)*sin(angle)+axis*dot(axis,v)*(1.-c);
}
float slopeLight(vec3 normal,float h){
  vec3 relief=normal*(1.+h);
  vec3 slope=normalize(cross(dFdx(relief),dFdy(relief)));
  return dot(slope-normal,sun);
}
vec3 atlas(vec3 normal,vec3 eye,float light,float direct){
  vec3 q=normalize(p);
  float base=fbm(q*5.86);
  float relief=fbm(q*43.+base*4.);
  float land=base*.87+.13*relief;
  float coast=smoothstep(.505,.537,land);
  vec3 ocean=vec3(.008,.079,.236)+vec3(.019,.419,.352)*smoothstep(.458,.531,land);
  vec3 rock=vec3(.169,.256,.255)*(.41+relief);
  vec3 sand=mix(vec3(.18,.044,.017),vec3(.74,.283,.063),smoothstep(.31,.68,land+relief*.071));
  vec3 ground=mix(mix(ocean,rock,coast),sand,warmth);

  // A low deck of drifting cloud and a raised, spiral eyewall. Sample
  // the coarse deck again up-sun for the shadow it casts on the ocean.
  vec3 axis=normalize(vec3(-.795,.257,.549));
  float r=length(q-axis);
  vec3 flow=spin(q,axis,-(5.8+.37*sin(clock*.062))*exp(-r*12.));
  float curl=fbm(flow*9.8+clock*.003);
  vec3 cell=flow*23.+vec3(curl*3.2,curl*2.,clock*.009);
  float storm=fbm(cell);
  float fine=fbm(cell*2.9+q*58.+vec3(storm*2.,curl,0.));
  float spiral=exp(-r*11.);
  float clouds=smoothstep(.439,.738,storm*.59+fine*.35+curl*.26-.094+.34*spiral);
  clouds*=smoothstep(.013,.025,r);
  vec3 localSun=spin(sun,vec3(0.,1.,0.),-clock*.0014);
  float shade=smoothstep(.4,.66,fbm(cell+localSun*.29)*.78+fine*.22);
  float glint=pow(max(0.,dot(eye,reflect(-sun,normal))),52.)*(1.-coast);
  ground=(ground+glint*vec3(1.,.84,.69))*(1.-.68*shade);
  float slope=slopeLight(normal,clouds*.0021+fine*.0031);
  vec3 cloud=mix(vec3(.78,.887,1.),vec3(.972,.62,.397),warmth);
  cloud*=max(.19,.24+fine*.99+slope*.61);
  vec3 day=mix(ground,cloud,clouds)*(.27+max(0.,light)*1.11)*direct;

  float district=smoothstep(.41,.75,noise(q*41.)*.39+noise(q*12.)*.61);
  float cities=coast*(1.-smoothstep(.045,.129,abs(land-.52)))*district;
  float streets=noise(q*350.)*noise(q*777.);
  float lamps=cities*(.066+smoothstep(.31,.57,streets)*1.93);
  vec3 night=voidLight()*.27+cloud*.059*clouds+ground*.103;
  night+=lamps*vec3(1.46,.697,.182)*(1.-clouds*.88);
  float dawn=exp(-abs(light+.03)*13.);
  vec3 dusk=vec3(.554,.18,.052)*dawn*(.08+clouds*.43);
  return mix(night,day,smoothstep(-.147,.238,light))+dusk;
}

vec3 solveig(vec3 normal,float light,float direct){
  // Gas belts follow the plane of the rings, even as winds carry the
  // storm around the globe. The smaller vortex turns the other way.
  vec3 q=spin(normal,ringAxis,clock*.0014);
  vec3 axis=normalize(vec3(-.761,.495,.419));
  vec3 small=normalize(vec3(-.535,.267,.803));
  float r=length(q-axis);
  vec3 v=spin(q,axis,7.9*exp(-r*6.9));
  v=spin(v,small,-7.6*exp(-length(q-small)*14.));
  float lat=dot(ringAxis,v);
  float eddy=fbm(v*11.9+clock*.005);
  float tide=lat+.063*(eddy-.5);
  float band=fbm(v*4.2+ringAxis*tide*37.);
  float cirrus=fbm(v*28.+ringAxis*(tide*131.+band*3.)+eddy*1.4);
  float wisps=fbm(v*110.+ringAxis*(tide*363.+cirrus*2.7));
  float h=.53*band+.29*cirrus+.18*wisps;
  h+=.083*cos(tide*42.+eddy*2.)+.046*sin(tide*101.+cirrus*1.8);
  h+=.23*exp(-r*9.)-.51*exp(-r*r*1260.);
  float ice=smoothstep(.31,.77,h);
  vec3 gas=mix(vec3(.019,.158,.243),vec3(.061,.61,.626),ice);
  gas=mix(gas,vec3(.841,1.,.966),smoothstep(.51,.749,h));
  float slope=slopeLight(normal,h*.0044+wisps*.0011);
  float day=smoothstep(-.12,.26,light)*(.43+max(light,0.)*.82)*direct;
  vec3 color=gas*(vec3(.014,.096,.168)+day*max(.29,.87+slope));
  color+=vec3(.003,.024,.062)+vec3(.11,.48,.51)*exp(-abs(light)*7.)*ice*.31;
  return color;
}

vec3 cinnabar(vec3 normal,float light,float direct){
  vec3 q=normalize(p);
  float crust=fbm(q*4.6);
  float rubble=fbm(q*38.+crust*4.);
  float ash=fbm(q*15.+clock*.0036+vec3(rubble,crust,0.));
  float fault=abs(crust+.115*rubble-.565);
  float hot=1.-smoothstep(.009,.119,fault);
  // Narrow streams branch off a slower cooling rift. Keep its core
  // resolved even where the projected surface approaches the horizon.
  float crack=abs(fbm(q*18.+rubble*1.7)-.49);
  float d=min(fault,crack+.009*(1.-hot));
  float width=.002+.009*hot*hot;
  float aa=clamp(fwidth(d),.002,.039);
  float core=1.-smoothstep(max(0.,width-.41*aa),width+.6*aa,d);
  core*=width/max(width,aa*.58);
  float slope=slopeLight(normal,.009*rubble+.019*fault);
  vec3 basalt=mix(vec3(.032,.022,.036),vec3(.154,.096,.124),smoothstep(.28,.75,rubble));
  vec3 color=basalt*(.66+max(0.,light+slope*.61)*directSun()*1.73*direct);
  float heat=hot*smoothstep(.26,.78,ash+.087*sin(clock*.23+crust*13.));
  color+=vec3(.49,.037,.008)*exp(-d*41.)*heat;
  color+=vec3(1.58,.291,.021)*core*heat+vec3(.51,.497,.153)*core*core*heat*heat;
  color+=vec3(.241,.031,.017)*hot*hot*ash*ash;
  return color;
}

void main(){
  vec3 normal=normalize(n),eye=normalize(cameraPosition-world);
  float edge=1.-clamp(dot(normal,eye),0.,1.);
  float light=dot(normal,sun);

  // Project the actual gaps in the rings onto the cloud tops. The star
  // has angular size, so the penumbra widens away from the ring plane.
  float tilt=dot(sun,ringAxis);
  float ray=-dot(normal,ringAxis)*tilt/max(tilt*tilt,.000001);
  float r=(length(normal+sun*ray)*188.-206.)/212.;
  float penumbra=textureLod(rings,vec2(r,.5),log2(1.+abs(ray)*47.)).r;
  float direct=1.-step(0.,ray)*step(abs(r-.5),.5)*penumbra*.79;
  vec3 color;
  if(region<-.5)color=solveig(normal,light,direct);
  else if(region>.5)color=cinnabar(normal,light,direct);
  else color=atlas(normal,eye,light,direct);
  color+=planetBounce()*pow(edge,3.)*(.12+.61*smoothstep(-.29,.57,light));
  float peak=max(max(color.r,color.g),color.b);
  gl_FragColor=vec4(color/(1.+.47*max(0.,peak-.48)),1.);
}`

// Radial density generated once. Mip filtering keeps the fine gaps stable
// when the viewer sees a foreshortened part of the rings.
function strata(){
  const width=4096,arr=new Uint8Array(width)
  let seed=83
  const rand=()=>(seed=seed*16807%2147483647)/2147483647
  const bell=(x,s)=>Math.exp(-x*x/s/s)
  for(let i=0;i<width;i++){
    const t=i/width
    let d=.14*bell(t-.22,.12)+.26*bell(t-.36,.082)+.68*bell(t-.497,.094)+
      .36*bell(t-.61,.038)+.46*bell(t-.746,.067)+.13*bell(t-.851,.019)+.07*bell(t-.93,.007)
    for(const [u,w] of [[.661,.026],[.42,.005],[.57,.004],[.77,.006],[.314,.012]])d*=1-bell(t-u,w)
    d*=.41+rand()*.42+.15*Math.sin(t*250)+.09*Math.sin(t*915)+.13*Math.sin(t*71)
    arr[i]=Math.min(255,Math.max(0,d*348))
  }
  const tex=new T.DataTexture(arr,width,1,T.RedFormat)
  tex.magFilter=T.LinearFilter
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.generateMipmaps=true
  tex.needsUpdate=true
  return tex
}
export function planet(texture,clock){
  rayState.planetCenter.value.copy(globe)
  const planet=new T.Group()
  const east=new T.Vector3(.91,.43,.151).normalize()
  const toward=globe.clone().negate().normalize()
  const pole=toward.clone().addScaledVector(new T.Vector3().crossVectors(toward,east),-.174).normalize()
  pole.addScaledVector(east,-pole.dot(east)).normalize()
  const normal=new T.Vector3().crossVectors(east,pole).normalize()
  const uniforms={...lighting,clock,field:{value:texture},rings:{value:strata()},ringAxis:{value:normal}}
  const surface=new T.Mesh(new T.SphereGeometry(188,192,144),new T.ShaderMaterial({
    uniforms,vertexShader:vs,fragmentShader:planetFs
  }))
  planet.userData.surface=surface
  const air=atmosphere(uniforms,globe)
  const ring=new T.Mesh(new T.RingGeometry(206,418,384),new T.ShaderMaterial({
    transparent:true,depthWrite:false,forceSinglePass:true,side:T.DoubleSide,
    uniforms,
    vertexShader:`
      varying vec3 offset,sun,sight;
      uniform vec3 starPosition;
      void main(){
        sun=normalize(starPosition-modelMatrix[3].xyz);
        offset=mat3(modelMatrix)*position;
        sight=modelMatrix[3].xyz+offset-cameraPosition;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:lightShader+`
      varying vec3 offset,sun,sight;
      uniform sampler2D rings,field;
      uniform float clock;
      void main(){
        float d=length(offset);
        float r=(d-206.)/212.;
        float density=texture2D(rings,vec2(r,.5)).r;
        float l=dot(offset,sun);
        float shadow=smoothstep(183.,195.,length(offset-sun*min(l,0.)));
        float incidence=clamp(.5+.5*l/d,0.,1.);
        // Orbital shear breaks the broad bands into lit wisps of grains.
        // Filter their contribution where the projection gets too thin.
        vec2 uv=offset.xz*1.24+vec2(r*69.,-r*41.)+clock*.21;
        float resolve=1.-smoothstep(1.,5.,length(fwidth(uv)));
        float grain=texture2D(field,uv/512.).r;
        float glint=smoothstep(.79,.94,grain)*resolve;
        vec3 dust=mix(vec3(.73,.633,.552),vec3(.368,.543,.819),smoothstep(.514,.79,r));
        dust*=mix(vec3(.846,.923,1.),vec3(1.053,.563,.253),warmth);
        float opacity=.69;
        if(region<-.5){
          dust=mix(vec3(.167,.53,.628),vec3(.839,1.,.93),density*.95);
          opacity=1.12;
        }else if(region>.5){
          dust=mix(vec3(.57,.097,.091),vec3(1.,.403,.133),density);
          opacity=.62;
        }
        dust*=.39+.64*incidence+.12*density+.24*resolve*(grain-.5);
        dust+=directSun()*(glint*.32+.21*pow(incidence,8.));
        dust=mix(voidLight()*.59+dust*.07,dust,shadow);
        // The near arc occludes the atmosphere. Extinguish the far arc
        // as it slips behind the luminous limb in this same pass.
        vec3 ray=normalize(sight);
        if(dot(ray,offset)>0.)opacity*=smoothstep(187.,196.,length(cross(ray,offset)));
        gl_FragColor=vec4(dust,min(.94,density*opacity));
      }`
  }))
  ring.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(east,pole,normal))
  ring.renderOrder=-2
  air.renderOrder=-3
  planet.add(surface,air,ring)
  planet.position.copy(globe)
  return planet
}

export function satellite(texture){
  const moon=new T.Mesh(new T.SphereGeometry(25,80,56),new T.ShaderMaterial({
    uniforms:{...lighting,field:{value:texture}},
    vertexShader:vs,fragmentShader:terrain+lightShader+`
      varying vec3 p,world,n,sun;
      uniform vec3 bounceSource;
      float basin(vec3 center,float size){
        float r=length(p-normalize(center))/size;
        return .24*exp(-abs(r-1.)*9.)-.41*(1.-smoothstep(.31,.97,r));
      }
      void main(){
        vec3 v=normalize(cameraPosition-world),d=normalize(n);
        float rim=pow(clamp(1.-dot(v,d),0.,1.),3.);
        float rock=fbm(p*4.)+.17*fbm(p*53.);
        float pits=basin(vec3(.58,.7,.38),.21)+basin(vec3(.63,.38,.71),.11)
                  +basin(vec3(-.56,.54,.69),.27)+basin(vec3(-.43,.19,.88),.12);
        float h=max(.1,rock+pits*.43);
        vec3 relief=d*(1.+.058*(rock+pits));
        vec3 slope=normalize(cross(dFdx(relief),dFdy(relief)));
        float k=max(0.,dot(sun,slope))*smoothstep(-.1,.12,dot(d,sun));
        vec3 reflected=normalize(bounceSource-world);
        float planet=max(0.,dot(d,reflected));
        float fill=max(0.,dot(slope,reflected));
        vec3 c=(voidLight()*.63+planetBounce()*(planet*.243+fill*.349))*h;
        c+=directSun()*k*h*1.61;
        c+=rim*(.14*planetBounce()+smoothstep(-.44,.32,dot(sun,d))*.69*directSun());
        if(region<-.5){
          float rail=abs(p.y+.15+.26*p.x);
          float beacon=step(.47,cos(atan(p.x,p.z)*47.))*exp(-rail*120.);
          c=c*vec3(.44,.73,.98)+vec3(.47,2.,2.9)*beacon;
        }
        if(region>.5){
          float fracture=abs(p.x+p.y*.45+.13*sin(p.z*10.)+.025*sin(p.y*32.));
          if(fracture<.029)discard;
          c=c*vec3(1.,.63,.49)+vec3(1.91,.39,.057)*exp(-fracture*23.);
        }
        gl_FragColor=vec4(c,1.);
      }`
  }))
  moon.position.copy(moonCenter)
  return moon
}
