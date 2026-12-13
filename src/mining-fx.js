import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {MINERALS,SCRAP} from './cargo.js'
import {lighting,lightShader} from './lighting.js'

// Fold the luminous material over the actual triangulated rock. The pass
// shares the current LOD's vertices, so the ore never floats off a facet.
export function veinOverlay(kind){
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,
    polygonOffsetUnits:-1,blending:T.AdditiveBlending,
    uniforms:{
      tint:{value:new T.Color(MINERALS[kind].color)},species:{value:Object.keys(MINERALS).indexOf(kind)},
      rare:{value:0},impact:{value:new T.Vector4()},progress:{value:0},strength:{value:1}
    },
    vertexShader:`
      varying vec3 rock,world;
      void main(){
        rock=position;
        world=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      varying vec3 rock,world;
      uniform vec3 tint;
      uniform int species;
      uniform vec4 impact;
      uniform float progress,strength,rare;
      float seam(float x,float width){
        float aa=clamp(fwidth(x),.004,.13);
        return 1.-smoothstep(width,width+aa,abs(x));
      }
      void main(){
        vec3 p=normalize(rock);
        float grain=sin(p.y*27.+p.z*8.)*sin(p.x*37.-p.z*29.);
        float fault=p.x+.16*sin(p.y*5.+p.z*3.)+.047*sin(p.z*17.)+.025*grain;
        float band=1.-smoothstep(.13,.48,abs(fault));
        float light;
        if(species==0){
          float transverse=abs(fract(p.z*3.6-p.y*2.+.43*p.x+.11*grain)-.5);
          light=band*(.15+seam(transverse,.17)*.94)+.55*seam(fault,.024);
        }else if(species==1){
          float plates=fract(1.8*p.z-2.9*p.y-1.1*p.x+.03*grain);
          light=band*(.04+seam(plates-.28,.075)*1.85)+1.25*seam(abs(fault)-.28,.024);
        }else if(species==2){
          vec3 grit=fract(p*5.+.12*grain)-.5;
          light=band*(.12+seam(length(grit),.27)*1.9)+.68*seam(fault,.012);
        }else{
          float fork=abs(fault)-.056-.268*smoothstep(-.37,.44,p.z);
          light=band*.26+seam(fork,.036)*1.68+.35*seam(fork,.089);
        }
        vec3 hot=world-impact.xyz;
        float radial=length(hot);
        float fracture=sin(dot(hot,vec3(17.,8.,-12.))+grain*.92)*.47;
        float crack=seam(fracture,.023+progress*.047)*(1.-smoothstep(.03,.3+progress*.95,radial));
        vec3 color=tint*light*strength;
        if(rare>0.) {
          float pulse=smoothstep(.25,.36,fract(p.y*5.9+p.z*2.7));
          color=mix(vec3(.56,.72,.87),tint,rare-1.)*strength*(.2*band+3.*seam(fault,.048)*pulse);
        }
        color+=vec3(2.9,.63,.063)*impact.w*(crack+.9*exp(-6.7*radial));
        gl_FragColor=vec4(color,1.);
      }`
  })
  const shell=new T.Mesh(undefined,material)
  shell.renderOrder=1
  return shell
}

function salvageGeometry(kind){
  const pieces=[]
  function piece(geometry,color,x,y,z,rx=0,rz=0){
    if(geometry.index)geometry=geometry.toNonIndexed()
    geometry.deleteAttribute('uv')
    geometry.rotateX(rx).rotateZ(rz).translate(x,y,z)
    geometry.computeVertexNormals()
    const count=geometry.attributes.position.count
    const colors=new T.BufferAttribute(new Float32Array(count*3),3)
    const c=new T.Color(color)
    for(let i=0;i<count;i++)colors.setXYZ(i,c.r,c.g,c.b)
    geometry.setAttribute('color',colors)
    pieces.push(geometry)
  }
  const box=(x,y,z,w,h,d,color)=>piece(new T.BoxGeometry(w,h,d),color,x,y,z)
  const metal=0x738197,ice=0xb4faff,copper=0xff8a49
  if(kind==='panel'){
    box(0,0,0,.7,.09,.49,0x243044)
    box(-.1,0,0,.12,.1,.49,0xff572a)
    for(const x of [-.29,.29])box(x,0,0,.035,.12,.49,metal)
  }else if(kind==='cable'){
    for(let i=0;i<5;i++)piece(new T.TorusGeometry(.24,.028,6,28),i===2?metal:copper,0,0,(i-2)*.062)
    box(.24,0,0,.11,.085,.36,0xc6ddff)
  }else if(kind==='tank'){
    piece(new T.CapsuleGeometry(.205,.36,5,12),metal,0,0,0)
    piece(new T.CylinderGeometry(.211,.211,.14,12),0xffffff,0,0,0)
    box(0,.38,0,.11,.1,.11,copper)
  }else if(kind==='glass'){
    piece(new T.CylinderGeometry(.4,.42,.056,3),ice,0,0,0)
    piece(new T.CylinderGeometry(.35,.36,.07,3),0x487dba,0,0,0)
  }else if(kind==='shoe'){
    piece(new T.TorusGeometry(.25,.086,6,18,Math.PI),metal,0,0,0)
    for(const x of [-.25,.25]){
      box(x,-.1,0,.13,.28,.16,metal)
      box(x,-.225,0,.14,.083,.17,ice)
    }
  }else if(kind==='log'){
    box(0,0,0,.61,.2,.43,0x22314b)
    for(let i=-3;i<=3;i++)box(i*.079,0,0,.03,.23,.46,metal)
    box(.11,0,0,.23,.24,.19,0xffad56)
    for(let i=0;i<3;i++)box(i*.07+.046,0,0,.033,.25,.12,0x331c38)
  }else if(kind==='radiator'){
    box(0,0,0,.71,.19,.28,copper)
    for(let i=-4;i<=4;i++)box(i*.075,0,0,.032,.4,.48,metal)
  }else if(kind==='prism'){
    piece(new T.CylinderGeometry(.05,.32,.59,3),0x6ef4ff,0,0,0)
    piece(new T.CylinderGeometry(.33,.33,.06,3),0xfc7aff,0,-.27,0)
  }else if(kind==='container'){
    box(0,0,0,.72,.42,.42,0x485a74)
    for(const side of [-1,1]){
      box(.244*side,0,0,.066,.46,.46,0xa2adc0)
      box(.33*side,0,0,.042,.44,.45,0x142334)
      box(0,0,.21*side,.33,.085,.02,0x51f5ff)
      box(0,.21*side,0,.12,.019,.3,0xffb749)
    }
  }else{
    const color=MINERALS[kind].color
    piece(new T.DodecahedronGeometry(.26),0x455269,0,-.062,0)
    if(kind==='sperrylite'){
      for(let i=0;i<9;i++){
        const a=i*2.4
        piece(new T.OctahedronGeometry(.147),color,.2*Math.cos(a),.12*Math.sin(2*a),.23*Math.sin(a),a,a)
      }
    }else{
      const n=kind==='atlas'?2:4
      for(let i=0;i<n;i++){
        const side=i-(n-1)/2
        const h=.56-.09*Math.abs(side)
        const geometry=kind==='tantalite'?new T.BoxGeometry(.094,h,.34):
          new T.CylinderGeometry(.035,.111,h,5)
        piece(geometry,color,.132*side,.097,.087*Math.sin(i*4),.17*side,-.34*side)
      }
    }
  }
  return mergeGeometries(pieces)
}

export function salvageKit(){
  const geometries=Object.fromEntries([...Object.keys(MINERALS),...Object.keys(SCRAP),'container'].map(k=>[k,salvageGeometry(k)]))
  const material=new T.ShaderMaterial({
    vertexColors:true,uniforms:lighting,
    vertexShader:`
      varying vec3 c,n,w;
      void main(){
        w=(modelMatrix*vec4(position,1.)).xyz;
        n=mat3(modelMatrix)*normal;
        c=color;
        gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
      }`,
    fragmentShader:lightShader+`
      varying vec3 c,n,w;
      void main(){
        vec3 N=normalize(n),V=normalize(cameraPosition-w),L=fromStar(w);
        float rim=pow(1.-max(dot(N,V),0.),2.);
        float glint=pow(max(dot(reflect(-L,N),V),0.),12.);
        float emit=smoothstep(.48,.75,max(max(c.r,c.g),c.b));
        vec3 col=c*(.34+.49*max(N.y,0.)+.38*rim+.66*emit);
        col+=directSun()*(glint*.82+max(0.,dot(N,L))*.74*c);
        col+=planetBounce()*rim*.37;
        gl_FragColor=vec4(col,1.);
      }`
  })
  return {material,geometries}
}

// The cutting head and the lower receiver have separate colours and paths.
export class CuttingBeam extends T.Group{
  constructor(texture){
    super()
    const material={transparent:true,blending:T.AdditiveBlending,depthWrite:false}
    const beam=new T.CylinderGeometry(1,1,1,10).rotateX(Math.PI/2)
    const core=new T.Mesh(beam,new T.MeshBasicMaterial({...material,color:new T.Color(4.1,1.85,.62)}))
    const sheath=new T.Mesh(beam,new T.MeshBasicMaterial({...material,color:0xff6612,opacity:.38}))
    const flare=new T.Sprite(new T.SpriteMaterial({...material,map:texture,color:new T.Color(4.9,1.37,.34)}))
    const lines=new T.BufferGeometry()
    const pos=new T.BufferAttribute(new Float32Array(24*6),3).setUsage(T.DynamicDrawUsage)
    const tint=new T.BufferAttribute(new Float32Array(24*6),3)
    for(let i=0;i<24;i++){
      tint.setXYZ(i*2,2.76,1.2,.39)
      tint.setXYZ(i*2+1,.46,.082,.018)
    }
    lines.setAttribute('position',pos)
    lines.setAttribute('color',tint)
    const sparks=new T.LineSegments(lines,new T.LineBasicMaterial({...material,vertexColors:true}))
    sparks.frustumCulled=false
    this.add(core,sheath,flare,sparks)
    this.visible=false
  }
  aim(start,point,time,progress,reduced){
    const [core,sheath,flare,sparks]=this.children
    const length=start.distanceTo(point)
    const radius=.018+.007*progress
    for(const obj of [core,sheath]){
      const r=obj===core?radius:radius*3.8
      obj.position.lerpVectors(start,point,.5)
      obj.scale.set(r,r,length)
      obj.lookAt(point)
    }
    flare.position.lerpVectors(point,start,Math.min(.2,.086/Math.max(.01,length)))
    flare.scale.setScalar(1.42+.74*progress+(reduced?0:.1*Math.sin(41*time)))
    sparks.position.copy(flare.position)
    const attr=sparks.geometry.attributes.position
    for(let i=0;i<24;i++){
      const a=i*2.4
      const t=(i*.72+time*(reduced?.84:2.47))%1
      const r=(.43+.24*Math.sin(i))*(1+.45*progress)
      for(let j=0;j<2;j++){
        const k=Math.max(0,t-j*.21)*(1-t*.54)
        attr.setXYZ(i*2+j,k*Math.cos(a)*r,k*(1.48+.67*Math.sin(i*3)),k*Math.sin(a)*r)
      }
    }
    attr.needsUpdate=true
    this.visible=true
  }
}

// The opaque hull writes depth before these filaments. In particular, no
// screen-space line is drawn through the deck when looking from above.
export class TractorBeam extends T.Group{
  constructor(map){
    super()
    const geometry=new T.CylinderGeometry(1,1,1,8).rotateX(Math.PI*.5)
    const blend={transparent:true,depthWrite:false,blending:T.AdditiveBlending,depthTest:true}
    const strand=(color,opacity)=>new T.Mesh(geometry,new T.MeshBasicMaterial({...blend,color,opacity}))
    this.core=strand(new T.Color(.3,2.1,2.5),.84)
    this.sheath=strand(0x26efdc,.21)
    this.segments=Array.from({length:6},()=>strand(new T.Color(.66,3.1,2.2),.88))
    this.hatch=new T.Sprite(new T.SpriteMaterial({...blend,map,color:0x28fff8}))
    this.flare=this.hatch.clone()
    this.add(this.core,this.sheath,...this.segments,this.flare,this.hatch)
    this.visible=false
  }
  aim(a,b,t,k,reduced,scale){
    const length=a.distanceTo(b)
    this.visible=length>.005
    const width=Math.max(.02,.014*scale)
    const set=(mesh,r,len,progress)=>{
      mesh.position.lerpVectors(a,b,progress)
      mesh.scale.set(r,r,len)
      mesh.lookAt(b)
    }
    set(this.core,width,length,.5)
    set(this.sheath,width*4.6,length,.5)
    this.hatch.position.copy(a)
    this.hatch.scale.setScalar((1+1.2*k)*Math.sqrt(scale))
    this.flare.position.lerpVectors(b,a,Math.min(.5,.33/length))
    this.flare.scale.setScalar(1.5)
    this.segments.forEach((mesh,i)=>{
      mesh.visible=!reduced
      const u=(i/6+1-t*1.29%1)%1
      set(mesh,width*2,Math.min(.55,length*.06,length*2*u,length*2*(1-u)),u)
    })
  }
}
