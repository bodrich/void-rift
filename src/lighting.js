import * as T from 'three'

// The astronomical shell is compressed. Positions, the apparent disc, light
// vectors and depth tests still use a single frame of reference in world space.
export const sunlight=new T.Vector3(-398,-620,-809)
export const globe=new T.Vector3(312,-311,-431)
export const moonCenter=new T.Vector3(-81,-372,-462)
export const sunRadius=10.8
export const lighting={
  starPosition:{value:sunlight},
  bounceSource:{value:globe},
  region:{value:0},
  preview:{value:new T.Vector2()},
  warmth:{value:0}
}

// Cold planet light and the warmer dusty belt are two lighting setups for the
// same XZ encounter. Changing lighting never restarts or advances the game.
export const lightShader=`
  uniform vec3 starPosition;
  uniform float warmth,region;
  uniform vec2 preview;
  vec3 menuLight(vec3 base,vec3 ice,vec3 lava){
    return base+(ice-base)*preview.x+(lava-base)*preview.y;
  }
  vec3 fromStar(vec3 point){
    return normalize(starPosition-point);
  }
  vec3 directSun(){
    if(region<-.5)return mix(vec3(1.21,1.34,1.47),vec3(1.5,1.35,1.14),warmth);
    if(region>.5)return mix(vec3(1.8,.81,.51),vec3(1.9,.73,.35),warmth);
    vec3 base=mix(vec3(1.36,1.149,.866),vec3(1.7,1.067,.473),warmth);
    return menuLight(base,vec3(.978,1.36,1.43),vec3(1.74,.881,.64));
  }
  vec3 planetBounce(){
    if(region<-.5)return vec3(.156,.721,.89);
    if(region>.5)return vec3(.623,.206,.155);
    vec3 base=mix(vec3(.266,.528,.896),vec3(.75,.367,.153),warmth);
    return menuLight(base,vec3(.146,.724,.862),vec3(.735,.214,.183));
  }
  vec3 voidLight(){
    vec3 base=mix(vec3(.031,.067,.139),vec3(.083,.044,.052),warmth);
    return menuLight(base,vec3(.021,.096,.128),vec3(.108,.031,.062));
  }
`

// Resolve a finite stellar disc in the HDR scene. The corona is optically
// thin, with slowly advecting folds strongest at the photosphere's limb.
// Occlusion of the disc itself is handled by ordinary scene depth testing.
export function primaryStar(field,clock){
  const sun=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:{...lighting,field:{value:field},clock,radius:{value:sunRadius}},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      uniform float radius;
      varying vec2 offset;
      void main(){
        offset=position.xy*14.;
        vec4 view=modelViewMatrix*vec4(0.,0.,0.,1.);
        view.xy+=offset*radius;
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:lightShader+`
      uniform sampler2D field;
      uniform float clock;
      varying vec2 offset;
      float noise(vec2 p){return texture2D(field,(p+.5)/512.).r;}
      void main(){
        float r=length(offset);
        float aa=max(fwidth(r),.002);
        if(r>14.)discard;
        vec2 dir=offset/max(.001,r);
        vec3 sun=mix(vec3(1.,.671,.348),vec3(1.,.422,.075),warmth);
        if(region<-.5)sun=vec3(.52,.91,1.);
        if(region>.5)sun=vec3(1.,.17,.048);
        float hot=1.-smoothstep(1.-aa*.5,1.+aa*.5,r);
        float mu=sqrt(max(0.,1.-r*r));
        float t=clock*.14;
        float spots=noise(offset*8.+t)*.53+noise(offset*17.+3.*t)*.47;
        vec3 body=mix(vec3(1.,.84,.67),vec3(1.,.728,.318),warmth);
        if(region<-.5)body=vec3(.89,.97,1.);
        if(region>.5)body=vec3(1.,.47,.19);
        vec3 color=body*(3.06+mu*4.2+spots)*hot;
        float h=max(0.,r-1.);
        float stream=noise(dir*17.+r*.22+t*.7)*.59+
          noise(dir*41.+r*.58-t*.49)*.29+noise(dir*83.-t)*.12;
        float granules=noise(offset*9.+stream+t)*.6+noise(offset*28.+stream)*.4;
        float tendrils=exp(-h*3.24)*(.38+granules*1.21);
        float wind=exp(-h*.44)*(.33+stream*stream*1.9);
        float skirt=exp(-h*.94)*(.73+.58*stream);
        color+=sun*(tendrils*1.48+wind*.24+skirt*.26);
        color+=mix(vec3(1.,.86,.62),sun,warmth)*exp(-h*6.)*1.37;
        gl_FragColor=vec4(color*(1.-smoothstep(8.,14.,r)),1.);
      }`
  }))
  sun.position.copy(sunlight)
  sun.frustumCulled=false
  sun.renderOrder=-9
  return sun
}

// Values sampled by the lens and light-scattering passes. Size is expressed
// as a fraction of frame height, not pixels, including during camera zoom.
const viewPoint=new T.Vector3()
export function projectSun(camera,uv,disc){
  if(!camera.isPerspectiveCamera){
    uv.set(0,0,0)
    disc.set(0,0)
    return
  }
  viewPoint.copy(lighting.starPosition.value).applyMatrix4(camera.matrixWorldInverse)
  const distance=-viewPoint.z
  if(distance<=camera.near){
    uv.set(0,0,0)
    disc.set(0,0)
    return
  }
  viewPoint.applyMatrix4(camera.projectionMatrix)
  const edge=Math.max(Math.abs(viewPoint.x),Math.abs(viewPoint.y))
  const visibility=1-T.MathUtils.smoothstep(edge,.976,1.22)
  uv.set(.5+.5*viewPoint.x,.5+.5*viewPoint.y,visibility)
  disc.set(.5*camera.projectionMatrix.elements[5]*sunRadius/distance,distance)
}
