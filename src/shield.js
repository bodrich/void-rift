import * as T from 'three'

const shell=new T.SphereGeometry(1,80,56)
const history=new WeakMap()
const hostileSize=new T.Vector3(3.6,2.4,4.36)
const sweptScout=new T.Vector3(4.78,2.21,4.94)
const broadCorvette=new T.Vector3(4.06,2.44,5.29)
const longFrigate=new T.Vector3(3.6,2.4,5.57)
const longCruiser=new T.Vector3(3.83,2.71,7.68)
const patrolShields={scout:sweptScout,frigate:longFrigate,corvette:broadCorvette,cruiser:longCruiser}
const playerSize=new T.Vector3(4.89,3.21,8.04)
const fields=new Map(),origin=new T.Vector3()
const sizeFor=v=>v.kind==='player'?playerSize:fields.get(v.projectId)?.size??patrolShields[v.classId]??hostileSize

// A twin bow and an offset cargo deck do not fit the class ellipsoid.
// Fit once to the actual deck. The bubble and its impacts must share both
// the radii and the offset from the ship's rotation pivot.
export function fitFleetShield(profile,geometry){
  if(fields.has(profile.id))return fields.get(profile.id)
  if(!geometry.boundingBox)geometry.computeBoundingBox()
  const center=geometry.boundingBox.getCenter(new T.Vector3())
  const size=geometry.boundingBox.getSize(new T.Vector3()).multiplyScalar(.5)
  center.y=0
  size.y=patrolShields[profile.classId].y
  let factor=1
  function cover(px,py,pz){
    const x=(px-center.x)/size.x,z=(pz-center.z)/size.z,y=py/size.y
    factor=Math.max(factor,(x*x+z*z)/Math.max(.1,1-y*y))
  }
  const pos=geometry.attributes.position
  for(let i=0;i<pos.count;i++)cover(pos.getX(i),pos.getY(i),pos.getZ(i))
  // The rotating upper assemblies are separate from the static deck.
  for(const [x,y,z] of profile.mounts)cover(x,y+.79,z)
  const pad=Math.sqrt(factor)*1.05
  size.x*=pad
  size.z*=pad
  const field={size,center}
  fields.set(profile.id,field)
  return field
}

// Contacts live in the ship's frame, even if it banks through the shock front.
export const attitude=v=>new T.Quaternion().setFromEuler(new T.Euler(v.pitch,v.angle+Math.PI,v.bank,'YXZ'))
export function toWorld(v,local){
  const p=local.clone().multiplyScalar(v.scale).applyQuaternion(attitude(v))
  return p.set(p.x+v.x,p.y,p.z+v.z)
}

export function ripple(v,when,broken,shot){
  const size=sizeFor(v)
  const center=fields.get(v.projectId)?.center??origin
  const inv=attitude(v).invert()
  let dir
  if(shot?.scatter)dir=new T.Vector3().copy(shot.scatter).normalize()
  else if(shot){
    // Trace the last part of the shot back out to the ellipsoid. The planar
    // collision volumes sit inside it, so the near root is usually negative.
    const p=new T.Vector3(shot.x-v.x,shot.height??.4,shot.z-v.z)
      .applyQuaternion(inv).divideScalar(v.scale).sub(center).divide(size)
    const ray=new T.Vector3(shot.vx,0,shot.vz).applyQuaternion(inv).divide(size).normalize()
    const along=p.dot(ray)
    const disc=1-p.lengthSq()+along*along
    if(disc>=0 && ray.lengthSq()>.5)p.addScaledVector(ray,-along-Math.sqrt(disc))
    dir=p.normalize()
  }else{
    dir=new T.Vector3(Math.sin(v.impact),.22,Math.cos(v.impact)).applyQuaternion(inv).divide(size).normalize()
  }
  const hits=history.get(v)||[]
  // Overlapping pulses ionise a single patch. A breach interrupts old waves.
  if(broken)hits.length=0
  if(!hits.length||when-hits[0].when>.055||hits[0].dir.dot(dir)<.9){
    hits.unshift({dir,when,broken})
    if(hits.length>2)hits.pop()
    history.set(v,hits)
  }
  return dir.clone().multiply(size).add(center)
}
const vertexShader=`
  varying vec3 n,viewN,toEye;
  uniform vec4 fronts[2];
  uniform float rupture;
  void main(){
    n=normal;
    float t=fronts[0].w;
    float d=length(normal-fronts[0].xyz);
    float dent=exp(-d*d*9.)*exp(-t*11.);
    float rebound=exp(-abs(d-t*3.)*14.)*(1.-t);
    vec3 pos=position*(1.-dent*.085+rebound*(.032+rupture*.068));
    vec4 view=modelViewMatrix*vec4(pos,1.);
    viewN=normalMatrix*normal;
    toEye=-view.xyz;
    gl_Position=projectionMatrix*view;
  }`
const fragmentShader=`
  varying vec3 n,viewN,toEye;
  uniform vec3 tint;
  uniform float grade,pattern;
  uniform vec4 fronts[2];
  uniform float rupture;

  // Choose a whole number of cells at the equator to hide the seam.
  vec2 honeycomb(vec3 dir){
    vec2 uv=vec2(atan(dir.x,dir.z),asin(clamp(dir.y,-1.,1.)))*5.092958;
    vec2 period=vec2(1.,1.73205);
    vec2 a=mod(uv,period)-period*.5,b=mod(uv+period*.5,period)-period*.5;
    vec2 p=dot(a,a)<dot(b,b)?a:b;
    vec2 h=abs(p);
    float d=max(h.x,dot(h,vec2(.5,.866025)));
    float edge=smoothstep(.47-min(.14,fwidth(d)*.61),.5,d);
    float jitter=fract(sin(dot(floor((uv-p)*3.+.5),vec2(51.17,22.56)))*584.13);
    return vec2(edge*(1.-smoothstep(.72,.99,abs(dir.y))),jitter);
  }
  float hash(float x){return fract(sin(x*13.719)*8612.254);}
  float jitter(float x){
    float i=floor(x);
    return mix(hash(i),hash(i+1.),fract(x))-.5;
  }
  // Branching discharge follows great circles. Changing the noise in steps
  // makes leaders jump to new paths while the main ripple moves smoothly.
  float discharge(vec3 dir, vec3 src,float d,float t){
    vec3 side=normalize(cross(src,vec3(0.,1.,.001)));
    float phi=atan(dot(dir,cross(src,side)),dot(dir,side));
    float id=floor(phi*1.27324+.5);
    float seed=id*13.+floor(t*4.)*11.;
    float offset=jitter(d*9.+seed)*.39+jitter(d*24.+seed)*.21+jitter(d*51.+seed)*.10;
    float path=(phi-id*.785398+offset)*max(d,.07);
    float fork=path+(jitter(d*12.+seed)*.48+.065)*smoothstep(.18,.73,d);
    float width=max(.009,fwidth(d)*.65);
    float arc=exp(-abs(path)/width)+.52*exp(-abs(fork)*1.26/width);
    return arc*(.39+hash(seed)*.69)*(1.-smoothstep(.26,1.44,d));
  }
  void main(){
    vec3 dir=normalize(n);
    float fresnel=pow(max(0.,1.-abs(dot(normalize(viewN),normalize(toEye)))),2.6);
    vec2 tile=honeycomb(dir);
    if(pattern==1.)tile.x*=.21;
    if(pattern==2.)tile.x=max(tile.x,smoothstep(.91,.99,abs(sin((dir.x+dir.y+dir.z)*34.))));
    vec3 light=vec3(0.);
    for(int i=0;i<2;i++){
      vec4 front=fronts[i];
      float t=front.w;
      if(t>=1.)continue;
      float d=length(dir-front.xyz);
      float wave=d-2.17*pow(t,.78);
      float behind=exp(-abs(wave+.144)*10.);
      float rim=exp(-abs(wave)*38.);
      if(grade>=2.)rim+=.47*exp(-abs(wave+.128)*44.);
      if(grade>=3.)rim+=.32*exp(-abs(wave+.231)*56.);
      float charge=exp(-d*d*2.-t*4.);
      float current=discharge(dir,front.xyz,d,t)*smoothstep(-.48,.07,-wave);
      float crack=d+tile.y*.51-t*(3.22+.87*tile.y);
      float split=smoothstep(.03,.21,t)*smoothstep(.21,.59,tile.y);
      float intact=mix(1.,smoothstep(-.034,.068,crack)*(1.-split),rupture);
      float broken=exp(-abs(crack)*7.)*rupture;
      float cell=(.056+.24*tile.y*tile.y+tile.x*.55)*(behind+charge*.59+broken);
      vec3 cold=mix(vec3(.048,.41,1.),tint,step(1.,grade)*.43);
      vec3 field=mix(tint,cold,clamp(.28+rupture*.44+wave*.49+tile.y*.13,0.,1.));
      if(pattern==2.)field=mix(field,field.brg,.31+.31*sin(wave*19.));
      vec3 col=field*(cell+(.024+.37*behind)*fresnel+.52*rim);
      col+=vec3(.34,.79,1.)*(rim*.67+behind*tile.x*.29+current*(.48+rupture)+broken*.31);
      col+=vec3(.77,.28,1.)*(broken*tile.x*.91+charge*.27);
      // Stagger the last conducting edges. The breach opens from the hit
      // outward, exposing a brief hot edge inside the broken cold front.
      col+=vec3(1.61,.42,.07)*broken*(1.-t);
      float arc=1.-smoothstep(.52,1.66,d);
      light+=col*intact*arc*(1.-smoothstep(.18,1.,t))*(i==0?1.:.79);
    }
    // The hangar sky is composited behind the WebGL canvas. Add radiance
    // without making the entire ellipsoid an opaque patch over it.
    gl_FragColor=vec4(light*(gl_FrontFacing?1.:.19),0.);
  }`

// Draw the optical slope on a separate camera layer. The front of the
// bubble is a lens. A depth comparison clips it against nearby hulls and
// asteroids. The colour pass still includes light from the rear surface.
export const REFRACTION_LAYER=1
const lensSurface=`
  varying vec3 n,viewN,toEye;
  uniform vec4 fronts[2];
  uniform float rupture;
  uniform vec2 invSize;
  uniform sampler2D sceneDepth;
  void main(){
    float scene=texture2D(sceneDepth,gl_FragCoord.xy*invSize).x;
    if(gl_FragCoord.z>scene+.000008)discard;
    vec3 dir=normalize(n);
    vec3 N=normalize(viewN);
    float radial=1.-clamp(dot(normalize(toEye),N),0.,1.);
    vec2 tilt=vec2(0.);
    float chroma=0.;
    for(int i=0;i<2;i++){
      float age=fronts[i].w;
      if(age>=1.)continue;
      float d=length(dir-fronts[i].xyz);
      float k=(d-2.17*pow(age,.78))*(5.6+age*2.6);
      float body=exp(-abs(k)*.61);
      float wave=sin(k*2.36)*body;
      float roll=sin(d*29.-age*24.)*exp(-d*d*.91-age*2.);
      float gradient=exp(-abs(d-age*4.24)*7.9)*rupture;
      float intact=mix(1.,smoothstep(-.17,.13,d-age*4.24),rupture);
      float power=(1.-smoothstep(.07,.955,age))*(i==0?1.:.42);
      vec2 direction=normalize(vec2(dFdx(d),dFdy(d))+.000001);
      vec2 shift=direction*(.73*wave+.238*roll+.43*gradient);
      shift+=N.xy*(radial*.13+body*.12);
      power*=1.-smoothstep(.52,1.66,d);
      tilt+=shift*power*intact;
      chroma+=power*(.73*body+gradient)*intact;
    }
    gl_FragColor=vec4(.5+.49*clamp(tilt,-1.,1.),min(1.,chroma),1.);
  }`

export function shield(friend,optics){
  const fronts=[new T.Vector4(),new T.Vector4()]
  const mesh=new T.Mesh(shell,new T.ShaderMaterial({
    transparent:true,premultipliedAlpha:true,blending:T.AdditiveBlending,depthWrite:false,
    side:T.DoubleSide,forceSinglePass:true,vertexShader,fragmentShader,
    uniforms:{grade:{value:0},pattern:{value:0},fronts:{value:fronts},rupture:{value:0},tint:{value:new T.Color(...(friend?[.03,.63,1]:[1,.025,.15]))}}
  }))
  if(optics){
    const surface=new T.Mesh(shell,new T.ShaderMaterial({
      vertexShader,fragmentShader:lensSurface,
      uniforms:{...mesh.material.uniforms,...optics.lensUniforms}
    }))
    surface.layers.set(REFRACTION_LAYER)
    mesh.add(surface)
  }
  mesh.visible=false
  mesh.userData.update=(ship,data,time)=>{
    const hits=history.get(data)
    mesh.visible=false
    if(!hits||data.hp<=0)return
    for(const [index,front] of fronts.entries()){
      const hit=hits[index]
      if(!hit){front.w=1;continue}
      const age=Math.max(0,time-hit.when)/(hit.broken?.54:.46)
      front.set(hit.dir.x,hit.dir.y,hit.dir.z,age)
      if(age<1)mesh.visible=true
    }
    if(!mesh.visible)return
    const u=mesh.material.uniforms
    u.rupture.value=Number(hits[0].broken)
    const field=data.loadout?.shield
    if(friend&&field){
      u.tint.value.setHex(field.color)
      u.grade.value=field.level
      u.pattern.value=field.kind==='flux'?1:field.kind==='prism'?2:0
    }
    const center=fields.get(data.projectId)?.center??origin
    mesh.position.copy(center).multiplyScalar(data.scale).applyQuaternion(ship.quaternion).add(ship.position)
    mesh.quaternion.copy(ship.quaternion)
    mesh.scale.copy(sizeFor(data)).multiplyScalar(data.scale)
  }
  return mesh
}
