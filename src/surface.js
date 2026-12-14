import * as T from 'three'

// The combat plane alone decides whether a shot hit. Refine only the confirmed
// stone, in world space. A glancing pass can graze its circle yet miss the mesh.
export function stoneSurface(b,mesh,radial){
  const rock=b.rock,center=new T.Vector3(rock.x,0,rock.z)
  const d=new T.Vector3(b.vx||0,b.vy||0,b.vz||0).normalize()
  const point=new T.Vector3(b.x,b.height??0,b.z)
  const n=radial?.clone()??point.clone().sub(center).normalize()
  if(!n.lengthSq())n.copy(d).negate()
  if(!n.lengthSq())n.set(0,1,0)
  if(!mesh?.visible)return {point,normal:n,radial:n}
  mesh.updateWorldMatrix(true,false)
  const r=rock.r,ray=new T.Raycaster()
  ray.far=r*3
  function cast(start,dir){
    ray.set(start,dir)
    return ray.intersectObject(mesh,false)[0]
  }
  const facet=!radial&&d.lengthSq()&&cast(point.clone().addScaledVector(d,-r*1.5),d)||
    cast(center.clone().addScaledVector(n,r*2),n.clone().negate())
  if(!facet)return {point,normal:n,radial:n}
  const normal=facet.face.normal.clone().applyNormalMatrix(new T.Matrix3().getNormalMatrix(mesh.matrixWorld))
  const radius=facet.point.clone().sub(center).normalize()
  if(normal.dot(radius)<0)normal.negate()
  return {mesh,geometry:mesh.geometry,local:mesh.worldToLocal(facet.point.clone()),point:facet.point,normal,radial:radius}
}

export function impactAxes(shot,n){
  const d=new T.Vector3(shot.vx||0,shot.vy||0,shot.vz||0).normalize()
  const axis=d.addScaledVector(n,-d.dot(n))
  const grazing=Math.min(1,axis.length())
  if(grazing<.035){
    axis.set(0,1,0)
    if(Math.abs(n.y)>.94)axis.set(1,0,0)
    axis.cross(n)
  }
  axis.normalize()
  return {axis,side:new T.Vector3().crossVectors(n,axis),grazing}
}

export function noiseFor(id,event){
  let seed=(event|0)^0x9e3779b9
  for(const c of String(id))seed=Math.imul(seed^c.charCodeAt(0),16777619)
  return ()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
}

// Only the first instant of the impact blooms. The core moves with the
// contact and the oblique glints follow the projected direction of the cut.
const limit=128
export class ContactFlashes extends T.Mesh{
  constructor(){
    const base=new T.PlaneGeometry(2,2),geo=new T.InstancedBufferGeometry()
    geo.setIndex(base.index)
    geo.setAttribute('position',base.attributes.position)
    for(const name of ['anchor','along','tint']){
      geo.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(limit*4),4).setUsage(T.DynamicDrawUsage))
    }
    geo.instanceCount=0
    super(geo,new T.ShaderMaterial({
      transparent:true,blending:T.AdditiveBlending,depthWrite:false,
      vertexShader:`
        attribute vec4 anchor,along,tint;
        varying vec2 coord;
        varying vec3 hue;
        varying float phase,power;
        void main(){
          coord=position.xy;
          hue=tint.rgb;
          power=tint.w;
          phase=anchor.w;
          vec4 p=modelViewMatrix*vec4(anchor.xyz,1.);
          vec2 dir=normalize((mat3(modelViewMatrix)*along.xyz).xy+vec2(1e-5));
          float scale=max(.43*along.w,-p.z*.016);
          p.xy+=mat2(dir,vec2(-dir.y,dir.x))*coord*scale*(.8+.42*phase);
          gl_Position=projectionMatrix*p;
        }`,
      fragmentShader:`
        varying vec2 coord;
        varying vec3 hue;
        varying float phase,power;
        void main(){
          vec2 p=coord;
          float r=length(p);
          float a=atan(p.y,p.x+.00001);
          float rays=pow(max(0.,cos(9.*a+1.3*sin(a*5.))),14.);
          float lip=exp(-abs(p.y+.027*sin(16.*p.x))*43.-abs(p.x)*4.);
          float halo=exp(-r*r*11.);
          float core=exp(-r*r*72.);
          vec3 arc=mix(vec3(.16,.57,1.86),hue,.19);
          vec3 light=vec3(2.85,3.4,4.2)*core+arc*(halo*.88+rays*exp(-r*5.)*1.31+lip);
          gl_FragColor=vec4(light*power*(1.-smoothstep(.06,1.,phase))*(1.-smoothstep(.65,1.,r)),1.);
        }`
    }))
    this.frustumCulled=this.visible=false
    this.renderOrder=2
  }
  begin(){this.geometry.instanceCount=0}
  write(p,n,axis,scale,age,tint,power){
    if(this.geometry.instanceCount===limit)return
    const i=this.geometry.instanceCount++,a=this.geometry.attributes
    a.anchor.setXYZW(i,p.x+n.x*.04,p.y+n.y*.04,p.z+n.z*.04,age/.082)
    a.along.setXYZW(i,axis.x,axis.y,axis.z,scale)
    a.tint.setXYZW(i,...tint,power)
  }
  finish(){
    this.visible=this.geometry.instanceCount>0
    if(this.visible)for(const key of ['anchor','along','tint'])this.geometry.attributes[key].needsUpdate=true
  }
}
