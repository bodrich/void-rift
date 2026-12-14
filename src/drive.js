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
    span=(1.74+power*6.28)*pulse;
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
  uniform float time,power,phase,coverage;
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
      float spread=.574-.264*pinch-.276*s+.046*thrust;
      float d=max(0.,r+turbulence*s*.217)/spread;
      float falloff=pow(1.-s,1.33);
      // White-hot convergences, annular shear layers and cooler turbulent
      // edges are integrated separately to preserve fine structure in HDR.
      float shell=exp(-abs(d-.88)*13.)*(.53+.29*cell+turbulence*.52);
      float gas=exp(-d*d*1.91)*(.41+.24*thrust+.42*turbulence);
      float peak=exp(-abs(d-.67)*24.)*(.35+.31*sin(z*10.-clock*4.));
      float pinchDistance=abs(fract(angle/6.283185)-.5);
      float diamond=exp(-pinchDistance*6.3-r*r*23.+noise*.46);
      float core=exp(-d*d*10.)*(.47+.51*boost);
      float skirt=exp(-r*r*3.89)*max(.0,.068+turbulence*.31)*(.27+s);
      float filaments=exp(-abs(r-spread*1.19+noise*.18)*16.)*max(0.,.12+fine+noise);
      float ring=exp(-abs(r-.63)*19.-z*1.59);
      // Two fine streamers weave around the compression fronts.
      vec2 braid=vec2(cos(angle-clock),sin(angle-clock))*(spread*.81+.097*turbulence);
      float wire=exp(-min(length(q-braid),length(q+braid))*21.);
      vec3 col=white*((core*.97+diamond*2.37)*(.87+.47*thrust)*exp(-s*1.4)+wire*.58);
      // The compression front belongs to the hot gas. A constant pinch
      // term used to illuminate the full width of the marching cylinder.
      col+=plasma*(gas*.64+ring*.37+peak+.19*pinch*exp(-d*d*1.4));
      col+=corona*(shell+skirt+gas*.23)+fringe*filaments*(.73+.57*boost);
      float theta=mod(atan(q.y,q.x)+.523599,1.047198)-.523599;
      vec2 jet=r*vec2(cos(theta),sin(theta))-vec2(.385-.092*z,0.);
      float injector=exp(-dot(jet,jet)*123.-z*.91)*(.8+fine*.47);
      col=col*smoothstep(.07,1.19,z)+injector*mix(corona,white,.46)*.54;
      float envelope=1.-smoothstep(1.03,1.46,length(p.xy));
      light+=col*envelope*falloff*stride*(.89+turbulence*(.49+.79*s));
      p+=ray*stride;
    }
    // Avoid turning the whole nozzle into white when looking down the jet.
    float axial=1./(1.+pow(abs(ray.z),4.1)*(4.27+1.18*thrust));
    gl_FragColor=vec4(light*axial*(.51+.37*thrust)*smoothstep(.0,.54,power)*coverage,0.);
  }`

export function exhaust(radius,tint,power=0){
  const uniforms={
    power:{value:power},time:{value:0},radius:{value:radius},coverage:{value:1},
    phase:{value:Math.random()*6.28},tint:{value:tint},field:{value:noiseVolume()}
  }
  const options={transparent:true,premultipliedAlpha:true,blending:T.AdditiveBlending,depthWrite:false,uniforms}
  const jet=new T.Mesh(volume,new T.ShaderMaterial({...options,vertexShader,fragmentShader}))
  jet.frustumCulled=false
  return jet
}

// A shared world-space source for the metal reflections and heat shimmer.
// Weight by aperture area so a failed outer bell moves the light inboard.
export function driveOrigin(hull,source,axis){
  const {jets}=hull.userData
  let x=0,y=0,z=0,area=0,total=0
  for(const jet of jets){
    const a=jet.material.uniforms.radius.value**2
    total+=a
    if(!jet.visible)continue
    x+=jet.position.x*a;y+=jet.position.y*a;z+=jet.position.z*a;area+=a
  }
  axis.set(0,0,1).applyQuaternion(hull.quaternion)
  if(!area||!hull.visible)return source.set(0,0,0,0)
  const origin=new T.Vector3(x/area,y/area,z/area)
    .multiply(hull.scale).applyQuaternion(hull.quaternion).add(hull.position)
  return source.set(origin.x,origin.y,origin.z,hull.material.uniforms.drive.value.x*area/total)
}
