import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// All of the graduated arcs share one transparent draw call.
export function berthRing(){
  const arcs=[]
  function arc(radius,width,start,span,tint=0x3bcfff,alpha=.6){
    const part=new T.RingGeometry(radius-width,radius,Math.max(4,Math.ceil(span*256)),1,start*2*Math.PI,span*2*Math.PI)
    const c=new T.Color(tint)
    const rgba=Array.from({length:part.attributes.position.count},()=>[c.r,c.g,c.b,alpha*.77])
    part.setAttribute('color',new T.Float32BufferAttribute(rgba.flat(),4))
    arcs.push(part)
  }
  for(const radius of [1,.96,.866,.64])arc(radius,.003,0,1)
  arc(.895,.033,0,1,0x3bcfff,.15)
  for(let i=0;i<6;i++){
    arc(.945,.006,i/6+.023,.108,i%3===1?0xff2596:0x3bcfff,1)
    arc(1.008,.015,i/6+.063,.023,0x3bcfff,.9)
  }
  for(let i=0;i<200;i++)arc(1.07,i%10?.021:.059,i/200,.00091)
  for(let i=0;i<72;i++)arc(.764,.009,i/72,.008)
  const geo=mergeGeometries(arcs)
  geo.scale(1,.343,1)
  return new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
}

export function engineLights(hero,map){
  if(!hero.userData.halo){
    const halo=hero.userData.halo=new T.Group()
    hero.add(halo)
    const layers=[[.12,2.41,2.25,0x22cdff,.95],[.27,2.95,.122,0x34eeff,.68],
      [.55,4.11,3.49,0x005bff,.47],[1.05,3.2,1.36,0x1472ff,.34]]
    for(const [dz,w,h,color,opacity] of layers){
      const mat=new T.SpriteMaterial({map,color,opacity,transparent:true,depthWrite:false,blending:T.AdditiveBlending})
      for(const e of hero.userData.engines){
        const s=new T.Sprite(mat)
        s.scale.set(w,h,1)
        s.position.set(e.x,e.y,e.z+dz)
        halo.add(s)
      }
    }
  }
  hero.userData.halo.visible=true
}
