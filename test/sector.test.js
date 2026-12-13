import {solveArchive} from '../scripts/archive-fixture.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {graph,links,flights,starts,legLimit} from '../scripts/sector-audit.js'
import {BY_ID,BOUNDS,DOCK,GATE,POINTS,START,STATIONS,Obstacles,createRocks} from '../src/sector.js'
import {SectorBattle,validateWorld} from '../src/simulation.js'
import {distance,integrate,intercept} from '../src/flight.js'
import {Battle} from '../src/battle.js'
import {createCampaign,getLoadout,transact} from '../src/inventory.js'
import {claimReward} from '../src/economy.js'

const dt=1/120
function at(game,p,x=0,z=0){
  Object.assign(game.player,{x:p.x+x,z:p.z+z,vx:0,vz:0,omega:0})
}
function snapshot(g){
  const world=JSON.parse(JSON.stringify(g.snapshot()))
  assert.equal(validateWorld(world),true)
  return world
}

test('chart and all 496 pairs, then 186 measured flights with actual colliders',()=>{
  assert.equal(POINTS.length,32)
  assert.equal(Object.keys(BY_ID).length,32)
  assert.deepEqual(START,{id:'S1',x:-438.75,z:-277.5})
  assert.deepEqual(BOUNDS,{x:738.75,z:1020})
  assert.equal(distance(DOCK,BY_ID.B2),8)
  assert.equal(distance(BY_ID.P3.cache,BY_ID.P3),8)
  const {edges,nearest,reachable}=graph()
  assert.equal(edges.length,496)
  assert.equal(reachable.size,32)
  assert.equal(links.length,31)
  assert.equal(new Set(links.flat()).size,32)
  assert.equal(nearest.Y7.adjacent,'P8')
  assert.equal(Math.round(nearest.Y7.d*20),6443)
  assert.ok(Object.values(nearest).every(n=>n.seconds<=legLimit))
  const rows=flights()
  assert.equal(rows.length,186)
  for(const row of rows){
    assert.ok(!row.collisions&&row.error<=1&&row.speed<=.1&&row.seconds<=legLimit,JSON.stringify(row))
  }
})

test('S1 is quiet for a minute and only the R6 departure provokes an engagement',()=>{
  for(const row of starts()){
    if(row.id==='R6'){
      assert.deepEqual(row.contacts,['R6'])
      assert.ok(row.hit-row.warning>1)
    }else{
      assert.ok(!row.contacts.length&&!row.collisions&&row.distance<=1)
      assert.equal(row.hp,180)
      assert.equal(row.shield,100)
    }
  }
})

test('fields have stable ids, no overlaps and a full-width unobstructed passage',()=>{
  const list=createRocks()
  assert.equal(list.length,229)
  assert.equal(new Set(list.map(o=>o.id)).size,229)
  assert.deepEqual(list,createRocks())
  for(const field of POINTS.filter(o=>o.type==='field')){
    const rocks=list.filter(o=>o.field===field.id)
    assert.equal(rocks.length,field.count)
    for(const r of rocks){
      assert.ok(distance(r,field)+r.r<=field.r)
      assert.ok(rocks.every(o=>o===r||distance(r,o)>r.r+o.r))
      assert.equal(intercept(field.approach,-field.ux,-field.uz,r,3.2,field.r*2+8),Infinity)
      assert.ok(STATIONS.every(s=>distance(s,r)>r.r+s.safe))
    }
  }
})

test('the spatial index covers the whole swept volume, including cell boundaries and corners',()=>{
  const terrain=new Obstacles(createRocks())
  for(const o of terrain.solid){
    for(const angle of [0,.7854,1.57,2.8]){
      const x=Math.cos(angle),z=Math.sin(angle)
      const a={x:o.x-x*41,z:o.z-z*41},b={x:o.x+x*21,z:o.z+z*21}
      const query=terrain.query(a,b,.7)
      assert.equal(new Set(query).size,query.length)
      for(const rock of terrain.solid){
        if(intercept(a,x,z,rock,.7,62)<Infinity)assert.ok(query.includes(rock))
      }
    }
  }
  const big={id:'corner',x:12,z:12,r:13,kind:'rock'}
  const grid=new Obstacles([big])
  assert.ok(grid.query({x:20,z:20}).includes(big))
  assert.equal(intercept({x:27,z:12},-1,0,big,0,3),2)
})

test('rectangular boundary applies to all corners and does not replace the circular arena',()=>{
  const p=new SectorBattle().player
  for(const x of [-1,0,1])for(const z of [-1,0,1]){
    if(!x&&!z)continue
    Object.assign(p,{x:x*(BOUNDS.x-4),z:z*(BOUNDS.z-4),vx:x*10,vz:z*10,angle:Math.atan2(x,z)})
    for(let i=0;i<120;i++)integrate(p,dt,1,0,0,false,true)
    assert.ok(Math.abs(p.x)<=BOUNDS.x&&Math.abs(p.z)<=BOUNDS.z)
    p.angle+=Math.PI
    for(let i=0;i<240;i++)integrate(p,dt,1,0,0,false,true)
    assert.ok(Math.abs(p.x)<BOUNDS.x-5&&Math.abs(p.z)<BOUNDS.z-5)
  }
  const arena=new Battle(undefined,true)
  assert.equal(arena.player.bounds,undefined)
  assert.equal(arena.obstacles().length,17)
  assert.equal(new Battle().wave,1)
})

test('G1 admits flight in either direction but the two rim segments block movement and visibility',()=>{
  for(const side of [-1,1]){
    const g=new SectorBattle()
    at(g,GATE,0,-side*12)
    const p=g.player
    p.angle=side===1?0:Math.PI
    const t=g.time
    g.step(3,{throttle:1,boost:true,interact:true})
    assert.ok((p.z-GATE.z)*side>10&&Math.abs(p.vz)>11)
    assert.ok(g.time>t+2.99&&!g.prompt&&!g.end)
    const a={x:GATE.x+side*25.625,z:GATE.z-10},b={x:a.x,z:GATE.z+10}
    assert.ok(g.blocked(a,b))
    at(g,a)
    p.angle=0
    g.step(1.4,{throttle:1,boost:true})
    assert.ok(p.z<GATE.z-4)
  }
})

test('station envelopes reject shots and held inputs in both directions without consuming thrust',()=>{
  const g=new SectorBattle()
  for(const s of STATIONS){
    at(g,s)
    const input={primary:true,fire:true,throttle:1}
    g.step(.6,input)
    assert.equal(g.safe.id,s.id)
    assert.ok(!g.shots.length&&Math.hypot(g.player.vx,g.player.vz)>2)
    for(const friend of [true,false]){
      const b={x:s.x-s.safe-1,z:s.z,age:0,vx:30,vz:0,life:5,friend,kind:'pulse',r:.1}
      g.projectile(b,.1)
      assert.equal(b.life,0)
      assert.ok(b.x<=s.x-s.safe)
    }
    at(g,s,-s.safe-5)
    g.step(dt,input)
    assert.equal(g.shots.length,0)
    g.step(dt,{})
    g.step(dt,{primary:true})
    assert.equal(g.shots.length,1)
    g.shots=[]
  }
})

test('R6 keeps damage after return and saves each defeat and timer before rewards',()=>{
  const c={...createCampaign(),seed:5},events=[]
  let g
  const receive=(name,e)=>{
    if(name!=='defeat')return
    snapshot(g)
    events.push(e.id)
    assert.ok(claimReward(c,name,e,()=>null))
    assert.equal(claimReward(c,name,e,()=>null),null)
  }
  g=new SectorBattle(receive,getLoadout(c),c)
  // Seed 5 covers both ends of the patrol size range.
  assert.equal(g.groups.length,27)
  assert.equal(g.groupsById.R6.members.length,15)
  assert.equal(g.groupsById.R10.members.length,12)
  const hit=(e,damage)=>g.damage(e,{kind:'pulse',x:e.x,z:e.z,damage})
  at(g,BY_ID.R6,0,12)
  g.step(.2)
  const group=g.groupsById.R6
  assert.equal(group.state,'contact')
  g.step(1)
  assert.equal(group.state,'chase')
  const [a,b]=group.members
  hit(a,53)
  assert.equal(a.hp,243)
  hit(b,400)
  hit(b,400)
  assert.equal(c.credits,400)
  at(g,DOCK)
  g.step(18)
  assert.equal(group.state,'patrol')
  assert.equal(a.hp,243)
  assert.equal(group.members.length,14)
  snapshot(g)
  g=new SectorBattle(receive,getLoadout(c),c)
  const r=g.groupsById.R6
  assert.equal(r.members[0].hp,243)
  at(g,r,-16)
  g.step(dt)
  for(const e of r.members)hit(e,400)
  assert.equal(c.credits,2850)
  assert.equal(r.state,'cleared')
  assert.ok(r.respawnAt>=g.time+900&&r.respawnAt<=g.time+1500)
  const t=r.respawnAt
  snapshot(g)
  g=new SectorBattle(receive,getLoadout(c),c)
  const newGroup=g.groupsById.R6
  assert.equal(newGroup.respawnAt,t)
  g.time=t+1
  g.step(dt)
  assert.equal(newGroup.state,'cleared')
  at(g,BY_ID.P8)
  g.inView=()=>true
  g.step(dt)
  assert.equal(newGroup.state,'cleared')
  g.inView=()=>false
  g.step(.5)
  assert.equal(newGroup.generation,2)
  assert.ok(newGroup.members.every(e=>!events.includes(e.id)))
  assert.deepEqual(new Set(g.targets),new Set(g.groups.flatMap(o=>o.members)))
  assert.ok(!g.end&&!g.wave)
  at(g,BY_ID.R10,-10)
  g.step(dt)
  assert.equal(g.enemies.filter(e=>e.group==='R10').length,12)
})

test('all eight sites allow a direct find, protected holds cancel on release and on departure',()=>{
  const c=createCampaign(),events=[]
  const g=new SectorBattle((name,o)=>{
    if(name==='archive')claimReward(c,name,o)
    events.push(name)
  },getLoadout(c),c)
  for(const site of g.ruins){
    g.patrolEvent(site.id,'truce')
    at(g,site,0,-20)
    g.step(dt)
    assert.ok(site.seen&&!site.visited&&!site.opened)
    if(site.id==='P4'){
      at(g,site)
      g.step(dt,{interact:true})
      assert.ok(site.visited&&!site.opened)
      g.step(dt)
    }
    at(g,site.cache)
    const worth=c.credits+site.cache.reward
    if(site.cache.seconds){
      g.step(1.99,{interact:true})
      assert.ok(g.progress>.98&&!site.opened)
      g.step(dt)
      assert.equal(g.progress,0)
      g.step(.4,{interact:true})
      at(g,site,15)
      g.step(dt,{interact:true})
      assert.equal(g.progress,0)
      at(g,site.cache)
      g.step(dt)
    }
    g.step(site.cache.seconds||dt,{interact:true})
    assert.ok(site.visited&&!site.opened)
    assert.equal(events.at(-1),'puzzle')
    solveArchive(g,site)
    assert.ok(site.opened)
    g.step(dt)
    g.step(dt,{interact:true})
    g.step(dt)
    assert.equal(c.credits,worth)
  }
  assert.equal(events.filter(n=>n==='archive').length,8)
  assert.equal(events.filter(n=>n==='signal').length,8)
  const h=new SectorBattle(undefined,getLoadout(c),{world:snapshot(g)})
  assert.ok(h.ruins.every(s=>s.visited&&s.seen&&s.opened))
})

test('world snapshots preserve damage, movement and missing modules, rejecting corrupt data',()=>{
  const c=createCampaign(),g=new SectorBattle(undefined,getLoadout(c),c)
  g.step(1,{throttle:1})
  g.player.parts[0].hp=0
  const restored=new SectorBattle(undefined,getLoadout(c),{world:snapshot(g)})
  assert.equal(restored.player.parts[0].hp,0)
  assert.equal(restored.player.vx,g.player.vx)
  const state=snapshot(g)
  for(const corrupt of [
    w=>w.player.x=NaN,w=>w.player.z=BOUNDS.z+1,w=>w.player.hp=-1,w=>w.player.turrets.pop(),
    w=>w.groups[0].members[1].index=0,w=>w.groups[2].members[0].hp=-5,
    w=>w.groups[3].state='cleared',w=>w.points[2].opened=true,w=>w.time=Infinity
  ]){
    const w=structuredClone(state)
    corrupt(w)
    assert.equal(validateWorld(w),false)
  }
  for(const slot of Object.keys(c.installed))assert.ok(transact(c,{action:'remove',slot}))
  g.refit(getLoadout(c))
  g.step(dt,{primary:true,fire:true})
  assert.ok(!g.shots.length&&!g.player.engines.length)
  assert.equal(g.player.shield,0)
  const empty=new SectorBattle(undefined,getLoadout(c),{world:snapshot(g)})
  assert.ok(empty.player.primary.empty)
})
