// A straight line far enough from the arena rim to exclude external forces.
import {writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {forecast} from '../src/guidance.js'
import {zones} from '../src/flight.js'
const round=x=>Number(x.toFixed(6))
const report=[]
assert.ok(process.env.SOURCE,'Set SOURCE to the pre-40 snapshot')
for(const root of [process.env.SOURCE,'.']){
  const {Battle}=await import(pathToFileURL(resolve(root,'src/battle.js')))
  for(const hz of [60,120]){
    const b=new Battle(undefined,true),p=b.player,dt=1/hz
    Object.assign(p,{x:0,z:-35,angle:0})
    const run=(n,cmd)=>{for(let j=0;j<n;j++)b.pilot(dt,cmd)}
    const w={throttle:1}
    run(3*hz,w)
    assert.ok(Math.abs(p.vz-7.55)<.01)
    run(1.5*hz,{...w,boost:true})
    const start=p.z,series=[]
    const sample=t=>series.push({t,v:round(p.vz),distance:round(p.z-start),
      front:round(Math.max(...p.rcs.filter(j=>j.dz).map(j=>j.power))),thrust:round(p.thrust),
      emission:p.emission,refraction:p.refraction,flame:p.flame})
    sample(0)
    for(let step=1;step<=3.2*hz;step++){
      b.pilot(dt,w)
      if(step%(hz/10)===0)sample(step/hz)
    }
    const at=n=>series.find(s=>s.t===n)
    const result={revision:root==='.'?'B':'A',hz,series}
    report.push(result)
    if(root!=='.')continue
    result.extra=round(at(3.2).distance-report.find(a=>a.revision==='A'&&a.hz===hz).series.at(-1).distance)
    for(const [t,speed] of [[0,12.2],[.2,11.74],[1,9.9],[3.2,7.55]]){
      assert.ok(Math.abs(at(t).v-speed)<.02)
      assert.equal(at(t).front,0)
    }
    // On the same straight line, reserve one second of unbraked flight
    // before the rock. Compare the warning with the measured bow position.
    Object.assign(p,{x:0,z:0,vz:12.2})
    const nose=Math.max(...zones(p).map(s=>s.z+s.r))
    const rock={x:0,z:nose+1+11.05,r:1,id:'QA',kind:'rock'}
    const [warning]=forecast({player:p,sector:true,obstacles:()=>[rock],time:0},w)
    let time=0
    while(time<3&&p.z+nose<rock.z-rock.r){run(1,w);time+=dt}
    Object.assign(p,{x:0,z:0,vz:12.2})
    for(let i=0;i<hz*3&&p.vz>0;i++)run(1,{brake:true})
    result.warning={lead:round(warning.time),actual:round(time),
      stopDistance:round(p.z),margin:round(rock.z-rock.r-p.z-nose)}
    assert.ok(Math.abs(warning.time-time)<.1&&result.warning.margin>0)
  }
}
await writeFile('docs/qa40-48/coast.json',JSON.stringify(report,null,2)+'\n')
for(const {revision,hz,series,extra,warning} of report){
  console.log(revision,hz,series.filter(s=>[.2,1,3.2].includes(s.t)).map(s=>[s.v,s.distance,s.front]),extra,warning)
}
