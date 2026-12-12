import * as T from 'three'
import {rockMesh,stoneLight} from './geology.js'
import {sunlight,lighting} from './lighting.js'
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
    float fade=smoothstep(31.,103.,distance(p,cameraPosition));
    gl_FragColor=vec4(mix(col,voidLight()*.97,.08+.63*fade),1.);
  }
`
export function belt() {
  let seed=214381
  const rand=()=> (seed=seed*16807%2147483647)/2147483647
  const list=[]

  for(let i=0;i<800;i++) {
    const size=.044+rand()**6*1.54
    const x=(rand()-.5)*134
    const z=(rand()-.5)*115-9
    if(Math.hypot(x+20.4,z-1)<16 || (Math.hypot(x,z+9)<6 && size>.6)) continue
    const y=-11-rand()*29-size
    // Keep the dawn sightline clear at the start of a flight.
    const t=(23.6-y)/(23.6-sunlight.y)
    if(Math.hypot(x-sunlight.x*t,z-(20.52+(sunlight.z-20.52)*t))<size+2.22)continue
    const g=rockMesh(i*.317,size>1?6:size>.36?3:0)
    g.deleteAttribute('uv')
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
  const mesh=new T.Mesh(mergeGeometries(list),new T.ShaderMaterial({
    vertexShader:vs,fragmentShader:fs,uniforms:{...lighting,gravel:{value:texture}}
  }))
  mesh.renderOrder=-1
  return mesh
}
