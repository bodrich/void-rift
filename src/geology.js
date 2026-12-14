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
  for(let i=0;i<a.count;i++){
    const x=a.getX(i),y=a.getY(i),z=a.getZ(i)
    const sample=f=>simplex.noise3d(x*f+k,y*f-k*.36,z*f+k*.11)
    const chunk=sample(1.24)*.182+sample(2.61)*.115
    const edges=Math.abs(sample(4.9))*.085+Math.abs(sample(9.2))*.044
    const r=.977+chunk+edges-(detail>8?.025*Math.abs(sample(17.9)):0)
    const cut=Math.max(0,(x*.79+y*.61)*r-.89)*.73
    a.setXYZ(i,x*r-cut*.79,y*r*.936-cut*.61,z*r*1.057)
  }
  return g
}
export const stoneLight=lightShader+`
  uniform vec3 bounceSource;
  vec3 lithic(vec3 p,vec3 n,vec3 radial,float ridge,float grit,float vein){
    vec3 eye=normalize(cameraPosition-p);
    vec3 sun=fromStar(p);
    vec3 planet=normalize(bounceSource-p);
    float nearEdge=pow(1.-clamp(dot(eye,radial),0.,1.),3.);
    float solar=max(0.,dot(n,sun))*smoothstep(-.33,.57,dot(radial,sun));
    float earth=smoothstep(-.96,.24,dot(radial,planet))*max(.0,dot(planet,n)+.45);
    vec3 scatter=normalize(vec3(sun.x,.39,sun.z*.42));
    float sky=smoothstep(-.42,.81,dot(radial,scatter))*max(0.,dot(n,scatter));
    float gloss=pow(max(0.,dot(reflect(-sun,n),eye)),27.);
    float dust=.38+.83*ridge+.33*grit;
    vec3 minerals=mix(vec3(.671,.697,.803),vec3(1.,.722,.396),vein);
    // The direct beam only catches a few facets on backlit stones. A broad
    // coloured return from the planet brings out relief deep in shadow.
    vec3 direct=directSun()*(.81*solar+gloss*(.09+.47*vein)*smoothstep(-.21,.08,dot(radial,sun)));
    vec3 bounce=planetBounce()*(.289*earth+.086*nearEdge)*(1.+warmth*.57);
    vec3 ambient=voidLight()*(.21+.61*ridge)*(.73+.37*n.y);
    vec3 fill=mix(vec3(.278,.372,.554),vec3(.847,.603,.279),warmth);
    vec3 color=minerals*dust*(direct+bounce+ambient+fill*sky*.92);
    color+=nearEdge*directSun()*(.115+.263*grit)*smoothstep(-.1,.56,dot(radial,sun));
    return color;
  }
`
export function rockMaterial(map,scars){
  return new T.ShaderMaterial({
    uniforms:{...lighting,...driveLamp,...scars,localLights:rayState.localLights,lightTint:rayState.lightTint,field:{value:map}},
    defines:{PIT_LIMIT:scars.pits.value.length},
    vertexShader:`
      varying vec3 p,w,N;
      void main(){
        p=position;
        w=(modelMatrix*vec4(position,1.)).xyz;
        N=mat3(modelMatrix)*normal;
        gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
      }`,
    fragmentShader:terrain+spillShader+stoneLight+`
      varying vec3 p,w,N;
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
        float h=ridge*.187+grit*.024-.046*mineral;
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
        float veins=smoothstep(.51,.74,ridge)*mineral;
        vec3 col=lithic(w,n,d,ridge,grit,veins);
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
