import * as T from 'three'
import {lighting,lightShader} from './lighting.js'

// Revolve only part of a closed radial profile for each casing. Both end
// caps are visible through the gaps when the locks separate under load.
function housing(){
  const pos=[],paint=[],indices=[]
  const steel=0,ceramic=1,bronze=2,cyan=3,amber=4
  function arc(start,end,steps,profile,finish,motion=0){
    const base=pos.length/3,n=profile.length
    for(let i=0;i<=steps;i++){
      const angle=2*Math.PI*(start+(end-start)*i/steps)
      const x=Math.cos(angle),z=Math.sin(angle)
      for(let j=0;j<n;j++){
        const [r,y]=profile[j]
        pos.push(r*x,y,r*z)
        paint.push(finish,motion)
        if(!i)continue
        const a=base+(i-1)*n+j,b=base+(i-1)*n+(j+1)%n
        indices.push(a,b,b+n,a,b+n,a+n)
      }
    }
    for(let j=1;j<n-1;j++){
      const last=base+steps*n
      indices.push(base,base+j+1,base+j,last,last+j,last+j+1)
    }
  }
  function band(a,b,steps,r,w,h,finish,motion=0){
    arc(a,b,steps,[[r,-h],[r,h],[r+w,h],[r+w,-h]],finish,motion)
  }
  band(0,1,192,.997,.043,.042,steel)
  band(0,1,192,.998,.014,.046,cyan)
  band(0,1,192,1.119,.017,.029,bronze)
  for(let i=0;i<12;i++){
    const a=i/12
    const span=(from,to,n,...params)=>band(a+from/12,a+to/12,n,...params)
    // The inner bearing stays in place as the outer shields retract.
    span(.035,.965,16,1.026,.059,.062,steel)
    span(.057,.943,16,1.037,.008,.065,cyan)
    for(let j=0;j<8;j++)span(.025+j/8,.086+j/8,1,1.077,.071,.044,j===4?bronze:steel)
    arc(a+.012,a+.071,12,[[1.079,-.061],[1.079,.061],[1.106,.097],[1.173,.097],
      [1.19,.069],[1.19,-.069],[1.173,-.097],[1.106,-.097]],ceramic,1)
    span(.17,.825,11,1.135,.014,.099,steel,1)
    span(.217,.64,7,1.138,.006,.101,cyan,1)
    span(.25,.313,1,1.104,.079,.104,bronze,1)
    span(.719,.759,1,1.104,.079,.104,steel,1)
    span(.89,1.11,4,1.061,.162,.129,steel,.48)
    span(.929,1.071,3,1.098,.052,.133,amber,.48)
    span(.92,1.08,3,1.19,.016,.133,bronze,.48)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('part',new T.Float32BufferAttribute(paint,2))
  g.setIndex(indices)
  return g
}

export function gateRim({opening,charge}){
  const mesh=new T.Mesh(housing(),new T.ShaderMaterial({
    side:T.DoubleSide,uniforms:{...lighting,opening,charge},
    vertexShader:`
      uniform float opening,charge;
      attribute vec2 part;
      varying vec3 point,radial;
      varying float finish;
      void main(){
        vec3 axis=normalize(vec3(position.x,0.,position.z));
        vec3 p=position+axis*part.y*(.18*(1.-opening)+.056*charge);
        radial=normalize(mat3(modelMatrix)*axis);
        point=(modelMatrix*vec4(p,1.)).xyz;
        finish=part.x;
        gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
      }`,
    fragmentShader:lightShader+`
      varying vec3 point,radial;
      varying float finish;
      uniform float charge;
      void main(){
        vec3 eye=normalize(cameraPosition-point);
        vec3 n=normalize(cross(dFdx(point),dFdy(point)));
        vec3 sun=fromStar(point);
        vec3 r=reflect(-eye,n);
        float edge=1.-abs(dot(n,eye));
        float key=max(0.,dot(sun,n));
        float glint=pow(max(0.,dot(r,sun)),21.);
        vec3 metal=finish<.5?vec3(.094,.132,.19):finish<1.5?vec3(.43,.49,.56):vec3(.84,.418,.138);
        vec3 c=metal*(vec3(.27,.36,.52)+directSun()*.82*key)+directSun()*.81*glint;
        vec3 ice=vec3(.113,.66,1.18);
        float spill=max(0.,-dot(n,radial));
        c+=ice*(.54+.42*charge)*(spill*spill+edge*edge*.44);
        if(finish>2.5)c=(finish>3.5?vec3(1.51,.585,.128):ice)*(1.21+.84*charge);
        gl_FragColor=vec4(c,1.);
      }`
  }))
  return mesh
}
