import * as T from 'three'
import {rayState} from './rays.js'
import {atmosphere} from './atmosphere.js'

import {sunlight,globe,moonCenter,lighting,lightShader} from './lighting.js'
const lit=sunlight.clone().sub(globe).normalize()
const vs=`
varying vec3 p,world,n;
void main(){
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
varying vec3 p,world,n;
uniform vec3 sun,ringAxis;
uniform float clock;
void main(){
  vec3 normal=normalize(n),eye=normalize(cameraPosition-world);
  float v=clamp(dot(normal,eye),0.,1.);
  float light=dot(normal,sun);
  vec3 q=normalize(p)*5.86;
  float base=fbm(q);
  float relief=fbm(q*9.+base*5.);
  float land=base*.87+.13*relief;
  float coast=smoothstep(.505,.537,land);
  float current=fbm(q*2.42+vec3(clock*.005,0.,13.3));
  vec3 flow=q*4.1+vec3(current*5.2,base*1.9,current*2.+clock*.023);
  float storm=fbm(flow);
  float fine=fbm(q*35.+current*23.);
  float wisps=fbm(flow*4.+vec3(4.*storm,1.,base));
  float clouds=smoothstep(.428,.741,storm*.62+fine*.19+current*.36+wisps*.19-.117);
  float shadow=smoothstep(.38,.67,fbm(flow+sun*.27)*.77+fine*.23);
  vec3 ocean=vec3(.011,.161,.338)+vec3(.032,.332,.287)*pow(1.-coast,3.)*smoothstep(.478,.522,land);
  vec3 rock=vec3(.169,.256,.255)*(.41+relief);
  vec3 sand=mix(vec3(.18,.044,.017),vec3(.74,.283,.063),smoothstep(.31,.68,land+relief*.071));
  vec3 ground=mix(mix(ocean,rock,coast),sand,warmth)*(1.-.68*shadow);
  vec3 cloud=mix(vec3(.722,.854,1.),vec3(.972,.489,.237),warmth)*clouds*(fine*.91+.51);
  float twilight=smoothstep(-.158,.261,light);
  float dawn=exp(-abs(light+.03)*14.);
  float glitter=pow(max(0.,dot(eye,reflect(-sun,normal))),63.)*(1.-coast)*(1.-clouds);
  float basalt=abs(land-.52);
  float district=smoothstep(.42,.781,noise(q*7.)*.39+noise(q*2.)*.61);
  float cities=coast*(1.-smoothstep(.067,.138,basalt))*district;
  float streets=noise(p*417.)*noise(p*1422.);
  float lamps=cities*(.085+smoothstep(.31,.55,streets)*2.06);
  vec3 night=voidLight()*.31+cloud*.064+ground*.124;
  night+=lamps*vec3(1.58,.772,.234)*(1.-clouds*.78);
  vec3 day=(ground+cloud)*(.35+max(0.,light)*1.12)+glitter*vec3(.83,.85,1.1);
  float nd=dot(normal,ringAxis);
  float ray=-nd/dot(sun,ringAxis);
  float ringDistance=length(normal+sun*ray);
  float ringShadow=smoothstep(1.2,1.34,ringDistance)*(1.-smoothstep(1.68,1.92,ringDistance));
  if(ray>0.)day*=1.-ringShadow*.52;
  vec3 color=mix(night,day*.819,twilight);
  float edge=1.-v;
  color+=vec3(.326,.106,.043)*dawn*(.29+clouds)*(.46+.54*edge);
  color+=planetBounce()*(twilight+.17)*pow(edge,2.04)*.49;
  color+=vec3(1.3,.43,.09)*pow(edge,4.)*dawn;
  if(region<-.5){
    float ice=smoothstep(.14,.86,relief+.12*cos(q.y*23.+storm*4.));
    color=mix(color*vec3(.24,.89,1.),(cloud*.5+mix(vec3(.043,.26,.38),vec3(.61,.91,1.),ice))*(.17+.55*twilight),.63);
    color+=vec3(.22,.84,1.05)*pow(edge,5.);
  }else if(region>.5){
    float seam=pow(max(0.,1.-abs(base+.18*storm-.61)*42.),3.);
    color=color.bgr*vec3(.53,.26,.15)+color.rrr*vec3(.68,.18,.04);
    color+=vec3(1.,.139,.023)*(seam*(.16+.53*wisps)+pow(edge,4.)*.42);
  }
  // Roll cloud highlights off before bloom. The rim is still allowed to
  // flare, but a sunlit hemisphere no longer washes out foreground ships.
  float peak=max(max(color.r,color.g),color.b);
  color*=.89/(1.+.53*max(0.,peak-.37));
  gl_FragColor=vec4(color,1.);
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
  const uniforms={...lighting,clock,field:{value:texture},sun:{value:lit},ringAxis:{value:normal}}
  const surface=new T.Mesh(new T.SphereGeometry(188,192,144),new T.ShaderMaterial({
    uniforms,vertexShader:vs,fragmentShader:planetFs
  }))
  planet.userData.surface=surface
  const air=atmosphere(uniforms,globe)
  const ring=new T.Mesh(new T.RingGeometry(206,418,384),new T.ShaderMaterial({
    transparent:true,depthWrite:false,forceSinglePass:true,side:T.DoubleSide,
    uniforms:{...uniforms,rings:{value:strata()}},
    vertexShader:`
      varying vec3 offset;
      void main(){
        offset=mat3(modelMatrix)*position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:lightShader+`
      varying vec3 offset;
      uniform vec3 sun;
      uniform sampler2D rings;
      void main(){
        float d=length(offset);
        float r=(d-206.)/212.;
        float density=texture2D(rings,vec2(r,.5)).r;
        float l=dot(offset,sun);
        float shadow=smoothstep(178.,203.,length(offset-sun*min(l,0.)));
        vec3 dust=mix(vec3(.93,.682,.453),vec3(.486,.594,.84),smoothstep(.52,.79,r));
        dust=mix(dust,vec3(.72,.836,1.),density*.43);
        dust*=mix(vec3(.74,.889,1.),vec3(1.053,.563,.253),warmth);
        if(region<-.5)dust=mix(vec3(.24,.87,1.),vec3(1.),density*.84);
        if(region>.5)dust=vec3(.84,.145,.027)*(.3+density);
        dust=mix(voidLight()*.83,dust,shadow);
        gl_FragColor=vec4(dust,density*(.37+.138*shadow));
      }`
  }))
  ring.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(east,pole,normal))
  ring.renderOrder=-4
  air.renderOrder=-3
  planet.add(surface,air,ring)
  planet.position.copy(globe)
  return planet
}

export function satellite(texture){
  const moon=new T.Mesh(new T.SphereGeometry(25,80,56),new T.ShaderMaterial({
    uniforms:{...lighting,field:{value:texture},light:{value:sunlight.clone().sub(moonCenter).normalize()}},
    vertexShader:vs,fragmentShader:terrain+lightShader+`
      varying vec3 p,world,n;
      uniform vec3 light;
      void main(){
        vec3 v=normalize(cameraPosition-world),d=normalize(n);
        float rim=pow(clamp(1.-dot(v,d),0.,1.),4.);
        float h=fbm(p*4.)+.11*fbm(p*57.);
        vec3 slope=normalize(cross(dFdx(world+d*h*1.2),dFdy(world+d*h*1.2)));
        float k=max(0.,dot(light,slope))*smoothstep(-.1,.12,dot(d,light));
        float planet=max(0.,dot(d,normalize(vec3(310.,65.,44.))));
        float fill=max(0.,dot(slope,normalize(vec3(.91,.3,-.1))));
        vec3 c=(voidLight()*.57+planetBounce()*(planet*.315+fill*.191))*h;
        c+=directSun()*k*h*1.61;
        c+=rim*(.14*planetBounce()+max(0.,dot(light,d))*.63*directSun());
        if(region<-.5){
          float rail=abs(p.y+.15+.26*p.x);
          float beacon=step(.47,cos(atan(p.x,p.z)*47.))*exp(-rail*120.);
          c=c*vec3(.44,.73,.98)+vec3(.47,2.,2.9)*beacon;
        }
        if(region>.5){
          float fracture=abs(p.x+p.y*.45+.13*sin(p.z*10.)+.025*sin(p.y*32.));
          if(fracture<.029)discard;
          c=c*vec3(1.,.57,.35)+vec3(1.75,.18,.02)*exp(-fracture*29.);
        }
        gl_FragColor=vec4(c,1.);
      }`
  }))
  moon.position.copy(moonCenter)
  return moon
}
