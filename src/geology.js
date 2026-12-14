import * as T from 'three'
import {SimplexNoise} from 'three/addons/math/SimplexNoise.js'
import {terrain} from './celestial.js'
import {driveLamp,rayState,spillShader} from './rays.js'
import {lighting,lightShader} from './lighting.js'

// Evaluate the displacement on the original sphere. Neighbouring faces in
// the non-indexed mesh must agree at the seams, including the polar caps.
const simplex=new SimplexNoise({random:(seed=>()=> (seed=seed*16807%2147483647)/2147483647)(9281)})
export function rockMesh(k,detail=18){
  const g=new T.IcosahedronGeometry(1,detail)
  const a=g.attributes.position
  // A few broad cleavage planes break up the spherical silhouette. Work
  // along the radial axis so each direction still has a single surface.
  const cut=new T.Vector3(Math.sin(k),.67,Math.cos(k)).normalize()
  const bedding=new T.Vector3(-cut.z,.23,cut.x).normalize()
  const layers=new Float32Array(a.count*2)
  for(let i=0;i<a.count;i++){
    const x=a.getX(i),y=a.getY(i),z=a.getZ(i)
    const sample=f=>simplex.noise3d(x*f+k,y*f-k*.36,z*f+k*.11)
    const face=x*cut.x+y*cut.y+z*cut.z
    const bed=x*bedding.x+y*bedding.y+z*bedding.z
    const stratum=bed+.086*sample(1.34)
    const split=Math.abs(stratum+.26*Math.sin(k*4))
    const crack=Math.max(0,1-split*9)
    const bulk=1.06+.161*sample(.98)+.073*sample(2.31)
    const planes=Math.max(.65,face/.81,-face/.92,bed/.86,-bed/.97,(x*.8-y*.6)/.89)
    const ridge=Math.abs(sample(4.76))
    const r=Math.min(bulk,1/planes)+.061*ridge-.036-.088*crack+
      (detail>3?.035*sample(9.7):0)
    a.setXYZ(i,x*r,y*r*.96,z*r*1.043)
    layers[i*2]=stratum
    layers[i*2+1]=.75+.24*ridge-.41*crack
  }
  g.setAttribute('strata',new T.BufferAttribute(layers,2))
  return g
}
export const stoneLight=lightShader+`
  uniform vec3 bounceSource;
  vec3 lithic(vec3 p,vec3 n,vec3 radial,float ridge,float grit,float vein){
    vec3 eye=normalize(cameraPosition-p);
    vec3 sun=fromStar(p);
    vec3 planet=normalize(bounceSource-p);
    float nearEdge=pow(1.-clamp(dot(eye,radial),0.,1.),3.);
    float solar=max(0.,dot(n,sun))*smoothstep(-.35,.39,dot(radial,sun));
    float earth=smoothstep(-.96,.24,dot(radial,planet))*max(.0,dot(planet,n)+.45);
    vec3 scatter=normalize(vec3(sun.x,.53,sun.z*.42));
    float sky=smoothstep(-.41,.84,dot(radial,scatter))*max(0.,dot(n,scatter));
    float gloss=pow(max(0.,dot(reflect(-sun,n),eye)),27.);
    float dust=.24+1.02*ridge+.32*grit;
    vec3 stone=vec3(.677,.731,.806),ore=vec3(1.,.709,.361);
    if(region<-.5){stone=vec3(.531,.825,.929);ore=vec3(.876,1.18,1.21);}
    if(region>.5){stone=vec3(.742,.568,.502);ore=vec3(1.14,.524,.246);}
    vec3 minerals=mix(stone,ore,vein);
    // The direct beam only catches a few facets on backlit stones. A broad
    // coloured return from the planet brings out relief deep in shadow.
    vec3 direct=directSun()*(.81*solar+gloss*(.09+.47*vein)*smoothstep(-.21,.08,dot(radial,sun)));
    vec3 bounce=planetBounce()*(.34*earth+.14*nearEdge)*(1.+warmth*.57);
    vec3 ambient=voidLight()*(.21+.61*ridge)*(.73+.37*n.y);
    vec3 fill=mix(vec3(.388,.476,.63),vec3(.847,.603,.279),warmth);
    if(region>.5)fill=vec3(.574,.343,.26);
    vec3 color=minerals*dust*(direct+bounce+ambient+fill*sky*.91);
    float outline=smoothstep(-.27,.37,dot(radial,sun));
    color+=nearEdge*directSun()*(.111+.252*grit)*outline;
    return color;
  }
`
export function rockMaterial(map,scars){
  return new T.ShaderMaterial({
    uniforms:{...lighting,...driveLamp,...scars,localLights:rayState.localLights,lightTint:rayState.lightTint,field:{value:map}},
    defines:{PIT_LIMIT:scars.pits.value.length},
    vertexShader:`
      varying vec3 p,w,N;
      attribute vec2 strata;
      varying vec2 bed;
      void main(){
        bed=strata;
        p=position;
        w=(modelMatrix*vec4(position,1.)).xyz;
        N=mat3(modelMatrix)*normal;
        gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
      }`,
    fragmentShader:terrain+spillShader+stoneLight+`
      varying vec3 p,w,N;
      varying vec2 bed;
      uniform vec4 localLights[8];
      uniform vec3 lightTint[8];
      uniform int pitCount;
      uniform vec4 pits[PIT_LIMIT];
      uniform vec2 wear[PIT_LIMIT];
      void main(){
        vec3 d=normalize(N);
        float ridge=fbm(p*5.);
        float fissure=abs(fbm(p.yzx*10.+ridge*.79)-.51);
        float mineral=1.-smoothstep(.0,.058,fissure);
        float grit=noise(p*42.+ridge*4.);
        // Thin, warped mineral layers run through the entire rock, across
        // every face. Filter them out before they become subpixel glitter.
        float layer=bed.x*6.4+ridge*.87+grit*.048;
        float band=abs(fract(layer)-.5);
        float fine=1.-smoothstep(.08,.56,fwidth(layer));
        float strata=(1.-smoothstep(.01,.123,band))*fine;
        float h=ridge*.113+grit*.013-.025*mineral+.014*strata;
        // Cut the depression into the same height field used for lighting.
        // The fracture follows the existing mineral seams across facets.
        float bowl=0.,lip=0.,molten=0.;
        for(int i=0;i<pitCount;i++){
          vec3 offset=w-pits[i].xyz;
          float radius=pits[i].w;
          if(dot(offset,offset)>radius*radius*2.25)continue;
          float split=noise(p*13.+ridge);
          float r=length(offset)/radius+(grit-.5)*.23+(split-.5)*.46+(ridge-.5)*.45;
          float crater=1.-smoothstep(.09,.82,r);
          float wall=(1.-smoothstep(.02,.24,abs(r-.67)))*smoothstep(.16,.78,split);
          float crack=mineral*(1.-smoothstep(.45,1.29,r));
          bowl=max(bowl,(crater+.24*crack)*wear[i].x);
          lip=max(lip,wall*wear[i].x);
          molten=max(molten,(wall*.38+crack*.91+crater*(.19+grit*.67))*wear[i].y);
        }
        h+=lip*.042-bowl*.13;
        vec3 pt=w+h*d;
        vec3 n=normalize(cross(dFdx(pt),dFdy(pt))+.00005*d);
        float seam=smoothstep(.36,.69,ridge)*strata;
        float veins=max(smoothstep(.51,.74,ridge)*mineral,seam);
        vec3 col=lithic(w,n,d,ridge,grit,veins);
        col*=bed.y*(.82+.36*ridge+.26*strata);
        if(region<-.5){
          float ice=smoothstep(.49,.78,ridge+.15*mineral);
          float side=1.-abs(dot(d,normalize(cameraPosition-w)));
          col+=vec3(.095,.61,.78)*ice*(.092+side*side*.32+.16*seam);
        }else if(region>.5){
          float lava=smoothstep(.49,.72,ridge)*mineral*mineral;
          col+=vec3(.84,.147,.017)*lava*(.16+.48*grit);
        }
        col+=blueSpill(w,n)*(.38+.74*ridge);
        for(int i=0;i<8;i++){
          float power=localLights[i].w;
          if(power==0.)continue;
          vec3 delta=localLights[i].xyz-w;
          float r2=dot(delta,delta);
          float main=max(0.,dot(n,delta)*inversesqrt(.01+r2));
          vec3 tint=power<0.?vec3(1.,.063,.018):(power>1.?vec3(1.,.303,.027):vec3(.043,.32,1.));
          if(dot(lightTint[i],lightTint[i])>.001)tint=lightTint[i];
          float level=power>1.?power-1.:abs(power);
          float lit=smoothstep(-.13,.17,dot(d,delta));
          col+=tint*(.02+.89*main)*lit*level*(.41+ridge)/(1.+1.71*r2);
        }
        col*=1.-.81*bowl;
        col+=vec3(.113,.128,.154)*lip*(.24+grit);
        col+=vec3(1.41,.24,.032)*molten+vec3(.41,.71,.38)*molten*molten;
        float fog=smoothstep(43.,117.,distance(cameraPosition,w));
        gl_FragColor=vec4(mix(col,voidLight(),fog*.78),1.);
      }`
  })
}
