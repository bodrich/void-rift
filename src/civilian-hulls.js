import * as T from 'three'
import {Craft,craftMetal,towingYoke} from './service-craft.js'

const iron=0x213149,metal=0x65788c,snow=0xd3e9f5,ice=0x78ffff,gold=0xffb631,rust=0xd45e1d
const sides=[-1,1],tau=2*Math.PI
const flat=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),Math.PI/2)
const hoop=(b,x,y,z,r,w,color)=>b.add(new T.TorusGeometry(r,w,5,16),x,y,z,1,1,1,color,0,flat)
function clipper(b,far){
  // Twin trusses are open underneath. Empty cradles must show the sky.
  if(far)b.box(0,.05,2.57,1.38,.74,1.62,snow)
  else b.cabin(0,.1,2.63,.76)
  b.box(0,0,.1,.21,.47,4.81,metal)
  b.box(0,.25,.11,.042,.034,4.86,ice,1.54)
  for(const s of sides){
    b.box(s*1.12,.05,-2.502,.85,.79,1.35,snow)
    b.box(s*.733,.019,-2.21,1.26,.31,.46,metal)
    b.box(s*1.304,0,0,.09,.164,3.97,metal)
    if(far)continue
    b.engine(s*1.12,.034,-3.28,.39,true)
    b.box(s*1.12,.456,-2.531,.4,.044,1.21,rust)
    for(let i=0;i<6;i++)b.box(s*1.12,.493,-2.95+i*.172,.599,.058,.1,i===4?gold:iron)
    for(const edge of [-1,1]){
      b.box(s*1.304,edge*.229,0,.112,.082,3.98,snow)
      for(let i=0;i<6;i++)b.beam([s*1.305,edge*.219,1.95-i*.65],[s*1.305,-edge*.219,1.3-i*.65],.047,metal)
    }
  }
  for(let k=0;k<=3;k++)b.box(0,.012,1.95-1.3*k,2.72,.142,.09,snow)
}
function cradle(b){
  for(const s of sides){
    b.box(s*.54,.18,0,.083,.205,1.12,gold)
    b.box(0,.18,s*.525,1.12,.164,.081,metal)
    b.box(s*.53,.288,0,.057,.035,.38,ice,1.54)
  }
}
function crate(b){
  b.box(0,.15,0,.893,.79,.91,0xffffff)
  for(const s of sides){
    b.box(s*.415,.549,0,.075,.066,.918,0x495562)
    b.box(0,.586,s*.389,.89,.074,.115,0xbeccdf)
  }
  b.box(0,.556,0,.296,.056,.407,0x546272)
  b.box(.062,.589,0,.06,.024,.29,0xffffff,1.8)
}
function miner(b,far){
  if(far)b.box(0,0,-.471,3.52,.58,2.65,metal)
  else{
    b.ball(0,-.09,-.661,1.99,.446,1.456,metal)
    b.box(0,.134,-1.25,.713,.554,1.84,iron)
    for(let i=0;i<6;i++)b.box(0,.445,-1.967+i*.188,.537,.082,.109,i===2?gold:metal)
    for(const s of sides){
      b.ball(s*1.084,-.012,-.74,.776,.412,1.53,metal)
      b.box(s*.964,.435,-2.01,.57,.117,.431,snow)
      b.box(s*.964,.509,-2.01,.35,.065,.191,rust)
    }
  }
  if(!far)b.cabin(0,.25,.356,.673)
  for(const s of sides){
    b.box(.963*s,.023,-1.868,.959,.83,.961,rust)
    if(!far)b.engine(s*.964,.055,-2.484,.378,true)
    const pts=[[1.33,-.71],[2.04,.1],[2.43,.951],[2.224,1.715],[1.67,2.263],[1.106,2.541]]
    for(let i=1;i<pts.length;i++){
      const [x,z]=pts[i-1],[u,v]=pts[i]
      b.beam([s*x,.028*i,z],[s*u,.028*(i+1),v],.61-.057*i,i%2?rust:gold)
      if(!far){
        b.cylinder(x*s,.235,z,.214,.214,.214,iron)
        b.cylinder(x*s,.38,z,.115,.118,.115,snow)
        b.beam([s*(x-.065),.395,z],[s*(u-.065),.395,v],.068,gold,1.31)
      }
    }
    if(!far)for(const z of [-1.27,-.162]){
      const x=1.083*s
      b.cylinder(x,.287,z,.512,.2,.512,iron)
      b.cylinder(x,.398,z,.379,.036,.379,0x070f17)
      hoop(b,x,.433,z,.436,.053,snow)
      hoop(b,x,.412,z,.309,.026,rust)
    }
  }
}
function lid(b){
  b.cylinder(0,.459,0,.401,.121,.401,rust)
  b.cylinder(0,.551,0,.31,.081,.31,gold)
  b.box(0,.607,0,.086,.037,.411,ice,1.48)
}
function surveyor(b,far){
  if(far)b.box(0,0,0,1.02,.6,4.25,snow)
  else{
    b.ball(0,0,.26,.54,.441,2.169,snow)
    b.cabin(0,.249,1.15,.415)
    b.box(0,.461,.235,.281,.066,1.64,iron)
    b.box(0,.509,.237,.043,.026,1.61,ice,1.22)
    b.engine(0,0,-2.047,.302,true)
  }
  b.box(0,0,-.23,4.32,.132,.181,metal)
  for(const [x,z,r] of [[1.851,.148,1.041],[-1.246,-.238,.636]]){
    if(far){b.cylinder(x,.08,z,r,.21,r,metal);continue}
    // The focal point is held above an open paraboloid by three stays.
    const rows=[]
    for(let i=0;i<=6;i++)rows.push(new T.Vector2(.03+.97*i/6,.45*(i/6)**2))
    const dish=new T.LatheGeometry(rows,20)
    const inside=dish.clone()
    inside.index.array.reverse()
    inside.computeVertexNormals()
    b.add(inside,x,.214,z,r,r,r,0xc4dfea,.34)
    b.add(dish,x,.177,z,r,r,r,iron)
    b.cylinder(x,.05,z,.302*r,.397,.302*r,metal)
    hoop(b,x,.216+.45*r,z,r,.039,snow)
    for(let i=0;i<3;i++){
      const a=i*tau/3
      b.beam([x+Math.sin(a)*r,.214+.45*r,z+Math.cos(a)*r],[x,.214+1.02*r,z],.043,metal)
    }
    for(const ratio of [.37,.617,.884])hoop(b,x,.214+.45*r*ratio**2,z,r*ratio,.011,metal)
    b.ball(x,.214+1.02*r,z,.114,.117,.114,ice,1.86)
  }
  const a=[-1.7,0,-.228],tip=[-2.951,.056,2.221],base=[-3.24,0,-.228]
  b.beam(a,tip,.064,snow);b.beam(base,tip,.072,metal);b.beam(a,base,.077,metal)
  if(!far){
    for(let i=1;i<5;i++){
      const f=i/5
      b.beam([a[0]-1.251*f,.035,-.228+2.449*f],[base[0]+.289*(f-.2),.035,-.228+2.449*(f-.2)],.041,metal)
    }
    b.box(tip[0],tip[1],tip[2],.16,.131,.16,gold,1.65)
  }
}
function tug(b,far){
  if(far){
    b.box(0,0,-.21,.61,.254,.331,metal)
    for(const s of sides){
      b.beam([s*.257,0,-.441],[s*.411,0,.21],.194,snow)
      b.beam([s*.411,0,.21],[s*.221,0,.49],.156,gold)
    }
  }else{
    towingYoke(b,false,false,true)
    for(const s of sides){
      b.ball(s*.28,.073,-.146,.161,.126,.204,snow)
      b.box(s*.26,.187,-.15,.135,.059,.231,iron)
      for(let i=0;i<4;i++)b.box(s*.26,.222,-.216+i*.047,.113,.013,.019,i===2?gold:metal)
      b.cylinder(s*.391,.114,.072,.081,.06,.081,metal)
      b.cylinder(s*.391,.155,.072,.046,.027,.046,rust)
    }
    hoop(b,0,.171,-.186,.118,.014,gold)
    for(const s of sides)b.box(s*.053,.156,-.186,.027,.015,.126,iron)
  }
}
function skiff(b){
  b.cabin(0,.069,.33,.462)
  b.ball(0,-.046,-.219,.385,.279,.682,iron)
  for(const s of sides){
    b.beam([s*.264,-.062,.046],[s*.614,0,-.338],.15,metal)
    b.ball(s*.57,0,-.334,.169,.187,.428,snow)
    b.engine(s*.57,0,-.839,.156)
    b.box(s*.57,.179,-.37,.062,.046,.47,gold)
  }
}
function beacon(b){
  for(const s of sides)b.beam([s*.332,.119,-.344],[s*.212,.64,-.31],.094,gold)
  b.box(0,.644,-.31,.543,.085,.081,snow)
}
function sensor(b){
  b.beam([.361,0,.08],[.89,.241,.08],.087,metal)
  b.cylinder(.911,.224,.08,.159,.19,.159,snow)
  b.cylinder(.911,.349,.08,.122,.07,.122,ice,1.55)
}
function plume(b){
  b.add(new T.CylinderGeometry(1.21,1.21,1,16),0,0,-.5,1,1,1,0xffffff,0,flat)
}
const builders={clipper,cradle,crate,miner,lid,surveyor,tug,skiff,beacon,sensor,plume}
const assets=new Map()
// Short drive wakes share one batch. Integrate a soft core inside each
// nozzle volume so an oblique camera never exposes the enclosing cylinder.
const haze=new T.ShaderMaterial({
  transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  vertexShader:`
    varying vec3 start,eye;
    void main(){
      mat4 model=modelViewMatrix*instanceMatrix;
      vec3 scale2=vec3(dot(model[0].xyz,model[0].xyz),dot(model[1].xyz,model[1].xyz),dot(model[2].xyz,model[2].xyz));
      eye=(-model[3].xyz*mat3(model))/scale2;
      start=position;
      gl_Position=projectionMatrix*model*vec4(position,1.);
    }`,
  fragmentShader:`
    varying vec3 start,eye;
    void main(){
      vec3 ray=normalize(start-eye);
      float a=max(.000001,dot(ray.xy,ray.xy)),b=dot(start.xy,ray.xy);
      float side=(sqrt(max(0.,b*b-a*(dot(start.xy,start.xy)-1.4641)))-b)/a;
      float cap=abs(ray.z)>.00001?((ray.z>0.?0.:-1.)-start.z)/ray.z:100.;
      float stepSize=min(side,cap)/9.;
      vec3 sum=vec3(0.);
      for(int i=0;i<9;i++){
        vec3 p=start+ray*(stepSize*(float(i)+.5));
        float u=clamp(-p.z,0.,1.),r=length(p.xy);
        float pinch=.5+.5*cos(16.*u),width=.32+.224*pinch-.199*u;
        float d=r/width;
        vec3 core=vec3(.63,1.75,2.51)*exp(-d*d*2.06);
        vec3 glow=vec3(.081,.271,.91)*exp(-r*r*3.71);
        sum+=(core+glow)*(1.-u)*(1.-u);
      }
      gl_FragColor=vec4(sum*stepSize,1.);
    }`
})
export function craftBatch(kind,far){
  const key=kind+(far?'-far':'')
  if(!assets.has(key)){
    const b=new Craft()
    builders[kind](b,far)
    assets.set(key,b.finish())
  }
  const mesh=new T.InstancedMesh(assets.get(key),kind==='plume'?haze:craftMetal,kind==='plume'?64:24)
  mesh.name=key
  mesh.frustumCulled=false
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.count=0
  return mesh
}

// Prime every combination of hull and instancing shader in the small HDR
// warm-up pass. An emergency call can arrive anywhere on the first flight.
export function prepareCraft(batch){
  const white=new T.Color()
  for(const kind of Object.keys(builders)){
    const lod=['clipper','miner','surveyor','tug'].includes(kind)
    for(const far of lod?[false,true]:[false]){
      const mesh=craftBatch(kind,far)
      mesh.setColorAt(0,white)
      mesh.count=1
      batch.add(mesh)
    }
  }
}
