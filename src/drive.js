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
    float pulse=.97+.033*sin(time*11.+phase)+.017*sin(time*7.-phase);
    span=(1.52+power*5.84)*pulse;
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
    float boost=smoothstep(1.48,2.10,power);
    float red=step(.6,tint.r)*(1.-step(.6,tint.b));
    float violet=step(.55,tint.r)*step(.8,tint.b);
    float amber=red*step(.39,tint.g);
    vec3 white=mix(vec3(.97,1.55,1.89),vec3(1.82,1.21,.69),red);
    vec3 corona=mix(vec3(.156,.068,1.307),vec3(1.16,.029,.27),red);
    vec3 plasma=mix(vec3(.026,.584,1.642),vec3(1.63,.137,.038),red);
    vec3 fringe=mix(vec3(.318,.014,1.19),vec3(.84,.031,.22),red);
    white=mix(white,vec3(1.54,1.27,1.97),violet);
    plasma=mix(plasma,vec3(.64,.28,1.69),violet);
    corona=mix(corona,vec3(.91,.19,1.59),violet);
    plasma=mix(plasma,vec3(1.92,.44,.045),amber);
    corona=mix(corona,vec3(1.25,.238,.019),amber);
    float clock=time*6.7+phase;
    float cycle=2.46-.46*thrust-.27*boost;
    for(int i=0;i<26;i++){
      if(i>=steps)break;
      float z=max(p.z,0.);
      float s=clamp(z/span,0.,1.);
      // Advected density folds are elongated in the direction of flow.
      vec3 uvw=vec3(p.xy*3.56,z*1.54-clock*1.92);
      float noise=texture(field,(uvw+phase)/32.).r-.5;
      float fine=texture(field,(uvw*vec3(2.33,2.33,1.89)+vec3(noise,-noise,clock*.41))/32.).r-.5;
      float turbulence=noise+.49*fine;
      vec2 curl=sin(vec2(1.11,1.23)*z-clock+vec2(phase,1.6));
      vec2 q=p.xy+curl*(.004+.204*s*s)+vec2(noise,fine)*(.046+.32*s);
      float r=length(q);
      float angle=z*cycle*(1.+s*.22)+.27*sin(z*.72+phase-time*2.3)+.074*sin(clock*1.9);
      float cell=.5+.5*cos(angle);
      float pinch=(1.-cell)*(1.-s);
      float spread=.635+.126*thrust-.324*pinch-.436*s;
      float d=max(0.,r+turbulence*s*.312)/spread;
      float falloff=pow(1.-s,1.54);
      // White-hot convergences, annular shear layers and cooler turbulent
      // edges are integrated separately to preserve fine structure in HDR.
      float shell=exp(-abs(d-.92)*11.)*(.68+.31*cell+turbulence*.68);
      float gas=exp(-d*d*1.74)*(.52+.24*thrust+.44*turbulence);
      float skirt=exp(-r*r*2.84)*max(.0,.096+turbulence*.51)*(.29+s);
      float filaments=exp(-abs(r-spread*1.14+noise*.26)*13.)*max(0.,.17+fine+noise);
      // The two cones within each shock cell meet in a white-hot knot.
      float cone=abs(fract(angle/6.283185)-.5);
      float diamond=exp(-abs(r-cone*.86)*14.-r*2.84+noise*.68);
      float core=exp(-d*d*6.)*(.56+.34*boost);
      vec3 col=white*((core+diamond*2.1)*(.58+.47*thrust)*exp(-s*1.34));
      col+=plasma*(gas*.92+pinch*exp(-d*d*1.4)*.35);
      col+=corona*(shell+skirt+gas*.16)+fringe*filaments*(.76+.42*boost);
      if(z<2.2){
        // Resolve all six streams at the mouth before they coalesce.
        float theta=mod(atan(q.y,q.x)+.523599,1.047198)-.523599;
        vec2 jet=r*vec2(cos(theta),sin(theta))-vec2(.385-.107*z,0.);
        float injector=exp(-dot(jet,jet)*61.-z*1.13)*(.87+fine*.47);
        float ring=exp(-abs(r-.61)*14.-z*1.83);
        col*=.43+.57*smoothstep(0.,1.36,z);
        col+=white*injector*(.82+1.02*thrust)+plasma*ring*.94;
      }
      float envelope=1.-smoothstep(1.03,1.46,length(p.xy));
      light+=col*envelope*falloff*stride*(.89+turbulence*(.49+.79*s));
      p+=ray*stride;
    }
    // Avoid turning the whole nozzle into white when looking down the jet.
    float axial=1./(1.+pow(abs(ray.z),5.)*(3.45+1.08*thrust));
    gl_FragColor=vec4(light*axial*(.52+.46*thrust)*smoothstep(.0,.54,power)*coverage,0.);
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
