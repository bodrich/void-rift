import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {particles,setCloud,streakLength,frontSeparation} from '../src/anomaly-field.js'
import {drift} from '../src/sector-life.js'
import {CivilianScene} from '../src/civilian-scene.js'
import {SignalScene} from '../src/signal-scene.js'
import {gapAngle,polar,scanPath} from '../src/signals.js'

test('45.3 · wind strokes reverse with drift, the front closes on blackout, and LOD keeps the same cloud',()=>{
  const near=particles(),far=particles()
  const zone={kind:3,x:50,z:30,r:16}
  for(const t of [0,7.9,8,8.1,15.99,16]){
    const p={x:54,z:30,vx:0,vz:0}
    drift([zone],p,t,1/120)
    setCloud(near,zone,t,p)
    setCloud(far,zone,t,p,true,true)
    const u=near.material.uniforms,v=far.material.uniforms
    assert.equal(u.signX.value,Math.sign(p.vx))
    assert.equal(v.signX.value,u.signX.value)
    assert.equal(v.time.value,t)
    assert.equal(v.span.value,u.span.value)
    assert.equal(u.subject.value.x,.25)
    assert.ok(v.motion.value<u.motion.value)
    assert.equal(near.geometry.attributes.position,far.geometry.attributes.position)
    assert.equal(near.geometry.drawRange.count,1800)
    assert.equal(far.geometry.drawRange.count,630)
  }
  assert.ok(streakLength(7.5)>streakLength(7.9))
  assert.equal(streakLength(8),0)
  assert.ok(streakLength(8.1)>0)
  assert.ok(frontSeparation(11)>frontSeparation(11.8))
  for(const t of [0,2.99,3,12,14.99])assert.equal(frontSeparation(t),0)
  assert.ok(frontSeparation(3.01)>0)
})

test('45.3 · convoy lights alternate at both distances, wakes require a recent departure',()=>{
  const scene=new CivilianScene(new Scene())
  const v={angle:0,x:5,z:2,load:1,kind:'optics',departedAt:0}
  const boxes=[]
  scene.box=(x,y,z,w,h,d,color,gain)=>boxes.push({x,y,z,w,h,d,color,gain})
  const convoy=(t,far)=>{
    boxes.length=0
    scene.resetBatches()
    scene.convoy(v,t,0,far)
    return boxes.filter(b=>b.h===.11&&b.color===0x5dfaff)
  }
  for(const far of [false,true]){
    const first=convoy(.28/.81,far)
    assert.equal(first.length,2)
    assert.ok(first[0].gain>first[1].gain)
    assert.equal(boxes.filter(b=>b.w===.097).length,3)
    const second=convoy(.78/.81,far)
    assert.ok(second[0].gain<second[1].gain)
    convoy(1.25,far)
    assert.equal(boxes.filter(b=>b.w===.097).length,0)
  }
  scene.reduced=true
  const steady=convoy(.28/.81,true)
  assert.equal(steady[0].gain,steady[1].gain)
  delete v.departedAt
  convoy(.01,false)
  assert.equal(boxes.filter(b=>b.w===.097).length,0)
  scene.arrival(v,4,3.9,0)
  assert.equal(boxes.filter(b=>b.w===.097).length,1)
})

function cue(id,phase){
  const s={x:0,z:0,radius:24,angle:0,clock:1.25,phase,id,entry:0,start:{x:0,z:120},window:0}
  const game={sector:true,signals:{active:s},player:{x:0,z:34,extent:2},groups:[],time:12}
  const scene=new SignalScene(),lights=[]
  const draw=scene.put.bind(scene)
  scene.put=(m,...values)=>{
    if(m===scene.light){
      const [x,y,z,w,h,d,color,angle,roll,power]=values
      lights.push({x,y,z,w,h,d,color,angle,roll,power})
    }
    draw(m,...values)
  }
  function render(px=12,reducedMotion=false){
    lights.length=0
    scene.update(game,{project:()=>({px}),reducedMotion})
    assert.equal(scene.dropped,0)
    return [...lights]
  }
  return {s,game,scene,render}
}

test('45.3 · spinner warns on the shoulders for two beats and clears them at reversal',()=>{
  const {render,s}=cue(0,3)
  const marks=t=>{
    s.clock=t
    const rows=render().filter(l=>l.w===.31&&l.d===2.44)
    assert.ok(rows.every(l=>Math.abs(l.angle-gapAngle(s))>1.28))
    return rows.length
  }
  assert.equal(marks(.5),2)
  assert.equal(marks(1.5),4)
  assert.equal(marks(2),0)
})

test('45.3 · mason strip ends exactly at the same cover used by the scanner',()=>{
  const {render,s,game}=cue(1,2)
  for(const yaw of [0,.288,.292]){
    Object.assign(game.player,polar(s,yaw,33))
    const path=scanPath(s,game.player)
    const strip=render().find(l=>l.w===.098)
    assert.equal(strip.d,path.length)
    assert.equal(!!path.rock,yaw<.29)
    assert.equal(strip.d<32,!!path.rock)
    if(path.rock){
      const end=polar(s,strip.angle,strip.d)
      assert.ok(Math.abs(Math.hypot(path.rock.x-end.x,path.rock.z-end.z)-path.shield)<1e-6)
    }
  }
  s.window=2
  assert.ok(!render().some(l=>l.w===.098))
})

test('45.3 · refrain keeps one continuous and three broken trails after pause and at the far lens',()=>{
  const {render}=cue(2,1)
  for(const px of [2,15])for(const reduced of [true,false]){
    const lights=render(px,reduced)
    assert.deepEqual(render(px,reduced),lights)
    const trail=lights.filter(l=>l.y===1&&l.color===0x4addff&&l.d>=.8)
    assert.equal(trail.length,3*6+10)
    const gaps=rows=>rows.slice(1).filter((l,i)=>l.z-rows[i].z>1).length
    for(const i of [0,6,12])assert.equal(gaps(trail.slice(i,i+6)),2)
    assert.equal(gaps(trail.slice(18)),0)
    if(px===2)assert.ok(trail.every(l=>l.w>.4))
  }
})
