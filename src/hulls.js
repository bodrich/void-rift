import {applyPaint} from './fleet-paint.js'
import {projectHull} from './patrol-project-yard.js'
import {patrolProjects} from './patrol-profiles.js'
import {patrolDetails} from './patrol-yard.js'
import * as T from 'three'
import {splitHull} from './fracture.js'
import {bakeSurface,rayState} from './rays.js'
import {shipSpec} from './fleet.js'
import {buildFrame} from './fleet-yard.js'
import {MOUNTS,mountLayout,engineLayout,rcsLayout,rcsAxis} from './systems.js'
import {defaultLoadout} from './equipment.js'
import {addTurret,addFittings,addBarrels,turretProfile,addDrillHead} from './hardware.js'

// Local coordinates in the shipyard: +x starboard, +y dorsal, -z forward.
// All armour, frame, engine, glass and luminous faces share a draw call per ship.
import {vertexShader,fragmentShader,surfaceMap} from './finish.js'
export const illumination={flashPoint:{value:new T.Vector3()},heat:{value:0}}

// Project the hull onto a small height field once. This keeps the soft shadow
// between armour plates without a shadow pass for each moving ship.
function heightField(vertices,n=768) {
  const data=new Uint8Array(n*n)
  const proj=(i)=>[(vertices[i]+vertices[i+1]*.97)*n/16+n/2,
    (vertices[i+2]+vertices[i+1]*.42)*n/16+n/2,vertices[i+1]]
  for(let i=0;i<vertices.length;i+=9) {
    const [ax,ay,az]=proj(i),[bx,by,bz]=proj(i+3),[cx,cy,cz]=proj(i+6)
    const det=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy)
    if(Math.abs(det)<.001) continue
    for(let y=Math.floor(Math.min(ay,by,cy));y<=Math.max(ay,by,cy);y++){
      for(let x=Math.floor(Math.min(ax,bx,cx));x<=Math.max(ax,bx,cx);x++) {
        const u=((by-cy)*(x+.5-cx)+(cx-bx)*(y+.5-cy))/det
        const v=((cy-ay)*(x+.5-cx)+(ax-cx)*(y+.5-cy))/det
        if(u<0||v<0||u+v>1) continue
        const k=x+y*n
        data[k]=Math.min(255,Math.max(data[k],(u*az+v*bz+(1-u-v)*cz+2)*63.75))
      }
    }
  }
  const tex=new T.DataTexture(data,n,n,T.RedFormat)
  tex.magFilter=T.LinearFilter
  tex.needsUpdate=true
  return tex
}

class Yard {
  pos = []
  paint = []
  margins = []
  seams = []
  engines = []
  lamps = []
  pieces = []
  // Contiguous vertex ranges also serve as a source for tumbling debris.
  piece(build){
    const start=this.pos.length/3
    this.weld(build)
    this.pieces.push([start,this.pos.length/3])
  }
  // Brackets, lights and fasteners stay attached to their panel on breakup.
  weld(build){
    const start=this.seams.length
    build()
    this.seams.splice(start,this.seams.length-start,this.pos.length)
  }
  tri(a,b,c,mat) {
    this.pos.push(...a,...b,...c)
    const [col,mode=0]=Array.isArray(mat) ? mat : [mat]
    for(let i=0;i<3;i++) this.paint.push((col>>16)/255,((col>>8)&255)/255,(col&255)/255,mode)
  }
  surface(path,m) {
    // Keep metric distances to the physical sides of a plate so the shader
    // can scuff its edges without outlining the triangles in the middle.
    const [a,b,c,d]=path
    const span=(v,w)=>Math.hypot(v[0]-w[0],v[1]-w[1],v[2]-w[2])
    const width=path.length===4?(span(a,b)+span(c,d))*.5:0
    const height=path.length===4?(span(a,d)+span(b,c))*.5:0
    for(let i=2;i<path.length;i++) {
      this.tri(a,path[i-1],path[i],m)
      if(Math.min(width,height)>.048){
        for(const j of [0,i-1,i]){
          const u=j===0||j===3?0:width,v=j<2?0:height
          this.margins.push(u,v,width-u,height-v)
        }
      }else this.margins.push(1,1,1,1,1,1,1,1,1,1,1,1)
    }
  }
  connect(a,b,m) {
    for(let i=0;i<a.length;i++) {
      const j=(i+1)%a.length
      this.surface([a[i],a[j],b[j],b[i]],typeof m==='function' ? m(i) : m)
    }
  }
  // Each station defines z, half width, bottom, top and optionally the centre x.
  shell(x,stations,m,bevel=.23) {
    let prev
    for(const [z,w,b,t,dx=0] of stations) {
      const d=Math.min((t-b)*.37,w*bevel), cut=Math.min((t-b)*bevel,w*.5)
      const loop=[[-w+d,t],[w-d,t],[w,t-cut],[w,b+cut],[w-d,b],[-w+d,b],[-w,b+cut],[-w,t-cut]]
        .map(([a,h])=>[x+dx+a,h,z])
      if(!prev) this.surface(loop,m)
      else this.connect(prev,loop,m)
      prev=loop
    }
    this.surface(prev,m)
    this.seams.push(this.pos.length)
  }
  box(x,y,z,w,h,l,m,bevel=.13) {
    this.shell(x,[[z-l/2,w/2,y-h/2,y+h/2],[z+l/2,w/2,y-h/2,y+h/2]],m,bevel)
  }
  // Convex armour plate with a narrow, light-catching chamfer.
  plate(path,y,h,m,b=.04) {
    let cx=0,cz=0
    for(const [x,z] of path){cx+=x/path.length;cz+=z/path.length}
    const base=path.map(([x,z])=>[x,y-h,z])
    const mid=path.map(([x,z])=>[x,y-Math.min(h,b*.42),z])
    const top=path.map(([x,z])=>[x+(cx-x)*b,y,z+(cz-z)*b])
    this.surface(base,m)
    this.connect(base,mid,m)
    this.connect(mid,top,m)
    this.surface(top,m)
    this.seams.push(this.pos.length)
  }
  tube(x,y,z1,z2,r1,r2,m,steps=12) {
    const ring=(z,r)=>Array.from({length:steps},(_,i)=>{
      const a=(i+.5)*Math.PI*2/steps
      return [x+r*Math.cos(a),y+r*Math.sin(a),z]
    })
    const a=ring(z1,r1),b=ring(z2,r2)
    this.connect(a,b,m)
    this.surface(a,m)
    this.surface(b,m)
    this.seams.push(this.pos.length)
  }
  hub(x,y,z,r,h,m,n=18){
    const a=[],b=[]
    for(let i=0;i<n;i++){
      const t=i*2*Math.PI/n
      a.push([x+r*Math.cos(t),y,z+r*Math.sin(t)])
      b.push([x+r*Math.cos(t),y+h,z+r*Math.sin(t)])
    }
    this.surface(a,m);this.surface(b,m);this.connect(a,b,m)
    this.seams.push(this.pos.length)
  }
  engine(x,y,z,r,color=0x214aff) {
    const start=this.seams.length
    for(const [a,b,c,d,m] of [
      [-1.5,-.68,1.04,1.2,iron],[-.72,-.6,1.22,1.22,steel],[-.6,-.38,1.18,1.04,black],
      [-.51,-.434,1.18,1.16,[color,1]],[-.431,-.39,1.16,1.13,iron]
    ]) this.tube(x,y,z+a*r,z+b*r,c*r,d*r,m,20)
    // Hollow thrust chamber. Build the lips as annuli so the shaded
    // throat remains visible between the shutters when viewed from aft.
    const ring=(depth,radius)=>Array.from({length:32},(_,i)=>{
      const a=i*Math.PI/16
      return [x+Math.cos(a)*radius*r,y+Math.sin(a)*radius*r,z+depth*r]
    })
    let prev=ring(-.39,1.13)
    const lip=(z,r,m)=>{
      const next=ring(z,r)
      this.connect(prev,next,m)
      prev=next
    }
    lip(-.15,1.064,i=>i%2?gunmetal:iron)
    lip(-.13,1.093,titanium)
    lip(-.082,1.093,black)
    lip(-.04,1.036,titanium)
    lip(.048,1.012,i=>i%4===1?steel:iron)
    lip(.068,.963,steel)
    lip(.068,.932,black)
    lip(.054,.901,i=>i%4?[color,1]:iron)
    lip(.052,.836,iron)
    lip(.021,.788,titanium)
    lip(-.163,.694,i=>i%2?black:iron)
    lip(-.197,.666,[color,1])
    lip(-.278,.619,black)
    this.surface(prev,[color,4])
    for(let i=0;i<24;i++){
      const a=i*Math.PI/12
      this.tube(x+Math.cos(a)*r*1.06,y+Math.sin(a)*r*1.06,z-r*.68,z+r*.008,r*.095,r*.049,i%2===0?steel:iron,6)
    }
    this.seams.splice(start,this.seams.length-start,this.pos.length)
    this.engines.push({x,y,z,r,color})
  }
  lamp(x,y,z,size,color=0x22dfff) {
    this.box(x,y,z,size,size*.5,size,[color,1])
    this.lamps.push({x,y,z,size,color})
  }
  finish(size) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(this.pos,3))
    geo.setAttribute('paint',new T.Float32BufferAttribute(this.paint,4))
    geo.setAttribute('margins',new T.Float32BufferAttribute(this.margins,4))
    geo.computeVertexNormals()
    // Keep a common pivot and a stable seed for each welded assembly.
    const parts=new Float32Array(this.pos.length/3*4)
    const center=new T.Vector3()
    let start=0
    for(const end of this.seams){
      center.set(0,0,0)
      for(let i=start;i<end;i+=3){
        center.x+=this.pos[i];center.y+=this.pos[i+1];center.z+=this.pos[i+2]
      }
      center.multiplyScalar(3/(end-start))
      for(let i=start;i<end;i+=3){
        const k=i/3*4
        center.toArray(parts,k)
        parts[k+3]=(start*.61803398875)%1
      }
      start=end
    }
    geo.setAttribute('assembly',new T.BufferAttribute(parts,4))
    const fixture=new Uint8Array(parts.length/4)
    this.pieces.forEach(([start,end],i)=>fixture.fill(i+1,start,end))
    geo.setAttribute('fixture',new T.BufferAttribute(fixture,1))
    return {geo, depth:heightField(this.pos,size), engines:this.engines, lamps:this.lamps,pieces:this.pieces}
  }
}
const white=0xe5dfd0, pearl=0xb6b6b0, silver=0x7b8994, steel=0x505b69
const iron=0x2a3447, black=0x101623, orange=0xff7d16, glass=[0x144c72,2]
const ice=[0x80faff,1], blue=[0x009fff,1], gold=[0xff912b,1], red=[0xff2449,1]
const titanium=[0x687586,3],gunmetal=[0x3b4757,3],clad=[0xb0ac9b,3]

// Drives and lateral ports are detachable. Their indices match systems.js.
function propulsion(b,kind,engine,fit){
  const friend=kind==='player'
  const tint=friend?engine.color:0xff1333
  for(const point of engineLayout(kind,engine?.nozzles,fit))b.piece(()=>b.engine(...point,tint))
  for(const [x,y,z,r] of rcsLayout(kind,fit)){
    const {dx,dz}=rcsAxis({x,z})
    // The socket is part of the frame and survives a detached nozzle.
    const w=Math.abs(x)-.58
    if(dz)b.box(Math.sign(x)*(.42+(w+.47)*.5),y-.19,z+.64,w+.47,.48,.65,gunmetal)
    else if(fit?.classId)b.box(x-dx*r*2,y,z,r*2.59,r*2.16,r*2.12,gunmetal)
    else b.box(Math.sign(x)*(.37+w*.5),y,z,w,r*2.16,r*2.12,gunmetal)
    const ring=(depth,radius)=>Array.from({length:16},(_,i)=>{
      const a=i*Math.PI/8,b=Math.cos(a)*radius
      return [x+r*(dz*b+dx*depth),y+r*radius*Math.sin(a),z+r*(dz*depth-dx*b)]
    })
    b.weld(()=>{
      const rear=ring(-2.41,1.44),face=ring(-1.12,1.35)
      b.connect(rear,face,steel)
      b.surface(rear,iron)
      b.surface(face,black)
    })
    b.piece(()=>{
      let prev=ring(-1.23,1.25)
      for(const [d,radius,m] of [[-.64,1.21,iron],[-.46,1.26,friend?orange:steel],
        [-.21,1.16,titanium],[0,1.06,clad],[0,.93,iron],[-.014,.79,friend?ice:red],
        [-.13,.61,black]]){
        const next=ring(d,radius)
        b.connect(prev,next,m)
        prev=next
      }
      b.surface(prev,black)
    })
  }
}

// A long-armoured frigate, with spaced armour and open radiator galleries.
function frigate(engine){
  const b=new Yard()
  const chalk=0xd7d4c5, ochre=0xef8514, trim=0x354454, lamp=[0xffde9b,1]
  b.shell(0,[[-6.29,.66,-.58,.21],[-5.35,1.04,-.75,.48],[-1.65,1.44,-.84,.59],[2.9,1.53,-.77,.73],[4.53,1.17,-.7,.5],[5,.7,-.5,.42]],iron,.34)
  b.shell(0,[[-6.62,.48,-.43,.1],[-5.72,.84,-.75,.1],[-4.52,1.135,-.98,.08],[-2.22,1.18,-.91,.07]],silver,.43)
  b.shell(0,[[-6.41,.51,-.06,.31],[-5.52,1,-.06,.59],[-4.03,1.09,-.09,.72]],gunmetal,.35)
  b.shell(0,[[-3.974,1.093,.03,.725],[-2.76,1.15,-.03,.78],[-2.63,.952,-.03,.78]],white,.42)
  b.shell(0,[[-2.59,.942,.07,.783],[-1.06,1.082,.01,.87],[-.84,.92,.02,.92]],steel,.4)
  b.shell(0,[[-5.79,.127,.486,.555],[-4.16,.288,.642,.733]],black)
  b.box(0,.748,-4.28,.56,.046,.29,ochre)
  b.box(0,.76,-4.23,.582,.038,.045,black)
  b.box(0,-.168,-6.51,.931,.191,.245,black)
  b.box(0,-.12,-6.642,.582,.048,.043,ice)
  b.box(0,.673,-3.34,.881,.243,1.21,iron)
  b.box(0,.807,-3.34,.763,.029,1.147,black)
  for(let j=0;j<11;j++)b.box(0,.84,-3.875+j*.104,.722,.049,.054,j%4===1?steel:titanium)
  b.box(0,.858,-3.34,.061,.052,1.17,trim)
  for(const z of [-2.22,-1.09]) {
    b.weld(()=>{
      b.hub(0,.812,z,.522,.1,black,32)
      b.hub(0,.873,z,.437,.09,titanium,32)
      b.hub(0,.946,z,.364,.035,black,28)
      b.hub(0,.948,z,.237,.066,gunmetal,12)
      b.hub(0,.992,z,.166,.035,glass,16)
      for(let i=0;i<12;i++){
        const a=i*Math.PI/6
        b.hub(.318*Math.cos(a),.969,z+.318*Math.sin(a),.034,.021,i%3?clad:gold,6)
      }
      b.box(0,1.03,z,.18,.016,.024,z===-2.22?ice:gold)
    })
  }
  // Triple-tier command tower, wrap-around bridge and aft launch deck.
  b.shell(0,[[-.97,.56,.57,.919],[-.19,.794,.51,1.319],[1.48,.748,.62,1.329],[2.06,.608,.58,.99]],trim,.43)
  b.shell(0,[[-.72,.36,.782,1.08],[.07,.653,.74,1.49],[1.17,.58,.89,1.556],[1.44,.48,1.22,1.4]],pearl,.32)
  b.shell(0,[[-.187,.47,1.346,1.48],[.18,.717,1.365,1.616],[.86,.706,1.37,1.67]],black)
  b.shell(0,[[-.244,.41,1.428,1.491],[.17,.733,1.485,1.557],[.841,.728,1.536,1.61]],glass,.14)
  b.shell(0,[[-.184,.53,1.495,1.54],[.171,.78,1.554,1.723],[.862,.749,1.625,1.768],[1.184,.617,1.476,1.678]],steel,.27)
  b.shell(0,[[.018,.339,1.556,1.69],[.564,.464,1.629,1.867],[.992,.398,1.609,1.825]],white)
  b.box(0,1.88,.687,.54,.064,.409,trim)
  b.box(0,1.929,.779,.12,.077,.127,ice)
  // The bridge has a dark brow overhanging a glazed forward gallery.
  b.box(0,1.308,-.259,.912,.146,.178,black)
  b.box(0,1.401,-.291,1.023,.052,.189,titanium)
  b.box(0,1.167,-.354,.96,.088,.212,pearl)
  for(let i=-5;i<=5;i++){
    b.box(i*.076,1.325,-.351,.058,.059,.024,Math.abs(i)===3?gold:ice)
    b.box(i*.076,1.465,-.248,.059,.04,.01,i%3?ice:glass)
  }
  b.hub(0,1.893,.764,.192,.046,gunmetal,12)
  b.hub(0,1.929,.764,.139,.092,titanium,10)
  b.hub(0,2.02,.764,.1,.024,glass,10)
  for(let i=-1;i<=1;i++) b.box(i*.068,2.057,.764,.031,.03,.222,i===0?ice:steel)
  b.shell(0,[[1.89,1.22,.231,.813],[2.94,1.22,.23,.813],[3.95,1.01,.1,.628]],steel)
  const [aftX,aftY,aftZ]=MOUNTS.player[2]
  b.hub(aftX,.788,aftZ,.52,aftY-.828,black)
  b.hub(aftX,aftY-.094,aftZ,.431,.107,ochre)
  b.shell(0,[[2.91,.484,.493,.891],[3.68,.398,.537,.902],[4.624,.269,.23,.729],[4.96,.229,.21,.336]],pearl)
  for(let i=0;i<5;i++) b.box(0,.919,3.037+i*.137,.648,.04,.078,black)
  b.box(0,.742,4.016,.455,.103,.493,ochre)
  for(const s of [-1,1]){
    const box=(x,...args)=>b.box(s*x,...args)
    const tube=(x,...args)=>b.tube(s*x,...args)
    const shell=(x,p,...args)=>b.shell(s*x,p.map(([z,w,lo,hi,o=0])=>[z,w,lo,hi,o*s]),...args)
    const plate=(p,...args)=>b.plate(p.map(([x,z])=>[x*s,z]),...args)
    // Prow clamps, inset running lights, lateral plating.
    tube(.419,-.28,-6.87,-5.994,.033,.064,steel)
    tube(.415,-.29,-6.914,-6.717,.05,.055,ochre)
    b.lamp(s*.456,.079,-6.529,.065)
    shell(.71,[[-6.326,.061,-.41,.273,-.119],[-5.454,.253,-.583,.521,.21],[-4.806,.259,-.631,.542,.331]],chalk,.36)
    shell(.711,[[-5.926,.161,-.283,.421,.036],[-5.661,.202,-.42,.499,.156]],ochre)
    shell(1.067,[[-4.763,.227,-.62,.568],[-4.53,.322,-.635,.65,.045],[-3.858,.329,-.646,.666,.081]],silver)
    shell(1.139,[[-3.817,.339,-.633,.673],[-3.309,.456,-.678,.692,.085],[-2.91,.459,-.619,.668,.084]],white)
    // Spaced glacis over a graphite pressure frame. The break between the two
    // castings opens onto a second tier of lit observation ports.
    shell(.48,[[-6.377,.154,.127,.328,-.164],[-5.528,.391,.34,.643,.052],[-5.019,.365,.419,.716,.095]],white,.36)
    shell(.546,[[-5.618,.39,.362,.634,-.044],[-5.505,.391,.352,.657,-.013]],ochre,.38)
    shell(.61,[[-4.938,.363,.374,.724,-.026],[-4.264,.398,.458,.798,.061],[-4.102,.317,.483,.818,.059]],chalk,.39)
    shell(.943,[[-5.04,.139,.377,.612],[-4.71,.218,.527,.743,.062],[-4.121,.195,.514,.768,.159]],titanium,.44)
    shell(.792,[[-6.22,.035,-.43,-.203,-.178],[-5.46,.235,-.689,-.365,.118],[-4.12,.213,-.731,-.397,.31]],steel)
    shell(.812,[[-6.18,.024,-.361,-.294,-.177],[-5.43,.238,-.532,-.395,.127],[-4.136,.243,-.573,-.436,.303]],pearl)
    tube(.343,.064,-6.884,-6.338,.042,.093,gunmetal)
    tube(.343,.064,-6.904,-6.861,.043,.055,ice)
    b.weld(()=>{
      for(let j=0;j<6;j++){
        box(.28+.016*j,.639+j*.016,-5.461+j*.077,.113,.037,.044,j===3?gold:iron)
        box(.39+.02*j,.731+j*.009,-4.845+j*.097,.1,.042,.049,j===1?clad:gunmetal)
      }
      for(let j=0;j<3;j++){
        tube(.874+.099*j,.679,-3.903,-3.251,.073,.066,steel,8)
        tube(.874+.099*j,.679,-3.861,-3.772,.082,.082,gold,8)
      }
      box(.637,.789,-3.354,.156,.102,1.169,gunmetal)
      for(let j=0;j<8;j++)box(.637,.843,-3.806+j*.131,.107,.047,.075,j%5?pearl:ochre)
    })
    plate([[1.498,-3.336],[1.763,-3.192],[1.985,-2.49],[1.812,-1.612],[1.62,-1.591]],.351,.586,gunmetal)
    plate([[1.542,-3.143],[1.707,-3.038],[1.93,-2.44],[1.87,-1.936],[1.667,-1.78]],.432,.242,chalk)
    box(1.732,.003,-3.463,.091,.198,.25,black)
    box(1.782,.003,-3.463,.023,.127,.162,gunmetal)
    box(1.795,.003,-3.463,.014,.063,.119,glass)
    shell(1.386,[[-3.666,.166,-.33,.346],[-2.897,.372,-.48,.486,.09],[.637,.626,-.55,.534,.122],[2.441,.745,-.657,.561,.264]],iron)
    shell(1.35,[[-2.877,.377,-.18,.667],[-2.497,.475,-.35,.74,.034],[-1.527,.521,-.272,.749,.054]],pearl)
    const [seatX,seatY,seatZ]=MOUNTS.player[s<0?0:1]
    b.hub(seatX,.711,seatZ,.45,seatY-.737,iron,28)
    b.hub(seatX,seatY-.057,seatZ,.471,.044,titanium,28)
    b.hub(seatX,seatY-.031,seatZ,.363,.043,steel,28)
    box(1.37,.663,-2.705,.57,.13,.119,ochre)
    for(let j=0;j<8;j++){
      const z=-4.607+j*.194,x=1.36+(z+4.607)*.217
      box(x,.04,z,.086,.31,.151,black)
      if(j!==3)box(x+.046,.079,z,.031,.042,.115,j===2?lamp:ice)
      box(x+.039,-.123,z,.034,.042,.112,steel)
      box(x+.037,.228,z,.062,.102,.143,j%4?gunmetal:titanium)
      box(x+.055,.229,z,.046,.036,.091,j%3?glass:lamp)
    }
    for(let j=0;j<11;j++){
      const z=-2.85+j*.369
      box(1.53,-.423,z,.509,.184,.298,j%3===0?steel:trim)
      box(1.861,.012,z,.206,.255,.296,black)
      box(1.982,.02,z,.067,.086,.243,black)
      for(let i=-1;i<=1;i++)box(2.018,.028,z+i*.073,.022,.046,.052,j%5===0?titanium:(i===1?lamp:ice))
      box(1.928,-.189,z,.115,.057,.224,j===5?ochre:gunmetal)
    }
    // Open midship engine bay: coolant manifolds, ribs, exposed conduits.
    for(let j=0;j<4;j++){
      const x=1.06+j*.181
      tube(x,.553,-1.558,1.347,.079,.079,j===1?ochre:titanium)
      for(const z of [-1.363,-.46,.398,.82])tube(x,.55,z,z+.114,.095,.095,gunmetal)
    }
    for(const z of [-1.28,-.41,.77]){
      box(1.345,.656,z,.821,.103,.082,black)
      box(1.345,.727,z,.678,.042,.069,titanium)
      box(1.085,.73,z,.102,.063,.122,ochre)
    }
    // Tall rear buttresses on the bridge, and a pair of optical masts.
    shell(.756,[[.873,.091,1.07,1.436],[1.327,.136,.781,1.702,-.064],[1.986,.072,.73,1.319,-.183]],steel)
    shell(.732,[[1.21,.076,1.048,1.679],[1.379,.103,.951,1.72,-.021],[1.948,.061,.919,1.417,-.114]],white)
    box(.697,1.524,1.41,.241,.095,.097,ochre)
    b.hub(.603*s,1.677,1.24,.109,.106,gunmetal,10)
    b.hub(.603*s,1.767,1.24,.05,.299,titanium,8)
    box(.604,1.973,1.238,.133,.091,.218,black)
    box(.604,1.973,1.115,.083,.047,.032,ice)
    for(let j=0;j<6;j++){
      box(.723,1.521+j*.007,.241+j*.099,.039,.047,.074,j===2?lamp:ice)
      box(.592,1.359,.378+j*.103,.242,.143,.052,gunmetal)
    }
    box(.424,1.768,.561,.075,.058,.526,iron)
    for(let j=0;j<4;j++)box(.423,1.808,.421+j*.094,.064,.045,.055,j===3?gold:clad)
    for(let j=0;j<8;j++){
      box(.922,.912,.248+j*.186,.347,.185,.139,black)
      box(.948,1.016,.251+j*.186,.307,.034,.095,j===5?blue:steel)
      box(.733,1.577,.189+j*.087,.052,.105,.021,iron)
    }
    box(.523,1.547,.767,.103,.198,.416,trim)
    for(let j=0;j<3;j++){
      const height=.325+.134*((j+(s>0?2:0))%3)
      box(.568,1.612+height*.5,.544+j*.137,.034,height,.034,steel)
      if(j===1)b.lamp(s*.568,1.619+height,.68,.072,0xff1d07)
    }
    plate([[1.513,-1.382],[1.805,-1.212],[2.548,.667],[2.568,1.939],[1.576,1.94]],.441,.873,steel)
    plate([[1.689,-1.067],[1.806,-.969],[2.348,.425],[2.388,.923],[1.746,.92]],.563,.241,pearl)
    plate([[1.694,-.591],[1.985,-.519],[2.106,-.234],[1.709,-.286]],.593,.054,ochre)
    for(let j=0;j<4;j++) box(1.942,.572,.005+j*.124,.312,.043,.065,iron)
    // Reinforced outboard galleries and armoured main engines.
    shell(2.08,[[-.432,.096,-.453,.163],[.237,.425,-.564,.424],[.815,.618,-.718,.721],[3.836,.79,-.799,.826],[4.556,.706,-.611,.676]],iron)
    shell(2.111,[[.366,.264,.219,.47],[.998,.658,.062,.821],[1.528,.705,.108,.961]],pearl,.44)
    shell(2.121,[[1.582,.712,.118,.96],[2.118,.749,.139,.997],[2.612,.77,.123,.998]],white,.46)
    shell(2.121,[[2.657,.781,.168,1.018],[3.824,.81,.176,.946],[4.282,.723,.26,.841]],silver,.44)
    shell(2.121,[[2.763,.797,.278,1.036],[3.123,.812,.291,1.021]],ochre,.459)
    shell(2.121,[[3.19,.818,.291,1.018],[3.263,.818,.291,1.014]],iron,.441)
    shell(2.123,[[4.32,.701,.156,.854],[4.591,.62,.232,.788],[4.809,.543,.231,.64]],pearl)
    // Swept radiator roots and external ribs cut a deeper silhouette into
    // the sides of the drive. The black gaps separate the ceramic shield.
    plate([[1.947,-.726],[2.79,.024],[3.435,1.574],[3.25,2.239],[2.404,1.928]],.133,.427,gunmetal)
    plate([[2.031,-.578],[2.735,.041],[3.365,1.535],[3.213,1.841],[2.422,1.458]],.275,.178,black)
    plate([[2.051,-.56],[2.514,-.214],[3.258,1.205],[2.87,1.318]],.368,.243,chalk)
    for(let j=0;j<6;j++){
      const x=2.814+j*.089,z=.375+j*.201
      box(x,.317,z,.232,.135,.159,j===4?ochre:gunmetal)
      box(x+.029,.39,z,.13,.036,.086,j===5?ice:titanium)
    }
    shell(3.26,[[1.13,.05,-.115,.259,-.128],[1.765,.188,-.323,.495],[2.92,.166,-.276,.344,.025],[3.27,.124,-.237,.263,.065]],steel)
    shell(3.26,[[1.358,.075,.138,.376,-.068],[1.786,.183,.183,.518],[2.087,.183,.172,.493]],chalk)
    shell(3.264,[[2.112,.176,.178,.482],[2.284,.172,.172,.461,.014]],ochre)
    shell(3.28,[[2.292,.146,.151,.461],[2.86,.147,.144,.377],[3.25,.099,.084,.287,.041]],titanium)
    box(3.439,.018,1.861,.072,.164,.43,iron)
    box(3.482,.018,1.861,.024,.094,.247,ice)
    box(3.295,.047,3.263,.178,.186,.088,black)
    box(3.299,.047,3.319,.129,.069,.044,blue)
    for(let j=0;j<4;j++){
      const z=1.881+j*.317
      box(3.062,-.099,z,.508,.271,.091,gunmetal)
      box(3.049,.109,z,.398,.153,.057,j===0?ochre:steel)
    }
    // Thin dorsal cooling vanes beside the main nozzles.
    shell(2.729,[[2.462,.08,.352,.686],[3.81,.144,.398,1.304,.145],[4.689,.079,.151,1.456,.214],[4.93,.062,.278,1.407,.232]],gunmetal,.33)
    shell(2.738,[[3.04,.08,.572,.963,.055],[3.876,.139,.805,1.34,.146],[4.663,.09,1.19,1.496,.228],[4.844,.06,1.233,1.447,.248]],silver,.38)
    shell(2.741,[[3.766,.143,.913,1.295,.131],[3.945,.146,.964,1.377,.157]],ochre)
    shell(2.96,[[4.129,.133,.612,1.02,-.051],[4.735,.093,.432,.963,.024],[4.941,.054,.426,.704,.051]],black)
    for(let j=0;j<4;j++){
      box(3.039,.738,4.208+j*.122,.11,.281-j*.035,.066,j===2?ochre:titanium)
      box(2.91,.853+j*.074,3.471+j*.137,.134,.037,.097,iron)
    }
    box(2.974,1.453,4.818,.184,.081,.247,black)
    box(2.974,1.442,4.68,.196,.111,.056,titanium)
    b.lamp(s*2.974,1.52,4.818,.139,0xff6909)
    box(2.133,1.007,2.135,.695,.067,.535,trim)
    for(let j=0;j<6;j++)box(2.134,1.047,1.944+j*.078,.556,.051,.035,j===0?ice:steel)
    for(let j=0;j<4;j++){
      box(2.457,.874+j*.029,1.097+j*.189,.16,.065,.105,gunmetal)
      box(1.812,.882+j*.025,1.122+j*.191,.117,.075,.101,j===2?ochre:steel)
    }
    for(const sign of [-1,1]){
      box(2.132+sign*.399,.988,2.097,.071,.102,.761,titanium)
      box(2.132+sign*.402,1.044,2.361,.059,.037,.143,ochre)
      for(let j=0;j<4;j++)box(2.132+sign*.397,1.047,1.856+j*.1,.038,.02,.061,black)
    }
    for(let j=0;j<5;j++){
      box(2.879,.018,1.034+j*.724,.18,.298,.633,trim)
      box(2.981,.027,1.033+j*.724,.065,.173,.594,black)
      for(let i=0;i<6;i++){
        box(3.023,.074,.802+j*.724+i*.094,.032,.053,.068,j%3===1?lamp:i===2?glass:ice)
        box(3.012,-.029,.802+j*.724+i*.094,.029,.034,.059,i%3?titanium:gold)
      }
      box(2.78,-.349,1.042+j*.724,.361,.368,.60,j===2?ochre:silver)
      box(2.73,.562,1.25+j*.647,.327,.269,.393,steel)
    }
    shell(2.84,[[1.52,.056,.263,.594],[2.128,.12,.201,.802,.078],[4.097,.157,.234,.728,.172],[4.71,.103,.032,.336,.233]],trim)
    shell(2.84,[[2.05,.081,.684,.797,.08],[3.756,.115,.639,.793,.147],[4.066,.117,.467,.736,.17]],white)
    b.lamp(s*3.094,.328,4.617,.098,s===1?0x1beaff:0xff2b05)
    for(let j=0;j<9;j++)box(1.271,.86,1.49+j*.274,.158,.194,.173,j===5?blue:trim)
    // The smaller reactor pair is sunk below the dorsal spine.
    tube(.721,-.064,3.266,4.937,.672,.676,iron,20)
    for(let j=0;j<6;j++) tube(.721,-.064,3.87+j*.149,3.963+j*.149,.703,.714,j===4?ochre:steel,20)
    tube(2.087,.017,3.444,4.907,.813,.797,black,20)
    for(let j=0;j<6;j++){
      const a=j*.49+.214
      const x=2.09+.815*Math.cos(a),y=.028+.815*Math.sin(a)
      tube(x,y,4.047,4.991,.093,.077,j===0||j===5?ochre:silver,8)
    }
    b.lamp(s*2.086,.863,4.644,.089)
    b.lamp(s*1.193,.718,-3.122,.067)
    b.lamp(s*.793,.623,-5.11,.049)
  }
  propulsion(b,'player',engine)
  return b.finish()
}

function hostileTurret(){
  const b=new Yard()
  const band=0xc3332a
  const color=red
  b.hub(0,-.09,0,.397,.179,black,28)
  b.hub(0,.066,0,.357,.183,titanium,28)
  b.hub(0,.053,0,.401,.034,gunmetal,28)
  for(let j=0;j<18;j++){
    const a=j*Math.PI/9
    b.hub(.374*Math.sin(a),.081,.374*Math.cos(a),.021,.032,j%6?clad:band,6)
  }
  b.hub(0,.142,0,.316,.132,steel,28)
  const start=b.pos.length
  b.shell(0,[[-.292,.278,.115,.319],[-.01,.41,.056,.423],[.309,.327,.056,.336]],0x7d3036)
  b.box(0,.416,0,.206,.064,.265,iron)
  b.box(0,.449,-.054,.131,.017,.057,color)
  b.box(0,.381,.24,.368,.039,.109,gunmetal)
  for(let j=-2;j<=2;j++)b.box(j*.063,.388,.244,.037,.047,.084,steel)
  b.box(0,.245,.298,.455,.117,.072,black)
  b.box(0,.248,.338,.241,.026,.013,color)
  for(const side of [-1,1]){
    const x=side*.178
    b.shell(x,[[-.215,.074,.229,.367],[-.028,.131,.318,.452,.054*side],[.202,.106,.266,.389,.038*side]],0xaf4757,.32)
    b.box(side*.378,.22,.039,.089,.158,.342,gunmetal)
    b.box(side*.425,.218,.032,.032,.078,.134,band)
  }
  for(let i=start+1;i<b.pos.length;i+=3)b.pos[i]+=.1
  return b.finish()
}
function hostileBarrels(){
  const b=new Yard()
  const band=0xc3332a,color=red
  for(const side of [-1,1]){
    const x=side*.178,end=-1.19
    b.tube(x,.19,end,-.16,.068,.102,iron)
    b.tube(x,.19,end-.01,end+.16,.084,.09,silver)
    b.tube(x,.19,end-.02,end-.006,.046,.054,color)
    b.tube(x,.19,-.635,-.255,.129,.124,steel)
    b.tube(x,.19,-.518,-.46,.132,.132,band)
    b.tube(x,.19,-.679,-.622,.102,.136,titanium)
    b.tube(x,.19,-.736,-.688,.097,.103,gunmetal)
    b.box(x,.294,-.365,.093,.066,.175,black)
    b.box(x,.331,-.369,.039,.013,.108,color)
  }
  for(let i=1;i<b.pos.length;i+=3)b.pos[i]-=.19
  return b.finish()
}
function hostile(heavy,classId) {
  const b=new Yard()
  if(classId){
    patrolDetails(b,classId)
    propulsion(b,heavy?'heavy':'scout',null,{classId})
    return b.finish()
  }
  const carmine=0x9f3540, bone=0xbfadb5
  b.shell(0,[[-3,.44,-.32,.18],[-1.28,.96,-.64,.69],[1.7,1.04,-.68,.65],[2.23,.79,-.52,.41]],iron)
  b.shell(0,[[-2.9,.313,.152,.264],[-1.18,.501,.362,.79],[.9,.583,.437,.87]],carmine)
  b.shell(0,[[-2.14,.331,.423,.58],[-1.36,.438,.418,.86],[-1.015,.395,.627,.879]],black)
  b.shell(0,[[-2.072,.198,.513,.581],[-1.412,.356,.524,.916],[-1.112,.311,.644,.936]],heavy?red:[0xfb4d39,2])
  b.shell(0,[[-2.034,.087,.573,.617],[-1.454,.116,.85,.954],[-1.092,.093,.861,.969]],gunmetal)
  b.shell(0,[[.285,.33,.701,.905],[1.447,.546,.248,heavy?1.14:.822],[2.217,.475,.117,.722]],gunmetal)
  b.hub(0,.759,1.01,.338,.209,black,20)
  b.hub(0,.947,1.01,.305,.058,titanium,20)
  b.hub(0,.993,1.01,.206,.049,red,20)
  b.hub(0,1.035,1.01,.107,.03,black,16)
  for(let i=0;i<6;i++)b.box(0,(heavy?1.121:.808)-i*(heavy?.062:.018),1.466+i*.116,.665,.079,.063,i===2?carmine:iron)
  for(const s of [-1,1]) {
    const arm=heavy ? [[-3.38,.46,-.418,.3],[-1.3,.65,-.677,.799],[2.55,.71,-.633,.617]] :
      [[-3.2,.089,-.131,.062,.46*s],[-.4,.375,-.33,.439],[1.53,.52,-.28,.401,-.613*s]]
    b.plate([[.48*s,-1.91],[2.4*s,-1.17],[2.53*s,.47],[1.06*s,1.936],[.44*s,1.878]],.15,.396,steel)
    b.shell(1.822*s,arm,heavy ? steel : carmine)
    b.shell(1.822*s,arm.map(([z,w,bt,t,x])=>[z+.083,w*.61,t*.84,t+.088,x]),heavy?carmine:bone)
    b.box(.857*s,.46,.31,.22,.315,1.658,black)
    b.box(.857*s,.623,.31,.148,.041,1.529,red)
    b.lamp(.873*s,.65,.04,.191,0xff1033)
    if (heavy) {
      b.shell(s*2.502,[[-2,.111,-.256,.081],[-.2,.55,-.433,.57],[1.19,.53,-.473,.508],[1.84,.323,-.271,.248]],carmine)
      for(let j=0;j<5;j++) b.box(1.814*s,.89-j*.012,-.79+j*.518,.624,.111,.169,j===0 ? red : black)
      b.tube(s*1.83,0,-4,-2,.208,.262,iron)
    }
    b.lamp((heavy ? 1.822:2.268)*s,.25,-3.195,.199,0xff3344)
  }
  for(const s of [-1,1]){
    const box=(x,...args)=>b.box(x*s,...args)
    const shell=(x,p,...args)=>b.shell(s*x,p.map(([z,w,lo,hi,o=0])=>[z,w,lo,hi,o*s]),...args)
    const plate=(p,...args)=>b.plate(p.map(([x,z])=>[x*s,z]),...args)
    shell(.498,[[-2.723,.072,-.043,.282,-.124],[-1.719,.166,.189,.739],[-.859,.144,.26,.751,.051]],bone,.3)
    shell(.631,[[-1.765,.043,.191,.443],[-1.231,.111,.38,.689,.087],[-.468,.128,.423,.676,.094]],titanium)
    for(let j=0;j<5;j++){
      box(.594+j*.042,.37+j*.038,-2.08+j*.146,.185,.057,.068,j===1?red:gunmetal)
      box(.854,.651,-.236+j*.299,.276,.091,.097,j===2?carmine:steel)
    }
    for(let j=0;j<3;j++){
      const x=1.111+j*.181
      b.tube(s*x,.241,-1.416,.83,.075,.082,j===1?carmine:titanium,8)
      for(const z of [-1.189,-.918,-.738])b.tube(s*x,.237,z,z+.064,.094,.097,gunmetal,8)
    }
    plate([[.739,-1.474],[1.694,-1.204],[1.649,-.884],[.819,-1.113]],.463,.16,carmine)
    plate([[.939,.735],[1.632,.39],[1.647,.983],[.821,1.228]],.512,.265,steel)
    plate([[.925,1.306],[1.687,1.043],[1.51,1.247],[.839,1.581]],.457,.246,carmine)
    for(let j=0;j<5;j++)box(.976+j*.113,.535,.887-j*.049,.055,.047,.186,j===4?red:black)
    const x=heavy?1.83:1.49
    for(let j=0;j<6;j++){
      b.box(s*x,heavy?.846:.463,-.24+j*.252,heavy?.81:.379,.091,.157,j===2?steel:iron)
      b.box(s*(heavy?2.989:1.23),.066,-.662+j*.244,.066,.054,.168,j%3===0?iron:red)
    }
    if(heavy){
      b.shell(s*.84,[[.44,.173,.416,.64],[1.11,.181,.639,1.31],[2.21,.138,.382,1.468]],iron)
      b.lamp(s*.84,1.448,2.167,.107,0xff4318)
      for(let j=0;j<4;j++)b.tube(s*(1.43+j*.245),.142,-3.79,-3.278,.045,.093,steel)
      // Armoured split forecastle and angled aft fins.
      shell(1.829,[[-3.306,.312,.05,.428],[-2.716,.412,.064,.537],[-2.12,.354,.35,.721]],carmine,.36)
      shell(1.827,[[-2.737,.42,.074,.535],[-2.569,.435,.091,.603]],bone,.37)
      shell(1.84,[[1.177,.518,.407,.777],[1.745,.485,.253,.91],[2.403,.385,.169,.873]],carmine)
      b.hub(s*1.568,.769,-.746,.436,.087,black)
      for(let j=0;j<7;j++){
        box(2.323,.747,-1.696+j*.436,.172,.179,.297,j===2?bone:gunmetal)
        box(2.722,.524,-.298+j*.226,.546,.186,.127,j===5?red:titanium)
        box(2.984,.139,-.302+j*.188,.063,.05,.117,j===2?gold:red)
        box(1.811,.786+j*.016,1.139+j*.143,.494,.127,.079,j===5?bone:iron)
      }
      shell(2.367,[[.418,.123,.036,.543],[1.427,.174,.034,1.097,.189],[2.702,.094,.275,1.403,.391]],carmine)
      shell(2.377,[[1.481,.164,.435,1.143,.189],[2.647,.085,1.181,1.432,.386]],titanium)
      box(2.721,1.321,2.471,.179,.073,.227,red)
      for(let j=0;j<3;j++){
        box(.829,1.327+j*.037,1.331+j*.235,.381,.084,.158,carmine)
        box(.828,1.374+j*.037,1.338+j*.235,.239,.033,.067,j===2?red:clad)
      }
    } else {
      // Narrow, hooked leading edges distinguish the lighter frigate.
      shell(2.09,[[-3.12,.074,-.119,.118,.17],[-1.608,.267,-.183,.334],[-.571,.247,.077,.513,-.216]],carmine)
      shell(2.052,[[-2.221,.162,-.099,.255,.093],[-1.916,.221,-.083,.318,.064]],bone)
      shell(1.576,[[-.316,.051,.2,.347],[.499,.202,.164,.674],[1.907,.084,.216,1.013,.325]],carmine)
      shell(1.727,[[.842,.15,.284,.798],[1.831,.094,.849,1.047,.186]],gunmetal)
      plate([[1.741,-1.069],[2.209,-1.467],[2.793,-1.551],[2.196,.371],[1.846,.764]],.187,.351,carmine)
      plate([[2.057,-1.124],[2.617,-1.411],[2.162,-.522]],.226,.106,bone)
      for(let j=0;j<4;j++){
        box(2.348-j*.083,.213,-.89+j*.213,.214,.094,.095,j===1?red:iron)
        box(.749,.616,1.141+j*.188,.246,.109,.124,j===2?bone:gunmetal)
      }
      box(1.844,.917,1.586,.194,.069,.139,red)
      b.tube(s*.467,.054,-3.445,-2.161,.043,.122,steel,8)
      b.tube(s*.467,.054,-3.474,-3.368,.042,.047,red,8)
    }
  }
  propulsion(b,heavy?'heavy':'scout')
  return b.finish()
}
const models={}
const standard=defaultLoadout()
// Keep the large voxel texture for the active series hull only. Reading a
// catalogue drawing must never upload a mesh or evict the pilot's model.
let seriesModel
function frame(fit){
  const b=new Yard()
  buildFrame(b,shipSpec(fit))
  propulsion(b,'player',fit.engine,fit)
  return b
}
export function planPositions(fit){
  return shipSpec(fit).project?frame(fit).pos:hullGeometry('player',fit).attributes.position.array
}
// One shared entry per model and detail level. Active entries are pinned by
// the scene, so a close-up cannot evict a neighbour's textures mid-frame.
const patrolCache=new Map(),patrolGeometry=new WeakMap()
const geometryBytes=geo=>Object.values(geo.attributes).reduce((n,a)=>n+a.array.byteLength,0)
const byteLimit=76*1024*1024
let used=0
function reserveModel(id,fine){
  const key=id+(fine?'/near':'/mid')
  let entry=patrolCache.get(key)
  if(entry)patrolCache.delete(key)
  else{
    const b=new Yard()
    projectHull(b,patrolProjects[id],fine)
    entry=b.finish(fine?384:192)
    patrolGeometry.set(entry.geo,entry)
    entry.bytes=entry.depth.image.data.byteLength+geometryBytes(entry.geo)
    entry.pins=0
    used+=entry.bytes
  }
  patrolCache.set(key,entry)
  trimModels(entry)
  return entry
}
function trimModels(keep){
  if(used<=byteLimit)return
  for(const [key,e] of patrolCache){
    if(e===keep||e.pins)continue
    patrolCache.delete(key)
    patrolGeometry.delete(e.geo)
    e.geo.dispose()
    e.depth.dispose()
    e.grid?.dispose()
    used-=e.bytes
    if(used<=byteLimit)break
  }
}
export function releasePatrol(model){
  if(model?.pins)model.pins--
  trimModels()
}
// Only build the cut mesh on the first loss. It shares the source hull's
// cache budget and lifetime but never changes the intact ship.
const wrecks=new WeakMap()
export function wreckGeometry(geo,scale){
  if(scale<.75)return geo
  let variants=wrecks.get(geo)
  if(!variants){
    variants=new Map()
    wrecks.set(geo,variants)
    geo.addEventListener('dispose',()=>{for(const wreck of variants.values())wreck.dispose()})
  }
  if(!variants.has(scale)){
    const wreck=splitHull(geo,scale)
    variants.set(scale,wreck)
    const entry=patrolGeometry.get(geo)
    if(entry){
      const bytes=geometryBytes(wreck)
      entry.bytes+=bytes
      used+=bytes
      trimModels(entry)
    }
  }
  return variants.get(scale)
}
// Debris can outlive the pooled ship. Capture the original entry, never
// the reassigned mesh. A release is harmless for legacy geometry and replays.
export function reserveWreck(mesh){
  let entry=patrolGeometry.get(mesh?.geometry??mesh)
  if(entry)entry.pins++
  return ()=>{
    if(!entry)return
    releasePatrol(entry)
    entry=null
  }
}
export function patrolMemory(){
  return {used,byteLimit,models:patrolCache.size,active:[...patrolCache.values()].filter(e=>e.pins).length}
}
export function warmProject(body,fine){
  const key=body.projectId+(fine?'/near':'/mid')
  if(patrolCache.has(key))return false
  reserveModel(body.projectId,fine)
  return true
}
function hullModel(kind,fit=standard){
  if(kind!=='player'){
    if(fit.projectId)return reserveModel(fit.projectId,fit.fine??true)
    const key=fit.classId?'patrol/'+fit.classId:kind
    return models[key]??=hostile(kind==='heavy',fit.classId)
  }
  const spec=shipSpec(fit)
  if(spec.key==='frigate')return models[fit.engine.kind]??=frigate(fit.engine)
  const key=spec.key+'/'+fit.engine.kind
  if(spec.project){
    if(seriesModel?.key!==key){
      seriesModel?.geo.dispose()
      seriesModel?.depth.dispose()
      seriesModel?.grid?.dispose()
      seriesModel={key,...frame(fit).finish()}
    }
    return seriesModel
  }
  return models[key]??=frame(fit).finish()
}
// Geometry and shadow maps are immutable across the pool, while individual
// turrets and damage uniforms must remain local to one ship.
export function patrolHull(kind,classId,asMesh=false,projectId,fine=true,trace=true){
  const model=hullModel(kind,{classId,projectId,fine})
  if(!model.grid&&(!projectId||fine&&trace)){
    model.grid=bakeSurface(model.geo,classId??kind,!!projectId)
    if(projectId){
      const size=model.grid.image.data.byteLength
      model.bytes+=size
      used+=size
      trimModels(model)
    }
  }
  return asMesh?makeMesh(model):model
}
export function patrolPart(key,build,item){
  if(!models[key]){
    const b=new Yard()
    build(b,item)
    models[key]=b.finish()
  }
  return makeMesh(models[key])
}

export function hullGeometry(kind,fit){return hullModel(kind,fit).geo}

export function fittingsPositions(fit){
  const b=new Yard()
  addFittings(b,fit)
  return b.pos
}

function attachment(build,item){
  const b=new Yard()
  build(b,item)
  const mesh=makeMesh(b.finish())
  mesh.userData.replaceable=true
  return mesh
}
export function ship(kind,fit=standard) {
  const model=hullModel(kind,fit)
  model.grid??=bakeSurface(model.geo,kind)
  const mesh=makeMesh(model)
  const data=mesh.userData={...model,kind,mounts:[]}
  if(kind==='player'){
    data.ship=shipSpec(fit).key
    applyPaint(mesh,shipSpec(fit),fit)
    mesh.material.uniforms.pilotHull.value=true
    data.fittings=attachment(addFittings,fit)
    mesh.add(data.fittings)
    if(fit.drill){
      data.drill=attachment(addDrillHead,fit.drill)
      data.drill.position.set(0,1.75,-2.8)
      mesh.add(data.drill)
    }
    mesh.material.uniforms.exhaustTint.value.setHex(fit.engine.color)
  }
  for(const [i,point] of mountLayout(kind,fit).entries()){
    const item=kind==='player'?fit.turrets[i]:undefined
    const profile=turretProfile(kind,item)
    const gun=item?attachment(addTurret,item):makeMesh(models.hostile??=hostileTurret())
    const barrel=item?attachment(addBarrels,item):makeMesh(models.bores??=hostileBarrels())
    gun.userData={...gun.userData,profile,barrel}
    gun.add(barrel)
    gun.position.fromArray(point)
    poseMount(gun,i===2?Math.PI:0)
    mesh.add(gun)
    data.mounts.push(gun)
  }
  syncMounts(mesh)
  if(kind==='player'){
    const plane=mesh.material.uniforms.warpPlane
    mesh.traverse(o=>{if(o.material?.uniforms?.warpPlane)o.material.uniforms.warpPlane=plane})
  }
  return mesh
}
export function poseMount(mount,yaw,elevation=0,kick=0){
  const {profile,barrel}=mount.userData
  mount.rotation.y=yaw
  barrel.rotation.x=elevation
  barrel.position.set(0,profile.trunnion,0)
  barrel.translateZ(profile.recoil*kick)
}
export function syncMounts(mesh){
  const u=mesh.material.uniforms
  u.pivotCount.value=mesh.userData.mounts.length
  mesh.userData.mounts.forEach(({position:p,rotation:r,visible,userData},i)=>{
    const {profile,barrel}=userData
    if(!profile.barrels.length){
      u.pivots.value[i].set(p.x,-100,p.z,0)
      u.bore.value[i].set(0,0,0,0)
      return
    }
    u.pivots.value[i].set(p.x,visible?p.y+profile.trunnion:-100,p.z,r.y)
    const first=profile.barrels[0],pitch=barrel.rotation.x
    const stroke=barrel.position.z/Math.cos(pitch)
    u.bore.value[i].set(pitch,profile.muzzle-stroke,Math.abs(first.x),first.width*.8)
  })
}

// A single draw per hull even when individual nozzles detach. The damage
// array belongs to the ship instance, never to the shared geometry.
export function syncDamage(mesh,body){
  const u=mesh.material.uniforms,damage=u.damaged.value
  const {engines,mounts,kind}=mesh.userData
  const wear=part=>part?.max?1-part.hp/part.max:0
  const emp=body?.disabled>0
  u.disabled.value=Number(emp)
  for(const [i,m] of mounts.entries()){
    const level=wear(body?.turrets[i])
    m.visible=level<1
    for(const piece of [m,m.userData.barrel]){
      piece.material.uniforms.damaged.value[0]=level
      piece.material.uniforms.disabled.value=Number(emp)
    }
  }
  for(const [i,e] of engines.entries()){
    damage[i+1]=wear(body?.engines[i])
    u.nozzles.value[i].w=(damage[i+1]>=1||emp)?0:e.r
  }
  for(let i=0;i<(kind==='player'?6:4);i++)damage[1+engines.length+i]=wear(body?.rcs[i])
  syncMounts(mesh)
}
function makeMesh(model){
  const material=new T.ShaderMaterial({
    uniforms:{warpPlane:{value:new T.Vector3()},coverage:{value:1},hit:{value:0},scarCount:{value:0},
      scars:{value:Array.from({length:6},()=>new T.Vector4())},
      scarFaces:{value:Array.from({length:6},()=>new T.Vector4())},
      scarAxes:{value:Array.from({length:6},()=>new T.Vector4())},
      drive:{value:new T.Vector2()},engineCount:{value:model.engines.length},
      damaged:{value:new Float32Array(15)},disabled:{value:0},exhaustTint:{value:new T.Color(0xff1333)},
      inspection:{value:new T.Vector4(0,0,0,0)},valveLight:{value:new T.Vector4(0,0,0,0)},hotSocket:{value:new T.Vector4(0,0,0,0)},
      nozzles:{value:Array.from({length:8},(_,i)=>{
        const e=model.engines[i]
        return e?new T.Vector4(e.x,e.y,e.z,e.r):new T.Vector4()
      })},
      pilotHull:{value:false},bore:{value:Array.from({length:9},()=>new T.Vector4())},
      pivots:{value:Array.from({length:9},()=>new T.Vector4())},pivotCount:{value:0},
      depth:{value:model.depth},metal:{value:surfaceMap()},...illumination,...rayState,hullStep:{value:model.grid?.userData.step??.056},hullGrid:{value:model.grid??null},scanHull:{value:!!model.grid}}, vertexShader, fragmentShader, side:T.DoubleSide
  })
  const mesh=new T.Mesh(model.geo,material)
  mesh.userData=model
  return mesh
}
