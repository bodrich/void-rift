import * as T from 'three'
import {surfaceMap} from './finish.js'
import {lighting} from './lighting.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// Civilian hulls point along +Z. Bake pieces once, including their running
// lights. Changing a cargo manifest never recompiles the hull material.
export const craftMetal=new T.MeshStandardMaterial({vertexColors:true,metalness:.48,roughness:.36})
craftMetal.onBeforeCompile=shader=>{
  shader.uniforms.plate={value:surfaceMap()}
  shader.uniforms.warmth=lighting.warmth
  shader.vertexShader='attribute float lamp; varying float gain; varying vec2 yardUv;\n'+shader.vertexShader
    .replace('#include <color_vertex>',`#include <color_vertex>
      gain=lamp;
      vec3 n=abs(normal);
      yardUv=.179*(n.y>=max(n.x,n.z)?position.xz:n.x>=n.z?position.zy:position.xy);`)
  shader.fragmentShader='varying float gain; varying vec2 yardUv; uniform sampler2D plate; uniform float warmth;\n'+shader.fragmentShader
    .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      vec4 steel=texture2D(plate,yardUv);
      float face=abs(dot(normalize(vViewPosition),normal));
      float edge=pow(1.-clamp(face,0.,1.),3.);
      vec3 bounce=mix(vec3(.25,.51,.99),vec3(.99,.47,.22),warmth);
      float grain=.32+steel.r+.32*steel.a;
      vec3 lit=diffuseColor.rgb;
      diffuseColor.rgb*=grain;
      totalEmissiveRadiance+=lit*gain+(lit*.29+bounce*(.041+.39*edge))*grain;
      totalEmissiveRadiance+=bounce*steel.b*.16;`)

}

const dark=0x172838,steel=0x465e78,snow=0xd4e6f2,glass=0x1da4c7,amber=0xff9324,ice=0x71faff
const box=new T.BoxGeometry(),ball=new T.SphereGeometry(1,12,6),tube=new T.CylinderGeometry(1,1,1,10)
export class Craft{
  parts=[]
  add(shape,x,y,z,w,h,d,color,lamp=0,rotation){
    const g=shape.index?shape.toNonIndexed():shape.clone()
    g.deleteAttribute('uv')
    g.scale(w,h,d)
    if(rotation)g.applyQuaternion(rotation)
    g.translate(x,y,z)
    const n=g.attributes.position.count,ink=new T.Color(color),rgb=new Float32Array(n*3)
    for(let i=0;i<n;i++)ink.toArray(rgb,i*3)
    g.setAttribute('color',new T.BufferAttribute(rgb,3))
    g.setAttribute('lamp',new T.BufferAttribute(new Float32Array(n).fill(lamp),1))
    this.parts.push(g)
  }
  box(...args){this.add(box,...args)}
  ball(...args){this.add(ball,...args)}
  cylinder(...args){this.add(tube,...args)}
  beam(a,b,r,color,lamp=0){
    const p=new T.Vector3(...a),q=new T.Vector3(...b)
    const yaw=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1),q.clone().sub(p).normalize())
    this.box((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,r,r,p.distanceTo(q)+.015,color,lamp,yaw)
  }
  engine(x,y,z,r,detail=false){
    const along=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),Math.PI/2)
    this.cylinder(x,y,z+r*1.3,r,r*2.6,r,steel,0,along)
    this.cylinder(x,y,z,r*.89,r*.15,r*.89,dark,0,along)
    this.cylinder(x,y,z-r*.08,r*.68,r*.08,r*.68,ice,2.6,along)
    if(detail){
      this.cylinder(x,y,z+r*.74,r*1.08,.39*r,r*1.08,snow,0,along)
      this.cylinder(x,y,z+r*.76,r*1.104,.073*r,r*1.104,glass,.35,along)
      this.cylinder(x,y,z-r*.13,r*.472,r*.047,r*.472,steel,0,along)
      this.cylinder(x,y,z-r*.159,r*.258,r*.041,r*.258,ice,3.16,along)
      for(let i=0;i<8;i++){
        const a=i*Math.PI*.25
        this.cylinder(x+.832*r*Math.sin(a),y+.832*r*Math.cos(a),z+.136*r,r*.108,.72*r,r*.108,snow,0,along)
      }
    }
  }
  cabin(x,y,z,r){
    this.ball(x,y,z,r,.57*r,1.15*r,snow)
    this.ball(x,y+.09*r,z+.21*r,r*1.009,.43*r,1.017*r,glass,.4)
    this.ball(x,y+.32*r,z,r*.92,.32*r,.959*r,snow)
    this.box(x,y+.64*r,z,.13*r,.035*r,.84*r,ice,1.8)
  }
  finish(){return mergeGeometries(this.parts)}
}

// A short open yoke on harbour and rescue tugs and its full-sized C4
// counterpart use the same cheek sections and inward-facing pads.
export function towingYoke(b,short=false,rescue=false,detail=false){
  const l=short?.72:1,trim=rescue?0xff4554:amber
  b.box(0,0,-.185, .68,.22,.39,dark)
  b.cylinder(0,.09,-.186,.139,.096,.139,steel)
  b.cylinder(0,.15,-.186,.104,.049,.104,dark)
  for(const s of [-1,1]){
    const a=[s*.25,0,-.31],m=[s*.396,0,.073],n=[s*.312,.064,.384*l],tip=[s*.219,.071,.47*l]
    b.beam(a,m,.209,snow)
    b.beam(m,n,.164,steel)
    b.beam(n,tip,.152,trim)
    b.beam([s*.374,.091,.087],[s*.299,.159,.37*l],.029,ice,1.32)
    b.box(s*.23,.16,-.242,.14,.085,.23,trim)
    b.engine(s*.253,0,-.472,.136,detail)
  }
}
const craft=new Map()
// Station shuttle. The pilot sits ahead of the pressure hatch. The short
// folded fins stay inside the service corridor between the moving rings.
function shuttle(b){
  b.cabin(0,0,.13,.294)
  b.box(0,-.047,-.08,.58,.173,.51,steel)
  b.box(0,-.12,-.037,.348,.101,.607,dark)
  b.box(0,.064,-.197,.292,.147,.306,snow)
  b.cylinder(0,.142,-.202,.116,.039,.116,steel)
  b.cylinder(0,.168,-.202,.089,.019,.089,dark)
  b.cylinder(0,.177,-.202,.063,.021,.063,amber)
  for(const s of [-1,1]){
    b.engine(s*.217,0,-.472,.105,true)
    b.box(s*.235,.064,-.125,.116,.12,.39,snow)
    b.box(s*.234,.128,-.154,.092,.018,.263,amber)
    b.beam([s*.261,.086,-.006],[s*.314,.214,-.342],.053,steel)
    b.beam([s*.314,.214,-.342],[s*.289,.048,-.284],.064,snow)
    b.box(s*.314,.234,-.323,.036,.02,.072,s===1?ice:0xff4626,1.58)
    b.beam([s*.313,.014,-.178],[s*.198,-.062,.284],.076,snow)
    b.beam([s*.311,.043,-.204],[s*.248,.011,.139],.022,amber)
    for(let i=0;i<4;i++)b.box(s*.298,-.034,-.247+i*.067,.027,.098,.034,dark)
    b.beam([s*.146,.137,.159],[s*.18,.036,.395],.023,steel)
    b.box(s*.097,-.061,.432,.072,.034,.024,ice,1.73)
  }
}
export function serviceCraft(kind){
  if(!craft.has(kind)){
    const b=new Craft()
    if(kind==='shuttle')shuttle(b)
    else towingYoke(b,true,kind==='rescue')
    const geo=b.finish()
    geo.computeBoundingBox()
    const size=1/(geo.boundingBox.max.z-geo.boundingBox.min.z)
    geo.center().scale(size,size,size)
    craft.set(kind,geo)
  }
  const g=new T.Group()
  g.add(new T.Mesh(craft.get(kind),craftMetal))
  return g
}
