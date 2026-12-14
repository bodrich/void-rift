import * as T from 'three'
import {frontPhase,windSign} from './sector-life.js'
import {clamp} from './flight.js'

// One static sample cloud per visible zone. Position attributes are seeds,
// so seeking the clock or switching lenses never restarts a weather cycle.
const seeds=new T.BufferGeometry()
const points=[]
for(let i=0;i<1800;i++)points.push(i,(i*.61803399)%1,(i*.75487767)%1)
seeds.setAttribute('position',new T.Float32BufferAttribute(points,3))
const colors=[0xd78aff,0x66faff,0xff8fc0,0xff993b]
export const streakLength=t=>clamp(Math.min(t%8,8-t%8)/.67,0,1)
export const frontSeparation=t=>{
  const phase=frontPhase(t)
  return clamp(Math.min(phase-3,12-phase)/1.42,0,1)
}
export function particles(){
  // Reuse the seed buffer, but each cloud has its own LOD draw range.
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',seeds.getAttribute('position'))
  const m=new T.Points(geometry,new T.ShaderMaterial({
    uniforms:{typeId:{value:0},time:{value:0},phase:{value:0},signX:{value:1},tint:{value:new T.Color()},
      gap:{value:1},span:{value:1},motion:{value:1},subject:{value:new T.Vector2(2,2)}},
    depthWrite:false,transparent:true,blending:T.AdditiveBlending,
    vertexShader:`
    uniform float time,typeId,phase,signX,gap,span,motion;
    uniform vec2 subject;
    varying float light,wind,sharp;
    varying vec2 axis;
    const float tau=6.283185;
    void main(){
      float i=position.x,u=position.y,v=position.z;
      vec3 p;
      float size=1.;
      light=.38+.62*v;
      wind=0.; sharp=0.;
      axis=vec2(1.,0.);
      if(mod(i,9.)<.5){
        // A broken, stationary outer rim remains at every detail level.
        float a=tau*u;
        p=vec3(sin(a),.018*(v-.5),cos(a));
        size=1.72;
        light*=.18+.54*smoothstep(.07,.25,fract(u*19.));
      }else if(typeId<.5){
        float arm=mod(i,5.);
        float r=1.-fract(u+motion*time*(.078+.005*arm));
        float a=arm*tau/5.+1.18*(1.-sqrt(r))+.36*v;
        p=vec3(sin(a)*r,.19*r*sin(a+arm)+.066*(v-.5),cos(a)*r);
        axis=normalize(-(modelViewMatrix*vec4(p.x,0.,p.z,0.)).xy+vec2(.00001));
        light*=smoothstep(.06,.38,r)*(.45+.46*smoothstep(.81,1.,r));
        size=2.35;wind=1.;
      }else if(typeId<1.5){
        float band=mod(i,3.);
        float a=u*tau+.088*time*motion;
        float r=.992-band*(.03+.145*gap)-.018*v;
        if(mod(i,7.)<.5)r=.12+.80*v;
        p=vec3(sin(a)*r,.12*sin(a*3.+band)*gap+.025*v,cos(a)*r);
        light*=smoothstep(.12,.26,fract(u*9.+.2*band))*(phase<3.?1.35:.65);
        size=1.25;
      }else if(typeId<2.5){
        float layer=mod(i,2.);
        float z=u*2.-1.;
        float x=(fract(v+time*motion*(.012+layer*.11))*2.-1.)*sqrt(1.-z*z);
        float h=(layer-.5)*.31+.094*sin(z*6.+x*3.+time*.26*motion)+.065*sin(i*19.);
        p=vec3(x,h,z);
        // Near fragments are sharp and sparse. Keep the larger, soft
        // curtain below the flight plane, behind real rocks.
        sharp=layer;
        light*=mix(.051,.41,layer)*(.68+.32*abs(z));
        size=mix(5.15,.69,layer);
      }else{
        float lane=mod(i,29.);
        float z=(lane-14.)/14.6+.018*(v-.5);
        // Reverse velocity at the wind change without mirroring positions.
        float travel=8.-abs(mod(time,16.)-8.);
        float t=fract(u+travel*(.25+.055*sin(lane))*motion);
        float x=(2.*t-1.)*sqrt(1.-z*z);
        p=vec3(x,.046*(v-.5)+.086*cos(lane*12.86),z);
        light*=.56+.42*abs(2.*t-1.);
        axis=normalize(modelViewMatrix[0].xy*signX+vec2(.00001));
        size=.7+3.12*span;
        wind=1.;
      }
      light*=1.+.62*(1.-smoothstep(.08,.39,distance(p.xz,subject)));
      vec4 view=modelViewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*view;
      gl_PointSize=clamp(size*(.83+v)*83./max(1.,-view.z),1.,22.);
    }`,
    fragmentShader:`
    varying float light,wind,sharp;
    varying vec2 axis;
    uniform vec3 tint;
    void main(){
      vec2 p=vec2(1.,-1.)*(gl_PointCoord-.5);
      float fade=mix(exp(-dot(p,p)*17.),1.-smoothstep(.18,.34,length(p)),sharp);
      if(wind>.5){
        float along=dot(axis,p),across=dot(vec2(-axis.y,axis.x),p);
        fade=exp(-across*across*245.)*(1.-smoothstep(.23,.49,abs(along)))*(.72+along);
      }
      gl_FragColor=vec4(tint,light*fade);
    }`
  }))
  m.frustumCulled=false
  return m
}

export function setCloud(cloud,zone,t,subject,far=false,reduced=false){
  cloud.visible=true
  cloud.position.set(zone.x,-.37,zone.z)
  cloud.scale.setScalar(zone.r)
  const u=cloud.material.uniforms
  u.typeId.value=zone.kind
  u.time.value=t
  u.signX.value=windSign(t)
  u.phase.value=frontPhase(t)
  u.span.value=streakLength(t)
  u.gap.value=frontSeparation(t)
  u.motion.value=reduced?.28:1
  if(subject)u.subject.value.set((subject.x-zone.x)/zone.r,(subject.z-zone.z)/zone.r)
  else u.subject.value.set(2,2)
  cloud.geometry.setDrawRange(0,far?630:1800)
  u.tint.value.setHex(colors[zone.kind]).multiplyScalar(2.1)
}
