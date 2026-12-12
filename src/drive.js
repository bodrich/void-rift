import * as T from 'three'
import {noiseVolume} from './noise.js'

// Intersect each viewing ray with a finite cylinder. All distances below
// are measured in nozzle radii, including those of the small manoeuvring jets.
const volume=new T.CylinderGeometry(1.47,1.47,1,32).rotateX(Math.PI*.5).translate(0,0,.5)
const vertexShader=`
  uniform float power,radius,time,phase;
  varying vec3 entry,origin;
  varying float span;
  void main(){
    float pulse=.97+.024*sin(time*13.+phase)+.012*sin(time*7.-phase);
    span=(4.19+power*5.77)*pulse;
    entry=vec3(position.xy,position.z*span);
    vec3 offset=cameraPosition-modelMatrix[3].xyz;
    float scale2=dot(modelMatrix[0].xyz,modelMatrix[0].xyz);
    origin=offset*mat3(modelMatrix)/(scale2*radius);
    if(isOrthographic)origin=entry+vec3(0.,0.,100.)*mat3(modelViewMatrix);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(entry*radius,1.);
  }`

const fragmentShader=`
  varying vec3 entry,origin;
  varying float span;
  uniform highp sampler3D field;
  uniform vec3 tint;
  uniform float time,power,phase;
  void main(){
    vec3 ray=normalize(entry-origin);
    float a=max(.000001,dot(ray.xy,ray.xy));
    float b=dot(ray.xy,entry.xy);
    float c=dot(entry.xy,entry.xy)-2.1609;
    float side=(-b+sqrt(max(0.,b*b-a*c)))/a;
    float cap=abs(ray.z)>.0001?((ray.z>0.?span:0.)-entry.z)/ray.z:200.;
    float travel=min(side,cap);
    if(travel<.001)discard;
    int steps=travel>4.?26:16;
    float stride=travel/float(steps);
    float jitter=fract(dot(gl_FragCoord.xy,vec2(.754878,.56984)));
    vec3 p=entry+ray*stride*(.34+.32*jitter);
    vec3 light=vec3(0.);
    float thrust=smoothstep(.12,1.8,power);
    float boost=smoothstep(1.72,2.29,power);
    float red=step(.6,tint.r)*(1.-step(.6,tint.b));
    float violet=step(.55,tint.r)*step(.8,tint.b);
    float amber=red*step(.39,tint.g);
    vec3 white=mix(vec3(1.,1.24,1.79),vec3(1.61,1.025,.52),red);
    vec3 corona=mix(vec3(.094,.044,1.537),vec3(1.16,.029,.27),red);
    vec3 plasma=mix(vec3(.031,.294,1.632),vec3(1.63,.137,.038),red);
    vec3 fringe=mix(vec3(.318,.014,1.19),vec3(.84,.031,.22),red);
    plasma=mix(plasma,vec3(.48,.117,1.59),violet);
    corona=mix(corona,vec3(.91,.19,1.59),violet);
    plasma=mix(plasma,vec3(1.92,.44,.045),amber);
    corona=mix(corona,vec3(1.25,.238,.019),amber);
    float clock=time*6.7+phase;
    float cycle=2.69-.55*thrust;
    for(int i=0;i<26;i++){
      if(i>=steps)break;
      float z=max(p.z,0.);
      float s=clamp(z/span,0.,1.);
      // Advected density folds are elongated in the direction of flow.
      vec3 uvw=vec3(p.xy*3.56,z*1.54-clock*1.92);
      float noise=texture(field,(uvw+phase)/32.).r-.5;
      float fine=texture(field,(uvw*vec3(2.33,2.33,1.89)+vec3(noise,-noise,clock*.41))/32.).r-.5;
      float turbulence=noise+.49*fine;
      vec2 curl=sin(vec2(1.47,1.68)*z-clock+vec2(phase,1.6));
      vec2 q=p.xy+curl*(.004+.126*s*s)+vec2(noise,fine)*(.049+.26*s);
      float r=length(q);
      float angle=z*cycle+.28*sin(z*.72+phase-time*2.3)+.074*sin(clock*1.9);
      float cell=.5+.5*cos(angle);
      float pinch=(1.-cell)*(1.-s);
      float spread=.683-.368*pinch-.274*s+.043*thrust;
      float d=max(0.,r+turbulence*s*.217)/spread;
      float falloff=pow(1.-s,1.33);
      // White-hot convergences, annular shear layers and cooler turbulent
      // edges are integrated separately to preserve fine structure in HDR.
      float shell=exp(-abs(d-.88)*13.)*(.53+.29*cell+turbulence*.52);
      float gas=exp(-d*d*1.91)*(.41+.24*thrust+.42*turbulence);
      float peak=exp(-abs(d-.67)*24.)*(.35+.31*sin(z*10.-clock*4.));
      float pinchDistance=abs(fract(angle/6.283185)-.5);
      float diamond=exp(-pinchDistance*6.3-r*r*23.+noise*.46);
      float core=exp(-d*d*10.)*(.68+.46*boost);
      float skirt=exp(-r*r*1.64)*max(.0,.14+turbulence*.53)*(.37+s);
      float filaments=exp(-abs(r-.64+noise*.27)*9.)*max(0.,.16+fine+noise);
      float ring=exp(-abs(r-.63)*19.-z*1.59);
      // Two fine streamers weave around the compression fronts.
      vec2 braid=vec2(cos(angle-clock),sin(angle-clock))*(spread*.81+.097*turbulence);
      float wire=exp(-min(length(q-braid),length(q+braid))*21.);
      vec3 col=white*((core*.97+diamond*2.37)*(.87+.47*thrust)*exp(-s*1.4)+wire*.58);
      // The compression front belongs to the hot gas. A constant pinch
      // term used to illuminate the full width of the marching cylinder.
      col+=plasma*(gas*.79+ring*.67+peak+.19*pinch*exp(-d*d*1.4));
      col+=corona*(shell+skirt+gas*.23)+fringe*filaments*(.73+.57*boost);
      float theta=mod(atan(q.y,q.x)+.523599,1.047198)-.523599;
      vec2 jet=r*vec2(cos(theta),sin(theta))-vec2(.385-.092*z,0.);
      float injector=exp(-dot(jet,jet)*123.-z*.91)*(.8+fine*.47);
      col=col*smoothstep(-.09,.97,z)+injector*mix(corona,white,.46);
      float envelope=1.-smoothstep(1.03,1.46,length(p.xy));
      light+=col*envelope*falloff*stride*(.89+turbulence*(.49+.79*s));
      p+=ray*stride;
    }
    // Avoid turning the whole nozzle into white when looking down the jet.
    float axial=1./(1.+pow(abs(ray.z),3.1)*(3.77+1.42*thrust));
    gl_FragColor=vec4(light*axial*(.84+.13*thrust),0.);
  }`

// Glare shares the drive's uniforms. Its axis belongs to the lens, while
// the source and depth test stay on the moving engine.
const card=new T.PlaneGeometry(2,2)
const flareVS=`
  uniform float radius,power;
  varying vec2 coord;
  varying float facing;
  void main(){
    vec4 center=modelViewMatrix*vec4(0.,0.,radius*.44,1.);
    vec3 eye=isOrthographic?vec3(0.,0.,1.):normalize(-center.xyz);
    facing=dot(eye,normalize(modelViewMatrix[2].xyz));
    coord=position.xy*vec2(7.9,3.6);
    float scale=length(modelViewMatrix[0].xyz)*radius;
    center.xy+=coord*scale*(.81+power*.23);
    gl_Position=projectionMatrix*center;
  }`
const flareFS=`
  uniform float power,time,phase;
  uniform vec3 tint;
  varying vec2 coord;
  varying float facing;
  void main(){
    vec2 p=coord;
    float d=length(p);
    float angle=atan(p.y,p.x);
    float thru=smoothstep(-.47,.58,facing);
    float core=exp(-d*d*.65);
    float ghost=exp(-abs(d-1.57)*7.)*.025;
    float blaze=exp(-abs(p.y)*31.-abs(p.x)*.49);
    float narrow=exp(-abs(p.y-.084)*52.-abs(p.x)*.66);
    float star=pow(abs(cos(angle*5.+.31)),63.)*exp(-d*.96);
    float glow=exp(-d*d*.187);
    float energy=(.52+.224*power)*(.98+.035*sin(time*28.+phase));
    vec3 c=mix(tint,vec3(.193,.129,1.31),step(tint.r,.2)*.42);
    vec3 color=c*((1.23*blaze+.47*narrow+.47*star+ghost)*thru+.078*glow);
    color+=tint*(.08+.042*thru)*core;
    vec2 fade=1.-smoothstep(vec2(.67),vec2(.99),abs(coord)/vec2(7.9,3.6));
    gl_FragColor=vec4(color*energy*(.38+.62*thru)*fade.x*fade.y,0.);
  }`
export function exhaust(radius,tint,power=0){
  const uniforms={
    power:{value:power},time:{value:0},radius:{value:radius},
    phase:{value:Math.random()*6.28},tint:{value:tint},field:{value:noiseVolume()}
  }
  const options={transparent:true,premultipliedAlpha:true,blending:T.AdditiveBlending,depthWrite:false,uniforms}
  const jet=new T.Mesh(volume,new T.ShaderMaterial({...options,vertexShader,fragmentShader}))
  jet.frustumCulled=false
  if(radius>.2){
    const glint=new T.Mesh(card,new T.ShaderMaterial({...options,vertexShader:flareVS,fragmentShader:flareFS}))
    glint.frustumCulled=false
    jet.add(glint)
  }
  return jet
}
