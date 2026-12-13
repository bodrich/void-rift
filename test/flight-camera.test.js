import {test} from 'node:test'
import assert from 'node:assert/strict'
import {turn} from '../src/flight.js'
import {Manoeuvre} from '../src/docking.js'
import {DEFAULT_VIEW,validView,snapshotView,setFlightView,blendView,advanceReturn,returnToFlight} from '../src/flight-camera.js'

const rad=Math.PI/180
const close=(a,b,epsilon=1e-7)=>assert.ok(Math.abs(a-b)<epsilon,a+' vs '+b)
const pilot={bearing:-2.42844,inclination:17.8,range:20.38505}
function restored(v){
  close(turn(v.bearing,DEFAULT_VIEW.bearing),0)
  for(const field of ['range','inclination'])close(v[field],DEFAULT_VIEW[field])
  close(v.targetRange,DEFAULT_VIEW.range)
  close(v.shiftX,0);close(v.shiftY,0)
  assert.deepEqual(v.pilotView,DEFAULT_VIEW)
}
function frame(v,update,hz){
  const previous=snapshotView(v)
  const done=update()
  const change=Math.abs(turn(previous.bearing,v.bearing))/rad
  assert.ok(change<2,'angular step '+change+' at '+hz)
  assert.ok(Math.abs(v.range/previous.range-1)<.05,'radial step '+v.range/previous.range)
  return done
}

for(const hz of [30,60,120]){
  test('C04 · incoming velocity, three cancellations, inspection, boarding, departure at '+hz+' Hz',()=>{
    for(const ship of ['frigate','scout','dreadnought']){
      const player={ship,x:-51,z:-109.5,vx:1.7,vz:.24,angle:Math.PI}
      const campaign={camera:{...pilot},cargo:[]},g={player,campaign},v={}
      setFlightView(v,campaign)
      const step=move=>frame(v,()=>move.step(g,1/hz,v),hz)
      for(const fraction of [.1,.5,.9]){
        const m=new Manoeuvre(g,'in',v)
        while(m.elapsed/m.duration<fraction)step(m)
        const before=snapshotView(v)
        returnToFlight(v,m.velocity)
        assert.deepEqual(snapshotView(v),before)
        while(v.returning)frame(v,()=>advanceReturn(v,1/hz),hz)
        restored(v)
      }
      const dock=new Manoeuvre(g,'in',v)
      while(!step(dock)){}
      Object.assign(v,{bearing:1.96,range:9.4,shiftX:.21,shiftY:-.04})
      player.ship=ship==='dreadnought'?'scout':'dreadnought'
      const launch=new Manoeuvre(g,'out',v)
      while(!step(launch)){}
      restored(v)
      assert.deepEqual(campaign.camera,pilot)
    }
  })
  test('C06 · motion reduction and a loaded rescue restore the default view at '+hz+' Hz',()=>{
    for(const ship of ['frigate','scout','dreadnought'])for(const mode of ['in','rescue']){
      const v={reducedMotion:true},g={campaign:{camera:{...pilot},cargo:[{volume:2}]},
        player:{ship,x:-70,z:-95,vx:0,vz:0,angle:.1}}
      setFlightView(v,g.campaign)
      for(const action of [mode,'out']){
        const m=new Manoeuvre(g,action,v)
        while(!frame(v,()=>m.step(g,1/hz,v),hz))close(v.bearing,DEFAULT_VIEW.bearing)
      }
      restored(v)
    }
  })
}
test('C01 · legacy camera settings are accepted but cannot override the fixed flight view',()=>{
  const v={},c={docked:false,camera:{...pilot}}
  setFlightView(v,c)
  restored(v)
  assert.ok(validView(pilot))
  assert.ok(!validView({...pilot,range:1}))
  assert.ok(!validView({...pilot,bearing:NaN}))
  setFlightView(v,{...c,docked:true})
  assert.notEqual(v.range,DEFAULT_VIEW.range)
  assert.deepEqual(v.pilotView,DEFAULT_VIEW)
  blendView(v,{...pilot,bearing:359*rad},{...pilot,bearing:rad},.5)
  close(turn(v.bearing,0),0)
  setFlightView(v)
  restored(v)
})

test('C08 · the field and panel remain visible across a dreadnought-sized camera orbit',async()=>{
  const {Atlas}=await import('../src/atlas.js')
  const {BY_ID}=await import('../src/sector.js')
  const player={...BY_ID.P3,extent:36}
  const {PerspectiveCamera,Vector3}=await import('three')
  const camera=new PerspectiveCamera(44,16/9,.1,1900)
  const group={position:new Vector3(player.x,0,player.z)}
  const stone={position:new Vector3(player.x-12,0,player.z),scale:{x:1},userData:{high:'near',low:'far'}}
  const atlas=Object.assign(Object.create(Atlas.prototype),{
    stones:new Map([['rock',stone]]),landmarks:[{id:'P3',group}],
    edge:{material:{}},metal:{uniforms:{cover:{value:{set(){}}}}},tug:{}
  })
  for(const x of [-600,600]){
    camera.position.set(x,140,player.z)
    camera.lookAt(group.position)
    camera.updateMatrixWorld()
    atlas.update({player,obstacles:()=>[]},camera,0)
    assert.ok(group.visible&&stone.visible)
    assert.equal(stone.geometry,'near')
    camera.rotateY(Math.PI)
    camera.updateMatrixWorld()
    atlas.update({player,obstacles:()=>[]},camera,0)
    assert.ok(!group.visible&&!stone.visible)
  }
})
