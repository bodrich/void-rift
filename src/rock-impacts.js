import * as T from 'three'
import {ImpactParticles} from './impact-particles.js'
import {impactAxes,noiseFor,stoneSurface} from './surface.js'
import {lighting,lightShader} from './lighting.js'
import {noiseVolume} from './noise.js'
import {PARTICLE_LAYER,particleDepth} from './soft-depth.js'

// The same chipped silicate cools at different rates. Mechanical hits carry
// most of their energy in the larger pieces, a beam continuously sheds grit.
const kinetic={scale:1,heat:.61,chunks:8}
const profiles={
  rail:{scale:1.38,heat:.86,chunks:13},
  pulse:{scale:.96,heat:.92,chunks:5},
  plasma:{scale:1.57,heat:1.65,chunks:10},
  beam:{scale:.81,heat:1.12,chunks:3},
  cutter:{scale:1.05,heat:1.36,chunks:5},
  gatling:{scale:.77,heat:.51,chunks:5}
}
const blast={scale:1.27,heat:1.08,chunks:11}
const ember=[1.42,.36,.087]
const limit=12,retention=3.6

// Actual closed, independently tumbling solids. Deform shared vertices
// identically on adjacent faces so there are no gaps in the silhouette.
function fragments(){
  return new ImpactParticles(new T.IcosahedronGeometry(1,0),512,{
    uniforms:{...lighting,field:{value:noiseVolume()}},
    vertexShader:`
      attribute vec4 origin,speed,shape;
      uniform float clock;
      varying vec3 world,local;
      varying float seed,heat,age;
      mat2 spin(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
      void main(){
        age=clock-origin.w;
        float t=age/speed.w;
        if(t<0.||t>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
        seed=shape.y;
        heat=shape.z;
        local=position;
        vec3 p=position*(.95+.26*sin(dot(position,vec3(8.,4.,13.))+seed*31.));
        p.y*=.45+seed*.39;
        p.z*=.54+.39*fract(seed*13.);
        p*=shape.x*(1.-smoothstep(.57,1.,t));
        p.xy=spin(seed*18.+age*shape.w)*p.xy;
        p.yz=spin(seed*45.-age*shape.w*.71)*p.yz;
        world=origin.xyz+speed.xyz*age+p;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:lightShader+`
      uniform highp sampler3D field;
      varying vec3 world,local;
      varying float seed,heat,age;
      void main(){
        vec3 n=normalize(cross(dFdx(world),dFdy(world)));
        float edge=1.-abs(dot(normalize(cameraPosition-world),n));
        float face=max(0.,dot(n,normalize(vec3(-.62,.81,-.22))));
        float grit=texture(field,local*.38+seed).r;
        float cleft=texture(field,local.yzx*.11+seed+grit*.023).r;
        float grain=(.38+.74*grit)*(.48+.64*cleft);
        vec3 stone=vec3(.071,.084,.116)+planetBounce()*(face*.71+edge*.36);
        stone+=directSun()*max(0.,dot(n,fromStar(world)))*.52;
        float hot=heat*exp(-age*(3.62+seed*2.35));
        float chip=smoothstep(-.7,.8,local.x+local.z*.53+seed-.5);
        vec3 rim=mix(vec3(1.67,.21,.019),vec3(2.4,1.32,.48),smoothstep(.12,1.74,hot));
        gl_FragColor=vec4(stone*grain*(.6+seed*.67)+rim*hot*(.16+chip+edge*.56)*(.46+grit),1.);
      }`
  })
}

// Integrate a short column through each expanding clump. Stop at the
// resolved scene depth, including the chips, instead of drawing over them.
// A negative radius denotes the short-lived white core at first contact.
function plumes(){
  const dust=new ImpactParticles(new T.PlaneGeometry(2,2),96,{
    transparent:true,depthWrite:false,premultipliedAlpha:true,
    uniforms:{field:{value:noiseVolume()}},
    vertexShader:`
      attribute vec4 origin,speed,shape;
      uniform float clock;
      varying vec2 coord;
      varying vec3 tint;
      varying float phase,radius,seed;
      void main(){
        float age=clock-origin.w;
        phase=age/speed.w;
        if(phase<0.||phase>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
        coord=position.xy;
        seed=fract(origin.w*71.+speed.x*9.)*31.;
        tint=shape.yzw;
        radius=shape.x*(.19+.81*sqrt(phase));
        if(shape.x<0.)radius=shape.x*(.65+.35*phase);
        vec4 center=modelViewMatrix*vec4(origin.xyz+speed.xyz*age,1.);
        center.xy+=coord*abs(radius);
        gl_Position=projectionMatrix*center;
      }`,
    fragmentShader:particleDepth+`
      uniform highp sampler3D field;
      varying vec2 coord;
      varying vec3 tint;
      varying float phase,radius,seed;
      float sampleDust(vec3 p){return texture(field,p/32.).r;}
      void main(){
        float r=dot(coord,coord);
        if(r>=1.)discard;
        float z=sqrt(1.-r);
        float lengthZ=min(2.*z,z+surfaceGap()/abs(radius));
        if(lengthZ<=0.)discard;
        if(radius<0.){
          vec3 light=tint*exp(-r*6.)+vec3(2.6,2.32,2.)*exp(-r*31.);
          gl_FragColor=vec4(light*min(1.,lengthZ*2.)*pow(1.-phase,2.),0.);
          return;
        }
        float stepZ=lengthZ/7.;
        vec3 p=vec3(coord,z-.5*stepZ);
        vec4 sum=vec4(0.);
        for(int i=0;i<7;i++){
          vec3 q=p*3.7+vec3(seed,phase*1.4,-phase);
          float f=.58*sampleDust(q)+.29*sampleDust(q.yzx*2.37)+.13*sampleDust(q*6.1);
          float density=max(0.,f*2.48-.69-dot(p,p))*(1.-smoothstep(.49,1.,dot(p,p)));
          float a=min(.95,density*stepZ*2.2);
          vec3 ash=mix(vec3(.09,.09,.12),vec3(.62,.63,.69),f*(.82+.31*p.y));
          vec3 backlit=tint*exp(-phase*6.)*(.7+f);
          sum+=vec4((ash+backlit)*a,a)*(1.-sum.a);
          p.z-=stepZ;
        }
        gl_FragColor=sum*(1.-smoothstep(.09,1.,phase));
      }`
  })
  dust.renderOrder=3
  dust.layers.set(PARTICLE_LAYER)
  return dust
}

function locate(b,radial){
  const hit=stoneSurface(b.shot,b.model,radial)
  Object.assign(b,hit)
  b.mesh=hit.mesh
  b.axes=impactAxes(b.shot,b.normal)
  if(b.mesh){
    const basis=new T.Matrix3().setFromMatrix4(b.mesh.matrixWorld)
    b.localNormal=b.normal.clone().applyMatrix3(basis.transpose()).normalize()
  }
}

export class RockImpacts extends T.Group{
  chips=fragments()
  dust=plumes()
  marks=[]
  facetMatrix=new T.Matrix3()
  uniforms={
    pitCount:{value:0},
    pits:{value:Array.from({length:limit},()=>new T.Vector4())},
    wear:{value:Array.from({length:limit},()=>new T.Vector2())}
  }
  constructor(){
    super()
    this.add(this.chips,this.dust)
  }
  clear(){
    this.marks.length=this.uniforms.pitCount.value=0
    this.chips.reset()
    this.dust.reset()
  }
  eject(b,time,small,reduced){
    const {normal,point,axes,profile,detail,color,random}=b
    const {scale,heat,chunks}=profile
    const {axis,side,grazing}=axes
    const size=scale*(small?.66:1)*(1.22-.22*detail)
    const strength=(.71+.29*detail)*(reduced?.31:small?.46:1)
    let azimuth=random()*Math.PI*2
    const velocity=speed=>{
      // Stratify the azimuth so a small burst still has a broad silhouette
      // even if the surface normal points straight at the camera.
      azimuth+=2.4+(random()-.5)*1.67
      const spread=(.46+random()*1.69)*(1-.43*grazing)
      return normal.clone().multiplyScalar(.92-.52*grazing)
        .addScaledVector(axis,Math.cos(azimuth)*spread+grazing*1.39)
        .addScaledVector(side,Math.sin(azimuth)*spread)
        .normalize().multiplyScalar(speed*(reduced?.52:1))
    }
    const count=Math.ceil(chunks*strength)
    for(let i=0;i<count+Math.ceil(16*strength);i++){
      const big=i<count
      const radius=size*(big?.091+.085*random():.036+.044*random())
      const speed=(big?3.2+3.75*random():4.7+random()*6.4)*Math.sqrt(size)
      const life=big?.55+random()*.42:.19+random()*.32
      const glow=big?heat*(.13+.35*random()):i%3===0?2.07*Math.sqrt(heat):heat*(.18+random()*.65)
      this.chips.emit(time+random()*.028,point,velocity(speed),life,radius,random(),glow,5+random()*17)
    }
    if(!small&&!reduced)this.dust.emit(time,point,normal,.115,-.58*size,...color)
    const clouds=small||reduced?1:detail>.45?5:4
    for(let i=0;i<clouds;i++){
      const radius=size*(i?.61+random()*.52:1.29)
      this.dust.emit(time+random()*.024,point,velocity(i?1.97+random()*2.48:.87),
        (.48+random()*.34)*(small?.72:1),radius,...color)
    }
  }
  hit(shot,model,color,detail,reduced){
    const {kind,source,time,rockId=shot.rock.id??shot.rock.x+'/'+shot.rock.z,eventId}=shot
    const held=kind==='beam'||kind==='cutter'
    const profile=profiles[kind]??(shot.blast?blast:kinetic)
    const b={shot:{...shot},source,rockId,model,profile,held,color,random:noiseFor(rockId,eventId),
      start:time,refreshed:time,lastEject:time}
    locate(b)
    b.detail=detail(b.point)
    // Repeated hits reheat one dent. They still chip it, without stacking
    // full flashes, lamps or surface decals at automatic fire rates.
    const index=this.marks.findIndex(a=>a.model===model&&a.rockId===rockId&&
      (a.held?held&&a.source===source:a.point.distanceToSquared(b.point)<.25**2))
    let small=false
    if(index>=0){
      const prior=this.marks.splice(index,1)[0]
      small=time-prior.start<.105&&profile.scale<=prior.profile.scale
      if(small)b.start=prior.start
    }
    this.eject(b,time,small,reduced)
    if(this.marks.length===limit){
      const oldest=this.marks.findIndex(a=>!a.held)
      this.marks.splice(Math.max(0,oldest),1)
    }
    this.marks.push(b)
    return b
  }
  advance(t,beams,lamp,reduced){
    const {pitCount,pits,wear}=this.uniforms
    pitCount.value=0
    for(let i=this.marks.length-1;i>=0;i--){
      const b=this.marks[i],{shot,model,profile}=b
      if(b.held){
        const beam=beams.find(s=>s.source===b.source&&s.rockId===b.rockId)
        if(beam){
          b.refreshed=t
          Object.assign(shot,{x:beam.endX,z:beam.endZ,height:beam.endHeight,vx:beam.vx,vz:beam.vz})
          locate(b)
          if(t-b.lastEject>=(reduced?.29:.135)){
            this.eject(b,t,true,reduced)
            b.lastEject=t
          }
        }else b.held=false
      }
      const age=Math.max(0,t-b.refreshed)
      if(age>=retention){this.marks.splice(i,1);continue}
      if(!model?.visible)continue
      if(!b.mesh||model.geometry!==b.geometry)locate(b,b.mesh?b.radial:null)
      if(!b.mesh)continue
      model.updateWorldMatrix(true,false)
      const {point,normal,color}=b
      point.copy(b.local).applyMatrix4(model.matrixWorld)
      normal.copy(b.localNormal).applyNormalMatrix(this.facetMatrix.getNormalMatrix(model.matrixWorld))
      const peak=1-T.MathUtils.smoothstep(t-b.start,.016,.114)
      const heat=profile.heat*Math.exp(-age*3.2/profile.heat)
      const slot=pitCount.value++
      pits.value[slot].set(point.x,point.y,point.z,.47*profile.scale)
      wear.value[slot].set(1-T.MathUtils.smoothstep(age,2.1,retention),heat)
      lamp(point,normal,b.held||peak>.13?color:ember,
        (reduced?.38:1)*peak*1.79*profile.scale+(b.held?.83:.48*heat))
    }
    this.chips.advance(t)
    this.dust.advance(t)
  }
}
