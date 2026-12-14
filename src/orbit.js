import {shipyard} from './yard.js'
import * as T from 'three'
import {motes} from './motes.js'
import {dock} from './station.js'
import nebula from './nebula.png'
import {ROCKS,RADIUS} from './battle.js'
import {planet,satellite} from './celestial.js'
import {sunlight,lighting,lightShader,primaryStar} from './lighting.js'
import {BY_ID} from './sector.js'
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
  constructor(glow,scars){
    super()
    const rand=generator(26611)
    const map=noiseMap()
    const sky=new T.TextureLoader().load(nebula)
    sky.colorSpace=T.SRGBColorSpace
    sky.wrapS=T.RepeatWrapping
    this.lens=new T.Vector4(0,0,0,0)
    this.haze={value:0}
    this.sky=new T.Mesh(new T.SphereGeometry(1200,112,80),new T.ShaderMaterial({
      side:T.BackSide,depthWrite:false,uniforms:{...lighting,obscurity:this.haze,lens:{value:this.lens},sky:{value:sky},field:{value:map}},
      vertexShader:`
        varying vec2 uvSky;
        varying vec3 d;
        void main(){
          uvSky=uv;
          d=normal;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:lightShader+`
        varying vec2 uvSky;
        varying vec3 d;
        uniform sampler2D sky,field;
        uniform vec4 lens;
        uniform float obscurity;
        void main(){
          vec3 q=normalize(d);
          vec2 tc=uvSky;
          float halo=0.;
          if(lens.w>0.){
            vec3 v=q-lens.xyz;
            float r=length(v)/lens.w;
            if(r<1.){
              float strength=(1.-smoothstep(.26,1.,r))*.58;
              vec3 bent=normalize(q-v*strength);
              tc=vec2(.5-atan(bent.z,bent.x)/6.2831853,1.-acos(clamp(bent.y,-1.,1.))/3.14159265);
              halo=exp(-abs(r-.33)*23.)*.34+pow(1.-r,3.)*.25;
            }
          }
          // The source nebula is a flat painting. Blend both sides into
          // the same longitude before reaching the UV seam.
          vec2 axis=vec2(.00125,.0025);
          vec3 left=textureLod(sky,tc-vec2(axis.x,0.),1.39).rgb;
          vec3 right=textureLod(sky,tc+vec2(axis.x,0.),1.39).rgb;
          vec3 up=textureLod(sky,tc+vec2(0.,axis.y),1.39).rgb;
          vec3 down=textureLod(sky,tc-vec2(0.,axis.y),1.39).rgb;
          vec3 gas=min((left+right+up+down)*.33,textureLod(sky,tc,1.61).rgb);
          gas=mix(gas,min(left,right)+min(up,down),.19);
          float edge=smoothstep(.0,.062,min(tc.x,1.-tc.x));
          gas=mix(textureLod(sky,vec2(.5,tc.y),2.).rgb,gas,edge);
          vec2 cell=vec2(q.x+q.z*.439,q.y+q.z*.55);
          float n=texture2D(field,cell*.087).r*.58+texture2D(field,cell*.22).r*.28+texture2D(field,cell*.75).r*.14;
          float fade=1.-smoothstep(.75,.994,abs(q.y));
          vec3 chroma=pow(max(gas,vec3(.000001)),vec3(.49))*(.67+.54*n);
          float density=dot(chroma,vec3(.19,.59,.22));
          float arm=exp(-abs(q.y+.19*sin(q.x*4.)+.073*n)*7.)*(.28+n);
          float wisp=exp(-abs(q.y+.086*sin(q.x*7.)+.17*n-.37)*7.)*n;
          vec3 blue=chroma*vec3(.274,.45,.703)+density*vec3(.028,.039,.164);
          blue+=arm*vec3(.015,.104,.263)+wisp*vec3(.079,.018,.116);
          vec3 amber=density*vec3(.84,.381,.165)+chroma.brg*vec3(.032,.056,.096);
          amber+=arm*vec3(.244,.076,.027)+wisp*vec3(.126,.036,.052);
          float band=exp(-abs(q.z*.33+q.y*.68-.094*sin(5.*q.x)-.21)*8.);
          blue+=band*(.28+n)*chroma.b*vec3(.52,.068,.69);
          vec3 deep=mix(vec3(.005,.019,.076),vec3(.063,.019,.013),warmth);
          vec3 skyColor=deep+mix(blue,amber,warmth)*fade+halo*vec3(.49,.14,1.);
          if(region<-.5){
            float lace=pow(max(.0,1.-abs(q.x+.38*q.z-.4*n)*2.),4.);
            skyColor=vec3(.004,.026,.051)+blue*vec3(.3,.94,.78)+vec3(.04,.44,.41)*lace*density*(1.+wisp);
          }else if(region>.5){
            float dustArc=exp(-abs(q.z+q.y*.7+.12*sin(q.x*6.+n)) * 11.);
            skyColor=vec3(.056,.004,.019)+amber*vec3(.79,.37,.56)+vec3(.791,.141,.01)*dustArc*density;
          }
          vec3 storm=vec3(.018,.008,.06)+vec3(.055,.064,.12)*smoothstep(.15,.84,n);
          gl_FragColor=vec4(mix(skyColor,storm,obscurity*.9),1.);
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
      transparent:true,vertexColors:true,blending:T.AdditiveBlending,depthWrite:false,uniforms:{obscurity:this.haze},
      vertexShader:`
        varying vec3 hue;
        void main(){
          hue=color;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
          gl_PointSize=1.34+pow(color.b,4.)*2.;
        }`,
      fragmentShader:`
        varying vec3 hue;
        uniform float obscurity;
        void main(){
          vec2 q=gl_PointCoord-.5;
          gl_FragColor=vec4(hue,exp(-dot(q,q)*13.)*(.95-.88*obscurity));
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
    this.twin=this.moon.clone()
    this.twin.scale.setScalar(.56)
    this.twin.visible=false
    this.add(this.moon,this.twin)
    this.station=dock(glow)
    this.add(this.sky,this.planet,this.station)
    this.sun=primaryStar(map,this.clock)
    const light=new T.DirectionalLight(0xffe3bd,3.5)
    light.position.copy(sunlight)
    this.add(this.sun,light,new T.HemisphereLight(0x93c3ff,0x28213a,1.36))
    const shapes=Array.from({length:8},()=>rockMesh(rand()*19.))
    const mat=rockMaterial(map,scars)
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
    this.border=line
    this.space=[this.planet,this.sun,this.moon].map(o=>o.position.clone())
    this.planet.children[1].material.uniforms.centre.value=this.planet.position
  }
  sector(active){
    this.active=active
    if(!active){this.location(null);this.station.userData.detail(2)}
    const b=BY_ID.B2
    this.station.position.set(active?b.x:-20.4,active?-11:-18,active?b.z:1)
    this.station.updateMatrix()
    this.station.children[0].material.uniforms.inverseDock.value.copy(this.station.matrix).invert()
    this.yard.position.set(active?b.x+32:30,active?-31:-57,active?b.z-55:-12.27)
    this.border.visible=!active
    this.rocks.forEach(m=>m.visible=!active)
    if(!active)ROCKS.forEach(({x,z,r},i)=>rayState.bodies.value[i].set(x,0,z,r))
    this.anchor(null)
  }
  placeRocks(rocks){
    for(const [i,{x,z,r}] of rocks.entries()){
      const mesh=this.rocks[i]
      mesh.position.set(x,0,z)
      mesh.scale.setScalar(r)
      rayState.bodies.value[i].set(x,0,z,r)
    }
  }
  location(system){
    this.haze.value=0
    this.remote=system==='solveig'||system==='cinnabar'
    this.ice=system==='solveig'
    lighting.region.value=this.remote?(this.ice?-1:1):0
    this.twin.visible=system==='cinnabar'
    this.station.visible=this.yard.visible=!this.remote
  }
  anchor(camera){
    const [planet,sun,moon]=this.space
    this.planet.position.copy(planet)
    this.sun.position.copy(sun)
    this.moon.position.copy(moon)
    if(camera&&(this.active||this.remote)){
      this.planet.position.set(486,-285,235).add(camera.position)
      this.sun.position.copy(sun).add(camera.position)
      this.moon.position.copy(moon).add(camera.position)
      if(this.remote){
        const sign=this.ice?1:-1
        this.planet.position.set(sign*304,-344,-451).add(camera.position)
        this.moon.position.set(-sign*143,-351,-431).add(camera.position)
        this.twin.position.set(193,-340,-462).add(camera.position)
        this.sun.position.set(-sign*432,-556,-865).add(camera.position)
      }
    }
    lighting.bounceSource.value=this.planet.position
    lighting.starPosition.value=this.sun.position
    rayState.planetCenter.value.copy(this.planet.position)
  }
  animate(time,camera,p){
    this.dust.userData.velocity.set(p?.vx||0,0,p?.vz||0)
    this.dust.material.uniforms.clock.value=p?time:0
    this.sky.position.copy(camera.position)
    const {x,z}=BY_ID.P6,eye=camera.position
    const d=Math.hypot(x-eye.x,z-eye.z,eye.y+2.6)
    this.lens.w=0
    if(this.active&&!this.remote&&d<115){
      const dir=this.pole??=new T.Vector3()
      dir.set(x-eye.x,-2.6-eye.y,z-eye.z).normalize().applyMatrix3(rayState.worldToSky.value)
      this.lens.set(dir.x,dir.y,dir.z,Math.min(.85,8/d)*(1-T.MathUtils.smoothstep(d,75,115)))
    }
    this.anchor(camera)
    if(!this.remote){
      this.station.userData.animate(time)
      this.yard.userData.animate(time)
    }
    this.clock.value=time
    this.planet.userData.surface.rotation.y=time*.0014
    this.moon.rotation.y=time*.003
    this.twin.rotation.y=-time*.005+.64
    this.rocks.forEach((m,i)=>{m.rotation.y=time*.031*(i%3-1.45)+i})
  }
}
