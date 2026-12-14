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

// A single instanced batch holds the short-lived facet cuts and their cooling
// edges. Centres follow local coordinates. Ejected particles do not.
const limit=128
export class Scoring extends T.Mesh{
  constructor(){
    const base=new T.PlaneGeometry(2,2),geo=new T.InstancedBufferGeometry()
    geo.setIndex(base.index)
    geo.setAttribute('position',base.attributes.position)
    for(const name of ['anchor','along','across','tint']){
      geo.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(limit*4),4).setUsage(T.DynamicDrawUsage))
    }
    geo.instanceCount=0
    super(geo,new T.ShaderMaterial({
      transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
      vertexShader:`
        attribute vec4 anchor,along,across,tint;
        varying vec2 coord;
        varying vec3 edge;
        varying float age,peak,metal,power;
        void main(){
          edge=tint.xyz;
          power=tint.w;
          coord=position.xy;
          age=anchor.w;
          peak=along.w;
          metal=across.w;
          vec3 p=anchor.xyz+along.xyz*coord.x+across.xyz*coord.y;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }`,
      fragmentShader:`
        varying vec2 coord;
        varying vec3 edge;
        varying float age,peak,metal,power;
        void main(){
          float x=coord.x;
          float seam=abs(coord.y+.12*sin(11.*x)+.07*sin(23.*x+1.2));
          float width=clamp(fwidth(coord.y),.06,.42);
          float span=1.-smoothstep(.72,1.,abs(x)+.72*smoothstep(.09,.48,age));
          float glow=exp(-seam*3.3);
          float cut=exp(-seam/max(.115,width*.58));
          float cool=(1.-smoothstep(.09,.48,age));
          float glint=exp(-abs(x+1.-age*19.)*5.)*metal;
          vec3 white=mix(vec3(1.91,2.07,2.33),vec3(2.35,1.47,1.82),metal);
          vec3 heat=vec3(1.,.235,.048)*cut*(.56+.44*metal)*cool;
          vec3 light=peak*(white*cut+edge*glow)+glint*cut*vec3(1.3,.4,.52)+heat;
          gl_FragColor=vec4(light*span*power,1.);
        }`
    }))
    this.frustumCulled=this.visible=false
    this.renderOrder=2
  }
  begin(){this.geometry.instanceCount=0}
  write(p,n,axis,width,age,peak,metal,tint,power){
    if(this.geometry.instanceCount===limit||age<0||age>=.48)return
    const i=this.geometry.instanceCount++,a=this.geometry.attributes
    const cross=new T.Vector3().crossVectors(n,axis).multiplyScalar(metal?.084:.119)
    a.anchor.setXYZW(i,p.x+n.x*.016,p.y+n.y*.016,p.z+n.z*.016,age)
    a.along.setXYZW(i,axis.x*width,axis.y*width,axis.z*width,peak)
    a.across.setXYZW(i,cross.x,cross.y,cross.z,Number(metal))
    a.tint.setXYZW(i,...tint,power)
  }
  finish(){
    this.visible=this.geometry.instanceCount>0
    if(this.visible)for(const key of ['anchor','along','across','tint'])this.geometry.attributes[key].needsUpdate=true
  }
}
