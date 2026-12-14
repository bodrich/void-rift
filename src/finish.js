import * as T from 'three'
import {traceShader} from './rays.js'

// Packed metal tile. RGB stores albedo, height and wear. Alpha encodes
// patches of oxidised coating at several scales. Mipmaps preserve
// the panel work at tactical range. No texture downloads or external shaders.
let plate
export function surfaceMap(){
  if(plate)return plate
  const n=1024, pixels=new Uint8Array(n*n*4)
  let seed=941
  const rand=()=>((seed=seed*16807%2147483647)/2147483647)
  function rect(x,y,w,h,c,d,m=0){
    for(let i=y;i<y+h;i++)for(let j=x;j<x+w;j++){
      const k=((i&(n-1))*n+(j&(n-1)))*4
      pixels[k]=c;pixels[k+1]=d;pixels[k+2]=m;pixels[k+3]=255
    }
  }
  function panel(x,y,w,h) {
    const base=151+Math.floor(rand()*42)
    rect(x,y,w,h,68,44)
    rect(x+1,y+1,w-1,h-1,base-22,96)
    rect(x+2,y+2,w-3,h-3,base,137)
    const vertical=w>h
    if(rand()<.54){
      for(let i=0;i<4;i++){
        const a=x+4+((i&1)?w-10:0),b=y+4+(i>1?h-10:0)
        rect(a,b,2,2,48,65)
      }
    }
    if(rand()<.13){
      rect(x+8,y+6,16,8,76,110)
      for(let i=0;i<4;i++)rect(x+9+i*4,y+7,2,6,135,128)
    }
    for(let j=0;j<4;j++){
      const dx=x+3+Math.floor(rand()*(w-11)),dy=y+4+Math.floor(rand()*(h-11))
      rect(dx,dy,vertical?5:1,vertical?1:5,base-18,120,63)
    }
    if(rand()<.055){
      rect(x+4,y+5,9,2,224,127)
      rect(x+4,y+8,14,1,236,117)
    }
  }
  for(let x=0;x<n;x+=128)for(let y=0;y<n;y+=128){
    const dx=rand()<.27?32:64,dy=rand()<.61?64:128
    for(let i=0;i<128;i+=dx)for(let j=0;j<128;j+=dy)panel(x+i,y+j,dx,dy)
  }
  for(let i=0;i<26000;i++){
    const x=Math.floor(rand()*n),y=Math.floor(rand()*n)
    const length=Math.ceil(rand()**4*12),slope=rand()-.5
    for(let j=0;j<=length;j++){
      const k=(((y+j)&1023)*n+((x+Math.round(slope*j))&1023))*4
      pixels[k+2]=Math.floor(rand()*231)
    }
  }
  const stains=new Float32Array(n*n)
  for(const [step,weight] of [[128,115],[47,76],[16,48],[4,33]]){
    const count=Math.round(n/step)
    const noise=Float32Array.from({length:count*count},()=>rand()-.5)
    for(let y=0;y<n;y++){
      const row=y*count/n,iy=Math.floor(row),fy=row-iy
      const a=iy*count,b=(iy+1)%count*count
      for(let x=0;x<n;x++){
        const col=x*count/n,ix=Math.floor(col),fx=col-ix,next=(ix+1)%count
        const top=noise[a+ix]*(1-fx)+noise[a+next]*fx
        const bot=noise[b+ix]*(1-fx)+noise[b+next]*fx
        stains[y*n+x]+=weight*(top*(1-fy)+bot*fy)
      }
    }
  }
  for(let k=0;k<pixels.length;k+=4){
    pixels[k]+=Math.floor(rand()*28)-14
    pixels[k+1]+=Math.floor(rand()*9)-4
    pixels[k+3]=Math.max(0,Math.min(255,128+stains[k/4]+rand()*23-11))
  }
  plate=new T.DataTexture(pixels,n,n)
  plate.wrapS=plate.wrapT=T.RepeatWrapping
  plate.magFilter=T.LinearFilter
  plate.generateMipmaps=true
  plate.minFilter=T.LinearMipMapLinearFilter
  plate.anisotropy=4
  plate.needsUpdate=true
  return plate
}

export const vertexShader=`
attribute vec4 paint,margins;
attribute float fixture;
uniform float damaged[15];
varying float wear;
varying vec4 coat,edgeDistances;
varying vec3 N,localN,point,world;
void main() {
  wear=damaged[int(fixture)];
  if(wear>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
  coat=paint;
  edgeDistances=margins;
  localN=normal;
  N=normalMatrix * normal;
  point=position;
  world=(modelMatrix*vec4(position,1.)).xyz;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`
export const fragmentShader=`
uniform float coverage;
uniform bool pilotHull;
uniform bool chapterHull;
uniform vec3 warpPlane;
#ifdef CUSTOM_FINISH
uniform vec3 finishMain,finishAccent;
uniform vec4 finishGlow,finishMark,finishLayout;
// Signed distances keep the six yard marks crisp across the zoom range.
float fleetBadge(vec2 q,float id){
  float d=length(q);
  if(id<1.5)return max(abs(q.x+.4*q.y+.19*sign(q.y))-.14,d-1.);
  if(id<2.5)return min(abs(d-.83),abs(d-.36))-.096;
  if(id<3.5)return min(max(abs(d-.7)-.1,q.y),max(abs(q.x)-.95,abs(q.y-.18)-.11));
  if(id<4.5)return abs(max(abs(q.x)*.866-q.y*.5,q.y)-.43)-.094;
  if(id<5.5)return min(d-.35,abs(length(vec2(q.x,(q.y+.4*q.x)*2.8))-.92)-.1);
  return min(abs(abs(q.x)+abs(q.y)-.91)-.11,min(abs(q.x),abs(q.y))-.072);
}
#endif
varying vec4 coat,edgeDistances;
varying vec3 N,localN,point,world;
varying float wear;
uniform float hit,disabled;
uniform vec3 exhaustTint;
uniform vec4 inspection;
uniform vec4 valveLight,hotSocket;
uniform vec2 drive;
uniform int engineCount;
uniform vec4 nozzles[8];
uniform int scarCount;
uniform vec4 scars[6],scarFaces[6],scarAxes[6];
uniform sampler2D depth,metal;
uniform vec3 flashPoint;
uniform float heat;
${traceShader}
float occlusion(vec3 p) {
  vec2 uv=(p.xz+p.y*vec2(.97,.42))/16.+.5;
  float v=0.;
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
    float dy=texture2D(depth,uv+vec2(i,j)*.002).r*4.-2.-p.y;
    v+=smoothstep(.025,.145,dy);
  }
  return v/9.;
}
// Hull number and access markings, painted across the aft panels.
float stencil(vec2 p,float aa) {
  vec2 zero=abs(p+vec2(.144,0.));
  float box=max(max(zero.x-.104,zero.y-.168),zero.x+zero.y-.233);
  float outline=abs(box)-.029;
  vec2 seven=p-vec2(.157,0.);
  float cap=max(abs(seven.x)-.133,abs(seven.y+.168)-.029);
  float bar=max(abs(seven.x+.51*seven.y-.016)-.035,abs(seven.y-.012)-.181);
  return 1.-smoothstep(-aa,aa,min(outline,min(cap,bar)));
}
#ifdef ESCORT
// Screen-filter the D-01 lettering separately from the two paint bands.
// The serial disappears before it could turn into speckle in flight.
float serial(vec2 p,float aa){
  vec2 d=vec2(p.x+.119,abs(p.y));
  float letter=abs(max(max(abs(d.x)-.031,d.y-.054),d.x+d.y-.069))-.014;
  vec2 o=abs(p-vec2(.053,0.));
  float zero=abs(max(max(o.x-.029,o.y-.054),o.x+o.y-.071))-.014;
  float dash=max(abs(p.x+.032)-.023,abs(p.y)-.01);
  float one=max(abs(p.x-.147)-.015,abs(p.y)-.067);
  float flag=max(abs(p.x-.128)-.019,abs(p.y+.59*p.x-.033)-.013);
  float dist=min(min(letter,zero),min(dash,min(one,flag)));
  return (1.-smoothstep(-aa,aa,dist))*(1.-smoothstep(.009,.029,aa));
}
vec3 escortPaint(vec3 base,vec2 p,float aa){
  float across=p.x+.21*p.y+.782;
  float band=min(abs(across)-.155,abs(across-.228)-.018);
  float paint=1.-smoothstep(-aa,aa,band);
  vec2 label=vec2(1.27-p.y+across*.86,across);
  vec3 pink=mix(vec3(.846,.012,.305),vec3(.063,.079,.153),serial(label,aa));
  return mix(base,pink,paint);
}
#endif
// Integrate light from the hot ring instead of lighting the whole aft
// assembly uniformly. A narrow glancing lobe travels over the metal fins.
vec3 driveLight(vec3 base,vec3 viewR,float pixelSize){
  float t=drive.y,force=drive.x;
  vec3 cool=exhaustTint*.94;
  vec3 hot=pilotHull?vec3(1.22,1.45,1.91):vec3(1.71,.61,.23);
  vec3 normal=normalize(localN);
  vec3 glossy=normalize(transpose(mat3(modelMatrix))*transpose(mat3(viewMatrix))*viewR);
  vec3 spill=vec3(0.);
  for(int i=0;i<8;i++){
    if(i>=engineCount)break;
    vec4 engine=nozzles[i];
    if(engine.w<=0.)continue;
    vec3 u=(point-engine.xyz)/engine.w;
    if(dot(u,u)>12.)continue;
    float d=length(u.xy);
    float rad=atan(u.y,u.x);
    float flicker=.985+.015*sin(t*5.+engine.x*8.);
    if(coat.a==4.&&d<.66){
      // Six ceramic injectors around a pilot light. Integrate the energy
      // of the pattern as the ports shrink below a pixel at tactical range.
      float theta=mod(rad+.523599,1.047198)-.523599;
      float port=length(d*vec2(cos(theta),sin(theta))-vec2(.385,0.));
      float aa=.53*pixelSize/engine.w;
      float rim=exp(-abs(d-.585)*42.);
      float mask=1.-smoothstep(.065-aa,.098+aa,port);
      float halo=exp(-port*11.);
      float iris=exp(-abs(port-.148)*48.);
      float pilot=exp(-d*d*53.);
      float intensity=.55+.19*force;
      float detail=mix(mask*1.12+iris*.17,.51,smoothstep(.06,.24,aa));
      return (hot*(pilot*1.47+detail)*intensity+cool*(.049+rim*.56+halo*.8+pilot*.52))*flicker;
    }
    vec2 axis=u.xy/max(d,.001);
    vec3 delta=vec3(axis*.736,.24)-u;
    vec3 L=normalize(delta);
    float rim=pow(max(0.,dot(L,glossy)),12.);
    float light=.046+.57*max(0.,dot(normal,L))+.91*rim;
    float leak=exp(-abs(d-1.08)*6.-abs(u.z+.46)*6.);
    float window=exp(-abs(d-.77)*5.-abs(u.z+.04)*2.7);
    float occlusion=smoothstep(-2.7,-.04,u.z);
    float flux=light*(.14+.24*force)/(1.+dot(delta,delta)*1.96);
    spill+=cool*(flux*occlusion+leak*.093+window*.126)*flicker;
  }
  return base+spill;
}
void main(){
  float crossing=dot(warpPlane,vec3(world.xz,1.));
  if(crossing<0.)discard;
  if(coverage<1.&&fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711,.00584))))>=coverage)discard;
  vec3 eye=isOrthographic?vec3(0.,0.,1.):normalize((viewMatrix*vec4(cameraPosition-world,0.)).xyz);
  vec3 n=normalize(N);
  if(dot(n,eye)<0.) n=-n;
  vec3 axis=abs(localN);
  vec2 uv=axis.y>=max(axis.x,axis.z)?point.xz:(axis.x>axis.z?point.yz:point.xy);
  uv=uv*.181;
  vec4 materialData=texture2D(metal,uv);
  vec3 tex=materialData.rgb;
  float stain=materialData.a;
  vec2 steps=vec2(.00098,0.);
  vec2 grad=vec2(texture2D(metal,uv+steps).g,texture2D(metal,uv+steps.yx).g)-tex.gg;
#ifdef ESCORT
  // The escort has single-piece fairings, far smaller than a frigate panel.
  grad*=.07;
  tex=mix(vec3(.64,.5,.0),tex,.079);
  stain=mix(.5,stain,.54);
#endif
  vec3 view=(viewMatrix*vec4(world,1.)).xyz;
  vec3 dx=dFdx(view),dy=dFdy(view);
  vec2 du=dFdx(uv),dv=dFdy(uv);
  float flip=sign(du.x*dv.y-du.y*dv.x);
  vec3 tangent=normalize(dx*dv.y-dy*du.y+vec3(.00000001))*flip;
  vec3 bitangent=normalize(dy*du.x-dx*dv.x+vec3(.00000001))*flip;
  float lod=1.-smoothstep(.002,.013,length(fwidth(uv)));
  // Roll the normals along the actual four edges of each large panel. The
  // gradients point inwards in screen space, even on mirrored assemblies.
  vec2 sides=min(edgeDistances.xy,edgeDistances.zw);
  float gap=min(sides.x,sides.y);
  float pixelSize=length(fwidth(point));
  float edgeWidth=.014+.013*tex.b+.005*stain;
  float bevel=(1.-smoothstep(.0,edgeWidth+pixelSize*.39,gap))*min(1.,edgeWidth/max(.001,pixelSize*.42));
  vec2 slope=vec2(dFdx(gap),dFdy(gap));
  vec3 inward=vec3(slope,0.);
  inward-=n*dot(n,inward);
  n=normalize(n-inward*inversesqrt(dot(inward,inward)+1.e-7)*bevel*.53);
  n=normalize(n-(tangent*grad.x+bitangent*grad.y)*1.36*lod);
  vec3 starDir=normalize(mix(normalize(vec3(-.53,.74,-.98)),fromStar(world),takeoff));
  vec3 sun=mat3(viewMatrix)*starDir;
  // Backlight from the planet and a broad return from the orbital belt.
  // The deck faces away from the sun in flight, including at sector start.
  vec3 planetDir=normalize(planetCenter-world);
  vec3 fillDir=mix(vec3(.91,.64,.21),vec3(planetDir.x,1.,planetDir.z*.61),takeoff);
  vec3 fill=normalize(mat3(viewMatrix)*fillDir);
  vec3 top=mat3(viewMatrix)*vec3(0.,1.,0.);
  vec3 r=reflect(-eye,n);
  float fresnel=pow(1.-clamp(dot(n,eye),0.,1.),3.);
  float key=max(0.,dot(n,sun));
  float sky=max(0.,dot(n,top));
  float side=max(0.,dot(n,fill));
  float bare=step(2.5,coat.a);
  float smoothness=clamp(.5+1.42*(tex.r-.64)+.33*tex.b+.76*(stain-.5)+.19*bare,.12,1.);
  // A polished exposed edge takes a tight reflection. On enamel most light
  // is diffuse, with only a broad low-energy lobe under the clear coat.
  float mirror=max(0.,dot(r,sun));
  float shine=pow(mirror,21.+smoothness*114.);
  float sheen=pow(max(0.,dot(r,fill)),9.+smoothness*21.);
  float ao=occlusion(point);
  vec3 reflected=vec3(0.);
  if(tracing){
    float vis;
    rayLight(n,r,sun,vis,reflected);
    key*=vis;
    shine*=vis;
    ao=mix(ao,1.-vis,.21);
  }
  vec3 cold=planetBounce();
  vec3 pigment=coat.rgb;
#ifdef ESCORT
  float footprint=max(.001,.46*fwidth(point.x+.21*point.z));
  if(point.x<0.&&point.z>-.21&&point.y>.17&&point.y<.39&&axis.y>.9&&coat.a==0.)
    pigment=escortPaint(pigment,point.xz,footprint);
  shine*=.28;
  sheen*=.14;
  ao*=.66;
#endif
#ifdef CUSTOM_FINISH
  vec3 enamel=vec3(0.);
  if((coat.a==0.||coat.a==3.)&&point.z<4.73&&point.z> -6.6){
    float l=dot(pigment,vec3(.30,.59,.11));
    float accent=max(smoothstep(.19,.35,max(pigment.x,max(pigment.y,pigment.z))-min(pigment.x,min(pigment.y,pigment.z))),smoothstep(.66,.87,l));
    vec3 base=mix(finishMain,finishAccent,accent*.6)*(.61+.52*l);
    float fw=max(.003,length(fwidth(point.xz))*.46);
    float stroke=abs(point.x);
    if(finishLayout.x==1.&&finishLayout.z>.5&&point.z< -2.8)stroke=abs(abs(point.x)-smoothstep(2.8,4.9,-point.z)*1.07);
    if(finishLayout.x==2.)stroke=abs(abs(point.x)-1.17);
    if(finishLayout.x==3.)stroke=abs(point.z-2.08);
    if(finishLayout.x>0.&&axis.y>.52){
      float band=1.-smoothstep(finishLayout.y-fw,finishLayout.y+fw,stroke);
      base=mix(base,finishAccent,band);
      enamel+=finishAccent*band*.23;
    }
    if(finishMark.w>0.&&point.y>.164&&axis.y>.47){
      vec2 offset=finishLayout.w>.5?vec2(sign(point.x)*1.23,.36):vec2(0.,-3.37);
      vec2 q=(point.xz-offset)*2.37;
      if(dot(q,q)<1.6){
        float mask=fleetBadge(q,finishMark.w);
        float stamp=(1.-smoothstep(-fw*2.,fw*2.,mask))*(1.-smoothstep(.036,.121,fw));
        float panel=1.-smoothstep(1.03,1.1,length(q));
        base=mix(base,vec3(.015,.028,.059),panel);
        base=mix(base,finishMark.rgb,stamp);
        enamel=mix(enamel,finishMark.rgb*stamp*.72,panel);
      }
    }
    pigment=mix(pigment,base,smoothstep(.06,.18,l));
    enamel+=base*.085*smoothstep(.15,.41,l);
  }
#endif
  vec3 paint=pigment*max(.11,.92+(tex.r-.68)*1.67+.34*(stain-.5))+tex.b*.19;
  float grime=(1.-smoothstep(.01,.098,gap))*(1.-stain)*(.12+ao*.27);
  paint*=vec3(1.)-grime*vec3(.91,.98,1.);
  float aa=max(.002,length(fwidth(point.xz))*.37);
  if(pilotHull&&point.y>.8&&axis.y>.9){
    vec2 label=point.xz-vec2(sign(point.x)*2.12,3.69);
    float ink=stencil(label,aa);
    float bars=abs(abs(label.x)-.386)-.017;
    float rail=1.-smoothstep(-aa,aa,max(bars,abs(label.y)-.197));
    paint=mix(paint,vec3(.061,.087,.124),max(ink,rail)*(.97-tex.b));
    // Engine service arrows and a break in the safety stripe near the hatch.
    vec2 q=vec2(abs(point.x)-2.12,point.z-2.939);
    vec2 band=abs(q)-vec2(.355,.142);
    float within=1.-smoothstep(-aa,aa,max(band.x,band.y));
    float slope=(q.y+.6*abs(q.x))/.166;
    float arrow=1.-smoothstep(.071,.15+aa/.166,abs(fract(slope)-.5));
    paint=mix(paint,vec3(.148,.094,.072),arrow*within*lod*.81);
  }
  vec3 warm=directSun();
  float grazing=pow(1.-clamp(dot(n,eye),0.,1.),1.57);
  vec3 edgeLight=mix(cold,warm*.91,smoothstep(-.37,.46,dot(n,sun)));
  vec3 skylight=mix(vec3(.42,.56,.83),vec3(.92,.63,.46),warmth);
  vec3 indirect=mix(skylight,cold,.51);
  vec3 ambient=voidLight()*.66+skylight*sky*.17;
  vec3 c=paint*(ambient+key*warm*.78+side*indirect*(.47+.27*takeoff));
  c+=warm*shine*(.23+smoothness*(.34+.77*bare)+fresnel*.45);
  c+=indirect*sheen*(.11+.34*bare);
  c+=edgeLight*grazing*(.084+.29*key+.24*side);
  c*=mix(vec3(1.),vec3(.28,.34,.46),ao);
  // Preserve the light/dark livery at tactical zoom against moving scenery.
  float backlight=takeoff*(1.-.78*ao)*(1.-.89*key);
  float fillPower=pilotHull?.41:(chapterHull?.22:.14);
  c+=paint*vec3(.99,.98,.95)*(.062+fillPower*sky)*backlight;
  if(tracing)c+=reflected*(.052+fresnel*.55+.086*smoothness+bare*.19)*(1.-.53*ao);
#ifdef ESCORT
  bevel*=.13;
  c=c*.59+paint*vec3(.215,.231,.292)*(1.-.54*ao);
  // Preserve the colour cue when the whole escort spans only a few pixels.
  float distant=smoothstep(.04,.21,pixelSize);
  c+=paint*(1.-key)*sky*(.25+.26*distant);
  if(point.y<.39&&axis.y>.9&&coat.a==0.){
    float joint=min(abs(point.z-.52),abs(point.z+.48));
    float seam=1.-smoothstep(.0,.008+aa,joint);
    c*=1.-.38*seam*(1.-smoothstep(.006,.027,aa));
  }
#endif
  c+=edgeLight*bevel*(.03+sky*.082+key*.27+side*.122+fresnel*.21);
  if(coat.a==2.){
    // A thin dichroic coating picks up the planet just above the horizon.
    vec3 reflectedDir=transpose(mat3(viewMatrix))*r;
    float horizon=exp(-abs(reflectedDir.y+.17)*13.);
    float glint=pow(max(0.,dot(r,sun)),126.);
    c=coat.rgb*(.29+.45*sky+.21*grazing)+reflected*(.22+.68*fresnel);
    c+=cold*(horizon*.81+bevel*.48+grazing*.27)+warm*glint*1.92;
  }
  if(inSector)c+=localRadiance(transpose(mat3(viewMatrix))*n,transpose(mat3(viewMatrix))*r,clamp(smoothness+bevel*.31,0.,1.));
  if(inSector&&!pilotHull)c+=blueSpill(world,transpose(mat3(viewMatrix))*n);
  if(pilotHull&&point.z>3.7){
    vec3 nav=vec3(abs(point.x),point.y,point.z)-vec3(2.974,1.52,4.818);
    float bounce=.066+.087*pow(.5+.5*cos(drive.y*4.),8.);
    c+=vec3(1.,.233,.039)*bounce*exp(-length(nav)*3.6);
  }
#ifdef ESCORT
  if(coat.a==1.)c=coat.rgb*vec3(.89,1.01,1.22)*(1.+.85*distant);
#else
  if(coat.a==1.)c=coat.rgb*mix(1.7,.051,disabled);
#endif
#ifdef CUSTOM_FINISH
  c+=enamel;
  if(coat.a==1.&&point.z<3.96&&point.z> -5.95&&point.y>.26)c=finishGlow.rgb*finishGlow.a*mix(1.7,.051,disabled);
#endif
  if(disabled>.5){
    float arc=abs(sin(point.x*4.1+point.z*8.6+tex.r*5.+floor(drive.y*16.)*2.1));
    c+=vec3(.49,.17,1.67)*exp(-arc*23.)*(grazing+.17);
  }
  if(hotSocket.w>0.){
    vec3 gap=hotSocket.xyz-point;
    c+=vec3(1.7,.29,.04)*hotSocket.w*exp(-dot(gap,gap)*2.4)*(.13+bevel*2.1);
  }
  if(valveLight.w>0.){
    vec3 toJet=valveLight.xyz-point;
    c+=exhaustTint*valveLight.w*exp(-dot(toJet,toJet)*5.7)*(.18+bevel*1.36);
  }
  // On split hulls a recessed side engine can end ahead of the stern.
  if(engineCount>0&&(point.z>1.1||coat.a==4.))c=driveLight(c,r,pixelSize);
  vec3 d=flashPoint-world;
  c+=heat*vec3(1.,.42,.12)*(.24+.86*max(dot(n,mat3(viewMatrix)*normalize(d)),0.))/(1.+dot(d,d)*.093);
  c+=hit*vec3(.33,.49,.7)*(.32+fresnel);
  // Confine each gouge to a thin layer of the struck panel. Overlapping
  // shots reheat the same metal without adding six white-hot highlights.
  float soot=0.,pit=0.,lip=0.;
  vec3 molten=vec3(0.);
  for(int i=0;i<6;i++){
    if(i>=scarCount)break;
    vec4 b=scars[i];
    vec3 delta=(point-b.xyz)/b.w;
    if(dot(delta,delta)>2.56)continue;
    vec4 face=scarFaces[i],cut=scarAxes[i];
    float depth=abs(dot(delta,face.xyz));
    float mask=(1.-smoothstep(.045,.23,depth))*smoothstep(.25,.78,abs(dot(localN,face.xyz)));
    if(mask<.001)continue;
    vec2 q=vec2(dot(delta,cut.xyz),dot(delta,cross(face.xyz,cut.xyz)));
    q.x/=1.+cut.w*.5;
    q.y*=1.+cut.w;
    float aa=clamp(pixelSize/b.w,.013,.4);
    float grit=(tex.r-.66)*.35+(stain-.5)*.19;
    float torn=sin(q.x*26.+q.y*9.)*sin(q.y*31.-q.x*7.)*.065;
    q.y+=sin(q.x*13.)*.033;
    float d=length(q)+grit+torn*(1.-smoothstep(.04,.22,aa));
    float rim=abs(d-.37);
    float ridge=1.-smoothstep(.021,.06+aa*.57,rim);
    float hollow=1.-smoothstep(.24,.36+aa*.45,d);
    float charred=1.-smoothstep(.32,1.,d);
    soot=max(soot,mask*charred);
    pit=max(pit,mask*hollow);
    lip=max(lip,mask*ridge*(.41+.55*stain+torn*3.));
    float heat=face.w;
    float flow=heat*(.34+stain*.77+torn*2.8);
    float cracks=exp(-gap*49.)*charred;
    vec3 metalGlow=vec3(1.55,.174,.012)*flow*(ridge+.45*hollow+.43*cracks);
    metalGlow+=vec3(.82,.65,.21)*flow*flow*(ridge+.26*hollow);
    molten=max(molten,mask*metalGlow);
  }
  c*=1.-.57*soot;
  c=mix(c,vec3(.009,.011,.019)+c*.09,pit);
  c+=vec3(.27,.23,.21)*lip+molten;
  if(wear>0.){
    float split=abs(sin(point.x*11.+point.z*19.+tex.r*4.8));
    c=mix(c,c*.19+vec3(1.57,.18,.02)*exp(-split*14.),wear);
  }
  if(inspection.w>0.){
    float band=1.-smoothstep(inspection.w*.76,inspection.w,distance(point,inspection.xyz));
    c+=vec3(.082,.57,.92)*band*(.18+grazing*.61+bevel);
  }
  if(dot(warpPlane.xy,warpPlane.xy)>.5)c+=vec3(.42,1.85,2.9)*exp(-crossing*7.);
  gl_FragColor=vec4(c,1.);
}`
