import * as T from 'three'
import {particleDepth,PARTICLE_LAYER} from './soft-depth.js'
import {noiseVolume} from './noise.js'

export const shockLife=.58,shockRadius=1.74

// March through expanding, advected plasma. Front-to-back integration leaves
// cooler material around the hot interior; fragments use the same depth buffer.
const vs=`
varying vec3 entry,center;
void main(){
  center=modelMatrix[3].xyz;
  entry=(modelMatrix*vec4(position,1.)).xyz;
  gl_Position=projectionMatrix*viewMatrix*vec4(entry,1.);
}`
const fs=`
${particleDepth}
varying vec3 entry,center;
uniform float age,seed,radius;
uniform bool shipFire;
uniform vec3 axis;
uniform highp sampler3D field;
float noiseAt(vec3 p){return texture(field,p/32.).r;}

// The coarse lobes advect the smaller folds. A shared low-frequency field
// also supplies an approximate light path from each sample towards the core.
float clouds(vec3 p) {
  float a=noiseAt(p);
  a+=noiseAt(p.yzx*2.13+8.)*.55;
  a+=noiseAt(p.zxy*4.21+11.)*.29;
  a+=noiseAt(p*8.33)*.145;
  return a*.51;
}

vec3 emission(float temp) {
  vec3 red=vec3(.61,.028,.009)*smoothstep(.08,.53,temp);
  vec3 gold=vec3(1.28,.386,.011)*smoothstep(.39,.93,temp);
  vec3 white=vec3(.384,.597,.087)*smoothstep(.78,1.17,temp)+vec3(.19,.42,.63)*smoothstep(1.19,1.82,temp);
  return red+gold+white;
}

// An armour hit releases a hot jet surrounded by much slower, opaque
// material. Integrate along the viewing ray so foreshortening, silhouettes
// and self-absorption hold up in the orbiting photo camera.
vec4 breach(vec3 local,vec3 ray,float span,float dither){
  float t=age;
  vec3 across=normalize(cross(axis,vec3(0.,1.,.001)));
  vec3 up=cross(across,axis);
  mat3 frame=transpose(mat3(across,up,axis));
  vec3 stepRay=frame*ray*(span/32.);
  vec3 p=frame*local+stepRay*dither;
  vec4 sum=vec4(0.);
  for(int i=0;i<32;i++){
    float z=p.z+.17;
    vec3 q=vec3(p.xy,p.z*.71)*5.32+vec3(seed,t*1.62,seed-t*4.5);
    float swirl=noiseAt(q*.78+seed);
    float f=clouds(q+vec3(swirl*1.27,-swirl*1.71,swirl));
    float fold=(f-.49)*.91;
    vec2 offset=p.xy+vec2(.12,-.15)*(swirl-.5);
    float lateral=length(offset);
    float theta=atan(offset.y,offset.x);
    float spikes=pow(abs(sin(3.*theta+seed+.61*sin(theta*5.+seed))),5.);
    float advect=length(vec2(lateral*1.25,z-.22));
    float inner=.54-advect+fold;
    float shell=.41+.32*spikes-length(vec2(lateral*.87,z-.12))+fold;
    float jet=1.-length(vec2(lateral*3.75,(z-.42)*1.73))+fold*1.3;
    float density=max(inner*1.64,max(shell,jet*.83));
    density*=1.-smoothstep(.76,1.,length(p));
    if(density>.008){
      float backlight=noiseAt(q+normalize(p+vec3(.001))*.94);
      float rim=1.-smoothstep(.03,.32,density);
      float heat=1.13-t*1.51-advect*.77+fold+.24*jet;
      heat+=.23*rim*(.3+backlight);
      float seam=exp(-abs(density-.087)*22.);
      vec3 soot=mix(vec3(.031,.025,.054),vec3(.164,.159,.199),rim*backlight);
      vec3 col=soot+emission(heat)*(.72+swirl*.47);
      col+=vec3(1.,.24,.031)*seam*max(0.,.79-t)*.63;
      col+=vec3(.28,.46,1.27)*exp(-t*14.)*max(0.,jet);
      float a=(1.-exp(-density*span*.41))*(1.-smoothstep(.27,.97,t));
      sum+=vec4(col*a,a)*(1.-sum.a);
    }
    p+=stepRay;
  }
  return sum;
}

// Follow the expanding gas in its own frame. A coarse displacement carries
// the smaller folds outwards. The hot inner faces show through gaps in the
// cooling shell before the centre thins out and the last filaments fade.
vec4 fireball(vec3 local,vec3 ray,float span,float dither){
  float stepSize=span/32.;
  vec3 p=local+ray*stepSize*dither;
  vec4 sum=vec4(0.);
  float flash=exp(-age*10.5);
  float cooling=smoothstep(.08,.59,age);
  float hollow=smoothstep(.18,.74,age);
  vec3 wind=vec3(seed,-age*1.57,seed*.37+age*.86);
  for(int i=0;i<32;i++){
    float r=length(p);
    vec3 q=p*(4.62+age*1.32)+wind;
    float roll=noiseAt(q.yzx*.59+seed)-.5;
    q+=vec3(1.51,-1.86,.86)*roll-p*(age*1.82);
    float f=clouds(q);
    float shape=.57-r+1.89*(f-.49)+.43*roll;
    shape-=hollow*(.16+.51*(1.-smoothstep(.16,.52,r)));
    float density=smoothstep(-.044,.36,shape)*(1.-smoothstep(.75,.99,r));
    if(density>.002){
      float shade=noiseAt(q-p*1.37);
      float grain=noiseAt(q.zxy*7.39+f*2.1);
      float fringe=exp(-abs(shape-.073)*18.);
      float ash=smoothstep(.41,.69,f+.16*(grain-.5));
      // Light can only escape through thin, torn folds. Keep the broad
      // outer mass copper and charcoal even at the peak of ignition.
      float heat=1.19+.29*flash-1.01*age-.74*r;
      heat+=.57*roll+1.47*(.5-shade)+.82*(grain-.5)+.28*fringe-.63*ash-.37*cooling;
      vec3 soot=mix(vec3(.028,.019,.03),vec3(.193,.169,.164),shade*(.38+.53*fringe));
      vec3 col=soot+vec3(1.09,.133,.013)*smoothstep(.14,.59,heat);
      col+=vec3(.72,.39,.058)*smoothstep(.46,.88,heat);
      col+=vec3(.72,.64,.32)*smoothstep(.8,1.19,heat);
      col+=vec3(.9,.72,.64)*smoothstep(1.14,1.58,heat);
      col+=vec3(.87,.18,.026)*fringe*cooling*(.53+.89*roll);
      float a=1.-exp(-density*stepSize*11.4);
      sum+=vec4(col*a,a)*(1.-sum.a);
      if(sum.a>.985)break;
    }
    p+=ray*stepSize;
  }
  return sum*(1.-smoothstep(.37,1.,age));
}

void main(){
  vec3 ray=normalize(entry-cameraPosition);
  vec3 local=(entry-center)/radius;
  float span=-2.*dot(ray,local);
  // End the march at the nearest opaque surface. The depth gap is
  // measured along view Z, while the integration step follows the ray.
  float dz=max(.001,-(viewMatrix*vec4(ray,0.)).z);
  span=min(span,surfaceGap()/(dz*radius));
  if(span<=.0001)discard;
  float stepLength=span/38.;
  float dither=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
  if(shipFire){
    gl_FragColor=fireball(local,ray,span,dither);
    return;
  }
  if(dot(axis,axis)>.5){
    gl_FragColor=breach(local,ray,span,dither);
    return;
  }
  vec3 point=local+ray*stepLength*(.12+.76*dither);
  vec4 sum=vec4(0.);
  vec3 drift=vec3(age*1.62,age*-.84,seed);
  float extent=3.71+age*2.08;
  float ignition=exp(-age*12.);
  for(int i=0;i<38;i++){
    float r=length(point);
    vec3 q=point*extent+drift;
    float swirl=noiseAt(q.zxy*.63+age*1.43)-.5;
    q+=swirl*vec3(1.,-.65,.86);
    float f=clouds(q);
    float cell=noiseAt(q.yzx*10.75+f*2.4);
    f+=.106*(cell-.52);
    float split=smoothstep(.06,.34,age);
    float lane=abs(point.x+.38*point.z+.12*swirl);
    float contour=(f-.36)*3.91+.58-r*1.51;
    contour-=split*.82*exp(-lane*12.);
    float density=clamp(contour,0.,1.)*(1.-smoothstep(.72,.993,r));
    if(density>.001){
      float shade=noiseAt(q-point*.94);
      float hot=f*1.22-r*.39+(.393-age)*1.37+swirl*.51;
      // Inner faces are reheated by the flash, dense folds shade the cooler
      // outer ejecta. A few thin amber seams survive the initial fireball.
      float contact=1.-smoothstep(.09,.63,contour);
      float seam=exp(-abs(contour-.19)*13.)*smoothstep(.1,.41,age);
      hot+=.186*ignition+.46*(.5-shade)+.437*seam;
      hot+=.171*(cell-.37)-.113*density;
      vec3 col=emission(hot);
      vec3 dust=mix(vec3(.026,.025,.047),vec3(.17,.181,.216),contact*(.37+.63*f));
      col+=dust*(.68+swirl*.48);
      col+=vec3(1.32,.29,.028)*seam*smoothstep(.34,.76,age);
      col+=vec3(1.27,.63,.035)*exp(-age*6.3)*(1.-r)*(.25+shade);
      float a=1.-exp(-density*stepLength*8.15);
      sum+=vec4(col*a,a)*(1.-sum.a);
      if(sum.a>.986)break;
    }
    point+=ray*stepLength;
  }
  gl_FragColor=sum*(1.-smoothstep(.42,1.,age));
}`
const sphere=new T.SphereGeometry(1,32,22)
export class Detonations extends T.Group{
  index=0
  ignite(location,scale,life,delay=0){
    // Keep the primary vent until its hot phase has passed.
    if(this.children.length>=38){
      let importance=Infinity
      for(let i=0;i<this.children.length;i++){
        const d=this.children[i].userData
        const score=d.active?d.scale*(1-d.age)*(d.main?4:1):0
        if(score<importance){this.index=i;importance=score}
      }
      if(importance>scale&&!location.main&&delay>0)return
    }
    let m=this.children[this.index]
    if(!m){
      m=new T.Mesh(sphere,new T.ShaderMaterial({
        vertexShader:vs,fragmentShader:fs,transparent:true,depthWrite:false,premultipliedAlpha:true,
        uniforms:{...this.depth,axis:{value:new T.Vector3()},age:{value:0},field:{value:noiseVolume()},
          seed:{value:0},radius:{value:0},shipFire:{value:false}}
      }))
      if(this.depth)m.layers.set(PARTICLE_LAYER)
      m.renderOrder=2
      this.add(m)
    }
    this.index=(this.index+1)%38
    m.position.set(location.x,location.height??.14,location.z)
    const inherit=location.jet?.29:1
    m.userData={main:!!location.main,age:-delay/life,scale,life,vy:location.vy||0,
      vx:(location.vx||0)*inherit,vz:(location.vz||0)*inherit,active:true}
    m.material.uniforms.shipFire.value=!!(location.main||location.vent)
    const axis=m.material.uniforms.axis.value
    if(location.jet)axis.copy(location.jet)
    else axis.set(0,0,0)
    m.material.uniforms.seed.value=Math.random()*21
    m.visible=false
  }
  advance(dt){
    for(const m of this.children){
      const d=m.userData
      if(!d.active)continue
      d.age+=dt/d.life
      if(d.age>1){d.active=m.visible=false;continue}
      if(d.age<0)continue
      const step=Math.min(dt,d.age*d.life)
      m.position.x+=d.vx*step;m.position.z+=d.vz*step;m.position.y+=d.vy*step
      m.visible=true
      const plume=m.material.uniforms.axis.value.lengthSq()>.5
      const size=d.scale*(d.main?.158+.72*(1-Math.exp(-9.6*d.age))+.17*d.age:
        .096+.94*Math.pow(d.age,plume?.35:.41))
      m.scale.setScalar(size)
      m.material.uniforms.radius.value=size
      m.material.uniforms.age.value=d.age
    }
  }
  clearBursts(){for(const m of this.children)m.userData.active=m.visible=false}
}
