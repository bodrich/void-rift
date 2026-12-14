import test from 'node:test'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {hull} from '../src/battle.js'
import {FLEET} from '../src/fleet.js'
import {hullGeometry} from '../src/hulls.js'
import {createCampaign,getLoadout} from '../src/inventory.js'
import {claimReward} from '../src/economy.js'
import {Mining} from '../src/mining.js'
import {distance,heading} from '../src/flight.js'
import {risks} from '../src/course.js'
import {validProfile} from '../src/profile.js'
import {SectorBattle,validateWorld} from '../src/simulation.js'
import {BY_ID,GATE,START,STATIONS,Obstacles,createRocks} from '../src/sector.js'
import {patrolSummary,frames,equipmentText,generation,patrolRules,validRoster,validProjects} from '../src/patrol.js'
import {configureRaider,raiderAttack,inspectScrap} from '../src/patrol-combat.js'

const dt=1/60
function world(seed=5){
  const c={...createCampaign(),docked:false,seed}
  const g=new SectorBattle((name,e)=>{
    if(name==='defeat')g.mining.reward(name,e)
  },getLoadout(c),c)
  g.mining=new Mining(g,()=>.01)
  return g
}
function saved(g){
  g.snapshot()
  const c=JSON.parse(JSON.stringify(g.campaign))
  assert.ok(validProfile(c))
  return c
}
function at(g,q,x=0,z=0){
  Object.assign(g.player,{x:q.x+x,z:q.z+z,vx:0,vz:0})
  g.populate()
}
function hit(g,e,damage=999){
  g.damage(e,{x:e.x,z:e.z,kind:'pulse',damage})
}

test('each of the 27 homes varies classes, size and loadout independently across 100 seeds',()=>{
  const terrain=new Obstacles(createRocks())
  const digest=createHash('sha256'),projects=new Set(),total={},maxClass={}
  assert.equal(Object.keys(patrolRules).length,27)
  for(const [id,{min,max,budget}] of Object.entries(patrolRules)){
    assert.deepEqual([min,max],[12,15])
    const home=BY_ID[id],sizes=new Set(),classes=new Set(),kits=new Set()
    for(let seed=1;seed<=100;seed++){
      const plan=generation(home,seed,1,terrain)
      assert.ok(plan&&validRoster(id,plan.roster),id+' '+seed)
      const {roster}=plan
      assert.ok(validProjects(plan))
      for(const key of plan.projects)projects.add(key)
      digest.update(JSON.stringify([plan.route,roster]))
      const counts={}
      for(const {classId:k} of roster){
        total[k]=(total[k]??0)+1
        counts[k]=(counts[k]??0)+1
        maxClass[k]=Math.max(maxClass[k]??0,counts[k])
      }
      assert.deepEqual(generation(home,seed,1,terrain),plan)
      const next=generation(home,seed,2,terrain,roster)
      assert.notDeepEqual(next.roster,roster)
      assert.ok(roster.reduce((v,row)=>v+frames[row.classId].cost,0)<=budget)
      sizes.add(roster.length)
      for(const row of roster){
        classes.add(row.classId)
        kits.add([...row.guns,...row.turrets].join(' '))
      }
      if(id==='R7')assert.equal(roster.filter(e=>e.role==='hauler').length,1)
      if(id[0]!=='R')assert.ok(!classes.has('cruiser'))
    }
    assert.equal(sizes.size,1+max-min,id)
    assert.ok(classes.size>1&&kits.size>3,id)
  }
  assert.equal(projects.size,40)
  assert.deepEqual(total,{scout:32833,frigate:2332,corvette:1133,cruiser:112})
  assert.deepEqual(maxClass,{scout:15,frigate:4,corvette:2,cruiser:1})
  // Frozen before 46, hashing the 2,700 complete routes and loadouts in order.
  assert.equal(digest.digest('hex'),'eaba099faa7e457d1d4506525054ec24aed3ac84450354474dd143c83423282e')
})

test('generated 3D hulls agree with the yard within 10 cm, legacy scout keeps its own model',()=>{
  const original=hullGeometry('scout')
  for(const [id,spec] of Object.entries(frames)){
    const geometry=hullGeometry(spec.kind,{classId:id})
    assert.notEqual(geometry,original)
    geometry.computeBoundingBox()
    const {min,max}=geometry.boundingBox
    assert.ok(Math.abs((max.z-min.z)*spec.scale*20-FLEET[id].length)<.1)
    assert.equal(spec.hp,FLEET[id].hp*1.5)
  }
  assert.equal(hullGeometry('scout'),original)
})

test('a completely blocked lane defers an entire generation without touching the old ledger',()=>{
  const g=world(3),r=g.groupsById.R6
  for(const e of r.members)hit(g,e)
  const before=saved(g)
  const wall={...r,r:100,kind:'rock'}
  g.terrain=new Obstacles([wall])
  g.time=r.respawnAt+1
  at(g,BY_ID.P7)
  assert.equal(r.generation,1)
  assert.equal(r.members.length,0)
  assert.ok(r.waiting)
  assert.deepEqual(saved(g).rewards,before.rewards)
  g.terrain=new Obstacles(g.rocks)
  g.time+=26
  g.populate()
  assert.equal(r.generation,2)
  assert.ok(!r.waiting&&r.members.length>0)
})

test('a frigate can change job without changing guns, and lose its only working turret',()=>{
  const g=world()
  const make=(role,gun='pulse',turret='bullet')=>configureRaider(hull('scout',0,0,0),{
    classId:'frigate',role,guns:[gun],turrets:[turret,null,null]})
  const a=make('guard'),b=make('escort'),c=make('guard','flak','laser')
  assert.equal(equipmentText(a),equipmentText(b))
  assert.notEqual(equipmentText(a),equipmentText(c))
  assert.equal(a.turrets.length,3)
  assert.equal(a.parts.filter(t=>t.type==='turret').length,1)
  at(g,a,0,11)
  const group={x:0,z:0,r:10,members:[a,b]}
  const fire=()=>{for(let i=0;i<90;i++)raiderAttack(g,group,a,dt)}
  fire()
  assert.ok(g.shots.some(o=>o.mount===0&&o.kind==='bullet'))
  assert.ok(g.shots.every(o=>o.mount==null||!o.mount))
  a.turrets[0].hp=0
  assert.equal(equipmentText(a),'импульс')
  g.shots=[]
  fire()
  assert.ok(g.shots.every(o=>o.mount==null))
  const scrap={id:'free',x:b.x+5,z:b.z+4,item:{type:'scrap'}}
  g.campaign.scrap=[scrap]
  for(const flag of ['taken','marked','inTransit','quest']){
    scrap[flag]=true
    inspectScrap(g,b)
    assert.equal(b.angle,0)
    delete scrap[flag]
  }
  inspectScrap(g,b)
  assert.ok(b.angle>0&&!scrap.taken)
})

test('plasma is a travelling projectile while the beam makes bounded pulses',()=>{
  for(const gun of ['plasma','beam']){
    const g=world()
    const a=configureRaider(hull('heavy',0,0,0),{classId:'cruiser',role:'flagship',
      guns:[gun],turrets:['laser','laser',null,null,null]})
    // Maintain the same distance from the bow across cruiser rescaling.
    at(g,a,0,17-a.ports[0].z*a.scale)
    const group={members:[a],x:0,z:0}
    for(let i=0;i<50;i++)raiderAttack(g,group,a,dt)
    if(gun==='plasma'){
      assert.equal(g.beams.length,0)
      const plasma=g.shots.find(o=>o.kind==='plasma')
      assert.ok(plasma?.vz>0&&plasma.life>0&&plasma.blast>0)
    }else{
      assert.ok(g.beams.length>30&&g.beams.every(o=>Number.isFinite(o.endX)))
      assert.ok(g.player.shield<100&&g.player.shield>70)
    }
  }
})

test('search follows drill noise behind a rock, then ends, including after a save',()=>{
  const g=world(),y=g.groupsById.Y5
  const rock=g.rocks.find(o=>o.field===y.id&&o.z>y.z+4)
  const a=heading(y,rock),x=Math.sin(a),z=Math.cos(a)
  at(g,rock,-x*4,-z*4)
  g.player.z=Math.max(g.player.z,y.z+2.1)
  // Move only the closest guard behind the rock. Keep the rest on their
  // individual orbits so reloading does not start with overlapping hulls.
  const e=y.members.reduce((a,b)=>distance(a,g.player)<distance(b,g.player)?a:b)
  const b=heading(g.player,rock)
  Object.assign(e,{x:rock.x+Math.sin(b)*9,z:rock.z+Math.cos(b)*9})
  assert.ok(g.blocked(e,g.player))
  g.mining.contact={rock}
  g.patrol(dt)
  assert.equal(y.state,'search')
  assert.match(patrolSummary(y),/Охрана поля.*Поиск/)
  const c=saved(g),h=new SectorBattle(undefined,getLoadout(c),c)
  const guard=h.groupsById.Y5
  assert.deepEqual(guard.lastKnown,{x:rock.x,z:rock.z})
  assert.equal(guard.reaction,y.reaction)
  at(h,START)
  h.step(22)
  assert.equal(guard.state,'patrol')
})

test('the route to the Y5 tutorial is quiet, crossing the southern boundary warns both ways',()=>{
  const y=BY_ID.Y5,north=y.approach,south={x:y.x,z:y.z+40}
  assert.deepEqual(risks(START,north,[y]),[])
  assert.deepEqual(risks(north,south,[y]),[y])
  assert.deepEqual(risks(south,north,[y]),[y])
})

test('all nine guards return without repairs, the B4 perimeter and G1 stay open',()=>{
  const g=world(2)
  const fields=g.groups.filter(o=>o.type==='field')
  assert.equal(fields.length,9)
  for(const y of fields){
    const e=y.members[0]
    e.x+=1.1;e.hp-=14
    y.state='return'
  }
  g.step(21)
  for(const y of fields){
    assert.equal(y.state,'patrol',y.id)
    assert.equal(y.members[0].hp,y.members[0].max-14)
  }
  const s=STATIONS.at(-1),y=g.groupsById.Y9,e=y.members[0]
  at(g,s)
  Object.assign(e,{x:s.x+s.safe+.5,z:s.z,vx:-2})
  y.state='chase'
  g.step(.1)
  assert.equal(y.state,'return')
  assert.ok(distance(e,s)+1e-8>=s.safe+e.extent)
  at(g,GATE)
  g.groupsById.R8.state='chase'
  g.step(.1)
  assert.notEqual(g.groupsById.R8.state,'chase')
})

test('neighbouring patrols keep separate identities, pursuit and peaceful outcomes',()=>{
  const g=world(),{R4:a,P4:b}=g.groupsById
  // The real midpoint is now outside both patrols. Bring the two orbits
  // together for the simultaneous pursuit scenario.
  at(g,{x:(a.x+b.x)/2,z:(a.z+b.z)/2})
  g.step(1.05)
  assert.equal(a.state,'patrol')
  assert.equal(b.state,'patrol')
  b.x=a.x+32.5;b.z=a.z+47
  at(g,{x:(a.x+b.x)/2,z:(a.z+b.z)/2})
  g.engage(a);g.engage(b)
  g.step(1.05)
  assert.equal(a.state,'chase')
  assert.equal(b.state,'chase')
  assert.equal(new Set(g.enemies).size,g.enemies.length)
  for(const group of [a,b])assert.ok(group.members.every(e=>e.group===group.id&&g.enemies.includes(e)))
  g.patrolEvent(a.id,'truce')
  g.patrolEvent(b.id,'decoy')
  const hp=a.members[0].hp
  hit(g,a.members[0])
  assert.equal(a.members[0].hp,hp)
  const c=saved(g)
  assert.equal(c.credits,300)
  assert.equal(c.world.kills,0)
  const h=new SectorBattle(undefined,getLoadout(c),c)
  at(h,START)
  h.step(46)
  assert.equal(h.groupsById.R4.truceUntil,0)
  assert.equal(h.groupsById.P4.decoyUntil,0)
  for(const id of ['R4','P4']){
    assert.deepEqual(h.groupsById[id].roster,g.groupsById[id].roster)
    assert.equal(h.groupsById[id].generation,1)
  }
})

test('full squad receipts survive timers, quests, visibility and roster changes',()=>{
  for(const [seed,id,count,bonus] of [[5,'R6',15,1050],[5,'R10',12,825]]){
    const g=world(seed),home=g.groupsById[id],c=g.campaign
    const original=structuredClone(home.roster)
    const payment=home.members.reduce((n,e)=>n+(e.classId==='cruiser'?600:e.kind==='heavy'?250:100),bonus)
    const last=home.members.at(-1)
    for(const e of home.members.slice(0,-1))hit(g,e)
    hit(g,last,20)
    const hp=last.hp,shield=last.shield
    g.time+=2000
    g.populate()
    assert.equal(home.members.length,1)
    assert.equal(home.members[0].hp,hp)
    assert.equal(home.members[0].shield,shield)
    assert.equal(home.generation,1)
    hit(g,last)
    assert.equal(c.credits,300+payment)
    assert.equal(g.kills,count)
    assert.equal(claimReward(c,'defeat',last,()=>null),null)
    const before=saved(g)
    assert.ok(home.respawnAt>=g.time+900&&home.respawnAt<=g.time+1500)
    g.time=home.respawnAt+1
    at(g,home)
    assert.equal(home.state,'cleared')
    g.patrolEvent(id,'reroute')
    g.questActive=key=>key===id
    at(g,BY_ID.P2)
    assert.equal(home.state,'cleared')
    g.questActive=()=>false
    g.inView=o=>o!==home
    g.populate()
    assert.equal(home.state,'cleared')
    g.time+=2;g.inView=()=>false;g.populate()
    assert.equal(home.generation,2)
    assert.equal(home.previousSize,count)
    assert.equal(home.pastKills,count)
    assert.ok(home.route.rate<0)
    assert.notDeepEqual(home.roster,original)
    const after=saved(g)
    assert.deepEqual(after.rewards,before.rewards)
    assert.deepEqual(after.veins,before.veins)
    assert.deepEqual(after.loot,before.loot)
    hit(g,home.members[0])
    saved(g)
    assert.equal(claimReward(c,'defeat',last,()=>null),null)
  }
})

test('46 · pristine and damaged pre-catalogue watches retain their original hulls',()=>{
  const c=saved(world()),r=c.world.groups.find(g=>g.id==='R6')
  r.members.length=r.roster.length=r.watch.tickets.length=2
  delete r.route.slots
  delete r.projects
  delete r.catalogVersion
  delete r.tactics
  for(const e of r.members)e.hp=FLEET[r.roster[e.index].classId].hp
  const load=()=>{
    assert.ok(validProfile(c))
    const g=new SectorBattle(undefined,getLoadout(c),structuredClone(c))
    saved(g)
    return g.groupsById.R6
  }
  const fresh=load()
  assert.equal(fresh.total,2)
  assert.ok(fresh.members.every(e=>!e.projectId&&e.hp===FLEET[e.classId].hp))
  r.detected=true
  assert.equal(load().total,2)
  r.detected=false
  r.members[0].hp-=5
  const hurt=load()
  assert.equal(hurt.total,2)
  assert.equal(hurt.members[0].hp,r.members[0].hp)
})

test('legacy R survivors, damage and ledger persist while local guards wait offscreen',()=>{
  const g=world()
  at(g,BY_ID.Y5.approach)
  const c=saved(g),w=c.world
  w.groups=w.groups.slice(0,10).map(({id,generation,respawnAt,reaction,farTime})=>{
    const home=BY_ID[id]
    const members=[]
    for(let index=0;index<home.scouts+home.heavies;index++){
      if(id==='R6'&&!index)continue
      const kind=index<home.scouts?'scout':'heavy',e=hull(kind,home.x+index*4,home.z,0)
      members.push({x:e.x,z:e.z,vx:0,vz:0,angle:0,omega:0,bank:0,pitch:0,hp:e.hp-11,
        shield:10,sinceHit:0,disabled:0,gun:.65,burst:0,index,
        parts:e.parts.map(({type,index,hp})=>({type,index,hp})),
        turrets:e.turrets.map(()=>({yaw:0,cooldown:0,heat:0,overheated:false}))})
    }
    return {id,generation,state:'patrol',respawnAt,reaction,farTime,members}
  })
  w.kills=1
  c.credits+=100
  c.rewards={patrols:{R6:{generation:1,cleared:false,paid:{'R6-1-1':null}}},archives:{}}
  assert.ok(validProfile(c))
  const h=new SectorBattle(undefined,getLoadout(c),c),r=h.groupsById.R6
  assert.equal(r.members.length,1)
  assert.equal(r.members[0].id,'R6-1-2')
  assert.equal(r.members[0].hp,137)
  assert.equal(r.members[0].turrets.length,1)
  assert.equal(h.groups.filter(o=>o.state==='pending').length,17)
  h.populate()
  assert.equal(h.groupsById.Y5.state,'pending')
  assert.equal(h.groupsById.P2.generation,1)
  at(h,BY_ID.P2)
  assert.equal(h.groupsById.Y5.generation,1)
  const migrated=saved(h)
  assert.deepEqual(migrated.rewards,c.rewards)
  assert.equal(migrated.credits,400)
})

test('mismatched identities, loadouts, turrets and receipt generations are rejected',()=>{
  const g=world(),c=saved(g)
  for(const corrupt of [
    r=>r.members[0].id='R10-2-1',r=>r.roster[0].role='pirate',
    r=>r.roster[0].guns[0]='plasma',r=>r.roster[0].turrets.fill('missile'),
    r=>r.members[0].ports[0].duration=12,r=>r.route.rate=0,
    r=>r.previousSize=3,r=>r.pastKills=1,r=>r.members[0].parts.pop()
  ]){
    const copy=structuredClone(c.world)
    corrupt(copy.groups.find(o=>o.id==='R6'))
    assert.equal(validateWorld(copy),false)
  }
})


test('46 · assignment survives casualties, assistance, departure, reload and a legacy change of watch',()=>{
  const g=world(),r=g.groupsById.R6,ids=r.projects.slice()
  assert.equal(ids.length,15)
  const survivor=r.members[7]
  survivor.engines[1].hp=0
  survivor.ticket.aid={to:'R5',x:r.x,z:r.z,generation:g.groupsById.R5.generation,until:g.time+122}
  hit(g,r.members[0])
  at(g,START)
  g.time+=100
  g.populate()
  assert.deepEqual(r.projects,ids)
  const c=saved(g),record=c.world.groups.find(o=>o.id===r.id)
  const loaded=new SectorBattle(undefined,getLoadout(c),structuredClone(c)).groupsById.R6
  assert.deepEqual(loaded.projects,ids)
  assert.equal(loaded.members.length,14)
  assert.ok(loaded.members.every(e=>e.projectId===ids[e.index]))
  assert.equal(loaded.members.find(e=>e.index===7).engines[1].hp,0)
  for(const breakIt of [
    a=>a.projects.pop(),a=>a.projects[0]=a.projects[1],a=>a.projects[1]='L03',
    a=>a.projects[1]='S99',a=>a.projects[1]=null,a=>a.catalogVersion=700,
    a=>delete a.catalogVersion,a=>delete a.projects
  ]){
    const copy=structuredClone(c.world)
    breakIt(copy.groups.find(o=>o.id===r.id))
    assert.equal(validateWorld(copy),false)
  }
  delete record.projects
  delete record.catalogVersion
  assert.ok(validProfile(c))
  const h=new SectorBattle(undefined,getLoadout(c),c)
  h.mining=new Mining(h,()=>.01)
  const old=h.groupsById.R6
  assert.ok(old.members.every(e=>!e.projectId))
  assert.equal(old.members.find(e=>e.index===7).engines[1].hp,0)
  for(const e of [...old.members])hit(h,e)
  h.time=old.respawnAt+2
  at(h,BY_ID.P7)
  assert.equal(old.generation,2)
  assert.ok(validProjects(old)&&old.members.every(e=>e.projectId===old.projects[e.index]))
})
