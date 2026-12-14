import {Triangle} from 'three'

// Keep render geometry out of the simulation. A shot retains its picked
// local coordinate until impact, even when the cursor moves on.
const facets=new WeakMap()
export const pickedFacet=local=>facets.get(local)

// Pick solid armour and live moving turrets only. Glow cards, bubbles and
// transparent exhaust would otherwise intercept the mouse before the hull.
export function pickHull(raycaster,meshes,player,eligible){
  const hits=[]
  for(const [body,mesh] of meshes){
    if(!mesh.visible||body.hp<=0||eligible&&!eligible.includes(body))continue
    mesh.raycast(raycaster,hits)
    for(const gun of mesh.userData.mounts)if(gun.visible){
      gun.raycast(raycaster,hits)
      gun.userData.barrel.raycast(raycaster,hits)
    }
  }
  let closest
  for(const hit of hits){
    if(closest&&closest.distance<=hit.distance)continue
    const {object,face}=hit
    const piece=object.geometry.attributes.fixture.getX(face.a)
    if(object.material.uniforms.damaged.value[piece]>=1)continue
    closest=hit
  }
  if(!closest)return
  const {object,point}=closest
  for(const [target,mesh] of meshes){
    const mount=object.parent===mesh?object:object.parent
    if(object!==mesh&&mount?.parent!==mesh)continue
    const {x,y,z}=mesh.worldToLocal(point.clone())
    const fixture=object.geometry.attributes.fixture.getX(closest.face.a)
    const part=object===mesh?[...target.engines,...target.rcs][fixture-1]:
      target.turrets[mesh.userData.mounts.indexOf(mount)]
    // Double-sided panels can be wound either way. Keep the face pointing
    // out of the visible surface, including elevated and swivelled mounts.
    const {a,b,c,normal}=closest.face
    if(normal.clone().transformDirection(object.matrixWorld).dot(raycaster.ray.direction)>0)normal.negate()
    const triangle=new Triangle().setFromAttributeAndIndices(object.geometry.attributes.position,a,b,c)
    const local={x,y,z,part}
    const fixturePose=object===mesh?null:{
      object,mount,toPiece:object.matrixWorld.clone().invert().multiply(mesh.matrixWorld)
    }
    facets.set(local,{normal,triangle,fixturePose})
    return {target,local,ax:point.x-player.x,az:point.z-player.z}
  }
}
