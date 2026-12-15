import {PARTICLE_LAYER} from './soft-depth.js'
import {REFRACTION_LAYER} from './shield.js'
import * as T from 'three'
import {driveLamp} from './rays.js'
import {shockLife,shockRadius} from './detonation.js'
import {Diffusion} from './diffusion.js'
import {photometry,lens,apertureMeter} from './photometry.js'
import {lighting,projectSun} from './lighting.js'
import {effects,defaultEffects} from './graphics.js'

// The scene uses display-referred ship shaders. Isolate light before the
// reduction chain so fine running lights can contribute to the wider glow.
const vertexShader=`
  varying vec2 coord;
  void main(){
    coord=uv;
    gl_Position=vec4(position.xy,0.,1.);
  }`
const isolate=`
  varying vec2 coord;
  uniform sampler2D frame;
  uniform vec2 threshold,pixel;
  vec3 filterLight(vec2 uv){
    vec3 c=texture2D(frame,uv).rgb;
    float hi=max(max(c.r,c.g),c.b),lo=min(min(c.r,c.g),c.b);
    return min(c,vec3(3.4))*smoothstep(threshold.x,threshold.y,hi)*(.449+.63*min(hi-lo,1.));
  }
  void main(){
    vec2 s=pixel*.5;
    vec3 b=filterLight(coord+s)+filterLight(coord-s)+filterLight(coord+vec2(s.x,-s.y))+filterLight(coord+vec2(-s.x,s.y));
    gl_FragColor=vec4(b*.25,1.);
  }`
const composite=`
  varying vec2 coord;
  uniform sampler2D frame,diffused,iris,refraction;
  uniform bool refractShield;
  uniform bool perspectiveView,particleLayer;
  uniform vec3 flightPlane;
  uniform vec4 pulse,wake,contact;
  uniform vec2 impact;
  uniform float angle,clock,arrival,pulseDepth,tailDepth,warp;
  uniform vec2 pixel,tail;
  uniform float grain,grainFrame,blur,motionBlur,bloom,vignette,aberration,scanlines;
  ${lens}
  // Two independent samples give the grain a soft, triangular distribution.
  // Advance the film at 24 Hz, independently of the simulation and refresh rate.
  float filmGrain(){
    vec3 p=fract(vec3(gl_FragCoord.xy,grainFrame)*vec3(.1031,.1030,.0973));
    p+=dot(p,p.yzx+33.33);
    vec2 n=fract((p.xx+p.yz)*p.zy);
    return n.x+n.y-1.;
  }
  void main(){
    vec2 uv=coord;
    vec2 size=vec2(pixel.y/pixel.x,1.);
    if(pulse.w>0.&&depthAt(uv)>pulseDepth-.34){
      vec2 d=(uv-pulse.xy)*size;
      d.y/=angle;
      float q=(length(d)-pulse.z)/(.016+.072*pulse.z);
      vec2 warped=uv+normalize(d+1e-6)*q*exp(-q*q)*.032*pulse.w/size;
      if(depthAt(warped)>pulseDepth-.34)uv=warped;
    }
    if(wake.w>0.&&depthAt(uv)>tailDepth){
      vec2 d=(uv-wake.xy)*size/max(.001,wake.z);
      vec2 exhaust=(wake.xy-tail)*size;
      float behind=dot((uv-tail)*size,exhaust)/max(.000001,dot(exhaust,exhaust));
      float weight=exp(-dot(d,d)*2.7)*smoothstep(.05,.87,behind);
      vec2 warped=uv+vec2(sin(d.y*42.+clock*52.+sin(d.x*18.)),sin(clock*41.-d.x*26.))*weight*.008*wake.w*wake.z/size;
      if(depthAt(warped)>tailDepth)uv=warped;
    }
    // Refraction runs out from the actual point of contact. Frontmost
    // geometry masks the shock when the camera is behind another ship.
    vec2 shift=vec2(0.);
    vec3 scatter=vec3(0.);
    if(contact.w>0.){
      vec2 delta=(uv-contact.xy)*size/contact.z;
      float r=length(delta);
      if(r<4.2&&depthAt(uv)>impact.x-.84){
        float phase=impact.y;
        float band=(r-(.24+3.62*phase*(2.-phase)))*3.1;
        float wave=band*exp(-band*band);
        float swirl=sin(delta.x*12.+clock*37.)*cos(delta.y*14.+clock*23.);
        shift=normalize(delta+1e-5)*contact.z*contact.w/size*
          (wave*.158+swirl*.035*exp(-r*r*.81));
        if(depthAt(uv+shift)>impact.x-.84)uv+=shift;
        else shift=vec2(0.);
        // Pull light outwards along the expansion, never sample the hull's
        // unfiltered colour for this blur. The reticle is a separate layer.
        vec2 streak=(uv-contact.xy)*.046;
        vec3 streaks=vec3(0.);
        for(int j=1;j<=8;j++){
          float k=float(j);
          streaks+=texture2D(diffused,uv-streak*k).rgb*(1.-k*.082);
        }
        scatter=streaks*contact.w*.128*(1.-smoothstep(1.5,4.2,r));
      }
    }
    if(refractShield){
      vec4 layer=texture2D(refraction,uv);
      vec2 slope=(layer.rg-layer.a*.5)*2.;
      vec2 bend=slope*.0098/size;
      uv+=bend;
      shift+=bend*(.23+.42*layer.b);
    }
    vec2 radial=coord-.5;
    float edge=2.*dot(radial,radial);
    shift+=radial*(.032*aberration*edge);
    vec4 image=texture2D(frame,uv);
    // The colour target carries foreground coverage in alpha during combat.
    // The opaque depth behind the fireball may belong to a distant planet.
    float foreground=particleLayer?min(1.,image.a):0.;
    if(particleLayer)image.a=1.;
    if(dot(shift,shift)>1.e-9){
      image.r=texture2D(frame,uv+shift*.34).r;
      image.b=texture2D(frame,uv-shift*.27).b;
    }
    if(!perspectiveView&&(pixel.y/pixel.x>=.93||blur>0.)){
      float z=mix(clipRange.x,clipRange.y,texture2D(zBuffer,uv).x);
      float docks=max(111.,focus+8.);
      if(z>docks){
        vec2 dir=apertureAxis();
        vec4 sum=image;
        float weight=1.;
        for(int i=0;i<16;i++){
          vec2 tap=uv+dir*sqrt(float(i)+.41)*(.657+blur*.93)*pixel;
          float farZ=mix(clipRange.x,clipRange.y,texture2D(zBuffer,tap).x);
          if(farZ>docks){sum+=texture2D(frame,tap);weight+=1.;}
          dir=mat2(-.7373689,.6754903,-.6754903,-.7373689)*dir;
        }
        image=sum/weight;
        image.rgb*=.828;
        image.a*=.83;
      }
    }
    vec3 light=texture2D(incident,uv).rgb;
    vec3 glow=bloom>0.?texture2D(diffused,uv).rgb*(2.*bloom):vec3(0.);
    vec2 screen=(coord-.5)*size;
    vec3 c=mix(cameraBlur(uv,image.rgb),image.rgb,foreground);
    c*=1.-light.r*vec3(.57,.53,.42)*(1.-smoothstep(.32,.91,max(max(c.r,c.g),c.b)));
    if(perspectiveView){
      float nearSurface=1.-smoothstep(58.,116.,depthAt(uv));
      float bright=smoothstep(.28,1.8,max(image.r,max(image.g,image.b)));
      glow*=1.-nearSurface*(1.-bright)*.32;
    }
    c+=glow+scatter+sunGlare(screen,size,light.gb);
    float sensitivity=texture2D(iris,vec2(.5)).r;
    if(!perspectiveView||sensitivity<.3)sensitivity=1.;
    c=film(c*ev*sensitivity);
    // Reconstruct world height from depth. Attenuate the planet and docks
    // below the flight plane, never ships at the far end of the sector.
    if(flightPlane.x>0.){
      float z=depthAt(uv);
      float height=flightPlane.x+z*(flightPlane.y+flightPlane.z*(uv.y-.5));
      float backdrop=max(smoothstep(3.,14.,-height),smoothstep(130.,220.,z));
      // Preserve a white stellar core through the combat backdrop grade.
      float disc=length((coord-star.xy)*size)/max(.0001,solarDisc.x);
      backdrop*=1.-(1.-smoothstep(1.,4.,disc))*light.g*smoothstep(820.,920.,z);
      vec3 distant=mix(c,vec3(dot(c,vec3(.23,.66,.11))),.17);
      c=mix(c,distant*vec3(.68,.70,.78)+vec3(.009,.008,.022),backdrop*(1.-foreground));
    }
    // Subtle dither keeps low-contrast gradients from banding at 8 bits.
    float dither=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
    c+=(vec3(.002,.004,.011)+(dither-.5)*.005)*image.a;
    float opacity=image.a;
    if(arrival<1.){
      float background=smoothstep(3.2,4.7,abs(depthAt(uv)-focus));
      float alpha=mix(1.,arrival,background);
      c=c*alpha+glow*(1.-alpha)*.18;
      opacity*=alpha;
    }
    if(warp!=0.){
      // One continuous field of stretched stars covers the cut between
      // arenas. Its centre stays pinned as the camera changes sides.
      float r=length(screen),f=abs(warp);
      float a=atan(screen.y,screen.x)*42.;
      float seed=fract(sin(floor(a)*37.7)*43758.5);
      float jitter=fract(seed*53.67);
      float lane=fract(a)-(.15+.7*jitter);
      float width=.045+.081*seed;
      float ray=exp(-lane*lane/(width*width));
      float start=.08+.8*fract(seed*7.1)+sign(warp)*(f-1.)*.42;
      float streak=ray*exp(-abs(r-start)*(5.+seed*11.))*smoothstep(.09,.38,r);
      streak*=seed*seed*1.8;
      vec3 slip=mix(vec3(.023,.026,.135),vec3(.24,.66,1.),exp(-r*3.));
      slip+=vec3(.72,.91,1.)*exp(-r*8.)+vec3(.39,.61,1.)*streak;
      c=mix(c,slip,smoothstep(.25,.96,f))+vec3(.34,.62,1.)*streak*f;
    }
    // The hangar sky is behind the premultiplied WebGL canvas. Attenuate
    // its share too, without baking the sky or the HUD into a new target.
    if(grain>0.){
      float n=filmGrain()*grain;
      float y=clamp(dot(c,vec3(.26,.65,.09)),0.,1.);
      c+=n*(.074+.36*y*(1.-y))*opacity+max(n,0.)*.069*(1.-opacity);
      opacity+=max(-n,0.)*.48*(1.-opacity);
    }
    if(vignette>0.||scanlines>0.){
      float shade=1.-.86*vignette*smoothstep(.04,1.,edge);
      if(scanlines>0.){
        float period=max(3.,floor(1./(pixel.y*320.)));
        shade*=1.-.37*scanlines*(.5+.5*cos(gl_FragCoord.y*6.283185/period));
      }
      c*=shade;
      opacity=1.-(1.-opacity)*shade;
    }
    gl_FragColor=vec4(c,opacity);
  }`
export class Optics {
  refraction=new T.WebGLRenderTarget(1,1)
  refractShield={value:false}
  incident=new T.WebGLRenderTarget(1,1,{depthBuffer:false})
  pupil=new T.WebGLRenderTarget(1,1,{depthBuffer:false})
  solarDisc=new T.Vector2()
  star=new T.Vector3()
  clipRange=new T.Vector2()
  previousClip=new T.Matrix4()
  lastView=new T.Matrix4()
  lastPosition=new T.Vector3()
  lastRotation=new T.Quaternion()
  pulseDepth={value:0}
  tailDepth={value:0}
  viewProjection=new T.Matrix4()
  scale={value:1}
  focus={value:29}
  flightPlane=new T.Vector3()
  aperture={value:0}
  ev={value:1}
  arrival={value:1}
  warp={value:0}
  speed={value:0}
  perspective={value:false}
  camera=new T.Camera()
  pixel=new T.Vector2()
  tail=new T.Vector2()
  pulse=new T.Vector4(0,0,0,0)
  wake=new T.Vector4(0,0,0,0)
  contact=new T.Vector4(0,0,0,0)
  impact=new T.Vector2()
  timer=0
  elapsed=0
  step=0
  angle={value:1}
  clock={value:0}
  shock(point,strength){
    this.timer=.58
    this.strength=strength
    this.location={x:point.x,z:point.z}
  }
  update(view,p,time){
    this.clock.value=time
    const dt=Math.max(0,time-this.elapsed)
    this.step=dt
    this.elapsed=time
    this.timer=Math.max(0,this.timer-dt)
    this.focus.value=view.camera.position.distanceTo(view.center)
    this.speed.value=dt>0&&dt<.1&&!view.reducedMotion ?
      T.MathUtils.smoothstep(Math.hypot(p.vx,p.vz),4,12)*Math.min(.91,.022/dt) : 0
    if(view.reducedMotion)this.timer=0
    if(this.timer>0){
      const {x,y,px,behind,depth}=view.project(this.location.x,this.location.z)
      const k=this.timer/.58
      this.pulseDepth.value=depth
      this.angle.value=Math.max(.13,Math.abs(Math.sin(view.inclination*Math.PI/180)))
      this.pulse.set(x/view.w,1-y/view.h,(1-k*k)*6.6*px/view.h*this.strength,behind?0:k*this.strength)
    }else this.pulse.w=0
    this.contact.w=0
    this.refractShield.value=false
    if(!view.reducedMotion){
      // Refract at the expanding front of the strongest visible reactor.
      // A moving ship may be several lengths away from the initial impact.
      for(const burst of view.fire.blasts.children){
        const b=burst.userData
        if(!b.main||!burst.visible)continue
        const t=b.age*b.life/shockLife
        // Ramp the displacement up with the visible front. A full-strength
        // pulse at radius zero would magnify the deck like a glass bead.
        const power=(1-t)*T.MathUtils.smoothstep(t,.1,.39)*Math.min(.71,b.scale*.102)
        if(power<=this.pulse.w)continue
        const p=burst.position,spot=view.project(p.x,p.z,p.y)
        const r=spot.px*shockRadius*b.scale*(.09+t*(2-t))*.89
        if(spot.behind||spot.x< -r||spot.x>view.w+r||spot.y< -r||spot.y>view.h+r)continue
        this.pulseDepth.value=spot.depth
        this.angle.value=Math.max(.13,Math.abs((view.camera.position.y-p.y)/spot.depth))
        this.pulse.set(spot.x/view.w,1-spot.y/view.h,r/view.h,power)
      }
      this.refractShield.value=view.bubble.visible
      for(const enemy of view.enemies.values()){
        if(enemy.userData.bubble.visible)this.refractShield.value=true
      }
      for(const hit of view.fire.impacts.active){
        if(hit.target.hp<=0)continue
        const t=Math.max(0,time-hit.start)/.223
        const strength=(hit.broken?1.48:hit.glass?.91:.14*hit.radius)*Math.max(0,1.-t)*hit.power
        if(strength<=this.contact.w)continue
        const p=hit.point,spot=view.project(p.x,p.z,p.y)
        if(spot.behind)continue
        this.contact.set(spot.x/view.w,1-spot.y/view.h,spot.px/view.h,strength)
        this.impact.set(spot.depth,t)
      }
    }
    this.wake.w=0
    const src=driveLamp.driveSource.value,axis=driveLamp.exhaustAxis.value
    const refraction=p.refraction??(p.overdrive?.79:p.thrust)
    if(view.reducedMotion||src.w<=0||!refraction||refraction<0)return
    const len=3.17*view.hero.scale.z
    const stern=view.project(src.x,src.z,src.y)
    const engine=view.project(src.x+axis.x*len,src.z+axis.z*len,src.y+axis.y*len)
    if(stern.behind||engine.behind)return
    this.tailDepth.value=stern.depth+.16*len
    this.tail.set(stern.x/view.w,1-stern.y/view.h)
    const force=Math.min(1,src.w)*refraction
    this.wake.set(engine.x/view.w,1-engine.y/view.h,engine.px*len*1.28/view.h,force)
  }
  reset(){
    this.warp.value=0
    this.aperture.value=0
    this.lastCamera=null
    this.refractShield.value=false
    this.elapsed=this.timer=this.pulse.w=this.wake.w=this.contact.w=this.speed.value=0
  }
  constructor(renderer){
    this.renderer=renderer
    const gl=renderer.getContext()
    const high=renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float')
    const type=high?T.HalfFloatType:T.UnsignedByteType
    const counts=gl.getInternalformatParameter(gl.RENDERBUFFER,high?gl.RGBA16F:gl.RGBA8,gl.SAMPLES)
    const samples=Array.from(counts||[]).find(n=>n<=4)||0
    this.frame=new T.WebGLRenderTarget(1,1,{samples,type,depthTexture:new T.DepthTexture(1,1)})
    this.combined=new T.WebGLRenderTarget(1,1,{type,depthBuffer:false})
    this.lensUniforms={sceneDepth:{value:this.frame.depthTexture},invSize:{value:new T.Vector2()}}
    this.diffusion=new Diffusion(type,vertexShader)
    this.glare=this.diffusion.layers[0].read
    const uniforms={
      ...Object.fromEntries(Object.keys(effects).map(key=>[key,{value:0}])),grainFrame:{value:0},
      threshold:{value:high?new T.Vector2(.63,1.21):new T.Vector2(.58,.99)},
      pulseDepth:this.pulseDepth,tailDepth:this.tailDepth,
      refraction:{value:this.refraction.texture},refractShield:this.refractShield,
      diffused:this.diffusion.irradiance,iris:this.diffusion.exposure,
      solarDisc:{value:this.solarDisc},transmission:{value:this.pupil.texture},
      warmth:lighting.warmth,region:lighting.region,
      zBuffer:{value:this.frame.depthTexture},clipRange:{value:this.clipRange},
      perspectiveView:this.perspective,particleLayer:{value:false},scale:this.scale,star:{value:this.star},
      incident:{value:this.incident.texture},previousClip:{value:this.previousClip},
      speed:this.speed,focus:this.focus,ev:this.ev,aperture:this.aperture,arrival:this.arrival,warp:this.warp,flightPlane:{value:this.flightPlane},
      contact:{value:this.contact},impact:{value:this.impact},
      frame:{value:this.frame.texture},pixel:{value:this.pixel},pulse:{value:this.pulse},wake:{value:this.wake},tail:{value:this.tail},clock:this.clock,angle:this.angle}
    const pass=fragmentShader=>new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,depthTest:false,depthWrite:false})
    this.blit=pass(`
      uniform sampler2D frame;
      void main(){
        gl_FragColor=vec4(texelFetch(frame,ivec2(gl_FragCoord.xy),0).rgb,0.);
      }`)
    this.meter=pass(apertureMeter)
    this.exposure=pass(photometry)
    this.isolate=pass(isolate)
    this.mix=pass(composite)
    this.setEffects(defaultEffects)
    this.quad=new T.Mesh(new T.PlaneGeometry(2,2),this.mix)
    this.quad.frustumCulled=false
  }
  setEffects(options,reducedMotion=false){
    this.reducedMotion=reducedMotion
    this.effectsChanged=true
    const uniforms=this.mix.uniforms
    for(const key of Object.keys(effects))uniforms[key].value=options[key]/100
    if(reducedMotion)uniforms.motionBlur.value=0
  }
  resize(){
    this.lastCamera=null
    const size=this.renderer.getDrawingBufferSize(new T.Vector2())
    this.frame.setSize(size.x,size.y)
    this.combined.setSize(size.x,size.y)
    this.incident.setSize(Math.ceil(size.x*.5),Math.ceil(size.y*.5))
    this.refraction.setSize(this.incident.width,this.incident.height)
    this.lensUniforms.invSize.value.set(1/this.refraction.width,1/this.refraction.height)
    this.diffusion.resize(size.x,size.y)
    this.pixel.set(1/size.x,1/size.y)
  }
  drawParticles(cam){
    const fx=this.particles,r=this.renderer
    const source=this.mix.uniforms.frame
    this.mix.uniforms.particleLayer.value=false
    source.value=this.frame.texture
    if(!fx?.visible||!cam.isPerspectiveCamera)return
    if(!fx.flares.visible&&!fx.cinders.visible&&!fx.impacts.rocks.dust.visible&&!fx.blasts.children.some(m=>m.visible))return
    this.clipRange.set(cam.near,cam.far)
    // Resolve the scene, then sample colour and depth from a separate target.
    // A texture copy here stalls the first hit on ANGLE/Metal.
    const mask=cam.layers.mask,clear=r.autoClear
    r.setRenderTarget(this.combined)
    this.quad.material=this.blit
    r.render(this.quad,this.camera)
    cam.layers.set(PARTICLE_LAYER)
    r.autoClear=false
    r.render(fx,cam)
    r.autoClear=clear
    cam.layers.mask=mask
    source.value=this.combined.texture
    this.mix.uniforms.particleLayer.value=true
  }
  render(scene,cam,combat=false){
    const r=this.renderer
    r.setRenderTarget(this.frame)
    r.render(scene,cam)
    this.drawParticles(cam)
    if(this.refractShield.value){
      const mask=cam.layers.mask
      cam.layers.set(REFRACTION_LAYER)
      r.setRenderTarget(this.refraction)
      r.render(scene,cam)
      cam.layers.mask=mask
    }
    this.perspective.value=!!cam.isPerspectiveCamera
    if(combat){
      const world=cam.matrixWorld.elements
      this.flightPlane.set(world[13],-world[9],2*world[5]/cam.projectionMatrix.elements[5])
    }else this.flightPlane.set(0,0,0)
    this.clipRange.set(cam.near,cam.far)
    projectSun(cam,this.star,this.solarDisc)
    if(cam.isPerspectiveCamera){
      this.viewProjection.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
      const cut=this.lastCamera!==cam||this.lastRotation.angleTo(cam.quaternion)>.27||
        this.lastPosition.distanceTo(cam.position)>Math.max(2.4,this.focus.value*.23)
      if(cut){this.previousClip.identity();this.speed.value=0}
      // A lighting change can redraw a paused scene. Preserve the last
      // shutter path until the simulation actually moves the camera.
      else if(this.step>0)this.previousClip.copy(this.viewProjection).invert().premultiply(this.lastView)
      this.lastPosition.copy(cam.position)
      this.lastRotation.copy(cam.quaternion)
      this.lastCamera=cam
      this.lastView.copy(this.viewProjection)
    } else {
      this.lastCamera=null
      this.scale.value=cam.top-cam.bottom
    }
    if(this.star.z>0){
      r.setRenderTarget(this.pupil)
      this.quad.material=this.meter
      r.render(this.quad,this.camera)
    }
    r.setRenderTarget(this.incident)
    this.quad.material=this.exposure
    r.render(this.quad,this.camera)
    r.setRenderTarget(this.glare)
    this.quad.material=this.isolate
    r.render(this.quad,this.camera)
    this.diffusion.downsample(r,this.camera,this.quad,cam.isPerspectiveCamera?this.step:0)
    this.bloomPending=true
    this.step=0
    this.present()
  }
  // Reuse the resolved colour, depth, light and camera motion on pause.
  // Slider changes need only the last pass, not another simulation step.
  present(force=true){
    const r=this.renderer,u=this.mix.uniforms
    const frame=this.reducedMotion||!u.grain.value?0:Math.floor(performance.now()*.024)%4096
    if(!force&&!this.effectsChanged&&frame===u.grainFrame.value)return
    this.effectsChanged=false
    u.grainFrame.value=frame
    if(this.bloomPending&&(u.bloom.value>0||this.contact.w>0)){
      this.diffusion.expand(r,this.camera,this.quad)
      this.bloomPending=false
    }
    r.setRenderTarget(null)
    this.quad.material=this.mix
    r.render(this.quad,this.camera)
  }
}
