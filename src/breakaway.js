import * as T from 'three'
import {toWorld,attitude} from './shield.js'

// Extract only the damaged assembly. The original buffer stays shared by
// the rest of the squadron. Each detached fixture keeps its angular momentum.
function cutPiece(mesh,part){
  const {mounts,pieces,engines}=mesh.userData
  const pivot=part.type==='turret'?mounts[part.index]:null
  const source=(pivot||mesh).geometry
  const [a,b]=pivot?[0,source.attributes.position.count]:pieces[part.index+(part.type==='rcs'?engines.length:0)]
  const geo=new T.BufferGeometry()
  for(const key of ['position','normal','paint']){
    const {array,itemSize:n}=source.attributes[key]
    geo.setAttribute(key,new T.BufferAttribute(array.slice(a*n,b*n),n))
  }
  if(pivot){
    // Include the articulated tubes at their actual elevation and recoil.
    const barrel=pivot.userData.barrel
    barrel.updateMatrix()
    const tubes=barrel.geometry.clone().applyMatrix4(barrel.matrix)
    for(const key of ['position','normal','paint']){
      const first=geo.attributes[key],second=tubes.attributes[key]
      const joined=new Float32Array(first.array.length+second.array.length)
      joined.set(first.array)
      joined.set(second.array,first.array.length)
      geo.setAttribute(key,new T.BufferAttribute(joined,first.itemSize))
    }
    geo.rotateY(pivot.rotation.y)
  }
  else geo.translate(-part.x,-part.y,-part.z)
  return geo
}

const vertexShader=`
  attribute vec4 paint;
  varying vec3 shade,dir;
  void main(){
    shade=paint.rgb;
    dir=normalMatrix*normal;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`
const fragmentShader=`
  varying vec3 shade,dir;
  uniform float age;
  void main(){
    vec3 n=normalize(dir);
    vec3 lit=shade*(.13+.69*abs(dot(n,vec3(.27,.81,.52))));
    vec3 heat=vec3(1.6,.33,.06)*exp(-age*2.7)*(1.36-abs(n.z));
    gl_FragColor=vec4(lit+heat,1.);
  }`
export class Breakaway extends T.Group{
  detach(ship,part,source){
    const piece=new T.Mesh(cutPiece(source,part),new T.ShaderMaterial({
      uniforms:{age:{value:0}},vertexShader,fragmentShader,side:T.DoubleSide
    }))
    piece.position.copy(toWorld(ship,partVector(part)))
    piece.quaternion.copy(attitude(ship))
    const velocity=partVector(part).setY(.91).normalize().applyQuaternion(piece.quaternion)
    velocity.multiplyScalar(2.9).add(new T.Vector3(ship.vx,1,ship.vz))
    piece.userData={velocity,spin:new T.Vector3().randomDirection(),scale:ship.scale}
    piece.scale.setScalar(ship.scale)
    this.add(piece)
  }
  update(dt){
    for(let i=this.children.length-1;i>=0;i--){
      const piece=this.children[i]
      const age=piece.material.uniforms.age.value+=dt
      if(age>=4.1){
        this.remove(piece)
        piece.material.dispose()
        piece.geometry.dispose()
        continue
      }
      const {velocity,spin,scale}=piece.userData
      piece.position.addScaledVector(velocity,dt)
      piece.rotateOnAxis(spin,dt*6.23)
      piece.scale.setScalar(scale*(1-T.MathUtils.smoothstep(age,3,4.1)))
    }
  }
}
export function partVector(part){return new T.Vector3(part.x,part.y,part.z)}
