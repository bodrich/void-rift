// The stellar visibility query is shared by every pixel in the frame.
// Sample the disc, not its centre, so small blockers and grazing eclipses
// dim and shift the source continuously instead of toggling a full flare.
export const apertureMeter=`
  uniform sampler2D zBuffer;
  uniform vec2 clipRange,pixel,solarDisc;
  uniform vec3 star;
  void main(){
    if(star.z<=0.){gl_FragColor=vec4(0.);return;}
    vec2 dir=vec2(.7071,.7071);
    vec2 radius=solarDisc.x*vec2(pixel.x/pixel.y,1.);
    float a=clipRange.x,b=clipRange.y;
    float mass=0.,open=0.;
    vec2 moments=vec2(0.);
    for(int i=0;i<96;i++){
      float r2=(float(i)+.5)/96.;
      vec2 offset=dir*sqrt(r2);
      vec2 uv=star.xy+radius*offset;
      float weight=.48+.52*sqrt(1.-r2);
      float z=texture2D(zBuffer,uv).x;
      float depth=a*b/(b-z*(b-a));
      float view=step(solarDisc.y-1.,depth);
      if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))view=0.;
      open+=view*weight;
      moments+=view*weight*offset;
      mass+=weight;
      dir=mat2(-.73736888,.67549029,-.67549029,-.73736888)*dir;
    }
    gl_FragColor=vec4(open/mass,.5+.5*moments/max(.001,open),1.);
  }`

// This pass estimates near-field occlusion from the depth buffer. We sample
// pairs along opposite directions to cancel the slope of a flat surface.
// The remaining channels contain aperture visibility and scattered sunlight.
export const photometry=`
  uniform sampler2D transmission;
  varying vec2 coord;
  uniform sampler2D zBuffer;
  uniform vec2 pixel,clipRange;
  uniform vec3 star;
  uniform float scale;
  uniform bool perspectiveView;
  float linearDepth(vec2 uv){
    float z=texture2D(zBuffer,uv).x;
    float a=clipRange.x,b=clipRange.y;
    if(!perspectiveView)return a+z*(b-a);
    return a*b/(b-z*(b-a));
  }
  float horizon(vec2 uv,float z,float offset){
    float h=z-linearDepth(uv);
    float r=clamp(1.-abs(h)*.62,0.,1.);
    return (h-offset*.116)*r/max(.0001,sqrt(h*h+offset*offset));
  }
  float contact(float z){
    if(z>=clipRange.y-.2||(perspectiveView&&z>79.))return 0.;
    float px=perspectiveView?z*pixel.y*.808:pixel.y*scale;
    float stepSize=clamp(.44/px,4.,21.);
    vec2 dir=vec2(.94,.342);
    float occ=0.;
    for(int i=0;i<8;i++){
      float r=1.45+stepSize*(float(i)+.45)*.125;
      vec2 off=dir*pixel*r;
      float a=horizon(coord+off,z,px*r);
      float b=horizon(coord-off,z,px*r);
      occ+=clamp(a+b,0.,1.);
      dir=mat2(-.7374,.6755,-.6755,-.7374)*dir;
    }
    return occ*.125;
  }
  void main(){
    float z=linearDepth(coord);
    float ao=contact(z);
    float open=0.,shafts=0.;
    if(star.z>0.){
      open=texture2D(transmission,vec2(.5)).r;
      vec2 delta=star.xy-coord;
      float r=length(delta*vec2(pixel.y/pixel.x,1.));
      if(r<.64&&open>.001){
        float jitter=fract(dot(gl_FragCoord.xy,vec2(.754877,.56984)));
        for(int i=0;i<32;i++){
          float t=(float(i)+jitter)/32.;
          float s=linearDepth(coord+delta*t);
          shafts+=smoothstep(220.,823.,s)*(.99-.63*t);
        }
        float local=smoothstep(12.,119.,z);
        // Weight the clear path twice. A nearby rock cuts a distinct wedge
        // out of the scattered light, even before it actually eclipses the star.
        float path=shafts*.046;
        shafts=path*path*exp(-r*4.9)*open*(.13+.87*local)*(1.-smoothstep(.49,.64,r));
      }
    }
    gl_FragColor=vec4(ao,open*star.z,shafts*star.z,1.);
  }`

export const lens=`
  uniform vec3 star;
  uniform float warmth,region;
  uniform vec2 solarDisc;
  uniform sampler2D transmission;
  uniform sampler2D incident;
  uniform sampler2D zBuffer;
  uniform mat4 previousClip;
  uniform float speed;
  uniform float focus;
  uniform vec2 clipRange;
  uniform float ev,aperture;
  float depthAt(vec2 uv){
    float z=texture2D(zBuffer,uv).x;
    float a=clipRange.x,b=clipRange.y;
    return a*b/(b-z*(b-a));
  }
  // Decorrelate neighbouring sample discs so pin lights blur into soft
  // spots instead of repeating the same spiral around every lamp.
  vec2 apertureAxis(){
    if(blur==0.)return vec2(1.,0.);
    float a=6.283185*fract(dot(gl_FragCoord.xy,vec2(.754877,.56984)));
    return vec2(cos(a),sin(a));
  }
  float focusRadius(vec2 uv,float z){
    float radius=clamp(abs(focus/z-1.)-.15,0.,1.)*aperture*pixel.y*9.;
    // Keep the flight plane and nearby silhouettes in focus. The cinematic
    // focus pull on departure and at gates has its own aperture.
    float distant=smoothstep(.15,.79,1.-focus/z);
    if(flightPlane.x>0.){
      float height=flightPlane.x+z*(flightPlane.y+flightPlane.z*(uv.y-.5));
      distant*=smoothstep(2.,9.,-height);
    }
    return max(radius,distant*blur*min(.0056,6.*pixel.y));
  }
  vec3 defocus(vec2 uv,vec3 center,float z,float radius,vec2 travel){
    vec2 axis=apertureAxis();
    vec3 sum=center;
    float mass=1.;
    for(int i=0;i<12;i++){
      vec2 delta=axis*sqrt((float(i)+1.)/12.)*radius;
      // Distribute the samples along the shutter path as well as across
      // the aperture. A second blur of the raw frame would erase motion.
      float t=fract(float(i)*5./12.)+1./12.;
      vec2 tap=uv+delta*vec2(pixel.x/pixel.y,1.)+travel*t;
      float tapZ=depthAt(tap);
      float weight=smoothstep(.51,.88,tapZ/z);
      if(z>focus+3.2&&tapZ<focus+3.2)weight=0.;
      sum+=texture2D(frame,tap).rgb*weight;
      mass+=weight;
      axis=mat2(-.7374,.6755,-.6755,-.7374)*axis;
    }
    return sum/mass;
  }
  // Wide veiling glare, very faint internal reflections and an asymmetric
  // diffraction lobe. The resolved star, bloom and this stray light are
  // independent so the silhouette crossing the disc stays sharp.
  vec3 sunGlare(vec2 screen,vec2 shape,vec2 scatter){
    if(star.z<=0.)return vec3(0.);
    vec2 src=(star.xy-.5)*shape;
    vec2 q=screen-src;
    vec3 aperture=texture2D(transmission,vec2(.5)).rgb;
    q-=solarDisc.x*(aperture.gb*2.-1.);
    float scale=clamp(solarDisc.x/.013,.05,2.);
    q/=scale;
    float r=length(q);
    float theta=atan(q.y,q.x);
    float mesh=pow(abs(cos(theta*3.+.56)),112.)+.29*pow(abs(cos(theta*6.-.42)),76.);
    float rays=mesh*(.35+.65*exp(-abs(r-.038)*26.));
    float scattering=.0084/(r+.0078)*exp(-r*5.6);
    float bow=exp(-abs(q.y)*296.-abs(q.x)*7.8);
    vec3 hot=mix(vec3(1.,.778,.55),vec3(1.,.633,.243),warmth);
    vec3 veil=mix(vec3(.37,.473,.819),vec3(.96,.353,.084),warmth);
    if(region<-.5){hot=vec3(.64,.91,1.);veil=vec3(.162,.817,1.);}
    if(region>.5){hot=vec3(1.,.526,.248);veil=vec3(1.,.207,.083);}
    vec3 c=hot*scattering*(.78+rays*.67);
    // A narrow horizontal reflection inside the lens changes width and
    // intensity with the visible area of the disc. Integrate its subpixel
    // vertical profile so a moving highlight doesn't flicker.
    float width=.00145+.0013*aperture.r;
    float sigma=width+pixel.y*.58/scale;
    float line=exp(-q.y*q.y/(sigma*sigma)-abs(q.x)*3.96)*width/sigma;
    float fringe=exp(-abs(abs(q.y)-.007)*491.-abs(q.x)*6.);
    c+=veil*(bow*.43+line*.345+fringe*.116);
    c+=hot*exp(-r*r*82.)*.182+veil*exp(-r*r*9.)*.092;
    vec2 c1=screen+src*.543,c2=screen-src*.47;
    float r1=length(c1);
    float iris=pow(abs(cos(atan(c1.y,c1.x)*4.)),.65);
    float ghost=exp(-abs(r1-(.074+.004*iris))*165.);
    float quarter=clamp(dot(normalize(c1+.0001),normalize(src+.0001)),0.,1.);
    c+=vec3(.11,.406,.48)*ghost*(.019+.121*quarter);
    c+=vec3(.112,.37,.52)*exp(-r1*r1*142.)*.063;
    c+=vec3(.88,.318,.057)*exp(-dot(c2,c2)*518.)*.09;
    vec2 parallel=screen+src*1.24;
    c+=vec3(.49,.131,.072)*exp(-dot(parallel,parallel)*44.)*.083;
    c*=scatter.x*scale;
    return c+hot*.248*scatter.y;
  }
  // Reproject static geometry between frames. Only blur the background.
  // A foreground depth check keeps the hull silhouette and instruments crisp.
  vec3 cameraBlur(vec2 uv,vec3 center){
    bool moving=speed>=.01&&motionBlur>0.;
    bool soft=aperture>=.001||blur>0.;
    if(!perspectiveView||(!moving&&!soft))return center;
    float z=texture2D(zBuffer,uv).x;
    float a=clipRange.x,b=clipRange.y;
    float plane=a*b/(b-z*(b-a));
    float weight=smoothstep(3.2,9.,plane-focus);
    vec2 stepUV=vec2(0.);
    if(moving&&weight>0.){
      vec4 last=previousClip*vec4(uv*2.-1.,z*2.-1.,1.);
      if(last.w>0.){
        stepUV=last.xy/last.w*.5+.5-uv;
        stepUV*=min(1.,.026/max(.00001,length(stepUV)))*speed*(2.*motionBlur);
      }
    }
    if(soft){
      float radius=focusRadius(uv,plane);
      if(radius>=pixel.y*.47)return defocus(uv,center,plane,radius,stepUV*weight);
    }
    if(dot(stepUV,stepUV)<1.e-12)return center;
    vec3 sum=center;
    float mass=1.;
    for(int i=1;i<6;i++){
      vec2 tap=uv+stepUV*(float(i)/5.);
      if(depthAt(tap)<focus+3.2)continue;
      sum+=texture2D(frame,tap).rgb;
      mass+=1.;
    }
    return mix(center,sum/mass,weight);
  }
  // Preserve chroma through the shoulder and let only the hottest sources
  // tend towards white. Inputs from the custom surface shaders are display RGB.
  vec3 film(vec3 c){
    c=max(vec3(0.),c);
    float y=dot(c,vec3(.26,.645,.095));
    c=mix(vec3(y),c,1.064);
    c*=vec3(1.035,1.02,1.017);
    vec3 excess=max(vec3(0.),c-.747);
    c=min(c,vec3(.747))+.253*(1.-exp(-3.81*excess));
    c=mix(c,vec3(1.),smoothstep(1.3,5.5,y)*.71);
    return c;
  }
`
