import * as T from 'three'
import {beamPower} from './afterglow.js'

// Camera-facing cross sections of a straight beam. Distances remain in
// world units, so framing a close-up never stretches the wave pattern.
const geometry=new T.PlaneGeometry(1,1,24,1)
const vertexShader=`
  varying vec2 coord;
  uniform vec3 endpoint;
  uniform float width,mode;
  void main(){
    vec3 a=modelViewMatrix[3].xyz;
    vec3 b=(viewMatrix*vec4(endpoint,1.)).xyz;
    vec3 p=mix(a,b,uv.x);
    vec2 perp=normalize(vec2(a.y-b.y,b.x-a.x)+.00001);
    float radius=width*(mode>1.5?.17+uv.x*.83:1.);
    p.xy+=perp*(uv.y-.5)*radius;
    gl_Position=projectionMatrix*vec4(p,1.);
    coord=vec2(uv.x,uv.y*2.-1.);
  }`
const fragmentShader=`
  uniform float span,age,mode,level,power,openEnd;
  uniform vec3 tint;
  varying vec2 coord;
  void main(){
    float u=coord.x,v=coord.y;
    float s=u*span;
    float track=s*5.-age*72.;
    float phase=sin(track)+.53*sin(track*2.31+v*7.);
    float end=1.-openEnd*smoothstep(.85,1.,u);
    float aa=max(.036,.47*fwidth(v));
    vec3 hot=mix(tint,vec3(1.),.82);
    vec3 col;
    if(mode>1.5){
      // Cutter jet, travelling knots and two torn edges.
      float fold=.19*phase+.074*sin(track*.64+v*4.);
      float d=abs(v-u*fold);
      float heat=.59+.24*sin(track*.91+d*9.)+.125*sin(track*2.4+v*19.);
      float fire=exp(-d*d*5.)*heat;
      float bands=exp(-abs(d-.34-.09*phase)*14.);
      float lip=exp(-abs(1.-u)*span*11.);
      col=tint*(fire*1.93+bands*.46)+hot*exp(-d*7.)*(1.49-u+lip);
    }else{
      // A brief helical ion wake around the rail, a smoother focused
      // filament that contracts and brightens as focus builds.
      bool rail=mode>.5;
      float radius=rail?.041:.16-.106*level;
      float core=exp(-v*v/max(radius*radius,aa*aa))*min(1.,radius/aa);
      float wake=exp(-abs(v)*(rail?6.8:5.6));
      float arc=exp(-abs(v-sin(track*.47)*(.21+.07*phase))*max(8.,min(1./aa,36.)));
      col=tint*(wake*(.93+.13*phase)+arc*(rail?.73:.35))+hot*core*(rail?2.71:1.53);
      col*=rail?1.:.62+.83*level;
    }
    gl_FragColor=vec4(col*power*end,1.);
  }`
function stream(){
  const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,blending:T.AdditiveBlending,
    uniforms:{tint:{value:new T.Color()},endpoint:{value:new T.Vector3()},width:{value:1},span:{value:1},
      age:{value:0},mode:{value:0},level:{value:0},power:{value:1},openEnd:{value:0}},
    vertexShader,fragmentShader
  }))
  mesh.frustumCulled=false
  return mesh
}
export class Streams extends T.Group{
  update(beams=[],time=0,marks=[]){
    while(this.children.length<beams.length)this.add(stream())
    this.children.forEach((mesh,i)=>{
      const shot=beams[i]
      mesh.visible=!!shot
      if(!shot)return
      const {kind}=shot,u=mesh.material.uniforms
      mesh.position.set(shot.x,shot.height,shot.z)
      const contact=shot.surface==='rock'&&marks.findLast(m=>m.source===shot.source&&m.rockId===shot.rockId)
      if(contact)u.endpoint.value.copy(contact.point)
      else u.endpoint.value.set(shot.endX,shot.endHeight,shot.endZ)
      u.span.value=u.endpoint.value.distanceTo(mesh.position)
      u.tint.value.setHex(shot.color)
      u.mode.value=kind==='cutter'?2:kind==='rail'?1:0
      u.level.value=shot.power
      u.width.value=kind==='cutter'?2.44:kind==='rail'?1.69:.97
      u.width.value*=shot.widthFactor??1
      u.openEnd.value=Number(shot.surface==='free'||shot.surface==='barrier')
      u.power.value=beamPower(shot,time)
      if(shot.released!==undefined)u.width.value*=.27+.73*u.power.value
      u.age.value=shot.age
    })
  }
}
