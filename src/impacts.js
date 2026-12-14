import * as T from 'three'
import {ImpactParticles} from './impact-particles.js'
import {RockImpacts} from './rock-impacts.js'
import {hullGeometry} from './hulls.js'
import {ContactFlashes,impactAxes,noiseFor} from './surface.js'
import {lighting,lightShader} from './lighting.js'
import {pickedFacet} from './targeting.js'
import {attitude,ripple,toWorld} from './shield.js'

// The simulation tests a handful of 2D volumes. Only on confirmed hits do we
// need the nearest actual surface. A local-space point follows the same plate
// through yaw, pitch and roll. Keep render-only coordinates out of the sim.
const surfaces=new WeakMap()
export const scarLocation=mark=>surfaces.get(mark)?.point??mark

export function updateScars(mesh,burns,time){
  mesh.material.uniforms.scarCount.value=0
  for(const mount of mesh.userData.mounts){
    mount.material.uniforms.scarCount.value=0
    mount.userData.barrel.material.uniforms.scarCount.value=0
  }
  for(const mark of burns){
    const hit=surfaces.get(mark)
    if(!hit||time<mark.when)continue
    const {point,normal,axis}=hit.piece??hit
    const {stretch,heat}=hit
    const uniforms=(hit.piece?.object??mesh).material.uniforms
    const i=uniforms.scarCount.value++
    const hot=heat*Math.exp(-(time-mark.when)*3.7/heat)
    uniforms.scars.value[i].set(point.x,point.y,point.z,mark.radius)
    uniforms.scarFaces.value[i].set(normal.x,normal.y,normal.z,hot)
    uniforms.scarAxes.value[i].set(axis.x,axis.y,axis.z,stretch)
  }
}

// The mark and its short-lived flash both ride articulated fittings.
// Reconstruct only the local transform, independent of the flight pose.
function pieceFrame({object,mount}){
  mount.updateMatrix()
  if(object===mount)return mount.matrix
  object.updateMatrix()
  return mount.matrix.clone().multiply(object.matrix)
}
// Cast vertically onto the upper armour. Move inwards if the chosen line
// passes through a gap between the outriggers. Never attach to the underside.
function deck(v,shot,vertices,normal){
  const dir=new T.Vector3(shot.vx,0,shot.vz).applyQuaternion(attitude(v).invert())
  dir.y=0
  dir.normalize()
  const offset=shot.lane==='far'?(v.kind==='heavy'?2.08:1.72):.16
  const x=dir.x*offset+dir.z*(shot.spread??0)*.71
  const z=dir.z*offset-dir.x*(shot.spread??0)*.71
  const ray=new T.Ray(new T.Vector3(),new T.Vector3(0,-1,0))
  const face=new T.Triangle(),sample=new T.Vector3()
  for(const k of [1,.79,.55,.25,0]){
    ray.origin.set(x*k,5,z*k)
    let y=-Infinity
    for(let i=0;i<vertices.count;i+=3){
      face.setFromAttributeAndIndices(vertices,i,i+1,i+2)
      if(ray.intersectTriangle(face.a,face.b,face.c,false,sample)&&sample.y>y){
        y=sample.y
        face.getNormal(normal)
        if(normal.y<0)normal.negate()
      }
    }
    if(y>=0)return new T.Vector3(ray.origin.x,y,ray.origin.z)
  }
}
export function plate(v,shot,direct=true,normal=new T.Vector3(),mark){
  const picked=Number.isFinite(mark?.y)
  const q=picked?new T.Vector3().copy(mark):new T.Vector3(shot.x-v.x,shot.height??.41,shot.z-v.z)
    .applyQuaternion(attitude(v).invert()).divideScalar(v.scale)
  const facet=picked&&pickedFacet(shot.local)
  if(facet){
    // Clip spread to the edges of the picked triangle, not its infinite plane.
    const pose=facet.fixturePose
    if(pose)q.applyMatrix4(pose.toPiece)
    normal.copy(facet.normal)
    const point=facet.triangle.closestPointToPoint(q,new T.Vector3())
    if(!pose)return point
    const frame=pieceFrame(pose)
    normal.transformDirection(frame)
    return point.applyMatrix4(frame)
  }
  const vertices=hullGeometry(v.kind,v.loadout??{classId:v.classId,projectId:v.projectId}).attributes.position
  if(!picked&&direct&&(shot.lane==='deck'||shot.lane==='far')){
    const top=deck(v,shot,vertices,normal)
    if(top)return top
  }
  const face=new T.Triangle(),sample=new T.Vector3(),best=new T.Vector3()
  let min=Infinity
  for(let i=0;i<vertices.count;i+=3){
    face.setFromAttributeAndIndices(vertices,i,i+1,i+2)
    face.closestPointToPoint(q,sample)
    if(!picked&&sample.y<0)continue
    const d=sample.distanceToSquared(q)
    if(d<min){min=d;best.copy(sample);face.getNormal(normal)}
  }
  if(normal.dot(best)<0)normal.negate()
  return best
}

const ice=[.035,.67,1.9],violet=[.67,.19,1.8],copper=[1.62,.41,.065]
const tint=b=>b.color?new T.Color(b.color).toArray():b.friend?ice:[1.34,.051,.098]
const continuous=b=>b.kind==='beam'||b.kind==='cutter'
const explosive=b=>!!b.blast||b.kind==='plasma'

// The scar's long axis follows the shot. Kinetic hits gouge and shed
// splinters, coherent light cuts narrow channels, plasma pools and cools slowly.
const kinetic={sparks:18,chips:7,heat:.87,stretch:.56,speed:1}
const energy={sparks:11,chips:3,heat:1.08,stretch:.92,speed:.81,ion:true}
const blast={sparks:23,chips:11,heat:1.2,stretch:.18,speed:1.12}
const styles={
  rail:{sparks:34,chips:16,heat:1.23,stretch:1.1,speed:1.47,ion:true},
  plasma:{sparks:24,chips:9,heat:1.56,stretch:.12,speed:.88},
  cutter:{sparks:14,chips:4,heat:1.39,stretch:.42,speed:.72},
  beam:energy,pulse:energy,emp:energy,hostile:energy,heavy:energy
}

// Closed, twisted pieces of armour. The torn edge stays hotter than the
// painted faces, then the same fragments catch sunlight as they tumble.
class Flakes extends ImpactParticles{
  constructor(){
    super(new T.IcosahedronGeometry(1,0),512,{
      uniforms:{...lighting},
      vertexShader:`
        attribute vec4 origin,speed,shape;
        uniform float clock;
        varying vec3 world;
        varying float age,seed,heat,edge;
        mat2 rot(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
        void main(){
          age=clock-origin.w;
          float phase=age/speed.w;
          if(phase<0.||phase>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
          seed=shape.y;
          heat=shape.z;
          vec3 p=position;
          edge=p.y+p.x*.42;
          p.x*=.23+.42*seed;
          p.y+=p.x*(seed*2.-1.);
          p.z=p.z*.15+p.y*p.x*.54;
          p*=shape.x*(1.-smoothstep(.55,1.,phase));
          float turn=age*shape.w;
          p.xy=rot(seed*31.+turn)*p.xy;
          p.yz=rot(seed*19.-turn*.61)*p.yz;
          p.xz=rot(seed*7.+turn*.4)*p.xz;
          world=origin.xyz+speed.xyz*age+p;
          gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
        }`,
      fragmentShader:lightShader+`
        varying vec3 world;
        varying float age,seed,heat,edge;
        void main(){
          vec3 n=normalize(cross(dFdx(world),dFdy(world)));
          vec3 eye=normalize(cameraPosition-world);
          vec3 L=fromStar(world);
          float rim=pow(1.-clamp(dot(n,eye),0.,1.),2.);
          float spec=pow(max(0.,dot(reflect(-eye,n),L)),14.);
          vec3 steel=vec3(.055,.069,.09)+planetBounce()*(.07+rim*.34);
          steel+=directSun()*(max(0.,dot(n,L))*.21+spec*.95);
          float temp=heat*exp(-age*(4.2+seed*5.));
          vec3 glow=mix(vec3(1.72,.18,.018),vec3(2.2,1.32,.56),smoothstep(.33,1.4,temp));
          gl_FragColor=vec4(steel+glow*temp*(.15+smoothstep(.11,.77,edge)+rim*.39),1.);
        }`
    })
  }
}

// Spread the spray around the normal with a forward bias at shallow angles.
// Detached fragments inherit the ship's velocity just once at separation.
export function ejecta(axes,normal,speed,random){
  const {axis,side,grazing}=axes
  const angle=random()*Math.PI*2
  const spread=.31+random()*1.34
  return normal.clone().multiplyScalar(.81+random()*.73-.62*grazing)
    .addScaledVector(axis,Math.cos(angle)*spread*(1-.64*grazing)+grazing*1.13)
    .addScaledVector(side,Math.sin(angle)*spread*(1-.32*grazing))
    .normalize().multiplyScalar(speed)
}
function fragments(flares,flakes,b,at,detail,seed,reduced){
  const {point,normal,axes,paired,style,target,direct}=b
  const random=noiseFor(target.id??target.kind,seed)
  const inherit=new T.Vector3(target.vx||0,0,target.vz||0)
  const strength=(.48+.52*detail)*(reduced?.22:1)*(paired?.42:direct?1:.29)
  const scale=Math.sqrt(b.radius/.45)
  const scatter={...axes,grazing:axes.grazing*.29}
  const move=(speed,fan=axes)=>ejecta(fan,normal,speed*style.speed*(reduced?.52:1),random).add(inherit)
  const start=point.clone().addScaledVector(normal,.016)
  const sparks=Math.ceil(style.sparks*strength)
  for(let i=0;i<sparks;i++){
    const early=i<sparks*.63
    const delay=early?random()*.009:.006+random()*.039
    const v=early?move(9+random()*12):move(3+random()*8,scatter)
    const spot={x:start.x+inherit.x*delay,height:start.y,z:start.z+inherit.z*delay}
    const color=style.ion&&i%3!==0?b.color:copper
    flares.put(7,at+delay,spot,color,(early?.085:.16)+random()*.126,v.x,v.y,v.z)
  }
  for(let i=0;i<Math.ceil(style.chips*strength);i++){
    const delay=random()*.021
    const size=(.026+.062*random()**2)*scale
    const origin=start.clone().addScaledVector(inherit,delay)
    flakes.emit(at+delay,origin,move(2.5+random()*5.4,i%2?axes:scatter),.32+random()*.36,
      size,random(),style.heat*(.62+random()),12+random()*24)
  }
}

export class Impacts {
  flakes=new Flakes()
  flashes=new ContactFlashes()
  active=[]
  rocks=new RockImpacts()
  clear(){
    this.active.length=0
    this.rocks.clear()
    this.flashes.begin()
    this.flashes.finish()
    this.flakes.reset()
  }
  detail(p){
    if(!this.camera)return 1
    const h=this.viewportHeight??720
    const px=h*this.camera.projectionMatrix.elements[5]*.48/Math.max(.1,p.distanceTo(this.camera.position))
    return T.MathUtils.smoothstep(px,12,32)
  }
  stone(shot,mesh){
    return this.rocks.hit(shot,mesh,tint(shot),point=>this.detail(point),this.reduced)
  }
  strike(hit,flares){
    const {shot,target:v,absorbed,broken,mark,time,direct,eventId}=hit
    const glass=absorbed>0
    const shield=glass&&ripple(v,time,broken,direct&&Math.hypot(shot.vx,shot.vz)>0?{...shot,scatter:null}:shot)
    const n=new T.Vector3(0,1,0)
    const metal=mark&&plate(v,shot,direct,n,mark)
    const local=shield||metal
    if(!local)return
    if(!n.lengthSq())n.set(0,1,0)
    const point=toWorld(v,local)
    const kind=shot.kind,held=continuous(shot)
    const ongoing=held&&this.active.find(b=>b.target===v&&b.kind===kind&&b.source===shot.source&&time-b.start<.16)
    const near=!broken&&this.active.find(b=>b.target===v&&glass===b.glass&&time-b.peakAt<.09&&
      (b.radius??0)>=(mark?.radius??0)*.77&&
      b.local.distanceToSquared(local)*v.scale*v.scale<=.25**2)
    const paired=!!near||!!ongoing&&!broken
    const peak=!paired&&!explosive(shot)&&direct
    const power=paired?.3:!direct?.39:held?.4+.6*(shot.power??1):1
    const color=glass?ice:tint(shot)
    const spot={x:point.x,height:point.y,z:point.z}
    if(kind==='emp')flares.put(2,time,spot,violet,.31,2.7)
    if(glass&&peak)flares.put(1,time,spot,color,.045,.58,.31)
    const b={start:time,local,point,target:v,power,glass,broken,kind,source:shot.source,
      peak,peakAt:near?.peakAt??time,paired,color,direct,metal,normal:n,radius:mark?.radius,
      top:metal&&direct&&shot.lane!=='side'&&!!shot.lane}
    if(metal){
      const normal=n.clone().applyQuaternion(attitude(v))
      const axes=impactAxes(shot,normal)
      const platePoint=toWorld(v,metal)
      const delay=glass?.035:0
      platePoint.x+=(v.vx||0)*delay;platePoint.z+=(v.vz||0)*delay
      b.axis=axes.axis.clone().applyQuaternion(attitude(v).invert())
      b.style=styles[kind]??(shot.blast?blast:kinetic)
      const pose=Number.isFinite(mark.y)&&pickedFacet(shot.local)?.fixturePose
      if(pose){
        const inverse=pieceFrame(pose).clone().invert()
        b.piece={object:pose.object,mount:pose.mount,point:metal.clone().applyMatrix4(inverse),
          normal:n.clone().transformDirection(inverse),axis:b.axis.clone().transformDirection(inverse)}
      }
      surfaces.set(mark,{point:metal,normal:n,axis:b.axis,piece:b.piece,stretch:axes.grazing*b.style.stretch,
        heat:b.style.heat*(direct?1:.59)})
      fragments(flares,this.flakes,{...b,point:platePoint,normal,axes},time+delay,this.detail(point),eventId,this.reduced)
    }
    if(ongoing)return Object.assign(ongoing,b)
    if(direct&&!held&&kind!=='rail'){
      b.tail={...shot,age:shot.age??0,contact:new T.Vector3(shot.x,shot.height??.41,shot.z)}
    }
    this.active.push(b)
    return b
  }
  advance(t,lamps,tails,shades,beams=[]){
    this.flakes.advance(t)
    this.flashes.begin()
    let lights=0
    const lamp=(p,n,color,power)=>{
      if(lights>=3||power<.007)return
      shades?.[lights].setRGB(...color)
      lamps[lights++].set(p.x+n.x*.29,p.y+n.y*.29,p.z+n.z*.29,power>1?1+power:power)
    }
    this.rocks.advance(t,beams,lamp,this.reduced)
    for(let i=this.active.length-1;i>=0;i--){
      const b=this.active[i],age=Math.max(0,t-b.start)
      if(age>=(b.metal?.48+(b.glass?.035:0):.223)){this.active.splice(i,1);continue}
      if(b.piece&&b.target.hp>0){
        const frame=pieceFrame(b.piece)
        b.metal.copy(b.piece.point).applyMatrix4(frame)
        b.normal.copy(b.piece.normal).transformDirection(frame)
        b.axis.copy(b.piece.axis).transformDirection(frame)
      }
      const p=b.point=toWorld(b.target,b.local)
      const trailTime=b.glass?.134:.078
      if(age<trailTime&&b.tail){
        const s=b.tail
        s.x=p.x;s.height=p.y;s.z=p.z
        s.fade=age/trailTime
        s.elapsed=age
        s.lift=b.top?.64:0
        tails.push(s)
      }
      const elapsed=age-(b.glass?.035:0)
      if(b.metal&&elapsed>=0){
        const q=attitude(b.target),n=b.normal.clone().applyQuaternion(q)
        const platePoint=toWorld(b.target,b.metal)
        const peak=b.peak&&!b.glass
        const scale=Math.sqrt(b.radius/.45)
        const power=b.power*(this.reduced?.42:1)
        if(b.direct&&elapsed<.082){
          this.flashes.write(platePoint,n,b.axis.clone().applyQuaternion(q),scale,elapsed,
            b.style.ion?b.color:copper,power*(peak?1:.49))
        }
        const light=power*scale*((peak?.35:.11)*Math.exp(-elapsed*31)+.082*Math.exp(-elapsed*10))
        lamp(platePoint,n,b.style.ion?b.color:copper,light)
      }else if(b.glass){
        const n=new T.Vector3(p.x-b.target.x,p.y,p.z-b.target.z).normalize()
        lamp(p,n,ice,b.power*.92*Math.exp(-age*15))
      }
    }
    this.flashes.finish()
    return lights
  }
}
