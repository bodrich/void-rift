// Node headless combat audit. Watch input drives real weapon and physics
// code. Sample zones on each side of separate(), not the collision event.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {railReplay} from './patrol-replay.js'

const root=resolve(process.env.SOURCE??'.')
const source=file=>import(pathToFileURL(resolve(root,'src/'+file+'.js')))
const {SectorBattle}=await source('simulation')
const {createCampaign,getLoadout}=await source('inventory')
const {zones,distance}=await source('flight')
const guns=await source('arsenal')
const dt=1/120,round=n=>Number(n.toFixed(5))
const worlds=new Map()
const inputs=['simulation','patrol','patrol-tactics','patrol-spacing','patrol-combat','patrol-orders',
  'patrol-profiles','patrol-designs','flight','battle','arsenal']
function revision(){
  const files={}
  for(const key of inputs){
    try{
      files[key]=createHash('sha256').update(readFileSync(resolve(root,'src/'+key+'.js'))).digest('hex')
    }catch(e){if(e.code!=='ENOENT')throw e}
  }
  return {node:process.version,platform:process.platform,arch:process.arch,dt,files}
}
export function patrolGame(seed,original=false){
  if(!worlds.has(seed)){
    const c={...createCampaign(),docked:false,seed}
    const b=new SectorBattle(()=>{},getLoadout(c),c)
    b.snapshot()
    worlds.set(seed,c)
  }
  const c=structuredClone(worlds.get(seed))
  if(original)for(const g of c.world.groups){delete g.projects;delete g.catalogVersion}
  return new SectorBattle(()=>{},getLoadout(c),c)
}
function monitor(game,g,how){
  const unique=new Set()
  let frames=0,peak=0,first=null,gap=Infinity,streak=0,longest=0
  function visit(){
    const crew=g.members,shapes=crew.map(e=>zones(e))
    let n=0
    for(let i=0;i<crew.length;i++){
      const a=crew[i]
      for(let j=i+1;j<crew.length;j++){
        const b=crew[j]
        if(distance(a,b)>a.extent+b.extent+Math.max(0,gap))continue
        let lowest=Infinity
        for(const s of shapes[i]){
          if(distance(s,b)>s.r+b.extent+Math.max(0,gap))continue
          for(const t of shapes[j]){
            const dx=s.x-t.x,dz=s.z-t.z
            if(Math.abs(dx)>s.r+t.r+Math.max(0,gap))continue
            lowest=Math.min(lowest,Math.sqrt(dx*dx+dz*dz)-s.r-t.r)
          }
        }
        gap=Math.min(gap,lowest)
        if(lowest< -1e-4){n++;unique.add(a.id+'/'+b.id)}
      }
    }
    if(n){frames++;first??=round(game.time);peak=Math.max(peak,n);streak++;longest=Math.max(longest,streak)}
    else streak=0
  }
  return {visit,report:()=>({side:how,frames,peak,first,pairs:unique.size,minGap:round(gap),longest})}
}
function openExit(game){
  const p=game.player
  for(let i=0;i<72;i++){
    const x=Math.sin(i*Math.PI/36),z=Math.cos(i*Math.PI/36)
    const end={x:p.x+16*x,z:p.z+16*z}
    if(game.blocked(p,end))continue
    if(game.enemies.every(e=>{
      const a=e.x-p.x,b=e.z-p.z,t=Math.max(0,Math.min(16,a*x+b*z))
      return Math.hypot(a-t*x,b-t*z)>e.extent+p.extent+.6
    }))return i*5
  }
  return null
}
export function run({seed=5,id='R2',original=false,mode='free',steps=960,intersections=true,push=false,tacticsOnly=false}={}){
  const game=patrolGame(seed,original),g=game.groupsById[id]
  // For the stage 41 control retain every order, velocity and collision
  // response, bypassing only the stage 42 predictive command selection.
  if(tacticsOnly)game.separateCourses=()=>{}
  const p=game.player,events=[],passes=[],timing=[]
  let control,initial,firstAlarm,firstAttack,firstHit,tracked=0,leader,last,seen=false,exit
  if(mode==='free'){
    Object.assign(p,{x:g.x,z:g.z+(id==='P2'?14:24),vx:0,vz:0})
  }else control=railReplay(game,guns,mode)
  const pose=e=>[e.id??'player',e.classId??e.ship,e.projectId??'',e.x,e.z,e.vx,e.vz,e.angle,e.hp,e.shield]
  initial=[pose(p),...g.members.map(pose)]
  const profile=intersections?{generation:g.generation,roster:g.roster,route:g.route,ship:p.ship,
    primary:p.primary.kind,turrets:p.turrets.map(t=>t.model),bearing:control?.bearing}:undefined
  game.emit=(kind,o)=>{
    if(kind==='muzzle'&&o.friend){
      const target=control.target
      const d=distance(o,target)
      if(!events.length)seen=!!g.tactics?.visual
      events.push({kind:'rail',t:round(game.time),x:o.x,z:o.z,d,angle:Math.atan2(o.vx,o.vz)})
    }
    if(kind==='impact'){
      if(o.target===p)firstHit??=round(game.time)
      events.push({kind:'impact',t:round(game.time),id:o.target.id??'player',
        gun:o.shot.kind,shield:round(o.absorbed),hull:round(o.loss)})
    }
    if(kind==='hostile')firstAttack??=round(game.time)
    if(kind==='contact')firstAlarm??=round(game.time)
  }
  const before=monitor(game,g,'before'),after=monitor(game,g,'after')
  const sep=game.separate.bind(game)
  if(intersections)game.separate=()=>{
    before.visit()
    sep()
    after.visit()
  }
  for(let step=0;step<steps&&!game.end;step++){
    if(push&&step===240){
      const a=g.members[1],b=g.members[2],d=distance(a,b)
      a.vx+=19*(b.x-a.x)/d;a.vz+=19*(b.z-a.z)/d
    }
    const input=control?.controls(step*dt)??{}
    const start=performance.now()
    game.step(dt,input)
    timing.push(performance.now()-start)
    if(g.state==='chase')tracked++
    const focus=g.members.find(e=>e.warning)
    if(focus&&last!==focus.id){
      passes.push({id:focus.id,t:round(game.time)})
      leader??=focus.id
    }
    last=focus?.id
    if(step===53)seen=!!g.tactics?.visual
    if(step===420)exit=openExit(game)
  }
  timing.sort((a,b)=>a-b)
  return {id,seed,original,mode,n:initial.length-1,time:round(game.time),end:game.end,tracked,
    tacticsOnly:tacticsOnly||undefined,
    before:intersections?before.report():undefined,after:intersections?after.report():undefined,
    p95:intersections?undefined:round(timing[Math.floor(timing.length*.95)]),
    firstAlarm,firstAttack,firstHit,leader,passes,exit,events,
    seen,target:control?.target.id,profile,initial,final:[pose(p),...g.members.map(pose)]}
}
const watches={R2:[[5,9,10,12,14,16,17],[4,8,13,15,19,20,154]],R7:[[1],[7]],R10:[[1],[4]],P2:[[11],[9]]}
const railSeeds=[5,9,10,12,14,4,8,13,15,19]
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const folder=resolve(process.env.OUTPUT??'docs/qa40-48/patrol')
  mkdirSync(folder,{recursive:true})
  const section=process.argv[2]??'all'
  const save=(name,rows)=>writeFileSync(resolve(folder,name+'.json'),JSON.stringify(rows)+'\n')
  save('source',revision())
  if(['all','channel'].includes(section)&&!process.env.SOURCE){
    const {channel}=await import('./patrol-channel.js')
    const fresh=channel(patrolGame(5))
    const restored=channel(patrolGame(5),{reloadAt:220,reverse:true})
    save('channel',{fresh,restored})
    console.log('channel',fresh.entries,fresh.waiting,fresh.closest,fresh.transit)
    assert.deepEqual(restored,fresh)
    assert.ok(fresh.closest>0&&fresh.entries.length===2)
  }
  if(['all','tactics'].includes(section)&&!process.env.SOURCE){
    const row=run({original:true,tacticsOnly:true})
    save('tactics',[row])
    console.log('41',row.before,row.after,row.passes,row.tracked)
    assert.equal(row.tracked,846)
  }
  if(['all','r2'].includes(section)){
    const records=[]
    for(const original of process.env.SOURCE?[true]:[true,false]){
      const params={original}
      const row=run(params)
      run({...params,intersections:false})
      const p95=Array.from({length:3},()=>run({...params,intersections:false}).p95)
      records.push({...row,p95})
      console.log('R2',original,row.before,row.after,p95,row.passes,row.tracked)
    }
    save('r2',records)
  }
  if(['all','formation'].includes(section)){
    const rows=[]
    for(const [id,groups] of Object.entries(watches))for(const group of groups)for(const seed of group){
      const row=run({id,seed})
      rows.push(row)
      console.log(id,seed,row.n,row.before.frames,row.before.minGap,row.after.frames,row.tracked,row.passes.length,row.firstAttack)
    }
    const forced=run({push:true})
    save('forced',[forced])
    save('formation',rows)
    assert.equal(rows.length,20)
    for(const n of [12,15])assert.equal(rows.filter(r=>r.n===n).length,10)
    assert.ok(rows.every(o=>!o.end&&o.tracked&&o.before.frames===0&&o.after.frames===0))
    assert.ok(forced.before.frames>0&&forced.after.frames===0&&forced.before.longest<12)
  }
  if(['all','rail'].includes(section)){
    const rows=[]
    for(const seed of railSeeds)for(const mode of ['straight','turn','lead']){
      const r=run({seed,mode})
      rows.push(r)
      const hits=r.events.filter(e=>e.id===r.target)
      const shots=r.events.filter(e=>e.kind==='rail')
      console.log(seed,mode,r.n,r.before.frames,r.firstAlarm,r.seen,shots.map(e=>[e.t,round(e.d)]),
        hits.length,r.firstAttack,r.firstHit,r.exit,r.leader)
    }
    save('rail',rows)
    assert.ok(rows.every(o=>o.seen&&o.exit!=null&&!o.end&&o.events.filter(e=>e.kind==='rail').length===2&&
      Math.abs(o.events.find(e=>e.kind==='rail').d-35)<1e-6&&
      o.events.some(e=>e.kind==='rail'&&e.t===4.8)&&o.events.some(e=>e.t===.45&&e.id===o.target)))
    assert.ok(rows.filter(o=>o.mode==='straight'&&o.events.filter(e=>e.id===o.target).length===1).length>=8)
    assert.ok(rows.some(o=>o.mode==='turn'&&o.events.some(e=>e.t===4.8&&e.id===o.target)))
  }
  if(['all','rail','break'].includes(section)&&!process.env.SOURCE){
    const pair=['straight','break'].map(mode=>run({seed:9,mode}))
    save('break',pair)
    const [straight,escape]=pair
    assert.ok(straight.firstHit&&!escape.firstHit&&escape.tracked<straight.tracked)
    assert.ok(escape.events.some(e=>e.t===4.8&&e.id===escape.leader))
    console.log('break',straight.firstHit,escape.tracked,escape.leader)
  }
}
