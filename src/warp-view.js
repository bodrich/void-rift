import * as T from 'three'
import {APERTURE,OPEN_TIME,ENTRY_TIME,EXIT_TIME,SEAL_TIME} from './warp.js'
import {gateRim} from './gate-rim.js'
import {noiseVolume} from './noise.js'

const smooth=T.MathUtils.smoothstep
const vertex=/* glsl */`
  varying vec3 q;
  varying vec2 gaze;
  void main(){
    q=position;
    vec3 eye=normalize(cameraPosition-modelMatrix[3].xyz)*mat3(modelMatrix);
    gaze=normalize(eye).xz;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`

// The back of the membrane is translucent, so a pilot approaching from
// the far side can still see the ship through the gate.
const throat=/* glsl */`
  varying vec3 q;
  varying vec2 gaze;
  uniform highp sampler3D field;
  uniform float clock,charge;
  float gas(vec3 p){return texture(field,p).r;}
  mat2 spin(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
  void main(){
    // The vanishing point recedes behind the mouth when seen obliquely.
    // Pin the outermost texels to the aperture at every viewing angle.
    float rim=length(q.xz);
    vec2 v=q.xz+gaze*(1.-rim*rim)*.31;
    float r=max(.001,length(v));
    float t=clock*.28;
    float depth=-log(r+.015);
    vec2 dir=spin(depth*1.47-t)*v/r;
    vec3 uv=vec3(dir*.34,depth*.52+t*.55);
    float n=gas(uv*.51)*.6+gas(uv*1.1)*.28+gas(uv*2.5)*.12;
    float lane=gas(vec3(dir*.17,2.*depth+n*.74+t*1.27));
    float mist=gas(uv*vec3(1.3,1.3,5.3)+n*.45);
    float dust=gas(uv*vec3(3.1,3.1,12.)+n*.6);
    float folds=max(0.,n*.78+mist*.41+lane*.25+dust*.19-.52);
    float vein=exp(-abs(.48-lane*.7-mist*.3)*45.);
    vec3 blue=vec3(.035,.34,1.28),ice=vec3(.27,1.32,1.97);
    vec3 col=mix(vec3(.009,.013,.054),vec3(.145,.034,.36),n*n);
    float spiral=sin(depth*15.+atan(dir.y,dir.x)*3.+n*4.-t*5.);
    col+=mix(vec3(.44,.073,1.03),blue,smoothstep(.34,.86,r))
        *(folds*folds*2.86+vein*.13+pow(dust,7.))*(.78+.42*spiral);
    col+=ice*pow(max(0.,folds),3.)*2.5;
    // Dense, lensed inner arc around a dark throat, with a much thinner
    // secondary image. Let the radius contract as the ship crosses over.
    float horizon=.251-.098*charge;
    float dist=r-horizon;
    float arc=exp(-abs(dist)*28.)+.79*exp(-abs(dist)*153.);
    float inner=exp(-abs(dist+.042)*167.);
    float lens=arc*(.43+.69*dir.x*dir.x+.39*mist);
    col*=smoothstep(-.013,.43,dist);
    col+=mix(vec3(.57,.21,1.04),ice,n)*(.73*lens+inner*.19);
    // Spiral star streams converge onto a dark, distant vanishing point.
    vec2 cell=vec2(atan(dir.y,dir.x)*30.558,depth*11.+clock*2.);
    vec2 id=floor(cell),local=fract(cell)-.5;
    float seed=fract(52.982*fract(dot(id,vec2(.06711,.00584))));
    float star=exp(-dot(local*vec2(9.,4.),local*vec2(9.,4.)))*step(.84,seed);
    col+=vec3(.52,.91,1.65)*star*smoothstep(.23,.69,r);
    float edge=1.-rim;
    col+=ice*exp(-edge*13.)*(.14+n*.61+mist*.39);
    col+=vec3(.84,1.49,1.96)*exp(-edge*84.);
    col+=ice*(.089+charge*1.24)*exp(-r*12.);
    gl_FragColor=vec4(col*(.83+charge*.31),gl_FrontFacing?1.:.36);
  }`

const corona=/* glsl */`
  varying vec3 q;
  uniform highp sampler3D field;
  uniform float clock,charge,opening,wave;
  void main(){
    float d=length(q.xz),r=d/max(.001,opening);
    vec2 dir=q.xz/max(.001,d);
    float t=clock*.43;
    float n=texture(field,vec3(dir*.38,t*.35)).r;
    float wisp=texture(field,vec3(dir*1.74,t*.5+d*.18)).r;
    float filament=abs(r-1.24-.136*n-.046*wisp);
    float hot=exp(-filament*114.)+exp(-filament*31.)*.37;
    float dust=exp(-abs(r-1.18)*5.)*(n+wisp*wisp);
    vec3 c=vec3(.08,.23,1.12)*dust*.63;
    c+=vec3(.17,.93,1.57)*hot*smoothstep(.18,.83,wisp+n*.46);
    c+=vec3(.47,.13,1.14)*exp(-abs(r-1.5)*58.)*n*n;
    c*=smoothstep(1.16,1.34,r)*smoothstep(0.,.46,opening)*(1.+charge);
    float pulse=abs(d-wave*2.42);
    c+=vec3(.32,.78,1.4)*(exp(-pulse*49.)+.3*exp(-pulse*8.))*sin(wave*3.14159);
    gl_FragColor=vec4(c,1.);
  }`

const additive={transparent:true,depthWrite:false,blending:T.AdditiveBlending}
function sparks(uniforms){
  const g=new T.InstancedBufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute([0,-1,0,1,-1,0,1,1,0,0,1,0],3))
  g.setIndex([0,1,2,2,3,0])
  const seeds=Array.from({length:184*4},()=>Math.random())
  g.setAttribute('seed',new T.InstancedBufferAttribute(new Float32Array(seeds),4))
  return new T.Mesh(g,new T.ShaderMaterial({...additive,side:T.DoubleSide,forceSinglePass:true,uniforms,
    vertexShader:/* glsl */`
      attribute vec4 seed;
      uniform float clock,charge,opening,wave;
      varying float light;
      void main(){
        float t=fract(seed.x+clock*(.37+seed.y*.52));
        float a=seed.z*6.283185+t*(.34+seed.w*.73);
        vec2 dir=vec2(cos(a),sin(a));
        float pulse=sin(wave*3.14159);
        float radius=opening*(1.+t*t*(.31+seed.y))+.83*wave;
        float span=(.017+.088*seed.w*seed.w)*(1.+charge*4.+pulse*3.);
        vec2 delta=dir*(radius+span*position.x)+vec2(dir.y,-dir.x)*(.0045*position.y+.47*span*position.x);
        float y=seed.z*.27+sin(a*3.)*.19+t*seed.y*.43;
        light=sin(t*3.14159)*(.2+.8*position.x)*(opening+pulse)*(.4+seed.w+charge);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(delta.x,y,delta.y,1.);
      }`,
    fragmentShader:/* glsl */`
      varying float light;
      void main(){gl_FragColor=vec4(vec3(.37,.92,1.7)*light,1.);}
    `
  }))
}

export class WarpView extends T.Group{
  visible=false
  constructor(glow){
    super()
    const uniforms=this.uniforms={clock:{value:0},opening:{value:0},wave:{value:0},charge:{value:0},field:{value:noiseVolume()}}
    const mesh=(geometry,fragmentShader,options={})=>new T.Mesh(geometry,new T.ShaderMaterial({
      vertexShader:vertex,fragmentShader,uniforms,...options
    }))
    const iris=this.iris=new T.Group()
    this.rim=gateRim(uniforms)
    iris.add(mesh(new T.CircleGeometry(1,160).rotateX(-Math.PI/2),throat,
      {side:T.DoubleSide,transparent:true,forceSinglePass:true}),this.rim)
    const aura=mesh(new T.PlaneGeometry(5.2,5.2).rotateX(-Math.PI/2),corona,
      {...additive,side:T.DoubleSide,forceSinglePass:true})
    aura.renderOrder=1
    this.sparks=sparks(uniforms)
    this.sparks.frustumCulled=false
    this.flares=[0x52cfff,0xccfaff].map(color=>new T.Sprite(new T.SpriteMaterial({...additive,color,map:glow,depthTest:false})))
    for(const f of this.flares)f.renderOrder=2
    this.add(iris,aura,this.sparks,...this.flares)
    this.scale.setScalar(APERTURE)
  }
  frame(g,p,center){
    const exit=g.phase==='exit'
    const zoom=exit?1-smooth(g.time,0,EXIT_TIME):g.phase==='entry'?smooth(g.time,0,ENTRY_TIME):0
    if(!zoom)return null
    const track=exit?.65*zoom:zoom
    center.x+=(g.x-p.x)*track
    center.z+=(g.z-p.z)*track
    const yaw=exit?Math.sign(g.angle)*Math.min(1.56,Math.abs(g.angle)-.78)*(1-smooth(g.time,.28,EXIT_TIME)):
      g.bearing*zoom
    return {
      scale:1-.60*zoom,
      tilt:-20*zoom,
      bearing:yaw,
      flash:exit?smooth(g.time,0,.31)-1:smooth(zoom,.78,1)
    }
  }
  update(game,view,rays){
    const g=game.gate
    this.visible=!!g
    const clip=view.hero.material.uniforms.warpPlane.value
    clip.set(0,0,0)
    if(!g)return
    const u=this.uniforms,t=g.time,quiet=view.reducedMotion
    const exit=g.phase==='exit',enter=g.phase==='entry'
    // The model's local Y axis is the tunnel axis. Turn it into the XZ
    // flight direction, leaving the diameter through the centre vertical.
    const normal=g.angle+(exit?0:Math.PI)
    this.position.set(g.x,0,g.z)
    this.rotation.set(Math.PI/2,normal,0,'YXZ')
    if(exit||enter){
      const nx=Math.sin(normal),nz=Math.cos(normal)
      clip.set(nx,nz,-g.x*nx-g.z*nz)
    }
    const rise=exit?1:smooth(game.time,.1,OPEN_TIME)
    const fall=exit?smooth(t,SEAL_TIME,EXIT_TIME-.23):0
    const open=rise*(1-fall)
    const surge=enter?smooth(t,.12,ENTRY_TIME):exit?1-smooth(t,0,.54):0
    const wave=quiet?0:exit?smooth(t,SEAL_TIME+.15,EXIT_TIME):smooth(game.time,.16,OPEN_TIME+.4)
    const spark=exit?Math.exp(-(((t-EXIT_TIME+.26)*9)**2)):Math.exp(-(((game.time-.23)*6)**2))
    u.opening.value=open
    u.wave.value=wave
    u.clock.value=quiet?0:game.time
    u.charge.value=quiet?0:surge+spark
    this.iris.visible=open>.001
    this.iris.scale.setScalar(open)
    this.rim.rotation.y=u.clock.value*.137+(quiet?0:(1-open)*.37)
    this.sparks.visible=!quiet
    const light=quiet?.12*open:.14*open+spark*2.12+surge*.87
    const [halo,flare]=this.flares
    halo.scale.setScalar(1.4+light*.71)
    flare.scale.set(3.8+light*1.9,.09+light*.064,1)
    halo.material.opacity=light*.74
    flare.material.opacity=light*1.28
    // The same local lights that illuminate hulls after an impact cast
    // a blue reflection across the ship as it crosses the portal.
    const lamp=rays.localLights.value.at(-1)
    lamp.set(g.x,1.4,g.z,1+open*(4+light*6))
    rays.lightTint.value.at(-1).setRGB(.12,.83,1.62)
  }
}
