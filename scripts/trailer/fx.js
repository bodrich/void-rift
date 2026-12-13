import * as T from 'three'
import {Detonations} from '../../src/detonation.js'

export const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
export const {sin,cos,exp,PI,abs,max,min,pow,sqrt}=Math
export const sat=x=>max(0,min(1,x))
export const mix=(a,b,u)=>a+(b-a)*u
export const smooth=x=>sat(x)**2*(3-2*sat(x))
export const rnd=x=>{const k=sin(x*87.123+13.45)*38715.34;return k-Math.floor(k)}
export const signed=x=>rnd(x)*2-1
export const cyan=[.018,.47,1], red=[1,.032,.043], fire=[1,.28,.032], ice=[.37,.87,1]
const cross=v(),a=v(),b=v()
const fxOpts={transparent:true,depthWrite:false,blending:T.AdditiveBlending}
export function effects(scene,camera){
  // Batched, depth-tested billboards perpendicular to each sight line.
  const geo=new T.BufferGeometry(),N=9200
  const pos=new Float32Array(N*12),info=new Float32Array(N*16),uv=new Float32Array(N*8)
  const indices=[]
  for(let i=0;i<N;i++){
    const j=i*4
    indices.push(j,j+1,j+2,j,j+2,j+3)
    uv.set([-1,-1,1,-1,1,1,-1,1],i*8)
  }
  geo.setIndex(indices)
  geo.setAttribute('position',new T.BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage))
  geo.setAttribute('flux',new T.BufferAttribute(info,4).setUsage(T.DynamicDrawUsage))
  geo.setAttribute('uv',new T.BufferAttribute(uv,2))
  const batch=new T.Mesh(geo,new T.ShaderMaterial({...fxOpts,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`attribute vec4 flux;varying vec4 c;varying vec2 p;
      void main(){p=uv;c=flux;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec4 c; varying vec2 p;
      void main(){
        float x=abs(p.x), y=abs(p.y);
        float r=dot(p,p);
        float h=exp(-r*4.5)*.21+exp(-r*29.)*.54+exp(-r*202.)*1.7;
        float line=(.27*exp(-y*y*6.)+1.36*exp(-y*y*68.))*(1.-smoothstep(.6,1.,x));
        float tail=pow(clamp((p.x+1.)*.5,0.,1.),1.9)*smoothstep(0.,.08,1.-p.x);
        float q=c.w<.5?h:line*(c.w>1.5?tail:1.);
        vec3 core=c.rgb+.31*vec3(min(c.r+c.b,6.))*pow(max(0.,1.-(c.w<.5?length(p)*18.:y*7.)),3.);
        gl_FragColor=vec4(core*q,1.);
      }`}))
  batch.frustumCulled=false;batch.renderOrder=9;scene.add(batch)
  const right=v(),up=v()
  let count=0
  const quad=(x,y,z,dx,dy,dz,wx,wy,wz,color,m,k)=>{
    if(count>=N||m<.0001)return
    const j=count*12
    pos[j]=x-dx-wx;pos[j+1]=y-dy-wy;pos[j+2]=z-dz-wz
    pos[j+3]=x+dx-wx;pos[j+4]=y+dy-wy;pos[j+5]=z+dz-wz
    pos[j+6]=x+dx+wx;pos[j+7]=y+dy+wy;pos[j+8]=z+dz+wz
    pos[j+9]=x-dx+wx;pos[j+10]=y-dy+wy;pos[j+11]=z-dz+wz
    for(let j=count*16;j<count*16+16;j+=4){
      info[j]=color[0]*m;info[j+1]=color[1]*m;info[j+2]=color[2]*m;info[j+3]=k
    }
    count++
  }
  function glow(p,size,color,m,stretch=1){
    const w=size*stretch
    quad(p.x,p.y,p.z,right.x*w,right.y*w,right.z*w,up.x*size,up.y*size,up.z*size,color,m,0)
  }
  function streak(p,q,width,color,m,tail=false){
    a.subVectors(q,p).multiplyScalar(.5)
    b.subVectors(camera.position,p)
    cross.crossVectors(a,b).normalize().multiplyScalar(width)
    quad(p.x+a.x,p.y+a.y,p.z+a.z,a.x,a.y,a.z,cross.x,cross.y,cross.z,color,m,tail?2:1)
  }
  function flare(p,s,col,m){
    glow(p,s,col,m)
    glow(p,s*.058,col,m*.84,59)
  }
  const blasts=new Detonations()
  scene.add(blasts)
  function cloud(p,size,u,seed,axis){
    if(u<0||u>=1||blasts.index>=36)return
    const n=blasts.index
    blasts.ignite({x:p.x,z:p.z,height:p.y,jet:axis},size,1)
    const obj=blasts.children[n],radius=size*(.096+.94*u**(axis?.35:.41)),mat=obj.material.uniforms
    obj.visible=true
    obj.scale.setScalar(radius)
    mat.age.value=u;mat.seed.value=seed;mat.radius.value=radius
  }
  function burst(p,size,u,seed,detail=1){
    if(u<0||u>1)return
    cloud(p,size,u,seed)
    const intensity=exp(-u*8)
    glow(p,size*(.75+u*2.1),fire,2.3*intensity)
    flare(p,size*2.5,fire,4*exp(-u*23))
    if(detail>0) {
      for(let i=0;i<detail*4;i++){
        const j=seed+22*i,t=(u-i*.033)*1.28
        const dir=v(signed(j),signed(j+3),signed(j+6)).normalize()
        cloud(p.clone().addScaledVector(dir,size*(.14+u*.72)),size*(.4+rnd(j+8)*.36),t,seed+i+3,dir)
      }
    }
    const parts=detail?Math.round(96*detail):19
    for(let i=0;i<parts;i++){
      const j=seed*7+i*3.67
      const dir=v(signed(j),signed(j+2)*.78,signed(j+5)).normalize()
      const speed=size*(.3+rnd(j+4)**3*2.8)
      const r=speed*(1-exp(-3.6*u))
      const start=p.clone().addScaledVector(dir,r)
      const len=speed*(.003+.24*exp(-u*6))
      const bright=(.7+rnd(j+11)*6)*sat(1-u*(1+rnd(j+12)))
      const tone=i%3?fire:ice
      streak(start.clone().addScaledVector(dir,-len),start,size*(.0019+.006*rnd(j+7)),tone,bright,true)
      if(i%5===0)glow(start,size*.047,tone,bright*.36)
    }
  }
  function wave(p,size,age,col,normal=v(0,1,0)){
    if(age<0||age>1)return
    const basis=v(0,1,0).set(Math.abs(normal.y)>.8?1:0,Math.abs(normal.y)>.8?0:1,0)
    const r=basis.cross(normal).normalize(),s=normal.clone().cross(r)
    for(let k=0;k<2;k++){
      const rad=size*(1-exp(-age*2.3))*(1-k*.05)
      let prev
      for(let i=0;i<=142;i++){
        const ang=i*PI/71
        const now=p.clone().addScaledVector(r,sin(ang)*rad).addScaledVector(s,cos(ang)*rad)
        if(i)streak(prev,now,size*(k?.0018:.0046),col,(1-age)**3*(k?1.4:3.8))
        prev=now
      }
    }
  }
  // Impact waves track the surface of a moving deflector ellipsoid.
  const shields=[]
  let used=0
  function shield(p,scale,q,time,col,spot){
    if(time<0||time>1)return
    if(!shields[used]){
      const m=new T.Mesh(new T.SphereGeometry(1,96,60),new T.ShaderMaterial({
        ...fxOpts,uniforms:{age:{value:0},tint:{value:v()},epicenter:{value:v()}},
        vertexShader:`varying vec3 pos,n,e;void main(){pos=position;n=normalMatrix*normal;
          vec4 view=modelViewMatrix*vec4(position,1.);e=-view.xyz;gl_Position=projectionMatrix*view;}`,
        fragmentShader:`uniform float age;uniform vec3 tint,epicenter;varying vec3 pos,n,e;
        void main(){
          vec3 p=normalize(pos);
          float d=length(p-normalize(epicenter));
          float rim=pow(1.-clamp(dot(normalize(n),normalize(e)),0.,1.),2.4);
          vec2 uv=vec2(atan(p.x,p.z),asin(p.y))*6.28;
          vec2 cell=vec2(1.,1.732);
          vec2 a=mod(uv,cell)-cell*.5,b=mod(uv-cell*.5,cell)-cell*.5;
          vec2 g=abs(dot(a,a)<dot(b,b)?a:b);
          float edge=smoothstep(.433,.5,max(g.x,dot(g,vec2(.5,.866))));
          float ring=exp(-abs(d-age*3.)*11.);
          float h=exp(-d*d*1.2);
          float wave=(.07+.13*edge+rim*1.45)*h+ring*(.35+.7*edge)+rim*.42;
          gl_FragColor=vec4(tint*wave*pow(1.-age,2.)*2.7,1.);
        }`
      }))
      shields.push(m);scene.add(m)
    }
    const m=shields[used++],u=m.material.uniforms
    m.visible=true;m.position.copy(p);m.scale.copy(scale);m.quaternion.copy(q)
    u.tint.value.fromArray(col);u.age.value=time;u.epicenter.value.copy(spot)
  }
  return {burst,glow,streak,flare,wave,shield,
    reset(){
      count=0;used=0
      shields.forEach(o=>o.visible=false)
      blasts.index=0;blasts.clearBursts()
      right.setFromMatrixColumn(camera.matrixWorld,0)
      up.setFromMatrixColumn(camera.matrixWorld,1)
    },
    flush(){
      geo.setDrawRange(0,count*6)
      for(const name of ['position','flux']){
        const attr=geo.attributes[name]
        attr.clearUpdateRanges();attr.addUpdateRange(0,count*4*attr.itemSize)
        attr.needsUpdate=true
      }
    }
  }
}
