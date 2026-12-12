import * as T from 'three'

// Seed a tile of fine dust in world space. Relative motion produces short
// foreshortened streaks at speed and tiny soft highlights at rest.
export function motes(rand){
  const quad=new T.PlaneGeometry(1,1)
  const geometry=new T.InstancedBufferGeometry()
  geometry.index=quad.index
  geometry.attributes=quad.attributes
  const count=3200
  const data=new Float32Array(count*4)
  for(let i=0;i<data.length;i++)data[i]=rand()
  geometry.setAttribute('particle',new T.InstancedBufferAttribute(data,4))
  geometry.instanceCount=count
  const velocity={value:new T.Vector3()}
  const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{velocity},
    vertexShader:`
      varying vec2 q;
      varying float strength,trail;
      uniform vec3 velocity;
      attribute vec4 particle;
      void main(){
        vec3 rel=fract(particle.xyz-cameraPosition/70.)-.5;
        vec3 p=mat3(viewMatrix)*rel*70.;
        vec3 v=mat3(viewMatrix)*velocity;
        vec2 dir=v.xy-p.xy*v.z/min(p.z,-.01);
        vec2 u=normalize(dir+vec2(.0001));
        float speed=smoothstep(.3,14.,length(v));
        float stretch=length(dir)*(.012+.029*speed);
        float size=.009+.037*pow(particle.w,3.);
        trail=stretch/size;
        float radial=length(rel);
        strength=(.062+.72*pow(particle.w,5.))*(1.-smoothstep(.33,.5,radial));
        strength*=smoothstep(1.8,6.,-p.z)*(.47+.53*speed);
        q=position.xy*vec2(2.+trail,2.);
        p.xy+=(q.x*u+q.y*vec2(-u.y,u.x))*size;
        gl_Position=projectionMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec2 q;
      varying float strength,trail;
      void main(){
        vec2 d=vec2(max(0.,abs(q.x)-trail*.5),q.y);
        float profile=exp(-dot(d,d)*5.);
        float taper=1.-.52*abs(q.x)/(1.+trail*.5);
        gl_FragColor=vec4(.66,.835,1.,strength*profile*taper);
      }`
  }))
  mesh.frustumCulled=false
  mesh.userData.velocity=velocity.value
  return mesh
}
