import {shipyard} from './yard.js'
import * as T from 'three'
import {motes} from './motes.js'
import {dock} from './station.js'
import nebula from './nebula.png'
import {ROCKS,RADIUS} from './battle.js'
import {planet,satellite} from './celestial.js'
import {sunlight,lighting,lightShader,primaryStar} from './lighting.js'
import {rockMaterial,rockMesh} from './geology.js'
import {rayState} from './rays.js'

const TAU=2*Math.PI
function generator(seed){
  return ()=> (seed=seed*16807%2147483647)/2147483647
}
function noiseMap(){
  const rand=generator(38699)
  const tex=new T.DataTexture(Uint8Array.from({length:512*512},()=>rand()*256),512,512,T.RedFormat)
  tex.magFilter=tex.minFilter=T.LinearFilter
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.needsUpdate=true
  return tex
}
export class Orbit extends T.Group{
  rocks=[]
  constructor(glow){
    super()
    const rand=generator(26611)
    const map=noiseMap()
    const sky=new T.TextureLoader().load(nebula)
    sky.colorSpace=T.SRGBColorSpace
    this.sky=new T.Mesh(new T.SphereGeometry(1200,112,80),new T.ShaderMaterial({
      side:T.BackSide,depthWrite:false,uniforms:{...lighting,sky:{value:sky},field:{value:map}},
      vertexShader:`
        varying vec2 tc;
        varying vec3 d;
        void main(){
          tc=uv;
          d=normal;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:lightShader+`
        varying vec2 tc;
        varying vec3 d;
        uniform sampler2D sky,field;
        void main(){
          vec3 q=normalize(d);
          vec2 axis=vec2(.00125,.0025);
          vec3 left=textureLod(sky,tc-vec2(axis.x,0.),1.39).rgb;
          vec3 right=textureLod(sky,tc+vec2(axis.x,0.),1.39).rgb;
          vec3 up=textureLod(sky,tc+vec2(0.,axis.y),1.39).rgb;
          vec3 down=textureLod(sky,tc-vec2(0.,axis.y),1.39).rgb;
          vec3 gas=min((left+right+up+down)*.33,textureLod(sky,tc,1.61).rgb);
          gas=mix(gas,min(left,right)+min(up,down),.19);
          float n=texture2D(field,tc*.24).r*.58+texture2D(field,tc*.76).r*.28+texture2D(field,tc*3.).r*.14;
          float fade=1.-smoothstep(.75,.994,abs(q.y));
          vec3 chroma=pow(max(gas,vec3(.000001)),vec3(.49))*(.67+.54*n);
          float density=dot(chroma,vec3(.19,.59,.22));
          float arm=exp(-abs(q.y+.19*sin(q.x*4.)+.073*n)*7.)*(.28+n);
          float wisp=exp(-abs(q.y+.086*sin(q.x*7.)+.17*n-.37)*7.)*n;
          vec3 blue=chroma*vec3(.274,.45,.703)+density*vec3(.028,.039,.164);
          blue+=arm*vec3(.015,.104,.263)+wisp*vec3(.079,.018,.116);
          vec3 amber=density*vec3(.84,.381,.165)+chroma.brg*vec3(.032,.056,.096);
          amber+=arm*vec3(.244,.076,.027)+wisp*vec3(.126,.036,.052);
          vec3 deep=mix(vec3(.005,.019,.076),vec3(.063,.019,.013),warmth);
          gl_FragColor=vec4(deep+mix(blue,amber,warmth)*fade,1.);
        }`
    }))
    // Fine stars are geometry, independent of the angular resolution of the gas.
    const xyz=[],flux=[]
    const stars=generator(539346)
    for(let i=0;i<36000;i++){
      const a=stars()*TAU,b=stars()*2-1,u=1100*Math.sqrt(1-b*b)
      xyz.push(u*Math.cos(a),1100*b,u*Math.sin(a))
      const light=.103+stars()**5*1.24
      const temp=stars()
      flux.push(light*(temp<.13?1.1:.49+temp*.36),light*.859,light*(temp<.13?.55:1.08))
    }
    const starsGeo=new T.BufferGeometry()
    starsGeo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
    starsGeo.setAttribute('color',new T.Float32BufferAttribute(flux,3))
    this.sky.add(new T.Points(starsGeo,new T.ShaderMaterial({
      transparent:true,vertexColors:true,blending:T.AdditiveBlending,depthWrite:false,
      vertexShader:`
        varying vec3 hue;
        void main(){
          hue=color;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
          gl_PointSize=1.34+pow(color.b,4.)*2.;
        }`,
      fragmentShader:`
        varying vec3 hue;
        void main(){
          vec2 q=gl_PointCoord-.5;
          gl_FragColor=vec4(hue,exp(-dot(q,q)*13.)*.95);
        }`
    })))
    this.sky.rotation.set(-.95,-.17,.57,'XZY')
    this.sky.updateMatrix()
    rayState.starField.value=sky
    rayState.worldToSky.value.setFromMatrix4(this.sky.matrix).transpose()
    this.sky.children[0].renderOrder=-10
    this.sky.renderOrder=-100
    this.clock={value:0}
    this.yard=shipyard(this.clock,glow)
    this.add(this.yard)
    this.planet=planet(map,this.clock)
    this.moon=satellite(map)
    this.add(this.moon)
    this.station=dock(glow)
    this.add(this.sky,this.planet,this.station)
    this.sun=primaryStar(map,this.clock)
    const light=new T.DirectionalLight(0xffe3bd,3.5)
    light.position.copy(sunlight)
    this.add(this.sun,light,new T.HemisphereLight(0x93c3ff,0x28213a,1.36))
    const shapes=Array.from({length:8},()=>rockMesh(rand()*19.))
    const mat=rockMaterial(map)
    for(const {x,z,r} of ROCKS){
      const mesh=new T.Mesh(shapes[Math.floor(rand()*8)],mat)
      mesh.position.set(x,0,z);mesh.scale.setScalar(r)
      mesh.rotation.set(rand()*4,rand()*6,rand()*4)
      this.add(mesh);this.rocks.push(mesh)
    }
    this.dust=motes(rand)
    this.add(this.dust)
    const border=[]
    for(let i=0;i<300;i++){
      const a=i*TAU/300
      border.push(new T.Vector3(RADIUS*Math.sin(a),0,RADIUS*Math.cos(a)))
    }
    const line=new T.LineLoop(new T.BufferGeometry().setFromPoints(border),new T.LineDashedMaterial({color:0x5bbcff,transparent:true,opacity:.58,dashSize:.72,gapSize:.57}))
    line.computeLineDistances()
    this.add(line)
  }
  animate(time,camera,p){
    this.dust.userData.velocity.set(p?.vx||0,0,p?.vz||0)
    this.sky.position.copy(camera.position)
    this.station.userData.animate(time)
    this.yard.userData.animate(time)
    this.clock.value=time
    this.planet.userData.surface.rotation.y=time*.0014
    this.moon.rotation.y=time*.003
    this.rocks.forEach((m,i)=>{m.rotation.y=time*.031*(i%3-1.45)+i})
  }
}
