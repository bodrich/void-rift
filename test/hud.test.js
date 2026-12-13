import {test} from 'node:test'
import assert from 'node:assert/strict'
import {BoxGeometry,Mesh,PerspectiveCamera} from 'three'
import {box,overlaps,placeLabel,hullBounds,hoveredShip} from '../src/contacts.js'
import {createGauge,dialLayout} from '../src/dial.js'

test('HUD gauges use each ship’s capacity and keep fractional damage until the next displayed unit',()=>{
  const meter=()=>{
    const style={setProperty(key,value){this[key]=value}}
    const output={parentElement:{style}}
    return {draw:createGauge(output),output,style}
  }
  const shield=meter(),hull=meter()
  shield.draw(0,0)
  hull.draw(90,180)
  assert.equal(shield.style['--level'],'0%')
  assert.equal(hull.style['--level'],'50%')
  hull.draw(90,90)
  assert.equal(hull.style['--level'],'100%')
  shield.draw(49.5,100)
  assert.equal(shield.output.textContent,'50')
  assert.equal(shield.style['--level'],'49.5%')
  hull.draw(-3,90)
  assert.equal(hull.output.textContent,'0')
  assert.equal(hull.style['--level'],'0%')
  assert.equal(shield.style['--level'],'49.5%')
})

test('flight dial follows the projection and leaves room for the bottom controls',()=>{
  for(const [w,h,footer] of [[320,568,128],[720,380,49],[1024,576,75],[1440,900,111]]){
    const px=Math.min(w/1.21,h)*.043
    const rest=dialLayout({x:w/2,y:h/2,px},w,h,footer)
    assert.equal(rest.above,false)
    for(const zoom of [.55,1,2.8]){
      for(const offset of [-.22,0,.22]){
        const center={x:w/2,y:h*(.5+offset),px:px*zoom}
        const r=dialLayout(center,w,h,footer)
        assert.equal(r.x,center.x)
        assert.equal(r.y,center.y)
        assert.ok(r.size>0)
        if(r.above)assert.ok(r.y-.53*r.size>39)
        else assert.ok(r.y+.53*r.size+39<h-footer)
      }
    }
  }
})

test('four coincident contacts keep separate, legible tags at the screen edges',()=>{
  for(const [x,y] of [[6,10],[317,360],[140,140]]){
    const ship=box(x,y,60,52),tags=[]
    for(let i=0;i<4;i++){
      const tag=placeLabel(ship,i===0?115:65,27,320,365,tags,[ship])
      assert.ok(tag)
      assert.ok(tag.left>=0&&tag.right<=320&&tag.top>=0&&tag.bottom<=365)
      assert.ok(!tags.some(r=>overlaps(r,tag)))
      tags.push(tag)
    }
  }
})

test('a precise mesh hit takes precedence over overlapping fallback areas',()=>{
  const a={kind:'scout',x:0,z:0,angle:0},b={...a,x:1}
  const player={x:0,z:5},aim={ax:.4,az:-5}
  assert.equal(hoveredShip(aim,player,[b,a]),a)
  assert.equal(hoveredShip({...aim,target:b},player,[a,b]),b)
  assert.equal(hoveredShip({ax:5,az:5},player,[a,b]),null)
})

test('a low contact stays beside the dial instead of pointing across it',()=>{
  const ship=box(456,443,94,65)
  const hud=[box(427,255,193,193),box(427,312,352,44),box(427,393,252,48)]
  const tag=placeLabel(ship,54,27,854,430,[],[...hud,ship])
  assert.ok(tag.top>330&&tag.bottom<430)
  assert.ok(tag.left>553)
  assert.ok(hud.every(r=>!overlaps(tag,r)))
})

test('target bounds enclose the projected model after roll and camera movement',()=>{
  const camera=new PerspectiveCamera(44,2,.36,1800)
  camera.position.set(10,23,28)
  camera.lookAt(0,0,0)
  camera.updateMatrixWorld()
  const mesh=new Mesh(new BoxGeometry(3,1,5))
  mesh.position.set(-5,0,-2)
  mesh.rotation.set(.14,.8,-.2)
  mesh.updateMatrixWorld()
  const r=hullBounds(mesh,camera,1200,600)
  assert.ok(r.x<600&&r.top<r.bottom)
  for(const v of [mesh.geometry.boundingBox.min,mesh.geometry.boundingBox.max]){
    const p=v.clone().applyMatrix4(mesh.matrixWorld).project(camera)
    assert.ok((1+p.x)*600>=r.left&&(1+p.x)*600<=r.right)
    assert.ok((1-p.y)*300>=r.top&&(1-p.y)*300<=r.bottom)
  }
})
