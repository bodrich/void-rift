import * as T from 'three'

// Scene-linear HDR composite. The five filtered levels give glints a narrow
// core and a broad halo. A separate horizontal tap catches bright engines.
const screen=`varying vec2 v;
void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`
export function lens(renderer,w,h) {
  const make=(x,y,depthBuffer=false)=>new T.WebGLRenderTarget(x,y,{depthBuffer,type:T.HalfFloatType,samples:depthBuffer?4:0})
  const main=make(w,h,true)
  const camera=new T.Camera(),quad=new T.Mesh(new T.PlaneGeometry(2,2))
  quad.frustumCulled=false
  const pass=(uniforms,fragmentShader)=>new T.ShaderMaterial({uniforms,vertexShader:screen,fragmentShader:'varying vec2 v;\n'+fragmentShader,depthTest:false,depthWrite:false})
  const blur=pass({source:{value:null},delta:{value:new T.Vector2()},first:{value:0}},`
  uniform sampler2D source;
  uniform vec2 delta;
  uniform float first;
  vec3 tap(float x,float y){
    vec3 c=max(vec3(0.),texture2D(source,v+delta*vec2(x,y)).rgb);
    float hot=max(c.r,max(c.g,c.b));
    return mix(c,min(c,vec3(11.))*smoothstep(.44,1.5,hot),first);
  }
  void main(){
    vec3 c=4.*tap(0.,0.)+2.*(tap(-1.,0.)+tap(1.,0.)+tap(0.,-1.)+tap(0.,1.));
    c+=tap(1.,1.)+tap(1.,-1.)+tap(-1.,1.)+tap(-1.,-1.);
    gl_FragColor=vec4(c/16.,1.);
  }`)
  const levels=Array.from({length:6},(_,i)=>make(Math.ceil(w/2**(i+1)),Math.ceil(h/2**(i+1))))
  const uniforms={source:{value:main.texture},clock:{value:0},gain:{value:1},flash:{value:0}}
  levels.forEach((rt,i)=>uniforms['b'+i]={value:rt.texture})
  const grade=pass(uniforms,`
    uniform sampler2D source,b0,b1,b2,b3,b4,b5;
    uniform float clock,gain,flash;
    vec3 aces(vec3 a){return clamp(a*(2.51*a+.03)/(a*(2.43*a+.59)+.14),.0,1.);}
    void main(){
      vec2 p=v-.5;
      float rr=dot(p,p);
      vec2 chrom=p*.0018*rr;
      vec3 c=texture2D(source,v).rgb;
      c.r=texture2D(source,v+chrom).r;
      c.b=texture2D(source,v-chrom).b;
      vec3 halo=.17*texture2D(b0,v).rgb+.18*texture2D(b1,v).rgb+.2*texture2D(b2,v).rgb+
        .25*texture2D(b3,v).rgb+.30*texture2D(b4,v).rgb+.29*texture2D(b5,v).rgb;
      vec3 flair=vec3(0.);
      for(int i=1;i<=13;i++){
        vec2 d=vec2(float(i*i)*.00078,0.);
        flair+=(texture2D(b1,v-d).rgb+texture2D(b1,v+d).rgb)*(.014-.00097*float(i));
      }
      c+=(halo+flair*vec3(.72,.93,1.23))*.78;
      c+=(.35*halo+.03)*flash;
      c*=gain*(1.-smoothstep(.054,.55,rr)*.69);
      c=aces(max(vec3(0.),c*vec3(.87,.93,1.02)-vec3(.009,.011,.025))*.91);
      c=pow(c,vec3(.495));
      c=mix(vec3(dot(c,vec3(.24,.63,.13))),c,1.115);
      c+=vec3(.009,.014,.035);
      float grain=fract(52.982*fract(dot(gl_FragCoord.xy+clock,vec2(.06711,.00584))));
      gl_FragColor=vec4(c+(grain-.5)*.016,1.);
    }`)
  return (scene,cam,t,gain=1,flash=0)=>{
    renderer.setRenderTarget(main)
    renderer.render(scene,cam)
    let src=main
    quad.material=blur
    for(const rt of levels){
      blur.uniforms.first.value=+(src===main)
      blur.uniforms.source.value=src.texture
      blur.uniforms.delta.value.set(1.18/src.width,1.18/src.height)
      renderer.setRenderTarget(rt)
      renderer.render(quad,camera)
      src=rt
    }
    uniforms.clock.value=t*157.65
    uniforms.gain.value=gain
    uniforms.flash.value=flash
    renderer.setRenderTarget(null)
    quad.material=grade
    renderer.render(quad,camera)
  }
}
