import * as T from 'three'
import {frontPhase,windSign} from './sector-life.js'

// One static sample cloud per visible zone. Position attributes are seeds,
// so seeking the clock or switching lenses never restarts a weather cycle.
const seeds=new T.BufferGeometry()
const points=[]
for(let i=0;i<1800;i++)points.push(i,(i*.61803399)%1,(i*.75487767)%1)
seeds.setAttribute('position',new T.Float32BufferAttribute(points,3))
const colors=[0xd78aff,0x66faff,0xff8fc0,0xff993b]
export function particles(){
  const m=new T.Points(seeds,new T.ShaderMaterial({
    uniforms:{typeId:{value:0},time:{value:0},phase:{value:0},signX:{value:1},tint:{value:new T.Color()}},
    depthWrite:false,transparent:true,blending:T.AdditiveBlending,
    vertexShader:`
    uniform float time,typeId,phase,signX;
    varying float light,wind;
    varying vec2 axis;
    const float tau=6.283185;
    void main(){
      float i=position.x,u=position.y,v=position.z;
      vec3 p;
      float size=1.;
      light=.38+.62*v;
      wind=0.;
      axis=vec2(1.,0.);
      if(typeId<.5){
        float arm=mod(i,5.);
        float r=1.-fract(u+time*(.078+.005*arm));
        float a=arm*tau/5.+2.7*(1.-sqrt(r))+.23*v+.08*time;
        p=vec3(sin(a)*r,.19*r*sin(a+arm)+.066*(v-.5),cos(a)*r);
        light*=smoothstep(.06,.38,r)*(.32+.68*smoothstep(.81,1.,r));
        size=1.25;
      }else if(typeId<1.5){
        float band=mod(i,3.);
        float a=u*tau+.088*time;
        float gap=phase<3.?phase/3.:1.-smoothstep(8.,12.,phase);
        float r=.992-band*(.03+.145*gap)-.018*v;
        p=vec3(sin(a)*r,.12*sin(a*3.+band)*gap+.025*v,cos(a)*r);
        light*=smoothstep(.12,.26,fract(u*9.+.2*band))*(phase<3.?1.35:.65);
        size=1.25;
      }else if(typeId<2.5){
        float layer=mod(i,2.);
        float z=u*2.-1.;
        float x=(fract(v+time*(.023+layer*.04))*2.-1.)*sqrt(1.-z*z);
        float h=(layer-.5)*.35+.094*sin(z*6.+x*3.+time*.26)+.065*sin(i*19.);
        p=vec3(x,h,z);
        light*=.27+.3*pow(abs(z),3.);
        size=2.6;
      }else{
        float lane=mod(i,29.);
        float z=(lane-14.)/14.6+.018*(v-.5);
        // Reverse velocity at the wind change without mirroring positions.
        float travel=8.-abs(mod(time,16.)-8.);
        float t=fract(u+travel*(.25+.055*sin(lane)));
        float x=(2.*t-1.)*sqrt(1.-z*z);
        p=vec3(x,.046*(v-.5)+.086*cos(lane*12.86),z);
        light*=.56+.42*abs(2.*t-1.);
        axis=normalize(modelViewMatrix[0].xy*signX+vec2(.00001));
        size=3.35;
        wind=1.;
      }
      vec4 view=modelViewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*view;
      gl_PointSize=clamp(size*(.83+v)*83./max(1.,-view.z),1.,22.);
    }`,
    fragmentShader:`
    varying float light,wind;
    varying vec2 axis;
    uniform vec3 tint;
    void main(){
      vec2 p=vec2(1.,-1.)*(gl_PointCoord-.5);
      float fade=exp(-dot(p,p)*17.);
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

export function setCloud(cloud,zone,t){
  cloud.visible=true
  cloud.position.set(zone.x,-.37,zone.z)
  cloud.scale.setScalar(zone.r)
  const u=cloud.material.uniforms
  u.typeId.value=zone.kind
  u.time.value=t
  u.signX.value=windSign(t)
  u.phase.value=frontPhase(t)
  u.tint.value.setHex(colors[zone.kind]).multiplyScalar(2.1)
}
