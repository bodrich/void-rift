import * as T from 'three'

// Collect the light spread from pin-sized lamps up to the broad halo from a
// burning hull. Each reduction has an overlapping footprint to keep lamps
// stable in motion. A second ladder avoids reading the texture being written.
const reduce=`
  varying vec2 coord;
  uniform sampler2D source;
  uniform vec2 stepSize;
  void main(){
    vec2 d=stepSize;
    vec3 a=texture2D(source,coord).rgb;
    vec3 b=texture2D(source,coord+d).rgb+texture2D(source,coord-d).rgb;
    vec2 crossDir=vec2(d.x,-d.y);
    b+=texture2D(source,coord+crossDir).rgb+texture2D(source,coord-crossDir).rgb;
    gl_FragColor=vec4((a*4.+b)*.125,1.);
  }`

const spread=`
  varying vec2 coord;
  uniform sampler2D source,detail;
  uniform vec2 stepSize;
  uniform float weight,sourceWeight;
  void main(){
    vec2 dx=vec2(stepSize.x,0.),dy=vec2(0.,stepSize.y);
    vec3 sum=texture2D(source,coord).rgb*4.;
    sum+=2.*(texture2D(source,coord-dx).rgb+texture2D(source,coord+dx).rgb
            +texture2D(source,coord-dy).rgb+texture2D(source,coord+dy).rgb);
    sum+=texture2D(source,coord+dx+dy).rgb+texture2D(source,coord+dx-dy).rgb
       +texture2D(source,coord-dx+dy).rgb+texture2D(source,coord-dx-dy).rgb;
    gl_FragColor=vec4(sum*(.0625*sourceWeight)+weight*texture2D(detail,coord).rgb,1.);
  }`

// A small central-weighted metering grid works entirely on the GPU. Use a
// faster iris closure than recovery, and keep the adjustment deliberately
// modest. One lamp or particle should never dim the whole sector.
const metering=`
  uniform sampler2D sensor,previous;
  uniform float elapsed;
  void main(){
    float energy=0.,weight=0.;
    for(int y=-4;y<=4;y++){
      for(int x=-7;x<=7;x++){
        vec2 q=vec2(float(x)/15.,float(y)/9.);
        float w=1.-1.63*dot(q,q);
        vec3 c=texture2D(sensor,.5+q).rgb;
        float Y=dot(c,vec3(.262,.64,.098));
        energy+=w*log(1.+4.*Y);
        weight+=w;
      }
    }
    float target=clamp(1.063-1.94*energy/weight,.766,1.056);
    float old=texture2D(previous,vec2(.5)).r;
    float k=1.-exp(-elapsed*(target<old?8.2:1.91));
    float next=old<.3?target:mix(old,target,k);
    gl_FragColor=vec4(next,0.,0.,1.);
  }`

export class Diffusion {
  constructor(type,vertexShader){
    const target=()=>new T.WebGLRenderTarget(1,1,{type,depthBuffer:false})
    const pair=()=>({read:target(),write:target()})
    this.meter=pair()
    this.layers=Array.from({length:6},pair)
    // Equal-energy ladder. Attenuate the coarsest image only on its
    // first expansion, otherwise we would reweight all previous levels.
    this.weights=[.30,.24,.185,.135,.09,.05]
    this.irradiance={value:this.layers[0].write.texture}
    this.exposure={value:this.meter.read.texture}
    this.uniforms={
      sensor:{value:this.layers[4].read.texture},previous:{value:null},
      elapsed:{value:0},source:{value:null},detail:{value:null},
      stepSize:{value:new T.Vector2()},weight:{value:0},sourceWeight:{value:1}
    }
    const pass=fragmentShader=>new T.ShaderMaterial({
      vertexShader,fragmentShader,uniforms:this.uniforms,depthTest:false,depthWrite:false
    })
    this.reduce=pass(reduce)
    this.spread=pass(spread)
    this.metering=pass(metering)
  }
  resize(w,h){
    for(const {read,write} of this.layers){
      w=Math.ceil(w*.5);h=Math.ceil(h*.5)
      read.setSize(w,h)
      write.setSize(w,h)
    }
  }
  // Exposure is measured even when the player switches bloom off. The
  // reduction levels also let a paused preview turn the glow back on.
  downsample(renderer,camera,quad,dt){
    const U=this.uniforms
    const draw=(program,out)=>{
      renderer.setRenderTarget(out)
      quad.material=program
      renderer.render(quad,camera)
    }
    let src=this.layers[0].read
    for(let i=1;i<this.layers.length;i++){
      U.stepSize.value.set(1/src.width,1/src.height)
      U.source.value=src.texture
      src=this.layers[i].read
      draw(this.reduce,src)
    }
    if(dt>0){
      U.elapsed.value=Math.min(.125,dt)
      const {read,write}=this.meter
      U.previous.value=read.texture
      draw(this.metering,write)
      this.meter.read=write
      this.meter.write=read
      this.exposure.value=write.texture
    }
  }
  expand(renderer,camera,quad){
    const U=this.uniforms
    let src=this.layers.at(-1).read
    quad.material=this.spread
    for(let i=this.layers.length-2;i>=0;i--){
      U.stepSize.value.set(1.13/src.width,1.13/src.height)
      U.source.value=src.texture
      U.detail.value=this.layers[i].read.texture
      U.weight.value=this.weights[i]
      U.sourceWeight.value=i===this.layers.length-2?this.weights[i+1]:1
      src=this.layers[i].write
      renderer.setRenderTarget(src)
      renderer.render(quad,camera)
    }
  }
}
