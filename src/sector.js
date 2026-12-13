// The 905 × 1280 chart now spans 30 metres per source pixel. Scale only
// chart coordinates and bounds. Local offsets and radii stay in game units.
import {clamp,distance} from './flight.js'

export const CHART_SCALE=3
export const chartPosition=(x,z)=>({x:x*CHART_SCALE,z:z*CHART_SCALE})
export const BOUNDS=Object.freeze(chartPosition(246.25,340))
// Independent streams keep the same encounter reproducible across a
// reload regardless of the number of particles, shots or music cues.
export function encounterRandom(seed,key){
  let state=seed>>>0
  for(const ch of key)state=Math.imul(state^ch.charCodeAt(0),16777619)
  return ()=>{
    state=(state+0x6d2b79f5)>>>0
    let x=Math.imul(state^(state>>>15),1|state)
    x^=x+Math.imul(x^(x>>>7),61|x)
    return ((x^(x>>>14))>>>0)/4294967296
  }
}
const chart=(u,v)=>chartPosition((u-452.5)/2,(v-640)/2)
const offset=(p,x,z)=>({x:p.x+x,z:p.z+z})
export const START={id:'S1',...chart(160,455)}
const patrols=[
  [79,74,3,1,-.8],[363,66,2,1,0],[204,232,3,0,.27],[525,234,2,1,1],
  [742,401,3,1,1.4],[250,564,2,0,.4],[677,723,3,1,.37],[365,918,2,2,-.2],
  [76,1156,3,1,1.1],[352,1227,3,2,-.1]
].map(([u,v,scouts,heavies,axis],i)=>({
  id:'R'+(i+1),type:'patrol',name:'Патруль '+(i+1),...chart(u,v),scouts,heavies,axis,r:9
}))
// Derive the unit axes before adding large chart coordinates. Subtracting
// the beacon from its station can round a 40 m/s approach over the limit.
const portAxes=[[1,-1],[1,0],[-1,1],[1,1]].map(([x,z])=>{
  const d=Math.hypot(x,z)
  return {x:x/d,z:z/d}
})
export const STATIONS=[
  [726,85,'Дозор'],[381,421,'Атлас'],[131,958,'Литейная'],[761,1156,'Меридиан']
].map(([u,v,name],i)=>({
  id:'B'+(i+1),type:'station',name,...chart(u,v),safe:i===1?25:14,r:i===1?10:7
}))
// A single approach point drives the chart, coupler, geometry and salvage.
for(const [i,p] of STATIONS.entries()){
  const {x,z}=portAxes[i]
  p.approach=offset(p,-8*x,-8*z)
}
export const DOCK=STATIONS[1].approach
export const localStation=id=>({SB1:'B1',KB1:'B1',SB2:'B3',KB2:'B3'})[id]??id
export const portStation=(id='B2')=>STATIONS.find(s=>s.id===localStation(id))
export const portBeacon=id=>portStation(id).approach
export const portAxis=id=>portAxes[STATIONS.indexOf(portStation(id))]
export const rescuePort=c=>({solveig:'SB1',cinnabar:'KB1'})[c.system]??'B2'

// The vector (dx,dz) defines an open, traversable diameter of the field.
// The first six rocks border the central clearing and host the mineral sites.
const fields=[
  [504,67,720,34,0,1],[76,213,520,22,0,-1],[789,225,620,28,-.45,-1],
  [573,548,600,26,-1,1],[94,644,640,24,33,-94.5],[808,772,560,21,.08,1],
  [583,1031,800,40,0,1],[224,1177,480,19,-1,1],[807,1209,400,15,-23,-26.5]
].map(([u,v,diameter,count,dx,dz],i)=>{
  const centre=chart(u,v),r=diameter/40,d=Math.hypot(dx,dz)
  const ux=dx/d,uz=dz/d
  return {id:'Y'+(i+1),type:'field',name:'Поле '+(i+1),...centre,r,count,
    ux,uz,seed:0x41c6e7+977*i,approach:offset(centre,(r+4)*ux,(r+4)*uz)}
})
const ruins=[
  [214,38,'Расколотый линкор','Аварийные огни обрываются у открытой секции киля.',0,7,250],
  [833,40,'Лаборатория «Лёд»','За уцелевшим куполом мигает внешняя платформа.',6,-4,320],
  [350,194,'Кладбище кораблей','Носы разбитых кораблей указывают на контейнер в просвете.',0,-8,200],
  [590,328,'Чёрный монолит','Швы сходятся у нижней кромки плиты.',0,5,600,2],
  [794,529,'Добывающий узел','Проследите за лентой до края конвейера.',8,0,350],
  [819,933,'Пространственная аномалия','В точке пересечения дуг виден неподвижный отблеск.',0,0,1050],
  [148,1252,'Древняя конструкция','В разрыве арки вместо четвёртой секции горит маяк.',0,-7,1350],
  [565,1245,'Транспорт «Эхо»','Цепочка ящиков ведёт к передатчику.',-7,3,480,2]
].map(([u,v,name,hint,x,z,reward,seconds=0],i)=>{
  const centre=chart(u,v)
  return {id:'P'+(i+1),type:'ruin',name,...centre,r:10,hint,cache:{...offset(centre,x,z),reward,seconds}}
})
export const GATE={id:'G1',type:'gate',name:'Варп-врата',...chart(379,735),r:30,inner:21.25}
export const POINTS=[...patrols,...STATIONS,...fields,...ruins,GATE]
export const BY_ID=Object.fromEntries(POINTS.map(p=>[p.id,p]))
export const WEATHER_CENTRES={
  A1:chart(749,937),SA1:chartPosition(56,-85),
  KA1:chartPosition(-96,104),KA2:chartPosition(-101,43)
}

function segmentGap(a,b,p){
  const x=b.x-a.x,z=b.z-a.z
  const t=clamp(((p.x-a.x)*x+(p.z-a.z)*z)/(x*x+z*z),0,1)
  return Math.hypot(p.x-a.x-x*t,p.z-a.z-z*t)-p.r
}

function populate(field){
  const {ux,uz,id,r:R,count}=field
  let seed=field.seed
  const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
  const rocks=[]
  function add(side,along,r){
    if(Math.hypot(side,along)+r>R || Math.abs(side)<r+3.25 || Math.hypot(side,along)<r+4.5)return
    const centre=offset(field,along*ux-side*uz,along*uz+side*ux)
    const rock={id:id+'-'+(rocks.length+1),kind:'rock',field:id,...centre,r}
    if(rocks.some(b=>distance(b,rock)<r+b.r+.48))return
    // Preserve unobstructed sight lines and pickup space at each vein.
    if(rocks.slice(0,6).some(b=>segmentGap(field,b,rock)<.65))return
    rocks.push(rock)
  }
  const s=R*.6
  if(id==='Y5')add(-.41*R,.8*R,1.48)
  for(const y of [0,.48,-.48]){
    for(const side of [-1,1]){
      if(rocks.length===6)break
      add(side*(s+(rand()-.5)*.5),y*R,Math.min(1.65,R*.1)*(.8+.2*rand()))
    }
  }
  for(let i=0;rocks.length<count&&i<6000;i++){
    const x=2*rand()-1,z=2*rand()-1,d=Math.hypot(x,z)
    // Bias the silhouettes towards a crescent, two lobes, a spiral, etc.
    if(i<1200){
      if(id==='Y1'&&z>-.43+1.25*x*x+rand()*.5)continue
      if(id==='Y2'&&Math.abs(z)>.55)continue
      if(id==='Y3'&&Math.abs(x)-z*.18>.64)continue
      if(id==='Y4'&&Math.sin(Math.atan2(z,x)*2+d*10)<-.16)continue
      if(id==='Y5'&&z>.45)continue
      if(id==='Y7'&&d<.7)continue
      if(id==='Y8'&&Math.abs(z)>.4)continue
    }
    add(x*R,z*R,(id==='Y6'?1.55:1.2)*(.53+rand()*.73)*(i>2000?.6:1))
  }
  if(rocks.length!==count)throw Error('Невозможно разместить астероиды '+id)
  return rocks
}
export const createRocks=()=>fields.flatMap(populate)

// Only the rim cuts the flight plane. Stations and wreck interiors stay
// under it. Station envelopes affect combat rays, never ships or cargo.
const rim=[-1,1].map(sign=>({
  id:'G1-'+(sign<0?'W':'E'),kind:'rock',...offset(GATE,sign*(GATE.r+GATE.inner)/2,0),
  r:(GATE.r-GATE.inner)/2
}))
const shields=STATIONS.map(({id,x,z,safe})=>({id,kind:'rock',x,z,r:safe,safe:true}))
const cell=x=>Math.floor(x/20)
function cells(a,b,r,visit){
  const left=cell(Math.min(a.x,b.x)-r),right=cell(Math.max(a.x,b.x)+r)
  const top=cell(Math.min(a.z,b.z)-r),bottom=cell(Math.max(a.z,b.z)+r)
  for(let x=left;x<=right;x++)for(let z=top;z<=bottom;z++)visit(x*1024+z)
}

export class Obstacles{
  grid=new Map()
  constructor(rocks){
    this.solid=[...rocks,...rim]
    for(const o of [...this.solid,...shields]){
      cells(o,o,o.r,key=>{
        if(!this.grid.has(key))this.grid.set(key,[])
        this.grid.get(key).push(o)
      })
    }
  }
  query(a,b=a,r=0,combat=false){
    const result=[]
    cells(a,b,r,key=>{
      const bucket=this.grid.get(key)
      if(bucket)for(const o of bucket)if((combat||!o.safe)&&!result.includes(o))result.push(o)
    })
    return result
  }
}
