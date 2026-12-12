import * as T from 'three'

const TAU=2*Math.PI
// Build indexed batches directly. All dimensions in dock coordinates.
// A frame's +z is radial and its +x is tangential to the ring.
export class Fabricator {
  xyz=[]
  rgba=[]
  indices=[]
  s=0
  c=1
  frame(a){this.c=Math.cos(a);this.s=Math.sin(a)}
  paint(mat){
    const m=Array.isArray(mat)?mat[0]:mat
    this.r=m>>16;this.g=(m>>8)&255;this.b=m&255
    this.kind=Array.isArray(mat)?mat[1]:0
  }
  vertex(x,y,z){
    this.xyz.push(this.c*x+this.s*z,y,this.c*z-this.s*x)
    this.rgba.push(this.r,this.g,this.b,this.kind)
  }
  connect(a,b,n){
    for(let i=0;i<n;i++){
      const j=(i+1)%n
      this.indices.push(a+i,b+i,a+j,b+i,b+j,a+j)
    }
  }
  cap(a,n){
    for(let i=2;i<n;i++)this.indices.push(a,a+i-1,a+i)
  }
  box(z,y,w,h,l,m,x=0,cut=0){
    const i=this.xyz.length/3,n=cut?8:4
    const u=w*.5,v=l*.5,b=Math.min(cut,h*.44,u*.27,v*.27)
    this.paint(m)
    const band=(Y,X,Z)=>{
      if(!cut) {
        this.vertex(x-X,Y,z-Z);this.vertex(x+X,Y,z-Z)
        this.vertex(x+X,Y,z+Z);this.vertex(x-X,Y,z+Z)
      }else{
        const a=Math.min(X*.52,Z*.52,cut)
        this.vertex(x-X+a,Y,z-Z);this.vertex(x+X-a,Y,z-Z)
        this.vertex(x+X,Y,z-Z+a);this.vertex(x+X,Y,z+Z-a)
        this.vertex(x+X-a,Y,z+Z);this.vertex(x-X+a,Y,z+Z)
        this.vertex(x-X,Y,z+Z-a);this.vertex(x-X,Y,z-Z+a)
      }
    }
    band(y-h*.5,u,v)
    band(y+h*.5-b,u,v)
    this.cap(i,n)
    this.connect(i,i+n,n)
    if(cut){
      band(y+h*.5,u-b,v-b)
      this.connect(i+n,i+2*n,n)
    }
    this.cap(i+(cut?2:1)*n,n)
  }
  // Lathe an arbitrary radial cross section, also used for curved armour.
  turn(profile,m,start=0,span=TAU,N=112){
    const n=profile.length,i=this.xyz.length/3
    this.paint(m)
    for(let j=0;j<=N;j++){
      const a=start+span*j/N,s=Math.sin(a),c=Math.cos(a)
      for(const [r,y] of profile)this.vertex(s*r,y,c*r)
      if(j)this.connect(i+(j-1)*n,i+j*n,n)
    }
    if(span<TAU){this.cap(i,n);this.cap(i+N*n,n)}
  }
  rim(r,y,w,h,m,...args){
    this.turn([[r-w/2,y-h/2],[r+w/2,y-h/2],[r+w/2,y+h/2],[r-w/2,y+h/2]],m,...args)
  }
  cylinder(y,r,b,h,m,n=48){
    const i=this.xyz.length/3
    this.paint(m)
    for(const top of [false,true]){
      const radius=top?r:b,Y=y+(top?.5:-.5)*h
      for(let j=0;j<n;j++)this.vertex(radius*Math.sin(j*TAU/n),Y,radius*Math.cos(j*TAU/n))
    }
    this.cap(i,n);this.cap(i+n,n);this.connect(i,i+n,n)
  }
  // A cross brace between the two longerons of an open truss.
  brace(z,y,x1,x2,length,w,m){
    const start=this.xyz.length/3
    this.paint(m)
    for(const side of [-1,1]){
      const x=side<0?x1:x2,Z=z+side*length/2
      this.vertex(x-w,y-w,Z);this.vertex(x+w,y-w,Z)
      this.vertex(x+w,y+w,Z);this.vertex(x-w,y+w,Z)
    }
    this.connect(start,start+4,4)
  }
  geometry(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.xyz,3))
    g.setAttribute('paint',new T.Uint8BufferAttribute(this.rgba,4))
    g.setIndex(this.indices)
    return g
  }
}

