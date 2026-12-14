import * as T from 'three'
import {localStation,portBeacon,portAxis,portStation} from './sector.js'
import {Structure,architecture} from './port-architecture.js'
import {harbourRoute,railDrop} from './port-routes.js'
import {serviceCraft} from './service-craft.js'

const dark=0x080f1c,iron=0x233651,steel=0x516580,white=0xb6cad4,copper=0xc77744
const ice=[0xaaffff,1],cool=[0x19c9ff,1],chase=[0x52e7ff,2],amber=[0xffb242,1],red=[0xff286e,1]
const variants={B1:['B1','SB1','KB1'],B2:[],B3:['B3','SB2','KB2'],B4:['B4']}
const levels=[0,1,2],piers=[]
const v=new T.Vector3()

export function portLOD(px,last=0){
  if(px>260||last===2&&px>=230)return 2
  return px>80||last>0&&px>=70?1:0
}

// Sample the outer contour in world space, not the chart's safety radius.
// Include the inclined rotating array, the mast crown and both rail tips.
function envelope(site,deck){
  const samples=[]
  const point=(x,y,z)=>samples.push(new T.Vector3(x+site.x,y,z+site.z))
  const atlas=site.id==='B2'
  for(let i=0;i<16;i++){
    const a=i*Math.PI/8
    if(atlas){
      const p=new T.Vector3(16.65*Math.sin(a),0,16.65*Math.cos(a)).applyEuler(new T.Euler(.24,0,-.18))
      point(p.x,-11+p.y,p.z)
      point(.6*p.x,-14.11+.6*p.y,.6*p.z)
    }else{
      const r=site.id==='B4'&&Math.cos(a)>0?14.9:11.9
      point(Math.sin(a)*r,-10.9,Math.cos(a)*r)
      point(Math.sin(a)*r,-5.1,Math.cos(a)*r)
    }
  }
  point(0,atlas?-5:-1.65,0)
  for(const z of [-3.82,3.82]){
    v.set(-16.1,-5.02,z).applyEuler(deck.rotation)
    point(v.x,v.y,v.z)
    v.set(-4.1,-1.87,z).applyEuler(deck.rotation)
    point(v.x,v.y,v.z)
  }
  return samples
}
export function stationSpan(camera,height,samples){
  let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity
  for(const p of samples){
    v.copy(p).applyMatrix4(camera.matrixWorldInverse)
    if(v.z>=-camera.near)return Infinity
    v.applyMatrix4(camera.projectionMatrix)
    left=Math.min(left,v.x);right=Math.max(right,v.x)
    bottom=Math.min(bottom,v.y);top=Math.max(top,v.y)
  }
  return height*.5*Math.max((right-left)*camera.aspect,top-bottom)
}

function pier(lod){
  const g=new Structure()
  // +X points inwards. No floor in the flight corridor. A narrow stationary
  // crossmember sits directly under the ship's physical coupling point.
  g.box(0,-1.88,.68,.51,6.73,iron,-8)
  g.box(0,-1.57,.43,.126,1.17,ice,-8)
  g.box(0,-2.24,2.52,.59,5.81,dark,-5.63)
  for(const s of [-1,1]){
    const z=s*2.98
    // Split the two longerons at the coupling beam so the first half
    // remains level even as the outboard half descends.
    for(const [x,w] of [[-5.8,4.4],[-10.38,4.76]]){
      g.box(z,-2.045,w,.56,.54,steel,x)
      g.box(z,-1.61,w,.149,.124,chase,x)
      if(lod){
        g.box(z,-2.81,w,.154,.42,iron,x)
        g.box(z,-1.785,w,.063,.68,white,x)
      }
    }
    g.rod([-4.4,-2.4,z],[-.66,-6.49,s*.6],.59,iron)
    const rail=t=>[-11.2-4.91*t,-1.68-.38*t*t,z+s*.93*t*t]
    const n=[2,4,7][lod]
    for(let i=0;i<n;i++){
      const p=rail(i/n),q=rail((i+1)/n)
      g.rod(p,q,.28,steel)
      g.rod([p[0],p[1]+.18,p[2]],[q[0],q[1]+.18,q[2]],.122,chase)
    }
    if(!lod)continue
    if(s===1)g.rod([-4.11,-2.19,z],[-4.11,-3.56,5.83],.38,steel)
    g.box(z,-2.41,.59,1.2,1.04,white,-3.84,.12)
    g.box(z,-1.413,.22,.19,.45,s<0?cool:red,-6.2)
    g.box(z,-1.413,.22,.19,.45,cool,-11.2)
    g.rod([-8,-2.12,z],[-.76,-6.72,.78*s],.23,steel)
    g.box(s*1.247,-1.574,.29,.106,1.12,white,-8)
    g.box(s*1.96,-1.553,.39,.136,.35,amber,-8)
    for(let i=0;i<10;i++){
      const x=-12.71+i*.91
      g.rod([x,-2.21,z],[x+.455,-2.83,z],.124,white)
      g.rod([x+.455,-2.83,z],[x+.91,-2.21,z],.124,white)
      if(lod===2){
        g.box(s*3.31,-1.96,.788,.59,.33,i%3?iron:white,x+.45,.056)
        g.box(s*3.33,-1.61,.426,.112,.18,i%3?cool:amber,x+.45)
        g.box(z,-1.51,.44,.092,.32,chase,x+.45)
        g.box(s*2.61,-1.88,.094,.91,.24,i%3?iron:steel,x+.45)
      }
    }
    if(lod===2)for(let j=0;j<6;j++){
      const [x,y,z]=rail((j+.51)/6)
      g.box(z,y-.033,.61,.47,.59,j%3?iron:white,x,.081)
      g.box(z,y+.23,.46,.09,.27,chase,x)
    }
  }
  for(let i=0;i<g.xyz.length;i+=3)g.xyz[i+1]-=.5+railDrop(-g.xyz[i])
  return g.geometry()
}

function doors(material,deck,side){
  const g=new Structure()
  g.box(0,0,2.35,.38,1.65,steel,0,.17)
  g.box(-.73*side,.2,2.16,.093,.13,amber)
  g.box(-.45*side,.2,1.73,.07,.074,cool)
  for(const s of [-1,1]){
    g.box(.24*side,.196,.18,.13,.85,copper,s*.969)
    g.box(.39*side,.254,.097,.053,.334,ice,s*.969)
  }
  for(let j=-3;j<=3;j++)g.box(.169*side,.21,.121,.09,.73,iron,j*.29)
  const m=new T.Mesh(g.geometry(),material)
  m.name='shutter';m.position.set(-5.58,-2.14,side)
  deck.add(m)
  return m
}
function crane(material,deck){
  const g=new Structure()
  g.box(0,.59,.42,1.78,.43,iron)
  g.box(0,1.48,2.91,.35,.44,steel,-.87,.1)
  g.box(0,1.69,2.88,.065,.13,ice,-.87)
  g.box(0,.97,.055,.843,.055,white,-2.17)
  g.box(0,.42,.62,.54,.5,copper,-2.17,.08)
  g.rod([0,1.19,0],[-1.39,1.48,0],.12,white)
  const lift=new T.Mesh(g.geometry(),material)
  lift.name='crane';lift.position.set(-4.11,-3.91,5.83)
  deck.add(lift)
  return lift
}

function tug(material,root,cargo){
  const car=serviceCraft('tug')
  car.name='tug'
  const g=new Structure()
  if(cargo){
    for(let i=0;i<5;i++){
      const z=-.89-i*.684
      g.box(z,0,.72,.44,.602,i%2?copper:steel,0,.059)
      g.box(z,.226,.66,.057,.07,iron)
      g.box(z,.268,.24,.042,.07,i%2?amber:ice)
    }
    g.box(-2.04,0,.19,.12,3.41,iron)
    const load=new T.Mesh(g.geometry(),material)
    load.name='containers'
    car.add(load)
  }
  const silhouette=new Structure()
  silhouette.box(-.14,0,.74,.33,.74,white)
  silhouette.box(-.51,0,.56,.13,.08,cool)
  car.add(new T.Mesh(silhouette.geometry(),material))
  root.add(car)
  return car
}

const stripShape=new T.BoxGeometry(.44,.07,.14)
const stripFinish=new T.MeshBasicMaterial()
export function station(parent,material,map,id){
  id=localStation(id)
  const site=portStation(id),beacon=portBeacon(id),axis=portAxis(id)
  const deck=new T.Group()
  deck.name='pier'
  deck.rotation.y=Math.atan2(-axis.z,axis.x)
  deck.position.set(beacon.x+8*axis.x-site.x,id==='B2'?0:8,beacon.z+8*axis.z-site.z)
  parent.add(deck)
  const samples=envelope(site,deck)
  const docks=levels.map(lod=>new T.Mesh(piers[lod]??=pier(lod),material))
  deck.add(...docks)
  const gates=[-1,1].map(s=>doors(material,deck,s))
  const lift=crane(material,deck)
  const lamps=[-1,1].map(s=>{
    const m=new T.Sprite(new T.SpriteMaterial({color:0x1cc6ff,map,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
    m.position.set(-11.2,-1.89-railDrop(11.2),2.98*s)
    m.scale.set(3.18,3.18,1)
    deck.add(m)
    return m
  })
  const runway=new T.InstancedMesh(stripShape,stripFinish,24)
  const iodine=new T.Color(),matrix=new T.Matrix4()
  runway.name='approach'
  for(let i=0;i<24;i++){
    const along=15.66-Math.floor(i/2)*.659
    const bend=Math.max(0,(along-11.2)/4.91)**2
    const side=(i%2?1:-1)*(2.98+.93*bend)
    runway.setMatrixAt(i,matrix.makeTranslation(-along,-1.966-railDrop(along)-.38*bend,side))
    runway.setColorAt(i,iodine.setHex(0x1fa6df))
  }
  deck.add(runway)
  const groups=new Map()
  for(const name of variants[id]){
    const set=levels.map(i=>architecture(name,i,material))
    parent.add(...set)
    groups.set(name,set)
  }
  const tender=tug(material,parent,id==='B3')
  const state=parent.userData
  const update=(time,d,game,point,camera,height=720)=>{
    const name=point?.id??id
    const busy=game.lane?.port===name||game.campaign?.docked&&game.campaign.port===name||
      !game.lane&&!game.campaign?.docked&&game.dockPort===id&&game.gates>0
    const pixels=camera?stationSpan(camera,height,samples):Infinity
    state.pixels=pixels
    const lod=busy?2:portLOD(pixels,state.lod)
    if(state.activePort!==name||state.lod!==lod){
      for(const [key,list] of groups)for(const level of levels)list[level].visible=key===name&&level===lod
      for(const level of levels)docks[level].visible=lod===level
      for(const m of gates)m.visible=lod===2
      for(const m of lamps)m.visible=lod>0
      state.activePort=name;state.lod=lod
    }
    groups.get(name)?.[lod].userData.move?.(time)
    runway.visible=lod===2&&busy&&!!game.lane
    if(runway.visible){
      const direction=game.lane.mode==='out'?-1:1
      for(let i=0;i<24;i++){
        const phase=Math.floor(i/2)*.79-time*direction*4
        const gain=.34+2.49*(.5+.5*Math.cos(phase))**5
        runway.setColorAt(i,iodine.setHex(direction>0?0x3feaff:0xff9236).multiplyScalar(gain))
      }
      runway.instanceColor.needsUpdate=true
    }
    const open=busy?(game.gates||0):0
    gates[0].position.z=-(.89+open*.91)
    gates[1].position.z=-gates[0].position.z
    const fade=T.MathUtils.smoothstep(pixels,61,99)
    const active=game.campaign?.industry?.firms
    lift.visible=fade>0&&!!active&&Object.values(active).some(f=>f.port===name&&!f.paused)
    if(lift.visible){
      lift.rotation.y=.42*Math.sin(time*.34)
      lift.scale.setScalar(fade)
    }
    const route=harbourRoute(name,time)
    tender.visible=fade>0
    tender.position.set(route.x,id==='B2'?-5.23:.86,route.z)
    tender.rotation.set(0,route.yaw,.13*Math.sin(route.a),'YXZ')
    tender.scale.setScalar(1.82*fade)
    tender.children[0].visible=lod===2
    if(id==='B3')tender.children[1].visible=name==='B3'
    tender.children.at(-1).visible=lod!==2
    return lod
  }
  update(0,0,{},site)
  return update
}
