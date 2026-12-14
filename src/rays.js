import * as T from 'three'
import {ROCKS} from './flight.js'
import {lighting,lightShader} from './lighting.js'

// Sparse surface samples in hull space. The grid is generated once per model,
// then follows its translation, bank and yaw through the inverse model transform.
export function bakeSurface(geometry,kind,compact=false){
  const STEP=compact?.112:.056
  const large=kind==='player'||kind==='cruiser'||kind==='frigate'
  // The chart has 40 distinct hulls. Trim empty cells symmetrically,
  // retaining the common pivot and one empty cell around the surface.
  if(compact&&!geometry.boundingBox)geometry.computeBoundingBox()
  function size(axis,legacy){
    if(!compact)return legacy
    const {min,max}=geometry.boundingBox
    return 2*(1+Math.ceil(Math.max(max[axis],-min[axis])/STEP))
  }
  const sx=size('x',128),sy=size('y',large?80:64),sz=size('z',large?256:160)
  const cells=new Uint8Array(4*sx*sy*sz)
  const attr=geometry.attributes.position,col=geometry.attributes.paint
  const a=new T.Vector3(),u=new T.Vector3(),v=new T.Vector3()
  for(let i=0;i<attr.count;i+=3){
    a.fromBufferAttribute(attr,i)
    u.fromBufferAttribute(attr,i+1).sub(a)
    v.fromBufferAttribute(attr,i+2).sub(a)
    const n=Math.max(1,Math.ceil(Math.max(u.length(),v.length())/(STEP*.36)))
    const r=255*col.getX(i),g=255*col.getY(i),b=255*col.getZ(i)
    const glow=col.getW(i)===1||col.getW(i)===4
    for(let j=0;j<=n;j++){
      const t=j/n
      for(let k=0;k<=n-j;k++){
        const s=k/n
        const x=Math.floor((a.x+t*u.x+s*v.x)/STEP+sx/2)
        const y=Math.floor((a.y+t*u.y+s*v.y)/STEP+sy/2)
        const z=Math.floor((a.z+t*u.z+s*v.z)/STEP+sz/2)
        if(x<0||x>=sx||y<0||y>=sy||z<0||z>=sz)continue
        const index=4*(x+sx*(y+sy*z))
        if(cells[index+3]===255)continue
        cells[index]=r;cells[index+1]=g;cells[index+2]=b
        cells[index+3]=glow?255:128
      }
    }
  }
  const map=new T.Data3DTexture(cells,sx,sy,sz)
  map.userData.step=STEP
  map.magFilter=map.minFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

const bodies=ROCKS.map(r=>new T.Vector4(r.x,0,r.z,r.r))
// Approximate the primary engines as a line light along the wake.
// The world-space lobe also illuminates nearby rocks and passing contacts.
export const driveLamp={driveSource:{value:new T.Vector4()},exhaustAxis:{value:new T.Vector3()},driveTint:{value:new T.Color(0x68dfff)}}
export const spillShader=`
uniform vec4 driveSource;
uniform vec3 exhaustAxis,driveTint;
vec3 blueSpill(vec3 position,vec3 normal){
  if(driveSource.w<=0.)return vec3(0.);
  vec3 rel=position-driveSource.xyz;
  float along=dot(rel,exhaustAxis);
  float range=clamp(along,0.,1.+driveSource.w);
  vec3 delta=exhaustAxis*range-rel;
  float f=dot(delta,delta);
  float brightness=(.26+driveSource.w*.42)*smoothstep(-1.3,.4,along);
  float front=max(0.,dot(normal,delta)*inversesqrt(max(f,.001)));
  return driveTint*1.14*brightness*(.17+.79*front)/(1.+.41*f);
}`
export const rayState={
  ...lighting,...driveLamp,
  passAxis:{value:new T.Vector4(0,0,0,0)},passHull:{value:new T.Vector3()},
  takeoff:{value:0},tracing:{value:true},inSector:{value:false},bodies:{value:bodies},
  starField:{value:null},worldToSky:{value:new T.Matrix3()},
  planetCenter:{value:new T.Vector3(247,-267,-444)},
  localLights:{value:Array.from({length:8},()=>new T.Vector4())},
  lightTint:{value:Array.from({length:8},()=>new T.Color(0))}
}

export const traceShader=`
${lightShader}
${spillShader}
uniform bool tracing,inSector,scanHull;
uniform float takeoff;
uniform highp sampler3D hullGrid;
uniform sampler2D starField;
uniform mat3 worldToSky;
uniform int pivotCount;
uniform vec4 pivots[9],bore[9];
uniform vec4 bodies[${ROCKS.length}],localLights[8];
uniform vec3 planetCenter,lightTint[8],passHull;
uniform vec4 passAxis;
uniform mat4 modelMatrix;
uniform float hullStep;
#define STEP hullStep

// Traverse the 3D material map from one voxel boundary to the next. Return
// the first occupied cell and the physical distance travelled in model units.
vec4 traceHull(vec3 origin,vec3 ray,out float t) {
  t=0.;
  if(!scanHull)return vec4(0.);
  ivec3 dim=textureSize(hullGrid,0);
  vec3 p=origin/STEP+vec3(dim)*.5;
  ivec3 at=ivec3(floor(p));
  vec3 inv=1./max(abs(ray),vec3(1e-6));
  vec3 side=mix(fract(p),1.-fract(p),step(vec3(0.),ray))*inv;
  ivec3 dir=ivec3(sign(ray));
  for(int k=0;k<76;k++){
    if(any(lessThan(at,ivec3(0)))||any(greaterThanEqual(at,dim)))break;
    vec4 hitCell=texelFetch(hullGrid,at,0);
    if(hitCell.a>0.)return hitCell;
    if(side.x<side.y&&side.x<side.z){
      t=side.x;at.x+=dir.x;side.x+=inv.x;
    }else if(side.y<side.z){
      t=side.y;at.y+=dir.y;side.y+=inv.y;
    }else{
      t=side.z;at.z+=dir.z;side.z+=inv.z;
    }
  }
  return vec4(0.);
}
// Accumulate partial occupancy for grazing light instead of casting a hard
// binary silhouette. The footprint grows with distance to the receiving plate.
float traceShadow(vec3 origin,vec3 ray){
  if(!scanHull)return 1.;
  vec3 scale=1./vec3(textureSize(hullGrid,0));
  vec3 start=origin/STEP;
  vec3 v=normalize(cross(ray,vec3(1.,.2,.04)));
  float coverage=0.;
  for(int i=0;i<58;i++){
    float t=float(i)*.91+.32;
    vec3 q=(start+ray*t)*scale+.5;
    if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.))))break;
    vec3 spread=v*(.63+t*.034)*scale;
    float a=textureLod(hullGrid,q,0.).a;
    float b=textureLod(hullGrid,q+spread,0.).a;
    float c=textureLod(hullGrid,q-spread,0.).a;
    coverage=max(coverage,smoothstep(.016,.42,(a+b+c)*.333)*(.89-t*.0033));
    if(coverage>.82)break;
  }
  return 1.-coverage;
}
float raySphere(vec3 origin, vec3 ray, vec4 body){
  vec3 offset=body.xyz-origin;
  float t=dot(offset,ray);
  float h=body.w*body.w-dot(offset,offset)+t*t;
  if(t<0.||h<0.)return 1e5;
  return t-sqrt(h);
}
// A moving mount does not belong in the baked grid. Test the light ray
// against its housing and two capsules using the live pose in hull space.
float mountLight(vec3 origin,vec3 ray){
  float vis=1.;
  for(int i=0;i<9;i++){
    if(i>=pivotCount)break;
    vec3 delta=pivots[i].xyz-origin;
    float d=dot(delta,ray);
    if(d<-.8)continue;
    vec3 offset=delta-ray*max(0.,d);
    if(dot(offset,offset)>2.84)continue;
    vis=min(vis,mix(.16,1.,smoothstep(.28,.43,length(offset))));
    float yaw=pivots[i].w;
    vec4 spec=bore[i];
    float pitch=spec.x;
    vec3 fwd=vec3(-sin(yaw)*cos(pitch),sin(pitch),-cos(yaw)*cos(pitch));
    vec3 side=vec3(cos(yaw),0.,-sin(yaw));
    vec3 axis=fwd-ray*dot(fwd,ray);
    for(int j=-1;j<=1;j+=2){
      if(j==1&&spec.z==0.)break;
      vec3 o=delta+side*(float(j)*spec.z);
      float along=clamp(-dot(o,axis)/max(.0001,dot(axis,axis)),.19,spec.y);
      o+=fwd*along;
      float s=dot(o,ray);
      float shadow=length(o-ray*max(0.,s));
      float softness=.04+max(0.,s)*.047;
      vis=min(vis,mix(.26,1.,smoothstep(spec.w-softness,spec.w+softness,shadow)));
    }
  }
  return vis;
}
// Short visibility rays for reflected sunlight and nearby moving lamps.
// The bias leaves the receiving cell before the first occlusion test.
float contactRay(vec3 origin,vec3 direction,float limit){
  vec3 scale=1./vec3(textureSize(hullGrid,0));
  vec3 base=origin/STEP;
  float blocked=0.;
  for(int j=0;j<12;j++){
    float stepCount=1.32+float(j)*(1.04+.106*float(j));
    if(stepCount*STEP>=limit)break;
    vec3 uv=(base+direction*stepCount)*scale+.5;
    if(any(lessThan(uv,vec3(0.)))||any(greaterThan(uv,vec3(1.))))break;
    float density=textureLod(hullGrid,uv,0.).a;
    blocked=max(blocked,smoothstep(.048,.42,density)*(1.-stepCount*.011));
    if(blocked>.82)break;
  }
  return 1.-blocked;
}
void rayLight(vec3 viewN,vec3 R,vec3 light,out float transmission,out vec3 reflection){
  mat3 toWorld=transpose(mat3(viewMatrix));
  mat3 toModel=transpose(mat3(modelMatrix));
  vec3 sun=normalize(toWorld*light),ray=normalize(toWorld*R);
  vec3 wn=toWorld*viewN;
  vec3 base=point+normalize(toModel*wn)*STEP*1.42;
  float t;
  vec3 toSun=normalize(toModel*sun);
  transmission=min(traceShadow(base,toSun),mountLight(base,toSun));
  vec3 reflectedRay=normalize(toModel*ray);
  vec4 bounce=traceHull(base,reflectedRay,t);
  reflection=vec3(.021,.045,.093)+max(0.,ray.y)*vec3(.12,.17,.28);
  if(bounce.a>.9)reflection=bounce.rgb*2.7;
  else if(bounce.a>0.){
    // A second visibility ray prevents unlit plates reflected in the
    // neighbouring armour from looking as bright as sunlit surfaces.
    vec3 source=base+reflectedRay*max(0.,t-STEP*.69);
    float sunlit=contactRay(source,toSun,1.45);
    reflection=bounce.rgb*(planetBounce()*.28+directSun()*(.43*sunlit));
  }
  if(!inSector)return;

  if(bounce.a==0.){
    vec3 dir=worldToSky*ray;
    vec2 tc=vec2(atan(dir.z,-dir.x)/6.2831853,asin(clamp(dir.y,-1.,1.))/3.14159265+.5);
    vec3 cloud=sqrt(textureLod(starField,vec2(fract(tc.x),tc.y),4.).rgb);
    reflection=reflection*.31+cloud*mix(vec3(.61,1.04,1.89),vec3(1.89,.838,.38),warmth);
    float facing=max(0.,dot(sun,ray));
    reflection+=directSun()*pow(facing,583.)*1.86;
  }
  float nearest=raySphere(world,ray,vec4(planetCenter,188.));
  if(nearest<1e4&&bounce.a==0.){
    vec3 planetN=normalize(world+ray*nearest-planetCenter);
    float limb=pow(max(0.,1.-abs(dot(planetN,ray))),3.);
    float horizon=.45+.55*max(0.,dot(planetN,sun));
    reflection=planetBounce()*(horizon+limb*2.41);
  }
  for(int i=0;i<${ROCKS.length};i++){
    // Atlas packs nearby rocks at the front. Open patrol lanes have no
    // entries at all, so avoid 17 empty lighting and reflection queries.
    if(bodies[i].w==0.)break;
    vec3 rel=bodies[i].xyz-world;
    float s=dot(rel,sun);
    float edge=length(rel-s*sun)-bodies[i].w;
    if(s>0.)transmission*=mix(.06,1.,smoothstep(-.12,.05+s*.056,edge));
    if(bounce.a==0.){
      float d=raySphere(world,ray,bodies[i]);
      if(d<nearest&&d>0.){
        nearest=d;
        vec3 normal=normalize(world+d*ray-bodies[i].xyz);
        reflection=vec3(.027,.049,.073)+max(0.,dot(sun,normal))*vec3(.21,.26,.32);
      }
    }
  }
}
vec3 localRadiance(vec3 worldN,vec3 wRay,float polish){
  vec3 total=vec3(0.);
  for(int i=0;i<8;i++){
    float power=localLights[i].w;
    if(power==0.)continue;
    vec3 delta=localLights[i].xyz-world;
    bool passing=i==7&&passAxis.w>.5;
    if(passing){
      if(distance(modelMatrix[3].xyz,passHull)>.01)continue;
      float along=dot(-delta,passAxis.xyz);
      power*=smoothstep(-1.9,.51,along);
      delta+=passAxis.xyz*clamp(along,0.,1.43);
    }
    vec3 L=normalize(delta);
    vec3 color=power<0.?vec3(1.,.043,.014):(power>1.?vec3(1.,.38,.037):vec3(.013,.48,1.));
    if(dot(lightTint[i],lightTint[i])>.001)color=lightTint[i];
    float glint=pow(max(0.,dot(wRay,L)),passing?mix(6.,58.,polish):14.);
    if(passing){
      float cosine=max(0.,dot(worldN,L));
      float rim=cosine*(.4+.88*(1.-polish)+glint*(1.5+5.3*polish));
      total+=power*color*rim/(1.+.62*dot(delta,delta));
      continue;
    }
    float brightness=(power>1.?power-1.:abs(power))*(.075+.61*max(0.,dot(worldN,L))+.78*glint);
    if(tracing&&scanHull&&i<2&&dot(delta,delta)<29.&&brightness>.09){
      mat3 toModel=transpose(mat3(modelMatrix));
      vec3 source=point+normalize(toModel*worldN)*STEP*1.32;
      float span=length(delta)/max(.001,length(modelMatrix[0].xyz));
      brightness*=.19+.81*contactRay(source,normalize(toModel*L),span);
    }
    total+=brightness*color/(1.+1.66*dot(delta,delta));
  }
  return total;
}`
