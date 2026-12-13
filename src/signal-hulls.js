import * as T from 'three'
import {Craft} from './service-craft.js'

const slate=0x303852,carbon=0x141929,titan=0x7c96af,ceramic=0xf1dfc3
const ember=0xff8a26,blue=0x72eeff,violet=0x9653f2
const tau=2*Math.PI

// The physical openings use the simulation's angular tolerances. In phase
// two a pair of shorter vanes shares one side, leaving two opposite gaps.
const half=Math.PI-1.42
export const spans=[tau/3-1.08,half,(half-.063)/2,(tau-2.56-.12)/3]
export function vanes(phase){
  if(phase===2)return [[1,Math.PI/2],[2,Math.PI*1.5-(half+.063)/4],[2,Math.PI*1.5+(half+.063)/4]]
  if(phase===3)return [0,1,2].map(i=>[3,1.28+spans[3]/2+i*(spans[3]+.06)])
  return [0,1,2].map(i=>[0,tau*(i+.5)/3])
}
const polar=(r,a,h)=>[Math.sin(a)*r,h,Math.cos(a)*r]
export function blade(span){
  const b=new Craft()
  // A swept stem runs out to the wide mirror edge. Recessed dark strakes
  // under the lit lip are visible from below the orbital plane.
  for(let j=0;j<12;j++){
    const point=k=>{
      const t=k/12
      return polar(1.07+3.74*t,-.41*(1-t)**2,.42+.42*Math.sin(t*Math.PI))
    }
    b.beam(point(j),point(j+1),.132+.232*(j/12)**2,titan)
    if(j>1&&j<10)b.beam(point(j).map((v,i)=>i===1?v+.131:v),point(j+1).map((v,i)=>i===1?v+.131:v),.057,blue,1.77)
  }
  for(let j=0;j<22;j++){
    const a=span*(j/22-.5),d=a+span/22
    const height=.34+.336*Math.sin(a*3.9)
    for(const [r,h,w,tint,power] of [[4.81,.08,.74,carbon],[5.36,height,.76,j%6===2?slate:ceramic],
      [5.79,height+.1,.278,titan],[5.91,height+.21,.088,j%6===2?blue:ember,2.4],
      [5.36,height+.404,.109,slate],[4.89,height+.392,.092,ember,1.14]]){
      b.beam(polar(r,a,h),polar(r,d,h+.042),w,tint,power)
    }
    if(j%6===2)b.beam(polar(4.56,a,.821),polar(5.66,a,.917),.184,slate)
  }
  return b.finish()
}
export function drum(){
  const b=new Craft()
  const half=new T.CylinderGeometry(1,1,1,24,1,false,0,Math.PI).rotateX(Math.PI/2)
  b.add(half,0,0,0,4.13,1.98,11.88,slate)
  b.box(.042,0,0,.137,3.86,11.8,carbon)
  for(const z of [-5.94,-4.63,-3.2,-1.84,-.52,.94,2.45,3.84,5.34]){
    b.add(half,0,0,z,4.291,2.089,.342,titan)
    for(let j=0;j<4;j++){
      const a=.12+.374*j
      const pad=new T.CylinderGeometry(1,1,1,5,1,true,a,.306).rotateX(Math.PI/2)
      b.add(pad,0,0,z,4.37,2.157,.524,j===2?0xd87329:ceramic)
    }
    b.box(-.056,0,z,.123,3.66,.177,titan)
    b.box(-.146,1.236,z,.062,.158,.148,blue,1.92)
    b.box(2.264,1.89,z,.497,.103,.123,ember,1.74)
  }
  for(const z of [-5.96,5.96])for(const x of [1.21,2.52,3.373]){
    b.box(x,.3,z,.44,1.33,.314,carbon)
    b.box(x,.67,z+.19*Math.sign(z),.24,.133,.09,ember,2.18)
  }
  b.box(.681,1.978,0,.719,.234,10.95,carbon)
  b.box(.682,2.121,0,.164,.066,10.82,blue,1.86)
  return b.finish()
}

// The mast supports a curved membrane. Bow the fabric between four fixed
// edges instead of stretching a flat quad or rotating an octahedron.
function sailPoint(u,v){
  const y=(v-.5)*8.26
  const billow=Math.sin(Math.PI*u)*Math.sin(Math.PI*v)
  return [.949*billow+.069*Math.sin(4*Math.PI*u)*billow,y,1+u*(3.85+v*1.51)-.74*u*Math.sin(Math.PI*v)]
}
export function membrane(){
  const g=new T.PlaneGeometry(1,1,12,12)
  const {position,uv}=g.attributes
  for(let i=0;i<position.count;i++)position.setXYZ(i,...sailPoint(uv.getX(i),uv.getY(i)))
  g.computeVertexNormals()
  return g
}
export function rigging(){
  const b=new Craft()
  b.beam([0,-4.53,1],[0,4.6,1],.174,ceramic)
  for(const v of [0,1])b.beam(sailPoint(0,v),sailPoint(1,v),.12,titan)
  for(let i=0;i<10;i++){
    const a=sailPoint(1,i*.1),d=sailPoint(1,(i+1)*.1)
    b.beam(a,d,.173,carbon)
    if(i%4===3)b.beam([a[0],a[1],a[2]+.096],[d[0],d[1],d[2]+.096],.071,blue,1.84)
  }
  b.beam([0,4.12,1],[0,3.5,5.946],.05,violet,1.75)
  return b.finish()
}
