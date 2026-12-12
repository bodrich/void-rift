import * as T from 'three'

// Integrate in planet radii so exposure does not depend on scene scale.
// Samples on the view segment are attenuated again on the route to the sun.
const fragmentShader=`
  varying vec3 surface;
  uniform vec3 sun,centre;
  uniform float warmth;
  const float top=1.089;
  const float height=.014;
  float outer(vec3 p,vec3 ray){
    float a=dot(p,ray);
    return sqrt(max(.0,a*a+top*top-dot(p,p)))-a;
  }
  float density(vec3 p){
    return exp(-max(0.,length(p)-1.)/height);
  }
  float pathToLight(vec3 p){
    float b=dot(p,sun);
    float tangent=length(p-sun*min(.0,b));
    if(tangent<.995)return 95.;
    float len=outer(p,sun);
    vec3 ds=sun*len*.2;
    float d=0.;
    for(int i=0;i<5;i++)d+=density(p+ds*(float(i)+.42));
    return d*len*.2+smoothstep(0.,.009,1.004-tangent)*1.55;
  }
  void main(){
    vec3 ray=normalize(surface-cameraPosition);
    vec3 start=normalize(surface-centre)*top;
    float b=dot(start,ray);
    float ground=b*b+1.-dot(start,start);
    float end=ground>0.?-b-sqrt(ground):-2.*b;
    if(end<.0001)discard;
    float stepLength=end/14.;
    vec3 beta=mix(vec3(1.74,5.92,13.2),vec3(8.74,3.68,1.49),warmth);
    vec3 dust=mix(vec3(.43,.65,.88),vec3(1.58,.93,.47),warmth);
    vec3 extinction=beta+dust;
    float g=.74;
    float mu=dot(ray,sun);
    float rayleigh=.75*(1.+mu*mu);
    float mie=(1.-g*g)/pow(max(.04,1.+g*g-2.*g*mu),1.5);
    float mass=0.;
    vec3 glow=vec3(0.);
    for(int i=0;i<14;i++){
      vec3 p=start+stepLength*ray*(float(i)+.5);
      float dm=density(p)*stepLength;
      float tau=mass+.5*dm+pathToLight(p);
      vec3 T=exp(-extinction*tau);
      glow+=T*dm*(rayleigh*beta+mie*dust);
      mass+=dm;
    }
    vec3 dawn=mix(vec3(.54,.93,1.39),vec3(1.55,.91,.43),warmth);
    vec3 arc=mix(vec3(.019,.093,.373),vec3(.277,.055,.009),warmth);
    float grazing=1.-exp(-mass*5.1);
    vec3 col=glow*dawn*2.93+arc*grazing;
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
