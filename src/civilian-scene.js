import * as T from 'three'
import {QuestScene} from './quest-scene.js'
import {distance} from './flight.js'
import {portAxis} from './sector.js'

const steel=0x26334b,gunmetal=0x425574,silver=0x8ca8bd,ice=0x5dfaff,gold=0xffbc5c,pink=0xff487c
const colors=[gold,0xf69544,0x94a5ff,ice]
// Particles orbit in the local frame. A sparse leading edge is visible
// outside the volume and cannot be mistaken for the solid gate rim.
function particles(){
  const base=new T.BufferGeometry()
  const points=[]
  for(let i=0;i<1800;i++)points.push(i*2.39996,(i*17.053)%1,(i*13.2867)%1)
  base.setAttribute('position',new T.Float32BufferAttribute(points,3))
  const m=new T.Points(base,new T.ShaderMaterial({
    uniforms:{typeId:{value:0},time:{value:0},tint:{value:new T.Color()}},
    depthWrite:false,transparent:true,blending:T.AdditiveBlending,
    vertexShader:`
    uniform float time,typeId;
    varying float light;
    void main(){
      float u=position.y;
      float arc=position.x+time*(.11+.86*u);
      float r=1.-pow(1.-u,2.7);
      float h=(position.z-.5)*.44*(1.05-.63*r);
      if(typeId>2.5)r=.8+step(.5,u)*.2;
      vec3 p=vec3(sin(arc)*r,h+.037*cos(arc*5.+time),cos(arc)*r);
      if(typeId>1.5&&typeId<2.5)p.y*=2.;
      vec4 v=modelViewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*v;
      light=(.15+.85*u)*(.66+.33*sin(arc*3.+time));
      gl_PointSize=clamp((.85+u)*56./max(1.,-v.z),1.,8.);
    }`,
    fragmentShader:`
    varying float light;
    uniform vec3 tint;
    void main(){
      vec2 p=gl_PointCoord-.5;
      gl_FragColor=vec4(tint,light*exp(-dot(p,p)*14.));
    }`
  }))
  m.frustumCulled=false
  return m
}
export class CivilianScene extends QuestScene{
  constructor(parent){
    super(parent)
    this.dust=Array.from({length:3},particles)
    for(const p of this.dust){parent.add(p);p.visible=false}
  }
  convoy(v,t,i){
    const a=v.angle,y=1.75+.088*Math.sin(t*1.3+i),s=Math.sin(a),c=Math.cos(a),color=colors[i]
    const pos=(x,z)=>({x:v.x+c*x+s*z,z:v.z-s*x+c*z,angle:a})
    const piece=(x,h,z,w,b,l,tint,glow=0)=>{
      const q=pos(x,z);this.box(q.x,y+h,q.z,w,b,l,tint,glow,a)
    }
    if(!i)for(const sign of [-1,1])this.skiff(pos(sign*4.2,-4.6+.24*Math.sin(t+sign)),t,ice)
    piece(0,0,0,1.82,.58,5.2,steel)
    piece(0,.44,2.06,1.25,.62,1.16,silver)
    piece(0,.57,2.66,1.15,.19,.06,ice,2.5)
    for(const sign of [-1,1]){
      piece(1.02*sign,.09,-.4,.42,.86,3.86,gunmetal)
      piece(1.23*sign,.46,-.2,.037,.06,2.8,color,2)
      piece(1.02*sign,0,-2.42,.33,.58,.15,ice,3.15)
      piece(1.02*sign,0,-2.68,.18,.39,.41+.06*Math.sin(t*33),ice,1.41)
      piece(1.05*sign,.64,1.38,.093,.095,.093,sign<0?pink:ice,Math.sin(t*4+i)>0?2.34:.32)
      for(let j=0;j<3;j++){
        const full=i||j*2+(sign>0)<v.load
        piece(sign*.45,.54,.84-1.23*j,.82,full?.76:.18,1.13,full?i===2?0x6c78bd:0xc96945:gunmetal)
        for(const rim of [-1,1])piece(sign*.45,full?.924:.633,.84-1.23*j+rim*.42,.79,.046,.081,silver)
      }
    }
  }
  update(g){
    const t=g.time,p=g.player,c=g.campaign,l=c.life
    this.hull.count=this.glass.count=0
    let n=0
    for(const z of g.anomalies??[]){
      if(distance(p,z)>145||n===3)continue
      const cloud=this.dust[n++],u=cloud.material.uniforms
      cloud.visible=true;cloud.position.set(z.x,-.37,z.z);cloud.scale.setScalar(z.r)
      u.typeId.value=z.kind;u.time.value=t;u.tint.value.setHex([0xe488ff,0x6afaff,0xf87bcf,0xff7f3c][z.kind]).multiplyScalar(2.3)
    }
    for(;n<this.dust.length;n++)this.dust[n].visible=false
    const iceWorld=c.system==='solveig'
    if(g.remote){
      for(const o of g.points)if(o.type==='station'&&distance(p,o)<125){
        const axis=portAxis(o.id),a=Math.atan2(axis.x,axis.z)
        for(let j=0;j<6;j++)for(const sign of [-1,1]){
          const along=5+j*2.9,across=sign*(4+j*.1)
          const x=o.x-axis.x*along-axis.z*across,z=o.z-axis.z*along+axis.x*across
          this.box(x,-.93,z,.32,2.72,.45,steel,0,a)
          this.box(x,-.17,z,.19,iceWorld?.1:2.9,iceWorld?2.4:.21,iceWorld?gold:0xfff9ef,1.82+.8*Math.sin(t*3+j),a)
          this.box(x,-1.84,z,.17,.12,2.96,iceWorld?ice:0xff5729,1.96,a)
        }
      }
    }else if(l){
      l.flights.forEach((v,i)=>{
        if(distance(p,v)>165)return
        if(i<2)this.convoy(v,t,i)
        else this.skiff(v,t,colors[i],true)
      })
      if(l.escort?.until>t)this.skiff(l.escort,t,0x9afaca,true)
      const e=g.call
      if(e&&distance(e,p)<135){
        this.marker(e.x,-.66,e.z,t,gold)
        if(e.kind===0)this.skiff(e,t,pink,true)
        if(e.kind===1){
          this.skiff({...e,x:e.x+3,angle:1.34},t,gold,true)
          for(let j=e.boxes;j<2;j++){
            const x=e.x-1.34-j,y=.42+.23*Math.cos(t*1.35+j)
            this.box(x,y,e.z,.74,.54,.93,gunmetal,0,.3)
            this.box(x,y+.28,e.z,.17,.04,.95,gold,2,.3)
            if(j===e.boxes&&e.elapsed){
              const a=Math.atan2(p.x-x,p.z-e.z)
              this.box((p.x+x)/2,.12,(p.z+e.z)/2,.05,.038,Math.hypot(p.x-x,p.z-e.z),ice,2.14,a)
            }
          }
        }
      }
    }
    this.flush()
  }
}
