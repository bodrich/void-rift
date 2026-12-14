import test from 'node:test'
import assert from 'node:assert/strict'
import {Color,Texture,Vector3,Vector4} from 'three'
import {rockMesh} from '../src/geology.js'
import {WarpView} from '../src/warp-view.js'

test('adjacent rock triangles meet at the same depth and share their mineral layers',()=>{
  for(const detail of [0,3,6,18]){
    const {position,normal,strata}=rockMesh(4.71,detail).attributes
    const vertices=new Map()
    let sum=0
    for(let i=0;i<position.count;i++){
      const p=new Vector3().fromBufferAttribute(position,i)
      const r=p.length()
      assert.ok(r>.6&&r<1.37)
      sum+=r
      // At high detail the sphere normals are the undeformed directions.
      if(detail===0)continue
      const key=new Vector3().fromBufferAttribute(normal,i).toArray().join()
      const data=[...p.toArray(),strata.getX(i),strata.getY(i)]
      if(vertices.has(key))assert.deepEqual(data,vertices.get(key))
      else vertices.set(key,data)
    }
    assert.ok(Math.abs(sum/position.count-1)<.08)
    if(detail)assert.ok(vertices.size<position.count/2)
  }
})

test('the gate rim follows the opening and stays still with reduced motion',()=>{
  const warp=new WarpView(new Texture())
  const view={hero:{material:{uniforms:{warpPlane:{value:new Vector3()}}}}}
  const rays={localLights:{value:[new Vector4()]},lightTint:{value:[new Color()]}}
  const gate={phase:'approach',x:2,z:4,angle:.7}
  const update=time=>warp.update({time,gate:{...gate,time}},view,rays)
  update(.5)
  const {opening,charge}=warp.rim.material.uniforms
  assert.equal(opening.value,warp.iris.scale.x)
  assert.ok(opening.value>0&&opening.value<1)
  update(2)
  assert.equal(opening.value,1)
  const angle=warp.rim.rotation.y
  update(3)
  assert.notEqual(warp.rim.rotation.y,angle)
  view.reducedMotion=true
  update(4)
  assert.equal(warp.rim.rotation.y,0)
  assert.equal(charge.value,0)
  assert.equal(warp.sparks.visible,false)
})
