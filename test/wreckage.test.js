import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Box3,Triangle,Vector3} from 'three'
import {hullGeometry,patrolMemory} from '../src/hulls.js'
import {frames} from '../src/patrol.js'
import {Wreckage} from '../src/wreckage.js'

function area(geo){
  const {position}=geo.attributes,triangle=new Triangle()
  let total=0
  for(let i=0;i<position.count;i+=3){
    total+=triangle.setFromAttributeAndIndices(position,i,i+1,i+2).getArea()
  }
  return total
}

test('large wrecks keep the hull surface but break into short, rigid sections',()=>{
  const wrecks=new Wreckage()
  for(const [classId,projectId] of [['frigate','F02'],['corvette','C02'],['cruiser','L06'],['scout','S01']]){
    const {scale,kind}=frames[classId]
    const ship={kind,classId,projectId,scale,x:0,z:0,vx:0,vz:0,pitch:0,bank:0,angle:0}
    for(const fine of [false,true]){
      const geometry=hullGeometry(kind,{classId,projectId,fine})
      wrecks.destroy(ship,undefined,{geometry})
      const wreck=wrecks.children[0].geometry
      wrecks.update(7)
      assert.equal(patrolMemory().active,0)
      if(classId==='scout'){
        assert.equal(wreck,geometry)
        continue
      }
      assert.ok(Math.abs(area(wreck)/area(geometry)-1)<1e-5,projectId)
      const {position,assembly}=wreck.attributes,parts=new Map(),point=new Vector3()
      for(let i=0;i<position.count;i++){
        const id=assembly.getW(i)
        assert.equal(id,assembly.getW(i-i%3))
        if(!parts.has(id))parts.set(id,new Box3())
        parts.get(id).expandByPoint(point.fromBufferAttribute(position,i))
      }
      for(const box of parts.values()){
        const span=box.getSize(point).multiplyScalar(scale)
        assert.ok(Math.max(span.x,span.y,span.z)<=2.801,projectId)
      }
    }
  }
})
