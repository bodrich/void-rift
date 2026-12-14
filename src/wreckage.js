import * as T from 'three'
import {lighting,lightShader} from './lighting.js'
import {fracture} from './fracture.js'
import {hullGeometry,reserveWreck,wreckGeometry} from './hulls.js'

// Each section tumbles about its own centre while the wreck as a whole
// retains its pre-impact linear velocity.
const vertexShader=`
  attribute vec4 paint,assembly;
  attribute float fixture;
  uniform float missing[15];
  uniform sampler2D front;
  uniform float age,seed;
  uniform vec3 breach;
  varying vec3 base,local,nWorld,vEye;
  varying float heat,ember;
  vec3 rotatePart(vec3 p,vec3 axis,float angle){
    float c=cos(angle),s=sin(angle);
    return p*c+cross(axis,p)*s+axis*dot(p,axis)*(1.-c);
  }
  void main(){
    if(missing[int(fixture)]>.5){gl_Position=vec4(2.,2.,2.,1.);return;}
    float id=assembly.w*87.+seed;
    vec3 roll=fract(sin(vec3(1.45,1.97,3.73)*id)*3951.4);
    vec3 axis=normalize(roll-.5);
    float scale=length(modelMatrix[0].xyz);
    float steps=texture2D(front,assembly.xz/16.+.5).r*255.;
    bool cold=steps>254.;
    float wave=age-(cold?.31:steps*scale*.02275);
    float rib=step(.29,abs(assembly.x))*step(abs(assembly.z-breach.z),1.35);
    float t=max(wave-.094*roll.z,0.);
    float turn=t*mix(.39+roll.x*3.87,1.51,rib);
    vec3 pivot=assembly.xyz;
    vec3 radial=normalize(pivot+axis*1.31);
    vec3 drift=radial*(2.29+roll.z*5.26)*t;
    drift.x+=sign(pivot.x)*smoothstep(0.,.48,t)*.83;
    drift.y+=t*(roll.x-.52)*1.68+rib*1.52*sin(min(t*3.2,3.14));
    float shrink=1.-smoothstep(3.+roll.y*2.,6.6,age);
    vec3 p=pivot+drift+rotatePart(position-pivot,axis,turn)*shrink;
    local=position;
    nWorld=normalize(mat3(modelMatrix)*rotatePart(normal,axis,turn));
    vEye=cameraPosition-(modelMatrix*vec4(p,1.)).xyz;
    float flicker=1.+.087*sin(id+age*21.)+.059*sin(age*37.+id*3.);
    ember=paint.a==1.?1.:0.;
    heat=exp(-t*(.857+roll.y*1.23))*(.39+roll.x*1.05)*flicker;
    heat*=smoothstep(-.09,.031,wave)+.21*exp(-abs(wave-.04)*6.);
    heat*=cold?0.:mix(1.,.18,rib)*exp(-.81*t*t);
    base=paint.rgb*mix(.73,.31,ember);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }`
const fragmentShader=lightShader+`
  varying vec3 base,local,nWorld,vEye;
  varying float heat,ember;
  void main(){
    vec3 eye=normalize(vEye);
    vec3 n=normalize(nWorld);
    if(dot(n,eye)<0.)n=-n;
    vec3 sun=fromStar(cameraPosition-vEye);
    float lit=max(0.,dot(n,sun));
    float fresnel=pow(1.-clamp(dot(n,eye),0.,1.),3.);
    float sheen=pow(max(0.,dot(reflect(-eye,n),sun)),31.);
    vec3 light=base*(voidLight()*1.5+lit*directSun());
    light+=vec3(.13,.26,.47)*fresnel+vec3(.54,.63,.75)*sheen;
    // Broken panel edges stay incandescent longer than the shielded faces.
    vec3 q=local*8.4;
    float crack=abs(sin(q.z+q.x*.47+.58*sin(q.y+q.x*2.)));
    float seam=1.-smoothstep(.02,.18,crack);
    float temp=heat*(.36+.81*seam+.46*fresnel+ember*.31);
    light+=vec3(1.57,.196,.034)*temp+vec3(.55,.71,.21)*temp*temp;
    light+=base*ember*heat;
    gl_FragColor=vec4(light,1.);
  }`

export class Wreckage extends T.Group {
  index=0
  destroy(v,origin=new T.Vector3(),mesh){
    // Prefer an expired wreck, so repeated single losses reuse a front
    // texture immediately, even when several pool slots have never been used.
    const free=this.children.findIndex(m=>!m.visible)
    const index=free>=0?free:this.children.length<8?this.children.length:this.index
    let body=this.children[index]
    const hull=mesh?.geometry??hullGeometry(v.kind,v.classId?v:v.loadout)
    const {wave,vents,size}=fracture(hull,origin,v.scale)
    const geo=wreckGeometry(hull,v.scale)
    const release=reserveWreck(hull)
    if(!body){
      body=new T.Mesh(geo,new T.ShaderMaterial({
        vertexShader,fragmentShader,side:T.DoubleSide,
        uniforms:{...lighting,front:{value:new T.DataTexture(wave,size,size,T.RedFormat)},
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
    body.material.uniforms.age.value=0
    body.material.uniforms.seed.value=Math.random()*63
    body.userData={vx:v.vx,vz:v.vz,release}
    body.visible=true
    return vents
  }
  update(dt){
    for(const m of this.children)if(m.visible){
      const {age}=m.material.uniforms
      age.value+=dt
      m.position.x+=m.userData.vx*dt
      m.position.z+=m.userData.vz*dt
      m.visible=age.value<6.6
      if(!m.visible)m.userData.release()
    }
  }
  reset(){for(const m of this.children){m.visible=false;m.userData.release()}}
}
