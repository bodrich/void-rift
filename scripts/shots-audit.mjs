// Re-run after atlas-takes.mjs. SOURCE points at the frozen pre-40 version.
import {readFile,writeFile,stat} from 'node:fs/promises'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {Battle,hull} from '../src/battle.js'
import {batteries,configureRaider} from '../src/patrol-combat.js'
import {primary,primaryState} from '../src/arsenal.js'
import {Ordnance} from '../src/ordnance.js'
import {MISS_LIMIT} from '../src/afterglow.js'

const out=resolve(process.env.OUTPUT||'docs/qa40-48')
const dt=1/120
const report={step:dt,clips:{},bench:{}}
// Independently replay the two moving contacts in transfer.mp4. At the last
// recorded frame release the trigger, then follow every outstanding round.
async function transfer(src,side){
  const {createCampaign,getLoadout}=await src('inventory.js')
  const {SectorBattle}=await src('simulation.js')
  const {turrets}=await src('arsenal.js')
  const {forecast}=await src('guidance.js')
  const log=JSON.parse(await readFile(resolve(out,side,'transfer.json')))
  const last=Math.round((log.seconds-1/log.rate)*120)
  const c={...createCampaign(),seed:log.seed,docked:false,system:'atlas'}
  const g=new SectorBattle(()=>{},getLoadout(c),c),p=g.player,{x,z}=p
  const home=g.groupsById.R2
  home.state='chase';home.near=true
  const crew=g.enemies=g.targets=home.members.slice(0,2)
  Object.assign(p,{angle:Math.PI,vx:0,vz:-12.2})
  for(const [i,e] of crew.entries())Object.assign(e,{x:x+(i?4:-5),z:z-19-6*i,angle:Math.PI*.5,vx:0,vz:0,gun:2})
  for(let i=0;i<180;i++)turrets(g,dt,{}, {x,z:z-14})
  const records=new Map(),tape=log.events.filter(e=>['muzzle','impact','spark'].includes(e.kind))
  let step=0,current,matched=0,warnings=0
  g.emit=(kind,event)=>{
    if(!['muzzle','impact','spark'].includes(kind))return
    const b=event.shot??event
    if(step<=last){
      const ref=tape[matched++]
      assert.equal(kind,ref.kind)
      assert.equal(step,Math.round(ref.t*120))
      for(const key of ['x','z','height','vx','vz'])assert.ok(Math.abs(ref[key]-b[key])<1e-7,side+' '+step+' '+key)
      if(kind==='muzzle')assert.deepEqual([b.mount,b.port,b.tracking],[ref.mount,ref.port,ref.tracking])
      if(kind==='impact')assert.deepEqual([event.target.id,event.absorbed,event.loss],[ref.id,ref.shield,ref.hull])
    }
    if(kind==='muzzle'){
      records.set(b,{step,mount:b.mount,port:b.port,tracking:b.tracking,origin:[b.x,b.height,b.z],vx:b.vx,vz:b.vz})
    }else{
      assert.ok(!current.outcome)
      current.outcome=kind==='spark'?'rock':event.absorbed?(event.loss?'breach':'shield'):'hull'
      Object.assign(current,{target:event.target?.id,shield:event.absorbed,hull:event.loss})
    }
  }
  while(step<last||g.shots.length){
    assert.ok(step<600)
    const t=step/120
    for(const [i,e] of crew.entries())e.x=x+(i?1:-1)*(3.7+t*5.4)
    const aim=crew[t<.82?0:1],a=t>1.65?Math.PI:Math.atan2(aim.x-p.x,aim.z-p.z)
    const input={throttle:1,boost:t<.34,fire:t>.25&&step<last,ax:Math.sin(a)*14,az:Math.cos(a)*14}
    if(step<last&&step%12===0)warnings+=forecast(g,input).length
    step++
    g.time+=dt
    g.pilot(dt,input)
    for(const b of g.shots){
      current=records.get(b)
      g.projectile(b,dt)
      if(b.life>0)continue
      assert.ok(!current.end)
      current.end=step
      current.position=[b.x,b.height,b.z]
      if(!current.outcome){
        if(g.traces)assert.equal(g.traces.misses.filter(r=>r.x===b.x&&r.z===b.z).length,1)
        current.outcome='miss'
      }
    }
    g.shots=g.shots.filter(b=>b.life>0)
    g.traces?.advance(g.time,g.beams)
  }
  assert.equal(matched,tape.length)
  const shots=[...records.values()]
  const outcomes={}
  for(const q of shots)outcomes[q.outcome]=(outcomes[q.outcome]??0)+1
  return {last,step,matched,warnings,launched:shots.length,tracking:shots.filter(q=>q.tracking).length,
    inFlightAtCut:shots.filter(q=>q.end>last).length,outcomes,shots}
}

for(const [side,base] of [['before',process.env.SOURCE],['after','.']]){
  assert.ok(base,'SOURCE must identify the pre-40 copy')
  const src=file=>import(pathToFileURL(resolve(base,'src',file)))
  const {Battle}=await src('battle.js')
  const {turrets,PRIMARY}=await src('arsenal.js')
  const probe=report.bench[side]={}
  probe.transfer=await transfer(src,side)
  for(const degrees of [0,40,-40]){
    const g=new Battle(undefined,true),p=g.player
    const aim=a=>({x:p.x+14*Math.sin(p.angle+a),z:p.z+14*Math.cos(p.angle+a)})
    for(let i=0;i<180;i++)turrets(g,dt,{},aim(0))
    const released=[[],[],[]]
    for(let i=1;i<=60;i++){
      const n=g.shots.length
      turrets(g,dt,{fire:true},aim(degrees*Math.PI/180))
      for(const b of g.shots.slice(n))released[b.mount].push(i)
    }
    probe['slew'+degrees]=released
  }
  const g=new Battle(undefined,true)
  g.obstacles=()=>[]
  const b={...PRIMARY.pulse,kind:'pulse',x:0,z:0,vx:67,vz:0,age:0,friend:true}
  g.shots.push(b)
  probe.last=[]
  for(let step=1;step<=80;step++){
    g.step(dt)
    if([57,58,64,79,80].includes(step))probe.last.push({step,x:b.x,life:b.life,
      shots:g.shots.length,residue:g.traces?.misses.map(s=>g.time-s.stopped)??[]})
  }
}
assert.deepEqual(report.bench.before.slew40,[[31,59],[30,58],[]])
assert.deepEqual(report.bench.after.slew40,[[1,29,57],[1,29,57],[]])
assert.deepEqual(report.bench.after.slew0,report.bench.after.slew40)

const clips=['rock_120','rock_clean','miss_120','miss_60','miss_30','miss_clean',
  'slew_120','slew_60','slew_30','slew_clean_120','slew_clean_60','slew_clean_30','gear','gear_clean','gear_fixed',
  'transfer','arena','mining','mining_clean']
const log={}
for(const name of [...clips,'rock_low','miss_low','slew_low']){
  log[name]={}
  const info=report.clips[name]={}
  for(const version of name.endsWith('_low')?['after']:['before','after']){
    const file=resolve(out,version,name)
    const result=JSON.parse(await readFile(file+'.json'))
    assert.equal(result.error,0)
    assert.ok((await stat(file+'.mp4')).size>3000)
    const events=log[name][version]=result.events
    const of=type=>events.filter(e=>e.kind===type)
    const sum=key=>of('impact').reduce((n,e)=>n+e[key],0)
    info[version]={browser:result.version,seed:result.seed,events:events.length,
      muzzle:of('muzzle').length,impact:of('impact').length,shield:sum('shield'),hull:sum('hull'),peak:result.peak}
    if(result.mining){
      const {frames,reason}=result.mining
      const times=f=>frames.filter(f).map(q=>q.t)
      info[version].mining={reason,cargo:frames.at(-1).cargo,
        heat:times(q=>q.heat>.9),interrupted:times(q=>q.release>0&&q.beam&&!q.hatch),
        received:times(q=>q.hatch&&!q.beam&&q.cargo===1),claw:times(q=>q.claw>0)}
      if(version==='after'){
        assert.equal(frames.length,420)
        assert.equal(frames.at(-1).cargo,2)
        assert.equal(of('pickup').length,2)
        assert.equal(of('release').length,1)
        assert.ok(!frames.some(q=>q.t>=5.4&&q.t<6&&(q.beam||q.hatch||q.cargo)))
        assert.ok(!frames.some(q=>q.t>=of('release')[0].t&&q.t<7.5&&(q.hatch||q.cargo)))
        assert.equal(info[version].mining.interrupted.length,4)
        assert.equal(info[version].mining.received.length,8)
        assert.ok(info[version].mining.received.every(t=>t>=of('pickup')[0].t&&t<of('pickup')[0].t+.29))
        assert.ok(info[version].mining.heat.length&&info[version].mining.claw.length)
        assert.ok(!frames.some(q=>q.t>=13.2&&(q.heat||q.cut||q.claw||q.beam||q.hatch)))
      }
    }
  }
}
const contacts=events=>events.filter(e=>e.kind==='impact').map(e=>[e.t,e.x,e.z,e.gun,e.shield,e.hull])
for(const name of ['gear_fixed','miss_120','miss_60','miss_30'])assert.deepEqual(contacts(log[name].before),contacts(log[name].after))
for(const side of ['before','after']){
  const actions=events=>events.map(e=>[e.kind,e.t,e.id,e.x,e.z])
  for(const name of ['mining','mining_clean'])assert.deepEqual(actions(log[name][side]),actions(log.mining.before))
  for(const name of clips.filter(c=>c.startsWith('slew'))){
    assert.deepEqual(log[name][side].filter(e=>e.kind==='muzzle'),log.slew_120[side].filter(e=>e.kind==='muzzle'))
    assert.deepEqual(contacts(log[name][side]),contacts(log.slew_120[side]))
  }
}

// Non-roster stress fixture. Fifteen broad fans miss simultaneously together
// with the pilot's eleven shots. The weapons and their lifetimes are real.
const fx=new Ordnance(),g=new Battle((type,event)=>fx.emit(type,event),true)
g.obstacles=()=>[]
g.blocked=()=>false
g.separate=()=>{}
g.pilot=()=>{}
Object.assign(g.player,{x:1000,z:0,angle:0})
g.player.primaries=[primaryState({kind:'flak'})]
for(let i=0;i<15;i++){
  const body=configureRaider(hull('scout',i*7,0,0),{classId:'frigate',role:'guard',
    guns:['flak'],turrets:[null,null,null]})
  body.id='test/'+i
  batteries(g,body,dt,{x:body.x,z:10})
}
let peak=0,live=0,flares=0,window=0
const stops=[]
for(let step=1;step<=90;step++){
  if(step===21)primary(g,dt,{primary:true},{})
  const n=g.shots.length
  live=Math.max(live,n)
  g.step(dt)
  for(let i=g.shots.length;i<n;i++)stops.push(g.time)
  while(stops.length&&g.time-stops[0]>=.22)stops.shift()
  window=Math.max(window,stops.length)
  peak=Math.max(peak,g.traces.misses.length)
  fx.update(g)
  flares=Math.max(flares,fx.flares.geometry.instanceCount)
}
report.stress={live,window,peak,capacity:MISS_LIMIT,flares,atEnd:g.traces.misses.length}
assert.equal(live,86)
assert.equal(peak,window)
assert.equal(g.traces.misses.length,0)
await writeFile(resolve(out,'shots.json'),JSON.stringify(report,null,2)+'\n')
console.log(report.stress,report.clips.gear_fixed)
