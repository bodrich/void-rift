import {particleDepth,PARTICLE_LAYER} from './soft-depth.js'
import {rupture} from './rupture.js'
import * as T from 'three'
import {rayState} from './rays.js'
import {Detonations} from './detonation.js'
import {illumination} from './hulls.js'
import {Wreckage} from './wreckage.js'
import {toWorld} from './shield.js'
import {Breakaway,partVector} from './breakaway.js'
import {Streams} from './streams.js'
import {Impacts} from './impacts.js'

const beam=new T.PlaneGeometry(1,1)
const ribbon=new T.PlaneGeometry(1,1,16,1)
const block=new T.BoxGeometry(1,1,1)
const add={transparent:true,blending:T.AdditiveBlending,depthWrite:false}
const energyVs=`
  varying vec3 n,viewN,toEye;
  void main(){
    n=normal;
    vec4 view=modelViewMatrix*vec4(position,1.);
    viewN=normalMatrix*normal;
    toEye=-view.xyz;
    gl_Position=projectionMatrix*view;
  }`
// A narrow hot core, a softer ion wake and a pair of rotating filaments
// share the same perspective-correct quad extending back along the shot.
const projectileVs=`
  varying vec2 coord;
  uniform vec3 velocity;
  uniform float width,span,lift;
  uniform bool curved;
  uniform vec3 path[17];
  varying float cap;
  void main(){
    vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);
    vec3 dir=normalize(mat3(viewMatrix)*velocity);
    vec2 right=normalize(vec2(dir.y,-dir.x)+vec2(.00001));
    float offset=mix(-width*.52,span,uv.x);
    if(curved){
      int index=int(uv.x*16.+.5);
      vec3 v=mat3(viewMatrix)*(path[max(index-1,0)]-path[min(index+1,16)]);
      right=normalize(vec2(v.y,-v.x)+vec2(.00001));
      p.xyz=(viewMatrix*vec4(path[index],1.)).xyz;
    }else p.xyz-=offset*dir;
    float at=clamp(offset/max(.01,span),0.,1.);
    p.xyz+=mat3(viewMatrix)*vec3(0.,lift*4.*at*(1.-at),0.);
    cap=offset/width;
    p.xy+=right*(uv.y-.5)*width;
    gl_Position=projectionMatrix*p;
    coord=vec2(offset/max(.01,span),uv.y);
  }`
const projectileFs=`
  varying vec2 coord;
  uniform vec3 tint;
  uniform float charge,age,fade,solid;
  varying float cap;
  void main(){
    float u=max(0.,coord.x), v=coord.y*2.-1.;
    float aa=clamp(fwidth(v)*.55,.012,.145);
    float r=length(vec2(v,min(0.,cap)*1.24));
    float t=age*21.;
    if(solid>.5){
      float d=max(aa,.119);
      float hot=exp(-r*r/(d*d))*min(1.,.119/d);
      float haze=exp(-abs(v)*5.6);
      float tail=(1.-smoothstep(.11,1.,u))*(1.-fade);
      float f=solid>1.5?.83+.24*sin(t*2.8+u*64.):1.;
      vec3 col=tint*(.59*haze+hot*1.42)*f+vec3(1.,.83,.56)*hot*exp(-u*8.);
      gl_FragColor=vec4(col*tail,.45*haze*tail);
      return;
    }
    float head=exp(-u*8.);
    float width=(.052+.033*head+.047*charge)*(1.-.64*u);
    float core=exp(-pow(r/max(aa,width),2.))*min(1.,width/aa);
    float wave=24.*u-t+sin(13.*u+t*.67)+.15*sin(93.*u-t);
    float knot=exp(-abs(u-.16-.047*sin(t)) *20.);
    float arc=exp(-abs(u-.36)*10.);
    float flow=.49+.31*sin(73.*u+t*1.2)+.2*sin(137.*u-t*.93);
    float flare=smoothstep(0.,.087,u)*(1.-u)*(.201+.41*charge);
    float bend=sin(wave)*flare;
    float strand=exp(-abs(v-bend)/max(.025,aa))
      +.62*exp(-abs(v+sin(wave*1.21-t)*flare)/max(.017,aa));
    float ripple=.54+.46*sin(37.*u-t*3.+sin(t+u*23.)*2.);
    vec3 hot=mix(tint,vec3(1.,1.,.98),.92);
    vec3 edge=mix(tint,vec3(.025,1.07,1.16),step(tint.r,.1)*.7);
    float tail=1.-smoothstep(.29,1.,u+fade*.69);
    float wake=exp(-r*7.8)*(.84+.27*ripple+.43*head);
    vec3 c=tint*wake+edge*exp(-r*16.)*.77;
    c+=edge*strand*(.33+.54*charge)*(.17+ripple)*smoothstep(.0,.068,u);
    c+=hot*core*(1.16+head*1.82+.69*knot);
    c+=tint*(.28+.48*flow)*arc*exp(-abs(r-.23-.061*sin(wave*2.4))*17.);
    c+=tint*.21*exp(-abs(v)*3.93-u*3.6)*(knot+head);
    c+=tint*.21*exp(-r*r*5.4-u*7.);
    float bow=abs(r-.37*exp(-u*22.));
    c+=edge*.39*exp(-bow*24.-u*16.+min(0.,cap)*12.);
    c*=1.-smoothstep(.38,.51,-cap);
    // Integrate the leading edge over a short exposure, preserving a
    // narrow blue crest at the transition into the ionised wake.
    c+=edge*.38*exp(-v*v*13.-u*39.+min(0.,cap)*7.);
    // Absorption in the sheath preserves the two sides of the bolt when
    // projected over the planet's bright limb. Add emission in HDR.
    float sheath=.71*exp(-r*r*10.)+.12*exp(-r*r*3.);
    float trans=tail*(1.-fade)*(1.-fade*.77)*(1.-smoothstep(.36,.5,-cap));
    vec3 ion=mix(tint,vec3(.031,.086,1.31),.54*step(tint.r,.1));
    c+=ion*.53*exp(-r*r*25.)*(.58+.48*flow+.36*head);
    c+=tint*.43*exp(-r*r*8.-abs(u-.049)*18.);
    gl_FragColor=vec4(c*trans,sheath*trans);
  }`
// The charged shot has a molten core and two precessing arcs. A shared
// spherical shell keeps the arcs attached as the camera orbits the battle.
const coreShape=new T.SphereGeometry(.34,24,16)
const coreFs=`
  varying vec3 n,viewN,toEye;
  uniform float age;
  void main(){
    vec3 d=normalize(n);
    float eye=max(0.,dot(normalize(viewN),normalize(toEye)));
    float phi=age*14.;
    float a=dot(d,vec3(cos(phi),.57,sin(phi)));
    float b=dot(d,vec3(cos(phi*1.33),sin(phi*1.33),-.28));
    float arc=exp(-abs(a)*12.)+exp(-abs(b)*19.);
    float core=smoothstep(.38,1.,eye);
    vec3 glow=vec3(1.32,.38,.025)*(core+.69*arc+.51*pow(max(0.,1.-eye),4.));
    glow+=vec3(1.,.86,.51)*core*core;
    gl_FragColor=vec4(glow,1.);
  }`

// A dark metal silhouette inside the motor glow remains visible in close-ups.
const rocketShape=new T.LatheGeometry([
  [0,-.28],[.077,-.28],[.068,-.22],[.087,-.15],[.087,.104],[.068,.177],[0,.328]
].map(([x,y])=>new T.Vector2(x,y)),12).rotateX(Math.PI/2)
const rocketFinish=new T.ShaderMaterial({
  vertexShader:energyVs,
  fragmentShader:`
    varying vec3 n,viewN,toEye;
    void main(){
      float key=.31+.72*max(0.,dot(normalize(viewN),vec3(.5,.73,.46)));
      vec3 base=n.z>.2?vec3(.92,.26,.069):vec3(.59,.63,.71);
      gl_FragColor=vec4(base*key,1.);
    }`
})
const history=new WeakMap()
// Record the actual accelerated flight path, independently of the current
// motor orientation. Photo renders do not advance or straighten the trail.
function exhaustTrail(shot,path){
  let track=history.get(shot)
  if(!track){
    track=[]
    history.set(shot,track)
  }
  if(!track.length||shot.age>track[0].age){
    track.unshift({x:shot.x,y:shot.height,z:shot.z,age:shot.age})
    if(track.length>17)track.pop()
  }
  for(let i=0;i<17;i++)path[i].copy(track[Math.min(i,track.length-1)])
}
function tracer(map){
  const m=new T.Mesh(ribbon,new T.ShaderMaterial({
    transparent:true,depthWrite:false,premultipliedAlpha:true,vertexShader:projectileVs,fragmentShader:projectileFs,
    side:T.DoubleSide,forceSinglePass:true,
    uniforms:{path:{value:Array.from({length:17},()=>new T.Vector3())},curved:{value:false},solid:{value:0},
      tint:{value:new T.Color()},velocity:{value:new T.Vector3()},width:{value:1},span:{value:2},lift:{value:0},charge:{value:0},fade:{value:0},age:{value:0}}
  }))
  const sprite=new T.Sprite(new T.SpriteMaterial({...add,map}))
  const core=new T.Mesh(coreShape,new T.ShaderMaterial({
    ...add,vertexShader:energyVs,fragmentShader:coreFs,uniforms:{age:m.material.uniforms.age}
  }))
  m.add(sprite,core,new T.Mesh(rocketShape,rocketFinish))
  m.frustumCulled=false
  return m
}


// Directional sparks, muzzle flashes and thin equatorial shock fronts. The
// ring buffer only uploads fresh particle attributes on eventful frames.
const capacity=3584
const sparkVs=`
  attribute vec4 launch,travel,style;
  uniform float time;
  varying vec2 coord;
  varying vec3 shade;
  varying float typeId,phase;
  void main(){
    typeId=style.a;
    shade=style.rgb;
    coord=uv*2.-1.;
    float dt=time-launch.w;
    phase=dt/max(travel.w,.001);
    if(dt<0.||dt>=travel.w){
      gl_Position=vec4(2.,2.,2.,1.);
      return;
    }
    float t=phase;
    vec4 p=modelViewMatrix*vec4(launch.xyz,1.);
    if(typeId>4.5){
      vec3 v=mat3(modelViewMatrix)*travel.xyz;
      float d=exp(-dt*1.26);
      p.xyz+=v*(1.-d)/1.26;
      float size=typeId>5.5?.29:.711;
      size*=.68+.45*fract(launch.w*181.);
      vec2 dir=normalize(v.xy+vec2(.0001));
      float pull=min(1.36,length(v.xy)*.068)*d;
      p.xy+=dir*coord.x*(1.+pull)*size+vec2(dir.y,-dir.x)*coord.y*size;
    }else if(typeId>3.5){
      // The diffraction streak and corona share a camera-facing quad.
      p.xy+=coord*travel.x*vec2(4.26,1.92)*(.83+.43*t);
      p.z+=.08;
    }else if(typeId>2.5){
      vec3 v=mat3(modelViewMatrix)*travel.xyz;
      float speed=length(v.xy);
      vec2 along=normalize(v.xy+vec2(.0001));
      float drag=exp(-1.7*dt);
      p.xyz+=v*(1.-drag)/1.7;
      float pixel=max(.012,-p.z*.00118);
      float len=min(.049,dt)*speed*drag*(.44+smoothstep(7.,24.,speed));
      float radius=max(.042,pixel*1.66)*(1.-.5*t);
      p.xy+=along*((coord.x-1.)*len*.5+coord.x*radius);
      p.xy+=vec2(along.y,-along.x)*coord.y*radius*1.67;
    }else if(typeId>1.5){
      // Expand in world space. Hulls and asteroids occlude the far edge.
      float radius=travel.x*(.046+1.-pow(max(0.,1.-t),2.13));
      p+=modelViewMatrix*vec4(coord.x,0.,coord.y,0.)*radius;
    }else if(typeId>.5){
      p.xy+=coord*travel.xy*(.78+.52*t);
    }else{
      vec3 v=mat3(modelViewMatrix)*travel.xyz;
      float drag=1.-exp(-dt*1.47);
      p.xyz+=v*(drag/1.47);
      vec2 tangent=normalize(v.xy+vec2(.0001));
      float along=min(.084,dt)*(1.-drag);
      float width=clamp(.017+length(v.xy)*.0032,.023,.097);
      float projected=max(.015,-p.z*.00151);
      p.xy+=tangent*coord.x*(max(projected*1.7,width)+length(v.xy)*along);
      p.xy+=vec2(tangent.y,-tangent.x)*coord.y*max(width,projected);
    }
    gl_Position=projectionMatrix*p;
  }`
const sparkFs=`
  ${particleDepth}
  varying vec2 coord;
  varying vec3 shade;
  varying float typeId,phase;
  void main(){
    float gap=surfaceGap();
    if(gap<=0.)discard;
    float t=phase;
    vec3 color;
    if(typeId>4.5){
      float r2=dot(coord,coord);
      float beat=.8+.18*sin(27.*t+shade.b*4.3);
      float core=exp(-r2*104.);
      float mantle=exp(-r2*24.);
      float halo=exp(-r2*6.);
      float pressure=(1.-smoothstep(.16,.96,t))*beat;
      color=shade*(halo*.231+mantle*.567+core*.68);
      color+=vec3(1.35,1.58,1.71)*core;
      color*=pressure;
    }else if(typeId>3.5){
      vec2 p=coord*vec2(2.21875,1.);
      float r=length(p);
      float front=exp(-t*4.8);
      float spike=exp(-abs(p.y)*113.-abs(p.x)*1.81);
      float phi=atan(p.y,p.x)+shade.g;
      float rays=pow(abs(cos(phi*4.)),44.)*.63+pow(abs(cos(phi*7.)),91.)*.44;
      float corona=exp(-r*5.8)*(.52+rays);
      float core=exp(-r*r*126.);
      color=shade*(spike*.87+corona*1.21)*front;
      color+=vec3(1.,.96,.81)*core*2.3*exp(-t*6.);
      color+=shade*exp(-r*r*12.)*.28*pow(1.-t,2.);
    }else if(typeId>2.5){
      float u=coord.x;
      float crossTrack=coord.y/(.36+.19*u);
      float head=exp(-abs(u-.72)*7.);
      float core=exp(-crossTrack*crossTrack*4.);
      float tail=(.5+.5*u)*(1.-smoothstep(.7,1.,u));
      vec3 hot=mix(shade,vec3(1.82,1.63,1.39),head*(1.-t));
      if(shade.b<.5)hot.gb*=1.-smoothstep(.19,.86,t);
      color=(hot*core*(1.25+head)+shade*.31*exp(-coord.y*coord.y*5.))*tail;
      color*=(1.-t)*(.82+.18*sin(t*18.));
    }else if(typeId>1.5){
      float r=length(coord);
      float a=atan(coord.y,coord.x);
      float variation=sin(a*19.+t*7.)*.003+sin(a*57.-t*12.)*.002;
      float ring=r-.91+variation;
      float irregular=.71+.18*sin(a*13.+t*3.)+.11*cos(a*41.);
      float edge=exp(-abs(ring)*min(215.,1.44/max(.001,fwidth(r))));
      float haze=exp(-abs(ring+.038)*27.);
      float echo=exp(-abs(ring+.14+.023*t)*153.);
      color=shade*irregular*(1.36*edge+.41*haze+.25*echo)*(1.-smoothstep(.15,1.,t));
    }else if(typeId>.5){
      float r=dot(coord,coord);
      float radial=exp(-r*9.);
      float flare=exp(-abs(coord.y)*73.-abs(coord.x)*3.8);
      color=shade*(radial*.68+flare*.94)+vec3(1.,.94,.8)*exp(-r*92.);
      color*=pow(max(0.,1.-t),1.4);
    }else{
      float along=1.-coord.x*coord.x;
      float transverse=exp(-coord.y*coord.y*7.);
      float core=exp(-abs(coord.y)*14.);
      float brightness=(.82+coord.x*.43)*along;
      color=(shade*transverse*1.47+vec3(1.,.87,.63)*core)*brightness;
      color*=(1.-t)*(.81+.19*sin(t*17.));
    }
    // A hard contact core and sharply focused splinters survive the
    // fade. Wider dust and halo lobes disappear gently at the surface.
    float soft=typeId>4.5?.29:typeId>3.5?.48:typeId>.5&&typeId<1.5?.27:0.;
    if(soft>0.)color*=mix(1.,smoothstep(0.,soft,gap),smoothstep(.036,.34,length(coord)));
    gl_FragColor=vec4(color,1.);
  }`

const ice=[.055,.66,1.42],orange=[1.72,.42,.053],ruby=[1.44,.056,.084],gold=[1.52,.86,.32]
class Flares extends T.Mesh{
  first=0
  until=0
  dirty=false
  constructor(){
    const geo=new T.InstancedBufferGeometry()
    geo.setIndex(beam.index)
    geo.setAttribute('position',beam.attributes.position)
    geo.setAttribute('uv',beam.attributes.uv)
    for(const key of ['launch','travel','style']){
      geo.setAttribute(key,new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage))
    }
    geo.instanceCount=0
    super(geo,new T.ShaderMaterial({
      ...add,vertexShader:sparkVs,fragmentShader:sparkFs,uniforms:{time:{value:0}},
      side:T.DoubleSide,forceSinglePass:true
    }))
    this.frustumCulled=false
    this.visible=false
    this.renderOrder=3
  }
  put(kind,time,p,tint,life,x,y=0,z=0){
    const {launch,travel,style}=this.geometry.attributes
    const i=this.first
    launch.setXYZW(i,p.x,p.height??.14,p.z,time)
    travel.setXYZW(i,x,y,z,life)
    style.setXYZW(i,...tint,kind)
    this.first=(i+1)%capacity
    this.geometry.instanceCount=Math.max(i+1,this.geometry.instanceCount)
    this.until=Math.max(this.until,time+life)
    this.dirty=true
  }
  spray(time,p,count,tint,speed,duration,bias=0){
    // Hits throw a fan back towards the incoming bolt. Wider, hotter jets
    // split out of the main blast at slightly different times.
    const random=Math.random
    const heading=Math.atan2(p.vz||0,p.vx||0)
    for(let i=0;i<count;i++){
      const t=random()
      const magnitude=(.24+.76*t)*speed
      const angle=heading+(bias<0?Math.PI:0)+(random()-.5)*Math.PI*(2.-1.6*Math.abs(bias))
      const spread=(random()-.45)*(.79-Math.abs(bias)*.43)
      const lift=spread*magnitude
      const velocity=Math.sqrt(magnitude*magnitude-lift*lift)
      this.put(0,time+random()*.058,p,random()<.15?gold:tint,duration*(.24+.76*random()),
        velocity*Math.cos(angle),lift,velocity*Math.sin(angle))
    }
  }
  reset(){
    this.until=this.first=this.geometry.instanceCount=0
    this.visible=false
  }
  advance(time){
    if(time>this.until){this.reset();return}
    this.visible=this.geometry.instanceCount>0
    if(this.dirty){
      for(const key of ['launch','travel','style'])this.geometry.attributes[key].needsUpdate=true
      this.dirty=false
    }
    this.material.uniforms.time.value=time
  }
}

// Persistent 3D scorch bursts. Static geometry is shared across the pool.
export class Ordnance extends T.Group {
  blasts=new Detonations()
  wreckage=new Wreckage()
  flares=new Flares()
  streams=new Streams()
  breakaway=new Breakaway()
  impacts=new Impacts()
  tails=[]
  tracers=[]
  shards=[]
  elapsed=0
  constructor(tex){
    super()
    this.tex=tex
    this.cloud=new T.InstancedMesh(block,new T.MeshStandardMaterial({color:0xffffff,roughness:.64}),320)
    this.cloud.frustumCulled=false
    this.cloud.count=0
    this.add(this.cloud,this.blasts,this.wreckage,this.flares,this.impacts.flakes,this.streams,this.breakaway)
  }
  useDepth(optics){
    optics.particles=this
    const depth={sceneDepth:{value:optics.frame.depthTexture},invFrame:{value:optics.pixel},nearFar:{value:optics.clipRange}}
    this.blasts.depth=depth
    Object.assign(this.flares.material.uniforms,depth)
    this.flares.layers.set(PARTICLE_LAYER)
  }
  clear(){
    this.blasts.clearBursts()
    this.wreckage.reset()
    this.streams.update()
    this.breakaway.update(5)
    this.flares.reset()
    this.impacts.clear()
    for(const light of rayState.localLights.value)light.w=0
    this.tails.length=0
    for(const m of this.tracers)m.visible=false
    this.shards.length=0
    illumination.heat.value=0
    this.visible=false
    this.elapsed=0
  }
  emit(name,p){
    const f=this.flares,t=this.elapsed
    switch(name){
      case 'boost':
        f.put(2,t,p,ice,.42,3.45)
        f.spray(t,p,27,ice,9.81,.53)
        break
      case 'spawn':
        f.put(2,t,p,ruby,.58,3.85)
        f.put(1,t,p,ruby,.49,3.25,2.63)
        break
      case 'impact':
        // Both pilots and patrols use the actual contact on the same tick.
        this.impacts.strike(p,f,this.blasts)
        break
      case 'module': {
        const {part,target}=p
        const source=this.shipFor?.(target)
        if(source)this.breakaway.detach(target,part,source)
        const {x,y,z}=toWorld(target,partVector(part))
        const spot={x,height:y,z}
        this.blasts.ignite(spot,part.type==='rcs'?.79:1.24,.62)
        f.spray(t,spot,29,orange,10.3,.61)
        f.put(4,t,spot,gold,.19,.82)
        break
      }
      case 'muzzle': {
        const heavy=['rail','grenade','plasma','emp'].includes(p.kind)
        const multiple=['flak','swarm','salvo','gatling','bullet'].includes(p.kind)
        const hue=p.color?new T.Color(p.color).toArray():p.friend?ice:ruby
        const size=heavy?1.48:multiple?.51:p.friend?1.14:1.07
        f.put(1,t,p,hue,multiple?.073:.134,size*1.32,size)
        if(p.friend&&!multiple)f.put(4,t,p,hue,heavy?.18:.116,heavy?.95:.56)
        f.spray(t,p,heavy?17:multiple?2:7,hue,heavy?12:8,.19,.94)
        break
      }
      case 'spark': {
        const hue=p.friend?ice:ruby
        f.put(1,t,p,hue,.154,1.32,.89)
        f.spray(t,p,11,hue,7.1,.39,-.58)
        f.spray(t,p,8,orange,8.1,.58,-.13)
        break
      }
      case 'collision':
        f.spray(t,p,24,orange,7.21,.62)
        break
      case 'blast':
      case 'explosion': {
        const blast=name==='blast'
        const small=blast&&p.blast<=2.6
        const size=blast?(p.blast||5.66):p.kind==='scout'?5.11:7.05
        f.put(2,t,p,blast?[.74,.367,.106]:[.068,.129,.33],.55,size*1.13)
        f.put(1,t,p,orange,blast?.29:.147,size*1.19,size*.288)
        if(blast)f.spray(t,p,small?12:38,orange,size*2.31,.74)
        f.spray(t+.065,p,blast?14:11,gold,size*1.92,.975)
        break
      }
    }
  }
  flash(v,power){
    illumination.heat.value=power
    illumination.flashPoint.value.set(v.x,.47,v.z)
  }
  explode(v){
    rupture(v,this)
    this.flash(v,1.67)
    for(let i=0;i<21;i++){
      const a=Math.random()*Math.PI*2,s=.34+Math.random()*3.5
      if(this.shards.length>=320)this.shards.shift()
      this.shards.push({x:v.x,y:0,z:v.z,vx:Math.sin(a)*s+v.vx*.66,vz:Math.cos(a)*s+v.vz*.66,
        vy:Math.random()*4-2,size:Math.random()**2*.16+.03,ttl:2.6+Math.random()*3,age:0,spin:a})
    }
  }
  update(game){
    const dt=game.time+game.resultTime-this.elapsed
    this.elapsed=game.time+game.resultTime
    this.visible=true
    this.blasts.advance(dt)
    this.wreckage.update(dt)
    this.streams.update(game.beams)
    this.breakaway.update(dt)
    this.flares.advance(this.elapsed)
    illumination.heat.value*=Math.exp(-dt*5.9)
    const debris=this.cloud
    this.shards=this.shards.filter(s=>s.age<s.ttl)
    debris.count=this.shards.length
    const dummy=new T.Object3D(),color=new T.Color()
    for(const [i,s] of this.shards.entries()){
      s.age+=dt
      dummy.position.set(s.x+s.vx*s.age,s.y+s.vy*s.age,s.z+s.vz*s.age)
      const k=s.size*Math.min(1,s.ttl-s.age)
      dummy.scale.set(k,k*.37,k*.64)
      dummy.rotation.set(s.spin+s.age*2,s.age*s.spin,s.spin*2)
      dummy.updateMatrix()
      debris.setMatrixAt(i,dummy.matrix)
      color.setRGB(.093+Math.max(0,1-s.age*.88)*1.5,.081+Math.max(0,.36-s.age*.4),.086)
      debris.setColorAt(i,color)
    }
    debris.instanceMatrix.needsUpdate=true
    if(debris.instanceColor)debris.instanceColor.needsUpdate=true
    const lamps=rayState.localLights.value
    const shades=rayState.lightTint.value
    for(const color of shades)color.setHex(0)
    this.tails.length=0
    let count=this.impacts.advance(this.elapsed,lamps,this.tails)
    // Temporarily lend the brightest burning compartments a light. Protect
    // two slots for live projectiles even during simultaneous detonations.
    for(const burst of this.blasts.children){
      const b=burst.userData
      if(!burst.visible||b.scale<2.4||b.age>.57||count>=lamps.length-2)continue
      const p=burst.position
      lamps[count++].set(p.x,p.y+.59,p.z,1.+b.scale*(1.-b.age/.57)*1.77)
    }
    for(const b of game.beams||[]){
      if(count>=lamps.length-1)break
      shades[count].setHex(b.color)
      lamps[count++].set(b.x,b.height,b.z,.89)
      shades[count].setHex(b.color)
      lamps[count++].set(b.endX,b.endHeight,b.endZ,.96)
    }
    for(let i=count;i<lamps.length;i++){
      const v=lamps[i]
      const b=game.shots[game.shots.length-1-i+count]
      if(b){
        v.set(b.x,b.height,b.z,b.kind==='plasma'?2.48:b.friend?.97:-.86)
        if(b.color)shades[i].setHex(b.color)
      }
      else v.w=0
    }
    const n=game.shots.length
    for(let i=0;i<Math.max(n+this.tails.length,this.tracers.length);i++){
      const b=i<n?game.shots[i]:this.tails[i-n]
      if(!b){this.tracers[i].visible=false;continue}
      if(!this.tracers[i]){
        this.tracers[i]=tracer(this.tex)
        this.add(this.tracers[i])
      }
      const m=this.tracers[i],u=m.material.uniforms,tip=m.children[0]
      m.visible=true
      m.position.set(b.x,b.height,b.z)
      const heavy=b.kind==='heavy',special=b.kind==='plasma'
      const solid=['gatling','flak','bullet','grenade'].includes(b.kind)
      const rocket=['salvo','swarm','missile'].includes(b.kind)
      const missile=m.children[2]
      missile.visible=rocket&&!b.contact
      u.curved.value=missile.visible
      u.solid.value=rocket?2:solid?1:0
      if(missile.visible){
        const pitch=-Math.atan2(b.vy??0,Math.hypot(b.vx,b.vz))
        missile.rotation.set(pitch,b.angle??Math.atan2(b.vx,b.vz),0,'YXZ')
        missile.scale.setScalar(b.kind==='swarm'?.69:1)
        exhaustTrail(b,u.path.value)
      }
      const span=Math.min(Math.hypot(b.vx,b.vy??0,b.vz)*b.age,solid?2.39:special?6.7:heavy?3.2:b.friend?6.41:2.64)
      u.velocity.value.set(b.vx,b.vy??0,b.vz).normalize().multiplyScalar(span)
      if(b.contact)u.velocity.value.add(m.position).sub(b.contact)
      if(b.color)u.tint.value.setHex(b.color).multiplyScalar(solid?.92:1.24)
      else u.tint.value.setRGB(...(special?[1,.28,.024]:b.friend?[.033,.209,1.81]:[1,.042,.084]))
      m.children[1].visible=special&&!b.contact
      u.charge.value=special?1:heavy?.46:0
      u.age.value=b.age+(b.fade||0)*.134
      u.fade.value=b.fade||0
      u.width.value=solid?(b.kind==='grenade'?.99:.49):rocket?.73:special?1.98:b.kind==='emp'?1.55:heavy?1.09:b.friend?.96:.67
      u.lift.value=b.lift??(b.lane==='deck'||b.lane==='far'?Math.min(.27,span*.042):0)
      u.span.value=u.velocity.value.length()
      if(u.span.value<.001)u.velocity.value.set(0,0,1)
      tip.material.color.setHex(b.color??(special?0xff9120:b.friend?0x567aff:0xff3734))
      tip.material.opacity=b.contact?0:special?.78:1
      tip.scale.setScalar(solid?.89:rocket?1.21:special?3.21:heavy?1.95:b.friend?1.43:1.05)
    }
  }
}
