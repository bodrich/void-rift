import * as T from 'three'
import {lighting,lightShader} from './lighting.js'
import {fracture} from './fracture.js'
import {hullGeometry,reserveWreck,wreckGeometry} from './hulls.js'
import {noiseVolume} from './noise.js'

// Each section tumbles about its own centre while the wreck as a whole
// retains its pre-impact linear velocity.
const vertexShader=`
  attribute vec4 paint,assembly;
  attribute float fixture;
  uniform float missing[15];
  uniform sampler2D front;
  uniform float age,seed,stepTime;
  uniform vec3 breach;
  uniform vec4 reactor;
  varying vec3 base,local,nWorld,vEye,toCore;
  varying float heat,ember,power;
  vec3 rotatePart(vec3 p,vec3 axis,float angle){
    float c=cos(angle),s=sin(angle);
    return p*c+cross(axis,p)*s+axis*dot(p,axis)*(1.-c);
  }
  void main(){
    if(missing[int(fixture)]>.5){gl_Position=vec4(2.,2.,2.,1.);return;}
    float id=assembly.w*87.+seed;
    vec3 roll=fract(sin(vec3(1.45,1.97,3.73)*id)*3951.4);
    vec3 axis=normalize(roll-.5);
    float steps=texture2D(front,assembly.xz/16.+.5).r*255.;
    bool cold=steps>254.;
    float wave=age-(cold?reactor.w+.035:steps*stepTime);
    float rib=step(.29,abs(assembly.x))*step(abs(assembly.z-breach.z),1.35);
    float t=max(wave-.024-.094*roll.z,0.);
    float kick=max(0.,min(t,age-reactor.w));
    float turn=(.62*t+.61*kick)*mix(.39+roll.x*3.87,1.51,rib);
    vec3 pivot=assembly.xyz;
    vec3 radial=normalize(pivot+axis*1.31);
    vec3 drift=radial*(2.29+roll.z*5.26)*(.42*t+.72*kick);
    drift.x+=sign(pivot.x)*smoothstep(0.,.48,t)*.83;
    drift.y+=t*(roll.x-.52)*1.68+rib*1.52*sin(min(t*3.2,3.14));
    float shrink=1.-smoothstep(3.+roll.y*2.,6.6,age);
    vec3 p=pivot+drift+rotatePart(position-pivot,axis,turn)*shrink;
    local=position;
    nWorld=normalize(mat3(modelMatrix)*rotatePart(normal,axis,turn));
    vEye=cameraPosition-(modelMatrix*vec4(p,1.)).xyz;
    toCore=mat3(modelMatrix)*(reactor.xyz-p);
    float flicker=1.+.087*sin(id+age*21.)+.059*sin(age*37.+id*3.);
    // Running lights go out as the wave arrives, before the plate separates.
    power=1.-smoothstep(-.065,.038,wave);
    ember=paint.a==1.||paint.a==4.?1.:0.;
    heat=(1.-power)*exp(-t*(.68+roll.y*2.25))*(.33+roll.x*1.14)*flicker;
    heat*=cold?.19:mix(1.,.43,rib);
    base=paint.rgb*mix(.65,1.,power);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }`
const fragmentShader=lightShader+`
  uniform highp sampler3D field;
  uniform float age;
  uniform vec4 reactor;
  varying vec3 base,local,nWorld,vEye,toCore;
  varying float heat,ember,power;
  void main(){
    vec3 eye=normalize(vEye);
    vec3 n=normalize(nWorld);
    if(dot(n,eye)<0.)n=-n;
    vec3 sun=fromStar(cameraPosition-vEye);
    float lit=max(0.,dot(n,sun));
    float fresnel=pow(1.-clamp(dot(n,eye),0.,1.),3.);
    float sheen=pow(max(0.,dot(reflect(-eye,n),sun)),31.);
    float sky=.5+.5*n.y;
    vec3 light=base*(voidLight()*1.5+lit*directSun()+sky*(.17+.48*power));
    light+=planetBounce()*fresnel*.53+vec3(.54,.63,.75)*sheen+base*ember*power;
    // The inward faces catch the flash. Outward faces cut dark silhouettes
    // against it, with a longer-lived molten rim on torn metal.
    float t=age-reactor.w;
    float d2=dot(toCore,toCore);
    vec3 L=toCore*inversesqrt(.001+d2);
    float reflected=pow(max(0.,dot(reflect(-eye,n),L)),12.);
    float pulse=smoothstep(-.095,.012,t)*exp(-max(0.,t)*3.6);
    float facing=max(0.,dot(n,L));
    light+=pulse*vec3(2.42,1.14,.38)*(.09+facing*(.24+base)+reflected+.38*fresnel)/(1.+.25*d2);
    float spot=texture(field,local*.16).r;
    float cleft=texture(field,local*.47+spot*.08).r;
    float seam=1.-smoothstep(.012,.087,abs(spot+.25*cleft-.62));
    float temp=heat*(.086+.71*seam*cleft+.55*fresnel+ember*.4+.49*facing);
    light+=vec3(1.72,.22,.027)*temp+vec3(.69,.82,.29)*temp*temp;
    gl_FragColor=vec4(light,1.);
  }`

export class Wreckage extends T.Group {
  index=0
  destroy(v,origin=new T.Vector3(),mesh,offset=0){
    // Prefer an expired wreck, so repeated single losses reuse a front
    // texture immediately, even when several pool slots have never been used.
    const free=this.children.findIndex(m=>!m.visible)
    const index=free>=0?free:this.children.length<8?this.children.length:this.index
    let body=this.children[index]
    const hull=mesh?.geometry??hullGeometry(v.kind,v.classId?v:v.loadout)
    const {wave,vents,size,reactor,stepTime}=fracture(hull,origin,v.scale)
    const geo=v.kind==='scout'&&v.scale<.75?hull:wreckGeometry(hull,v.scale)
    const release=reserveWreck(hull)
    if(!body){
      body=new T.Mesh(geo,new T.ShaderMaterial({
        vertexShader,fragmentShader,side:T.DoubleSide,
        uniforms:{...lighting,front:{value:new T.DataTexture(wave,size,size,T.RedFormat)},field:{value:noiseVolume()},
          reactor:{value:new T.Vector4()},stepTime:{value:0},
          missing:{value:new Float32Array(15)},breach:{value:new T.Vector3()},age:{value:0},seed:{value:0}}
      }))
      body.frustumCulled=false
      this.add(body)
    }
    this.index=(index+1)%8
    body.userData.release?.()
    const {front,missing}=body.material.uniforms
    front.value.image.data=wave
    front.value.needsUpdate=true
    missing.value.fill(0)
    const parts=[...v.engines??[],...v.rcs??[]]
    parts.forEach((p,i)=>{if(p.hp<=0)missing.value[i+1]=1})
    body.geometry=geo
    body.scale.setScalar(v.scale)
    body.rotation.set(v.pitch,v.angle+Math.PI,v.bank,'YXZ')
    body.position.set(v.x,0,v.z)
    body.material.uniforms.breach.value.copy(origin)
    body.material.uniforms.reactor.value.set(reactor.local.x,reactor.local.y,reactor.local.z,reactor.delay)
    body.material.uniforms.stepTime.value=stepTime
    body.material.uniforms.age.value=-offset
    body.material.uniforms.seed.value=Math.random()*63
    body.userData={vx:v.vx,vz:v.vz,release}
    body.visible=true
    return {vents,reactor}
  }
  update(dt){
    for(const m of this.children)if(m.visible){
      const {age}=m.material.uniforms
      age.value+=dt
      const step=Math.max(0,Math.min(dt,age.value))
      m.position.x+=m.userData.vx*step
      m.position.z+=m.userData.vz*step
      m.visible=age.value<6.6
      if(!m.visible)m.userData.release()
    }
  }
  reset(){for(const m of this.children){m.visible=false;m.userData.release()}}
}
