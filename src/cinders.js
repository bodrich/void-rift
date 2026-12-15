import * as T from 'three'
import {ImpactParticles} from './impact-particles.js'
import {noiseVolume} from './noise.js'
import {particleDepth,PARTICLE_LAYER} from './soft-depth.js'

// A glowing wake follows each hot fragment. Both ends inherit the velocity
// of the wreck, but only the leading edge travels with the ejected metal.
export class Cinders extends ImpactParticles{
  constructor(){
    super(new T.PlaneGeometry(2,2,12,1),320,{
      transparent:true,depthWrite:false,premultipliedAlpha:true,side:T.DoubleSide,forceSinglePass:true,
      uniforms:{field:{value:noiseVolume()}},
      vertexShader:`
        attribute vec4 origin,speed,shape;
        uniform float clock;
        uniform vec2 invFrame;
        varying vec2 trail;
        varying float phase,seed,age;
        void main(){
          age=clock-origin.w;
          phase=age/speed.w;
          if(phase<=0.||phase>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
          seed=shape.w;
          float s=.5-.5*position.x;
          float delay=s*min(age,.14+.28*seed);
          vec3 v=speed.xyz-vec3(shape.x,0.,shape.y);
          vec3 world=origin.xyz+speed.xyz*age-v*delay;
          vec4 p=modelViewMatrix*vec4(world,1.);
          vec2 dir=normalize((mat3(modelViewMatrix)*v).xy+vec2(.00001));
          float pixel=-2.*p.z*invFrame.y/projectionMatrix[1][1];
          float width=max(pixel*1.68,shape.z)*(.74+1.67*s);
          // Older gas spreads and curls. Keep the tip on its solid fragment.
          float bend=.59*s*sin((age-delay)*27.+seed*17.);
          p.xy+=vec2(-dir.y,dir.x)*(position.y+bend)*width;
          p.xy+=dir*width*(1.-smoothstep(0.,.16,s))*.82;
          gl_Position=projectionMatrix*p;
          trail=vec2(s,position.y);
        }`,
      fragmentShader:particleDepth+`
        uniform highp sampler3D field;
        varying vec2 trail;
        varying float phase,seed,age;
        void main(){
          float gap=surfaceGap();
          if(gap<=0.)discard;
          float s=trail.x,v=trail.y;
          float fleck=texture(field,vec3(s*.53-age*1.3,v*.056,seed)).r;
          float heat=(1.-smoothstep(.09,1.,phase))*(1.-s);
          float tip=exp(-s*s*380.-v*v*6.);
          float trailLight=exp(-abs(v)*6.)*(.14+fleck*fleck*1.16)*heat;
          float smoke=exp(-v*v*4.)*fleck*smoothstep(.02,.24,s)*heat;
          vec3 hot=mix(vec3(1.39,.083,.009),vec3(2.15,1.19,.39),heat);
          vec3 glow=hot*(trailLight+tip*1.48)*heat+vec3(1.1,1.33,1.41)*tip*heat*heat;
          float a=smoke*.73+min(.54,.36*glow.r);
          gl_FragColor=vec4(glow+smoke*vec3(.14,.09,.063),a)*smoothstep(0.,.061,gap);
        }`
    })
    this.layers.set(PARTICLE_LAYER)
    this.renderOrder=3
  }
}
