import * as T from 'three'

// Integrate in planet radii so exposure does not depend on scene scale.
// Samples on the view segment are attenuated again on the route to the sun.
const fragmentShader=`
  varying vec3 surface;
  uniform vec3 starPosition,centre;
  uniform float warmth,region;
  const float top=1.089;
  const float height=.0106;
  float outer(vec3 p,vec3 ray){
    float a=dot(p,ray);
    return sqrt(max(.0,a*a+top*top-dot(p,p)))-a;
  }
  float density(vec3 p){
    return exp(-max(0.,length(p)-1.)/height);
  }
  float pathToLight(vec3 p,vec3 sun){
    float b=dot(p,sun);
    float tangent=length(p-sun*min(.0,b));
    if(tangent<.995)return 95.;
    float len=outer(p,sun);
    vec3 ds=sun*len*.25;
    float d=0.;
    for(int i=0;i<4;i++)d+=density(p+ds*(float(i)+.43));
    return d*len*.25+smoothstep(0.,.009,1.004-tangent)*1.55;
  }
  void main(){
    vec3 ray=normalize(surface-cameraPosition);
    vec3 start=normalize(surface-centre)*top;
    float b=dot(start,ray);
    float ground=b*b+1.-dot(start,start);
    float end=ground>0.?-b-sqrt(ground):-2.*b;
    if(end<.0001)discard;
    vec3 sun=normalize(starPosition-centre);
    float stepLength=end/12.;
    vec3 beta=mix(vec3(1.74,5.92,13.2),vec3(8.74,3.68,1.49),warmth);
    vec3 dust=mix(vec3(.43,.65,.88),vec3(1.58,.93,.47),warmth);
    vec3 dawn=mix(vec3(.67,.986,1.29),vec3(1.55,.91,.43),warmth);
    vec3 arc=mix(vec3(.019,.093,.373),vec3(.277,.055,.009),warmth);
    if(region<-.5){
      beta=vec3(1.94,10.79,12.6);
      dust=vec3(.69,1.04,.93);
      dawn=vec3(.618,1.25,1.09);
      arc=vec3(.019,.268,.271);
    }else if(region>.5){
      beta=vec3(8.26,3.02,1.36);
      dust=vec3(1.24,.29,.19);
      dawn=vec3(1.71,.69,.317);
      arc=vec3(.41,.046,.016);
    }
    vec3 extinction=beta+dust;
    float g=.74;
    float mu=dot(ray,sun);
    float rayleigh=.75*(1.+mu*mu);
    float mie=(1.-g*g)/pow(max(.04,1.+g*g-2.*g*mu),1.5);
    float mass=0.;
    vec3 glow=vec3(0.);
    for(int i=0;i<12;i++){
      vec3 p=start+stepLength*ray*(float(i)+.5);
      float dm=density(p)*stepLength;
      float tau=mass+.5*dm+pathToLight(p,sun);
      vec3 T=exp(-extinction*tau);
      glow+=T*dm*(rayleigh*beta+mie*dust);
      mass+=dm;
    }
    float grazing=1.-exp(-mass*5.1);
    vec3 col=glow*dawn*2.26+arc*grazing;
    gl_FragColor=vec4(col,(1.-exp(-mass*4.72))*.57);
  }`
export function atmosphere(uniforms,centre){
  const air=new T.Mesh(new T.SphereGeometry(188*1.089,224,144),new T.ShaderMaterial({
    transparent:true,premultipliedAlpha:true,depthWrite:false,
    uniforms:{...uniforms,centre:{value:centre}},
    vertexShader:`
      varying vec3 surface;
      void main(){
        surface=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader
  }))
  air.renderOrder=-3
  return air
}
