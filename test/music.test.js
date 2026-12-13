import test from 'node:test'
import assert from 'node:assert/strict'
import {Conductor,themes} from '../src/score.js'
import {nearSources,musicState} from '../src/ambience.js'
import {BY_ID,POINTS,START} from '../src/sector.js'

const pilot={...START,hp:180}
const state=()=>({sector:true,points:POINTS,groups:[],enemies:[],player:{...pilot},time:0})
function wait(c,seconds,role){
  for(let i=0;i<seconds*20;i++)c.tick(.05,role)
}
test('nine distinct arrangements and no immediate repetition in a group',()=>{
  assert.equal(Object.keys(themes).length,9)
  assert.equal(new Set(Object.values(themes).map(a=>JSON.stringify(a.bass))).size,9)
  const c=new Conductor(()=>.9)
  for(const family of ['A','B','C']){
    const last=[]
    for(let i=0;i<30;i++){
      const id=c.choose(family+'2')
      assert.ok(!last.includes(id))
      last.push(id)
      if(last.length>2)last.shift()
    }
  }
})
test('no contact from map visibility, pressure scales with live threats and drops at shelter',()=>{
  const g=state(),request=()=>musicState(g,nearSources(g,0),true,false)
  g.target=BY_ID.R10
  assert.equal(request(),'C2')
  g.groups=[{state:'patrol'}]
  assert.equal(request(),'C2')
  g.groups[0].state='contact'
  assert.equal(request(),'B1')
  g.groups.push({state:'chase'})
  assert.equal(request(),'B3')
  g.safe=BY_ID.B2
  assert.equal(request(),'home')
  assert.equal(musicState(g,[],false,false),null)
  assert.equal(musicState(g,[],false,true),'home')
})
test('real contact, a hit, brief loss, re-entry, pause and release are ordered',()=>{
  const c=new Conductor(()=>.1)
  wait(c,.9,'B1');assert.equal(c.theme,'C1')
  wait(c,.6,'B1');assert.equal(c.theme,'B1')
  c.hit=c.time
  wait(c,.2,'B1');assert.equal(c.theme,'B2')
  wait(c,4.6,'B1');assert.equal(c.theme,'B2')
  wait(c,4,'C2')
  const frozen=c.time
  wait(c,300,null)
  assert.equal(c.time,frozen)
  wait(c,2,'B1');assert.equal(c.theme,'B2')
  wait(c,7,'C2');assert.equal(c.theme,'B2')
  wait(c,.7,'C2');assert.equal(c.theme,'C2')
  c.hit=c.time
  wait(c,.05,'C3');assert.equal(c.role,'B2')
  wait(c,.05,'home');assert.equal(c.role,'C1')
})
test('ruin dwell and spatial filtering follow the ship through one world',()=>{
  const g=state(),c=new Conductor()
  for(const [id,role] of [['P3','A2'],['Y5','C3'],['G1','A3']]){
    Object.assign(g.player,BY_ID[id])
    const near=nearSources(g,0)
    assert.equal(near[0].o.id,id)
    assert.equal(musicState(g,near,true,false),role)
  }
  wait(c,4.9,'A2');assert.equal(c.theme,'C1')
  wait(c,.3,'A2');assert.equal(c.theme,'A2')
  g.player={...BY_ID.B4,x:BY_ID.B4.x+10,z:BY_ID.B4.z+12}
  assert.deepEqual(nearSources(g,0).map(entry=>entry.o.id),['B4'])
  // Place a second source in earshot to check both stereo channels.
  g.points=[BY_ID.B4,{...BY_ID.Y9,x:BY_ID.B4.x+23,z:BY_ID.B4.z+26.5}]
  const before=nearSources(g,0),after=nearSources(g,Math.PI)
  assert.equal(before.length,2)
  for(const [i,entry] of before.entries()){
    assert.equal(entry.level,after[i].level)
    assert.ok(Math.abs(entry.pan+after[i].pan)<1e-6)
  }
})
test('thirty minutes of changing scenes keep bounded history and quiet gaps',()=>{
  const c=new Conductor(()=>.2)
  let pause=0
  for(let second=0;second<1800;second++){
    wait(c,1,['C1','C2','A2','C3','B1','B3','A3'][Math.floor(second/91)%7])
    if(second%44===43){
      c.phrase()
      if(c.quietUntil>c.time){
        assert.ok(c.quietUntil-c.time>=8&&c.quietUntil-c.time<=20)
        pause++
      }
    }
    for(const group of Object.values(c.recent))assert.ok(group.length<=2)
    assert.ok(themes[c.theme])
  }
  assert.ok(pause>0)
})
