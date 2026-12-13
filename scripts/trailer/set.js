import * as T from 'three'
import {ship} from '../../src/hulls.js'
import {defaultLoadout} from '../../src/equipment.js'
import {FLEET} from '../../src/fleet.js'
import {exhaust} from '../../src/drive.js'
import {Orbit} from '../../src/orbit.js'
import {gate,cladding} from '../../src/landmarks.js'
import {Wreckage} from '../../src/wreckage.js'
import {lighting} from '../../src/lighting.js'
import {rayState} from '../../src/rays.js'
import {rockMesh} from '../../src/geology.js'
import {v,PI,sin,cos,sat,min,max,cyan,fire,red,ice,rnd,signed} from './fx.js'

export function set(scene,camera,fx){
  const lens=document.createElement('canvas')
  lens.width=lens.height=128
  const ctx=lens.getContext('2d'),g=ctx.createRadialGradient(64,64,0,64,64,64)
  for(const [r,f] of [[0,1],[.09,.63],[.3,.18],[1,0]])g.addColorStop(r,'rgba(255,255,255,'+f+')')
  ctx.fillStyle=g;ctx.fillRect(0,0,128,128)
  const tex=new T.CanvasTexture(lens)
  const orbit=new Orbit(tex)
  const {sky,planet,moon,sun,clock}=orbit
  scene.add(sky,planet,moon,sun)
  for(const node of planet.children){
    const m=node.material
    m.fragmentShader=m.fragmentShader.replace('vec4(color,1.);','vec4(color*.46,1.);')
      .replace('vec4(col,(1.', 'vec4(col*.52,(1.')
      .replace('vec4(dust,density','vec4(dust*.61,density')
  }
  lighting.starPosition.value=sun.position
  lighting.bounceSource.value=planet.position
  rayState.tracing.value=false;rayState.inSector.value=true;rayState.takeoff.value=1
  sky.material.fragmentShader=sky.material.fragmentShader.replace('vec4(mix(skyColor,storm,obscurity*.9),1.)','vec4(mix(skyColor,storm,obscurity*.9)*.34,1.)')
  const gateSet=new T.Group()
  const rotate=gate(gateSet,cladding(clock),tex)
  scene.add(gateSet)
  const debris=new T.Group()
  scene.add(debris)
  const shapes=Array.from({length:6},(_,i)=>rockMesh(2.1*i,5))
  const material=orbit.rocks[0].material
  for(let i=0;i<190;i++){
    const m=new T.Mesh(shapes[i%shapes.length],material)
    const s=.13+4.2*rnd(i*3.8)**6
    const x=signed(i+7)*135, z=-rnd(i+19)*148+14
    m.position.set(x,-11+signed(i+44)*13+x*.089,z)
    if(Math.abs(x)<34&&z> -70)m.position.y-=16
    m.scale.setScalar(s);m.rotation.set(7*rnd(i+8),9*rnd(i+9),rnd(i))
    debris.add(m)
  }
  const wrecks=new Wreckage()
  scene.add(wrecks)
  const prefabs={},counts={},pools={}
  for(const id of ['frigate','cruiser','dreadnought','heavy','scout']){
    const fit=defaultLoadout()
    if (FLEET[id]&&id!=='scout'){
      fit.ship=id;fit.gun2=fit.gun
      fit.turrets=FLEET[id].mounts.map((_,i)=>fit.turrets[i%3])
    }
    const m=id==='heavy'||id==='scout'?ship(id):ship('player',fit)
    prefabs[id]=m
    counts[id]=0
    pools[id]=[]
    // Preserve the shipyard geometry, plates and emissive trim; share the
    // material tables between all ships in the same squadron.
    m.traverse(node=>{
      if(!node.isMesh)return
      const mat=node.material
      mat.uniforms.drive.value.set(1.2,0)
      if(!mat.fragmentShader.includes('cinemaRim')){
        mat.fragmentShader=mat.fragmentShader.replace('gl_FragColor=vec4(c,1.);',`
          float cinemaRim=pow(1.-abs(dot(eye,n)),3.);
          vec3 hue=vec3(${id==='scout'||id==='heavy'?'1.,.063,.024':'.016,.48,1.'});
          c+=hue*(.12*cinemaRim+.034)*(1.-key*.43);
          c+=.07*coat.rgb;
          gl_FragColor=vec4(c,1.);`)
      }
    })
  }
  function copyMesh(node,full){
    const obj=new T.Mesh(node.geometry,node.material)
    obj.quaternion.copy(node.quaternion);obj.position.copy(node.position)
    if(full)for(const c of node.children)if(c.isMesh)obj.add(copyMesh(c,full))
    return obj
  }
  let tick=0
  function boat(id,p,scale,yaw=0,bank=0,pitch=0,thrust=1,close=false){
    const prefab=prefabs[id]
    const number=counts[id]++
    let obj=pools[id][number]
    if(!obj){
      obj=copyMesh(prefab,true)
      scene.add(obj)
      pools[id].push(obj)
    }
    obj.position.copy(p);obj.scale.setScalar(scale);obj.visible=true
    obj.rotation.set(pitch,yaw,bank,'YXZ')
    const enemy=id==='heavy'||id==='scout'
    const color=enemy?red:cyan
    const dist=p.distanceTo(camera.position)
    const extent=(enemy?7:13)*scale
    const detail=close||extent/dist>.065
    const local=(x,y,z)=>v(x,y,z).multiplyScalar(scale).applyQuaternion(obj.quaternion).add(p)
    const aft=v(0,0,1).applyQuaternion(obj.quaternion)
    if(close&&!obj.userData.jets){
      obj.userData.jets=prefab.userData.engines.map(({x,y,z,r})=>{
        const tube=exhaust(r,new T.Color().fromArray(color),1.15)
        tube.position.set(x,y,z+.05*r);obj.add(tube)
        return tube
      })
    }
    for(const oo of obj.children)oo.visible=detail
    for(const j of obj.userData.jets||[]){
      j.visible=close
      j.material.uniforms.time.value=tick
      j.material.uniforms.power.value=thrust*1.36
    }
    if(thrust>0){
      const mounts=prefab.userData.engines
      for(const {x,y,z,r} of mounts){
        const point=local(x,y,z+r*.23),size=r*scale
        const f=thrust*(.88+.085*sin(32*tick+number+z))
        fx.glow(point,3.4*size,color,.79*f)
        fx.glow(point,size*.37,color,.82*f,19)
        const end=point.clone().addScaledVector(aft,size*10*f)
        fx.streak(end,point,1.36*size,color,close?1.17*f:2.9*f,true)
        fx.streak(end.clone().addScaledVector(aft,size*8*f),point,.29*size,color,.79*f,true)
      }
    }
    if(detail)for(const o of prefab.userData.lamps){
      const col=o.color>=0xff0000?fire:color
      fx.glow(local(o.x,o.y+o.size*.5,o.z),o.size*scale*5.4,col,1.18)
    }
    return {p,local,q:obj.quaternion,scale,extent,color,enemy,obj}
  }
  function wreck(p,sz,yaw,angle,age,seed){
    wrecks.destroy({kind:'heavy',x:p.x,z:p.z,vx:0,vz:0,pitch:0,angle:yaw-PI,bank:angle,scale:sz})
    const m=wrecks.children[(wrecks.index+7)%8]
    m.position.y=p.y
    const u=m.material.uniforms
    u.age.value=age;u.seed.value=seed
  }
  function world(t,region,planetAt,sunAt,gateAt,rocks=false){
    tick=t
    clock.value=t+49
    for(const k in counts){
      counts[k]=0
      for(const o of pools[k])o.visible=false
      prefabs[k].material.uniforms.drive.value.y=t
    }
    wrecks.reset();wrecks.index=0
    for(const u of rayState.localLights.value)u.set(0,0,0,0)
    lighting.region.value=region
    lighting.warmth.value=region===1?.65:0
    sky.position.copy(camera.position)
    planet.visible=!!planetAt
    moon.visible=planet.visible
    if(planetAt){
      planet.position.copy(camera.position).add(planetAt)
      moon.position.copy(camera.position).add(v(-planetAt.x*.6,planetAt.y*.8+68,planetAt.z*.91))
      rayState.planetCenter.value.copy(planet.position)
      planet.children[2].visible=region!==1
      const dir=sunAt.clone().sub(planetAt).normalize()
      planet.userData.surface.material.uniforms.sun.value.copy(dir)
      moon.material.uniforms.light.value.copy(dir)
    }
    sun.position.copy(camera.position).add(sunAt)
    fx.flare(sun.position,145,[1,.63,.31],.32)
    gateSet.visible=!!gateAt
    if(gateAt){
      const [x,y,z,size,angle]=gateAt
      gateSet.position.set(x,y,z)
      gateSet.rotation.set(0,angle,.17)
      gateSet.scale.setScalar(size)
      rotate(t+10,40)
    }
    debris.visible=rocks
  }
  function lamp(point,color,energy,index=0){
    rayState.localLights.value[index].set(point.x,point.y,point.z,energy)
    rayState.lightTint.value[index].fromArray(color)
  }
  return {world,boat,wreck,lamp,ready:sky.material.uniforms.sky.value}
}
