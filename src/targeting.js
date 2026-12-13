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
    return {target,local:{x,y,z,part},ax:point.x-player.x,az:point.z-player.z}
  }
}
