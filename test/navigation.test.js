import test from 'node:test'
import assert from 'node:assert/strict'
import {sector} from '../scripts/campaign-fixture.mjs'
import {Controls,defaults,resolve,reassign,stick} from '../src/bindings.js'
import {engage,assist,forecast,plans} from '../src/guidance.js'
import {mountPins,setPin,undoPin,removePin,validMarkers,samePin,markTarget} from '../src/markers.js'
import {zones} from '../src/flight.js'
import {Instruments} from '../src/instruments.js'
import {approach} from '../src/docking.js'

test('24.2 | context, duplicate, swap and emergency pause',()=>{
  const m=defaults()
  assert.equal(resolve(m,'KeyR','dock'),'inspect')
  for(const code of ['KeyR','KeyZ','KeyC','Equal','Minus','WheelUp','WheelDown','Mouse1','Alt+Mouse0','Pad14','Pad15']){
    assert.equal(resolve(m,code,'flight'),undefined,code)
  }
  assert.deepEqual(reassign(m,'interact',0,'KeyJ'),{})
  assert.ok(!resolve(m,'KeyG','flight'))
  assert.equal(resolve(m,'KeyJ','flight'),'interact')
  assert.ok(reassign(m,'fire',0,'WheelUp').error)
  assert.equal(reassign(m,'forward',0,'KeyS').conflict,'reverse')
  reassign(m,'forward',0,'KeyS','swap')
  assert.equal(resolve(m,'KeyW','flight'),'reverse')
  reassign(m,'pause',0,'')
  assert.ok(reassign(m,'pause',1,'').error)
})
test('24.3 | stick drift, maximum, curve, keyboard takeover, release and blur',()=>{
  assert.deepEqual(stick(.03,.1),{x:0,y:0})
  assert.ok(Math.abs(Math.hypot(...Object.values(stick(1,1)))-1)<1e-8)
  assert.ok(stick(0,.5,.15,true).y<stick(0,.5).y)
  const input=new Controls()
  input.axes={x:-.5,y:1}
  assert.equal(input.motion().throttle,-1)
  input.start('KeyW','flight')
  assert.equal(input.motion().throttle,1)
  input.release('KeyW')
  input.taps.clear()
  assert.equal(input.motion().throttle,0)
  input.start('Mouse0','flight')
  input.clear()
  assert.ok(!input.press('fire')&&input.neutral)
})
test('25.1 | S1 to B2 uses simulation controls and stops before docking',()=>{
  const g=sector(),port=g.points.find(o=>o.id==='B2')
  assert.ok(engage(g,null))
  assert.equal(engage(g,port),'')
  for(let i=0;i<60*120&&g.autopilot;i++)g.step(1/120,assist(g,{}))
  assert.equal(g.autopilot,null)
  assert.ok(approach(g)?.allowed)
  assert.ok(!g.campaign.docked)
  assert.ok(Math.hypot(g.player.vx,g.player.vz)<.51)
  assert.ok(g.time>40&&g.time<50)
})
test('25.1 | weather confirmation, bypasses and immediate manual control',()=>{
  const g=sector(),p=g.player,o={type:'pin',id:'M1',x:p.x+50,z:p.z}
  g.anomalies=[{x:p.x+25,z:p.z,r:6}]
  const options=plans(g,o)
  assert.equal(options.length,3)
  assert.match(engage(g,o),/Подтвердите/)
  assert.equal(engage(g,o,options[1]),'')
  assert.equal(assist(g,{primary:true,fire:true}).primary,false)
  assert.equal(assist(g,{steer:1}).steer,1)
  assert.ok(!g.autopilot&&!g.campaign.route)
})
test('25.2 | forecast is side-effect free and emergency alarm is edge-triggered',()=>{
  const g=sector(),p=g.player
  Object.assign(p,{angle:0,vx:0,vz:10})
  const rock={id:'G1-test',x:p.x,z:p.z+8,r:1}
  g.obstacles=()=>[rock]
  const old=JSON.stringify(p)
  const hits=forecast(g,{})
  assert.equal(hits[0].label,'Обод')
  assert.ok(hits[0].time>0&&hits[0].time<1)
  assert.equal(JSON.stringify(p),old)
  let count=0
  const i=new Instruments(()=>count++)
  i.reset()
  for(let n=0;n<3;n++){i.predict(g,{});g.time+=.1}
  assert.equal(count,1)
  g.obstacles=()=>[]
  for(let n=0;n<2;n++){i.predict(g,{});g.time+=.1}
  assert.equal(i.hazards.length,0)
})
test('25.3 | 100 markers per system, edit, undo, route invalidation and identity',()=>{
  const g=sector()
  mountPins(g)
  const draft={x:0,z:0,name:'Маяк <I>',kind:'danger',r:12.5}
  const m=g.target=setPin(g,draft)
  assert.equal(samePin(g,draft),m)
  assert.deepEqual(markTarget(g),{pin:'M1',system:'atlas'})
  for(let x=1;x<100;x++)assert.ok(setPin(g,{...draft,x}))
  assert.ok(!setPin(g,draft))
  assert.ok(validMarkers(g.campaign))
  assert.equal(engage(g,m),'')
  setPin(g,{...draft,x:2},m.id)
  assert.ok(!g.autopilot)
  undoPin(g)
  const old=g.pins.find(p=>p.id===m.id)
  assert.equal(old.x,0)
  removePin(g,old.id);undoPin(g)
  assert.equal(g.pins.length,100)
  assert.ok(!setPin(g,{...draft,x:Infinity},m.id))
})
test('25.5 | repeated event ignored, contiguous direction merged across zero and hull prioritized',()=>{
  const i=new Instruments(()=>{}),e={time:0,direction:-.08,loss:0,absorbed:9}
  i.impact(e);i.impact(e);i.impact({...e,time:.2,direction:.08})
  assert.equal(i.pulses[0].absorbed,18)
  for(const direction of [1,2,3])i.impact({...e,direction,loss:direction===3?1:0})
  assert.equal(i.pulses.length,3)
  assert.equal(i.pulses[0].loss,1)
  i.reset()
  assert.equal(i.pulses.length,0)
})

import {separateTraffic} from '../src/chart-labels.js'
test('G02 | a failed brake or a missing turn direction returns control before any thrust',()=>{
  const g=sector(),dock=g.points.find(o=>o.id==='B2')
  assert.equal(engage(g,dock),'')
  for(const jet of g.player.rcs)if(jet.dz)jet.hp=0
  assert.deepEqual(assist(g,{}),{})
  assert.ok(!g.autopilot)
  assert.match(engage(g,dock),/тормозные/)
  for(const jet of g.player.rcs)jet.hp=jet.dz?jet.max:0
  assert.match(engage(g,dock),/разворот/)
})
test('G03 | moving a common command resolves all of its exclusive contexts',()=>{
  const m=defaults()
  assert.deepEqual(reassign(m,'map',0,'KeyT').conflicts,['signals','subject'])
  assert.deepEqual(reassign(m,'map',0,'KeyT','swap'),{})
  for(const mode of ['flight','photo'])assert.equal(resolve(m,'KeyT',mode),'map')
  assert.equal(resolve(m,'KeyM','photo'),'subject')
  assert.equal(resolve(m,'KeyM','flight'),'signals')
  const previous=structuredClone(m)
  assert.ok(reassign(m,'map',0,'WheelUp','swap').error||resolve(m,'WheelUp','flight')==='map')
  assert.equal(resolve(previous,'KeyT','photo'),'map')
})
test('V06 | a moored convoy keeps the chart coordinate for the station, with separate selectable symbols',()=>{
  const positions=['station','civilian','civilian'].map(type=>({o:{type,x:2,z:6},x:80,y:140,r:12}))
  separateTraffic(positions,287,356)
  assert.equal(positions[0].x,80)
  for(const site of positions.slice(1)){
    assert.deepEqual(site.origin,{x:80,y:140})
    assert.equal(site.o.x,2)
    assert.equal(site.o.z,6)
    assert.ok(positions.every(q=>q===site||Math.hypot(q.x-site.x,q.y-site.y)>18))
  }
})

test('40 | incoming damage merges at the sector boundary and remains for 1.60 seconds',()=>{
  const i=new Instruments()
  i.impact({direction:0,absorbed:2,time:0})
  i.impact({direction:Math.PI/6,loss:.2,time:.25,direct:true})
  assert.equal(i.pulses.length,1)
  assert.equal(i.pulses[0].absorbed,2)
  assert.ok(i.pulses[0].direct)
  i.impact({time:1.84,absorbed:.2})
  assert.equal(i.pulses.length,2)
  i.impact({time:1.85,loss:3,direction:-2})
  assert.equal(i.pulses.length,2)
  assert.ok(i.pulses.some(q=>q.direction===undefined))
})

test('43 | forecast sees a coasting bow through boost cut-off and predicts actual contact',()=>{
  for(const [boost,overdrive] of [[0,false],[.09,false],[.08,true],[.25,false]]){
    const g=sector(),p=g.player
    Object.assign(p,{angle:0,vx:0,vz:11,boost,overdrive})
    const control={throttle:1,boost:true},rock={kind:'rock',id:'test',x:p.x,z:p.z+18,r:1}
    g.obstacles=()=>[rock]
    const before=JSON.stringify(p)
    const [first]=forecast(g,control)
    assert.equal(JSON.stringify(p),before)
    const contact=rock.z-1-Math.max(...zones(p).map(q=>q.z+q.r-p.z))
    let t=0
    while(p.z<contact&&t<3){g.pilot(1/120,control);t+=1/120}
    assert.ok(Math.abs(first.time-t)<.1)
  }
})

test('43 | a route uses the coast for its first leg and refuses a dead braking pair',async()=>{
  const {eta}=await import('../src/course.js')
  const g=sector(),p=g.player
  Object.assign(p,{angle:0,vx:0,vz:12.2})
  const point={id:'QA',type:'pin',x:p.x,z:p.z+44}
  const time=eta(p,point),plan=plans(g,point)[0]
  assert.ok(Math.abs(time-plan.seconds)<1e-8)
  const speed=7.55,brake=8.3
  const piecewise=3.2+(44-28.982-speed**2/(2*brake))/speed+speed/brake
  assert.ok(Math.abs(time-piecewise)<.03)
  for(const r of p.rcs)if(r.dz)r.hp=0
  assert.equal(eta(p,point),null)
  assert.ok(engage(g,point,plan,true))
  assert.ok(!g.autopilot)
})
