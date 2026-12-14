import * as T from 'three'
import {rockMesh,stoneLight} from './geology.js'
import {sunlight,lighting,lightShader} from './lighting.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// Distant debris lives below the playable plane and moves past at a slower pace.
const vs=`
  attribute vec3 radial;
  varying vec3 p, outward;
  void main(){
    p=position;
    outward=radial;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }
`
const fs=stoneLight+`
  varying vec3 p, outward;
  uniform sampler2D gravel;
  float noise(vec2 x){
    return texture2D(gravel,x/256.).r;
  }
  void main(){
    vec2 uv=vec2(p.x,p.z*.819-p.y*.574);
    float ridge=abs(noise(uv*9.)-.46)*1.7;
    float grit=noise(uv*17.+ridge)+.55*noise(uv*37.);
    float h=(ridge*.45+grit*.31+noise(uv*4.))*.078;
    vec3 r=normalize(outward);
    vec3 pt=p+r*h;
    vec3 n=normalize(cross(dFdx(pt),dFdy(pt)));
    vec3 col=lithic(p,n,r,ridge,grit*.67,smoothstep(.54,.87,ridge)*.77);
    float fade=smoothstep(27.,112.,distance(p,cameraPosition));
    vec3 haze=voidLight()*.53+planetBounce()*.15;
    gl_FragColor=vec4(mix(col,haze,.17+.64*fade),1.);
  }
`

// Each strand curves across the sector below the flight plane. Larger,
// solid fragments and fine suspended dust share the same centre line.
const lane=x=>-11-.62*x+.0023*x*x
function debrisLane(gravel,rand){
  const strip=new T.PlaneGeometry(196,44,64,1)
  const pos=strip.attributes.position
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i)
    pos.setXYZ(i,x,-26,lane(x)-pos.getY(i))
  }
  const mist=new T.Mesh(strip,new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{...lighting,gravel},
    vertexShader:`
      varying vec2 path;
      void main(){
        path=(uv-.5)*vec2(196.,44.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:lightShader+`
      varying vec2 path;
      uniform sampler2D gravel;
      float dust(vec2 p){return texture2D(gravel,p/256.).r-.5;}
      void main(){
        vec2 p=path;
        float curl=5.2*dust(p*.073)+1.7*dust(p*.21);
        p.y+=curl;
        float lane=abs(p.y);
        float body=exp(-lane*.17)+.42*exp(-abs(p.y+6.)*.89);
        float detail=dust(p*vec2(.12,.31))+.56*dust(p*vec2(.37,1.4));
        detail+=.39*dust(p*vec2(.91,3.1)+detail)+.27*dust(p*6.4);
        float density=body*max(.0,.54+detail);
        density*=1.-smoothstep(.66,1.,max(abs(path.x)/98.,abs(path.y)/22.));
        vec3 glow=planetBounce()*.81+directSun()*.14;
        float dark=smoothstep(.33,.76,detail);
        gl_FragColor=vec4(mix(glow,voidLight()*.41,dark),min(.64,density*.49));
      }`
  }))
  const gravelGeo=new T.BufferGeometry(),xyz=[],size=[]
  for(let i=0;i<5400;i++){
    const x=(rand()-.5)*168,spread=rand()**2
    xyz.push(x,-26+(rand()-.5)*(3+13*spread),lane(x)+(rand()-.5)*(9+34*spread))
    size.push(rand())
  }
  gravelGeo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  gravelGeo.setAttribute('seed',new T.Float32BufferAttribute(size,1))
  mist.add(new T.Points(gravelGeo,new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:lighting,
    vertexShader:lightShader+`
      attribute float seed;
      varying vec3 tint;
      void main(){
        vec4 point=modelViewMatrix*vec4(position,1.);
        float size=pow(seed,5.);
        gl_Position=projectionMatrix*point;
        gl_PointSize=clamp((.91+size*3.1)*69./max(1.,-point.z),1.,5.);
        // A few facets catch the sun among the darker silhouettes.
        float glint=step(.77,fract(seed*47.1));
        tint=mix(voidLight()*.53,planetBounce()*.37+directSun()*.42,glint);
      }`,
    fragmentShader:`
      varying vec3 tint;
      void main(){
        vec2 q=gl_PointCoord-.5;
        gl_FragColor=vec4(tint,.86*(1.-smoothstep(.01,.25,dot(q,q))));
      }`
  })))
  return mist
}

export function belt() {
  let seed=214381
  const rand=()=> (seed=seed*16807%2147483647)/2147483647
  const list=[]

  for(let i=0;i<1200;i++) {
    const inLane=i>=416
    const size=.051+rand()**6*(inLane?.61:1.42)
    const x=(rand()-.5)*154
    const z=inLane?lane(x)+(rand()-.5)*24:(rand()-.5)*124-9
    const y=inLane?-20-rand()*14:-13-rand()*32-size
    if(Math.hypot(x+20.4,z-1)<14 || (Math.hypot(x,z-y-4)<8 && size>.37)) continue
    // Keep the dawn sightline clear at the start of a flight.
    const t=(31-y)/(31-sunlight.y)
    if(Math.hypot(x-sunlight.x*t,z-(34+(sunlight.z-34)*t))<size+1.37)continue
    const g=rockMesh(i*.317,size>1?6:size>.36?3:0)
    g.deleteAttribute('uv')
    g.deleteAttribute('normal')
    g.deleteAttribute('strata')
    g.scale(size,size,size)
    g.scale(.78+rand()*.46,.65+rand()*.5,.8+rand()*.8)
    g.rotateX(rand()*7);g.rotateY(rand()*7);g.rotateZ(rand()*7)
    g.setAttribute('radial',g.attributes.position.clone())
    g.translate(x,y,z)
    list.push(g)
  }
  const texture=new T.DataTexture(Uint8Array.from({length:65536},()=>rand()*256),256,256,T.RedFormat)
  texture.magFilter=texture.minFilter=T.LinearFilter
  texture.wrapS=texture.wrapT=T.RepeatWrapping
  texture.needsUpdate=true
  const gravel={value:texture}
  const mesh=new T.Mesh(mergeGeometries(list),new T.ShaderMaterial({
    vertexShader:vs,fragmentShader:fs,uniforms:{...lighting,gravel}
  }))
  mesh.add(debrisLane(gravel,rand))
  mesh.renderOrder=-1
  return mesh
}
