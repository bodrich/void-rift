import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {MINERALS,SCRAP} from './cargo.js'
import {lighting,lightShader} from './lighting.js'
import {rayState} from './rays.js'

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
        // The groove is painted onto this facet. Its cool ends recede first.
        float groove=seam(dot(hot,vec3(.81,.48,-.32))+.014*grain,.019);
        float cooling=1.-smoothstep(.04,.11+impact.w*(.27+.32*progress),radial);
        color+=vec3(2.41,.48,.043)*impact.w*(groove*cooling+.33*crack+.76*exp(-11.*radial));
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
    box(.33,.018,.18,.16,.084,.25,metal)
    box(.18,.052,-.14,.12,.018,.031,copper)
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
    box(0,.25,0,.27,.084,.14,0x243044)
    for(const side of [-1,1]){
      box(.36*side,0,0,.043,.29,.27,0x243044)
      box(.385*side,.04,0,.016,.039,.2,ice)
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
        const h=.56-.09*Math.abs(side)+(i===1?.22:0)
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
    vertexColors:true,uniforms:{...lighting,transfer:{value:new T.Vector4(0,0,0,0)},
      claw:{value:new T.Vector4(0,0,0,0)},localLights:rayState.localLights,lightTint:rayState.lightTint,
      passAxis:rayState.passAxis},
    vertexShader:`
      varying vec3 c,n,w,local;
      void main(){
        w=(modelMatrix*vec4(position,1.)).xyz;
        n=mat3(modelMatrix)*normal;
        local=position;
        c=color;
        gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
      }`,
    fragmentShader:lightShader+`
      varying vec3 c,n,w,local;
      uniform vec4 transfer,claw,localLights[8],passAxis;
      uniform vec3 lightTint[8];
      void main(){
        vec3 N=normalize(n),V=normalize(cameraPosition-w),L=fromStar(w);
        float rim=pow(1.-max(dot(N,V),0.),2.);
        float glint=pow(max(dot(reflect(-L,N),V),0.),12.);
        float emit=smoothstep(.48,.75,max(max(c.r,c.g),c.b));
        vec3 col=c*(.34+.49*max(N.y,0.)+.38*rim+.66*emit);
        col+=directSun()*(glint*.82+max(0.,dot(N,L))*.74*c);
        col+=planetBounce()*rim*.37;
        // One shared material for all cargo. Only the rotating facet beside
        // the live extraction or drone contact picks up its colour.
        float facet=smoothstep(.15,.45,local.y)*(.34+.66*abs(N.y));
        float heat=transfer.w*(1.-smoothstep(.33,.64,distance(w,transfer.xyz)));
        col+=vec3(2.7,1.17,.13)*heat*(.11+facet+.41*rim);
        float grab=claw.w*(1.-smoothstep(.04,.42,distance(w,claw.xyz)));
        col+=vec3(.057,1.68,2.54)*grab*(.34+rim);
        for(int i=0;i<8;i++){
          float energy=localLights[i].w;
          if(energy==0.||(i==7&&passAxis.w>.5))continue;
          vec3 delta=localLights[i].xyz-w;
          float r2=dot(delta,delta);
          float front=max(0.,dot(N,delta)*inversesqrt(.01+r2));
          float level=energy>1.?energy-1.:abs(energy);
          vec3 tint=energy<0.?vec3(1.,.043,.014):(energy>1.?vec3(1.,.38,.037):vec3(.013,.48,1.));
          if(dot(lightTint[i],lightTint[i])>.001)tint=lightTint[i];
          col+=tint*front*level*(.37+.73*rim)/(1.+.74*r2);
        }
        gl_FragColor=vec4(col,1.);
      }`
  })
  return {material,geometries}
}

// A perspective-correct ribbon. Its vertices follow the real 3D endpoints
// and retain the scene depth test, even as the drop dives under the keel.
const ribbon=new T.PlaneGeometry(1,1,32,1)
function filament(tractor){
  const mesh=new T.Mesh(ribbon,new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,depthTest:true,
    side:T.DoubleSide,forceSinglePass:true,
    uniforms:{source:{value:new T.Vector3()},target:{value:new T.Vector3()},width:{value:0},clock:{value:0},
      dip:{value:0},keel:{value:new T.Vector3(0,-1,0)},release:{value:0}},
    vertexShader:`
      uniform vec3 source,target,keel;
      uniform float width,dip;
      varying vec2 q;
      void main(){
        vec3 a=(viewMatrix*vec4(source,1.)).xyz;
        vec3 b=(viewMatrix*vec4(target,1.)).xyz;
        vec3 p=mix(a,b,uv.x);
        p+=mat3(viewMatrix)*keel*(dip*sin(3.141593*pow(uv.x,.74)));
        vec2 side=normalize(vec2(b.y-a.y,a.x-b.x)+.000001);
        q=vec2(uv.x,uv.y*2.-1.);
        p.xy+=q.y*side*max(width,-p.z*.00185);
        gl_Position=projectionMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec2 q;
      uniform float clock,release;
      float thread(float d,float w){return exp(-d*d/(w*w));}
      void main(){
        float aa=clamp(fwidth(q.y)*.53,.02,.5);
        float farView=smoothstep(.15,.44,aa);
        float x=q.y;
        vec3 c;
        ${tractor?`
          float offset=(.065+sqrt(q.x)*(.49+.13*sin(q.x*8.+clock*.82)))*(1.-farView);
          float strand=thread(abs(x)-offset,max(aa,.108));
          // q.x=0 is the receiver. The bright heads run from 1 to 0.
          float u=fract(4.*q.x+clock+step(0.,x)*.09*(1.-farView));
          float knot=thread(u-.27,.092)+.39*thread(u-.39,.15);
          c=vec3(.024,.84,1.)*(.078*thread(x,.63)+strand*(.59+1.53*knot));
          c+=vec3(.47,.79,1.)*strand*knot*.74;
        `:`
          float heat=thread(x,max(aa,.127));
          c=vec3(1.,.18,.018)*thread(x,.49)*.63+vec3(2.34,1.24,.31)*heat;
        `}
        float power=smoothstep(-.15,.0,q.x-1.16*release)*(1.-release);
        gl_FragColor=vec4(c,power*(1.-smoothstep(.71,1.,abs(x))));
      }`
  }))
  mesh.frustumCulled=false
  return mesh
}
function link(mesh,a,b,width,clock){
  const u=mesh.material.uniforms
  u.source.value.copy(a);u.target.value.copy(b)
  u.width.value=width;u.clock.value=clock
  mesh.visible=a.distanceToSquared(b)>.000025
}

export class CuttingBeam extends T.Group{
  constructor(texture){
    super()
    const material={transparent:true,blending:T.AdditiveBlending,depthWrite:false}
    const beam=filament(false)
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
    this.add(beam,flare,sparks)
    this.visible=false
  }
  aim(start,point,time,progress,reduced){
    const [beam,flare,sparks]=this.children
    this.last=time
    flare.visible=true
    sparks.material.opacity=1
    link(beam,start,point,.103+.034*progress,time)
    const length=start.distanceTo(point)
    flare.position.lerpVectors(point,start,Math.min(.2,.086/Math.max(.01,length)))
    flare.scale.setScalar(.81+.37*progress+(reduced?0:.056*Math.sin(15*time)))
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
  cool(time){
    const age=time-this.last
    this.visible=age>=0&&age<.21
    if(!this.visible)return
    const [beam,flare,sparks]=this.children
    beam.visible=flare.visible=false
    sparks.material.opacity=1-age/.21
  }
}

export class TractorBeam extends T.Group{
  constructor(map){
    super()
    this.beam=filament(true)
    this.hatch=new T.Sprite(new T.SpriteMaterial({map,color:0x28fffe,transparent:true,
      depthWrite:false,blending:T.AdditiveBlending}))
    this.flare=this.hatch.clone()
    this.flare.material=this.hatch.material.clone()
    this.add(this.beam,this.flare,this.hatch)
    this.visible=false
  }
  aim(a,b,t,k,reduced,scale,orientation){
    this.visible=this.flare.visible=this.hatch.visible=true
    this.last=t
    this.flare.material.opacity=1
    link(this.beam,a,b,.162*Math.sqrt(scale),t*(reduced?1.28:3.46))
    const u=this.beam.material.uniforms
    const keel=u.keel.value.set(0,-1,0)
    if(orientation)keel.applyQuaternion(orientation)
    const uphill=Math.max(0,(a.dot(keel)-b.dot(keel))-1.02*scale-.23)
    u.dip.value=Math.min(1.1*scale+uphill*.67,a.distanceTo(b)*.42)*(1-k*k)
    u.release.value=0
    this.hatch.position.copy(a)
    this.hatch.scale.setScalar((.72+.51*k)*Math.sqrt(scale))
    this.flare.position.lerpVectors(b,a,Math.min(.5,.33/Math.max(.01,a.distanceTo(b))))
    this.flare.scale.setScalar(1.04)
  }
  receive(point,age,scale){
    this.last=undefined
    this.visible=age>=0&&age<.29
    this.hatch.visible=this.visible
    this.flare.visible=this.beam.visible=false
    this.hatch.position.copy(point)
    this.hatch.scale.setScalar(2.43*Math.sqrt(scale)*(1-age/.29))
  }
  interrupt(time){
    const k=(time-this.last)/.14
    this.visible=k>=0&&k<1
    this.hatch.visible=false
    if(!this.visible)return
    this.beam.material.uniforms.release.value=k
    this.flare.material.opacity=(1-k)**2
  }
}
