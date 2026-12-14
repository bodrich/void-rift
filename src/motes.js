import * as T from 'three'
import {lighting,lightShader} from './lighting.js'

// Seed a tile of fine dust in world space. Relative motion produces short
// foreshortened streaks at speed and tiny soft highlights at rest.
export function motes(rand,count=3200){
  const quad=new T.PlaneGeometry(1,1)
  const geometry=new T.InstancedBufferGeometry()
  geometry.index=quad.index
  geometry.attributes=quad.attributes
  const data=new Float32Array(count*4)
  for(let i=0;i<data.length;i++)data[i]=rand()
  geometry.setAttribute('particle',new T.InstancedBufferAttribute(data,4))
  geometry.instanceCount=count
  const velocity={value:new T.Vector3()}
  const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{velocity,...lighting,clock:{value:0}},
    vertexShader:lightShader+`
      varying vec2 q;
      varying vec3 hue;
      varying float strength,trail,blur;
      uniform vec3 velocity;
      uniform float clock;
      attribute vec4 particle;
      void main(){
        float phase=particle.y*79.+particle.z*27.;
        float turn=.5+.5*cos(phase+clock*(.49+.85*particle.w));
        float flash=pow(turn,13.);
        hue=mix(planetBounce(),directSun(),particle.x*.61)+.19;
        if(isOrthographic){
          // The menu camera sits 100 units from the focal plane. The
          // closest flecks cross it slowly as soft, out-of-focus discs.
          vec3 drift=vec3(-.123,.017,.043)*clock*(.36+.83*particle.w);
          vec3 box=vec3(58.,38.,46.);
          vec3 pos=(fract(particle.xyz+drift/box)-.5)*box;
          vec4 view=modelViewMatrix*vec4(pos,1.);
          blur=smoothstep(5.,21.,abs(view.z+100.));
          strength=(.071+.4*flash+.27*particle.w)*(.92-.73*blur);
          strength*=1.-smoothstep(.32,.5,length(pos/box));
          strength*=1.-.72*smoothstep(-3.,6.,pos.x);
          trail=0.;
          q=position.xy*2.;
          view.xy+=q*(.016+.043*particle.w*particle.w+.102*blur);
          gl_Position=projectionMatrix*view;
          return;
        }
        vec3 rel=fract(particle.xyz-cameraPosition/70.)-.5;
        vec3 p=mat3(viewMatrix)*rel*70.;
        vec3 v=mat3(viewMatrix)*velocity;
        vec2 dir=v.xy-p.xy*v.z/min(p.z,-.01);
        vec2 u=normalize(dir+vec2(.0001));
        float speed=smoothstep(.3,14.,length(v));
        blur=1.-smoothstep(3.,9.,-p.z);
        float stretch=min(length(dir),28.)*(.011+.032*speed);
        float size=.012+.038*pow(particle.w,3.)+.014*blur;
        trail=stretch/size;
        float radial=length(rel);
        strength=(.062+.72*pow(particle.w,5.))*(1.-smoothstep(.33,.5,radial));
        strength*=smoothstep(1.8,6.,-p.z)*(.54+.46*speed)*(.59+.88*flash);
        strength*=.54+.46*smoothstep(.1,.31,length(p.xy)/max(1.,-p.z));
        q=position.xy*vec2(2.+trail,2.);
        p.xy+=(q.x*u+q.y*vec2(-u.y,u.x))*size;
        gl_Position=projectionMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec2 q;
      varying vec3 hue;
      varying float strength,trail,blur;
      void main(){
        vec2 d=vec2(max(0.,abs(q.x)-trail*.5),q.y);
        float r=dot(d,d);
        float profile=mix(exp(-r*5.),.73*(1.-smoothstep(.19,.52,r)),blur);
        float taper=1.-.64*abs(q.x)/(1.+trail*.5);
        gl_FragColor=vec4(hue,strength*profile*taper);
      }`
  }))
  mesh.frustumCulled=false
  mesh.userData.velocity=velocity.value
  return mesh
}
