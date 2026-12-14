import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {ChapterBattle,CHAPTERS,ROOMS,GUARD_INTERVAL,newRun,chapterShip,choose,offer,settle} from '../src/chapters.js'
import {flyEnemy,updateBoss} from '../src/chapter-tactics.js'
import {restoreProfile,serializeState,stateFrom,startChapter} from '../src/profile.js'
import {install} from '../src/equipment.js'
import {patrolProjects,projectsByClass} from '../src/patrol-profiles.js'
import {patrolHull} from '../src/hulls.js'
import {frames} from '../src/patrol.js'
import {batteries} from '../src/patrol-combat.js'
import {RADIUS,distance,covers,fromLocal,intercept,surface} from '../src/flight.js'
import {rayLimit} from '../src/arsenal.js'
import {fitFleetShield,ripple} from '../src/shield.js'
import {intelScreen} from '../src/chapter-intel.js'

const dt=1/120
function arena(chapter,room,seed=44,emit){
  const profile=restoreProfile()
  profile.run={...newRun(chapter,seed),room}
  return new ChapterBattle(profile,emit)
}

test('each chapter has six local ship designs and five different bosses, with matching mounts at both detail levels',()=>{
  const ids=new Set(),names=new Set(),outlines=new Set(),meshes=new Set(),sequences=new Set()
  for(const map of CHAPTERS){
    const regular=Object.values(map.fleet)
    assert.equal(regular.length,6)
    const intel=intelScreen(map)
    assert.equal(intel.match(/data-action="inspect:/g).length,11)
    assert.equal(map.bosses.length,5)
    assert.deepEqual(map.rooms.flatMap((s,i)=>s.includes('B')?[i+1]:[]),[3,6,9,12,15])
    assert.deepEqual([...new Set(map.rooms.join('').replaceAll('B',''))].sort(),Object.keys(map.fleet))
    for(const spec of [...regular,...map.bosses]){
      const {projectId:id,classId}=spec,p=patrolProjects[id]
      assert.ok(intel.includes(spec.name))
      assert.equal(p.yard,map.system)
      assert.equal(projectsByClass[classId].includes(id),false)
      assert.equal(p.mounts.length,spec.turrets.length)
      assert.equal(p.bows.length,spec.guns.length)
      assert.ok(spec.hp>0&&spec.shield>0&&spec.xp>0)
      ids.add(id)
      names.add(spec.name)
      outlines.add(JSON.stringify(p.contact))
      for(const fine of [true,false]){
        const model=patrolHull(frames[classId].kind,classId,false,id,fine,false)
        const positions=model.geo.attributes.position.array
        assert.ok(positions.length>0&&positions.every(Number.isFinite),id)
        assert.equal(model.engines.length,p.drives.length)
        if(fine)meshes.add(createHash('sha256').update(positions).digest('hex'))
      }
    }
    for(const boss of map.bosses){
      sequences.add([boss.pattern,...boss.phases.map(p=>p.pattern)].join('/'))
      assert.ok(boss.hp>Math.max(...regular.map(e=>e.hp)))
    }
    assert.equal(map.boss,map.bosses[4].name)
    assert.ok(map.bosses[4].hp>map.bosses[3].hp)
    assert.equal(map.bosses[4].phases.length,3)
  }
  for(const set of [ids,names,outlines,meshes])assert.equal(set.size,33)
  assert.equal(sequences.size,15)
})

function noOverlap(b){
  for(const [i,e] of b.enemies.entries()){
    assert.equal(e.max,Math.round((e.max+e.shieldMax)/5),e.projectId)
    assert.ok(Math.hypot(e.x,e.z)+e.extent<=RADIUS,e.projectId)
    assert.ok(distance(e,b.player)>e.extent+b.player.extent,e.projectId)
    for(const rock of b.rocks)assert.ok(distance(e,rock)>=e.extent+rock.r,e.projectId)
    for(const other of b.enemies.slice(0,i))assert.ok(distance(e,other)>e.extent+other.extent,e.projectId)
  }
}

test('every wave spawns inside the arena, clear of obstacles and other ships',()=>{
  for(const chapter of CHAPTERS.keys())for(let room=1;room<=ROOMS;room++){
    for(const seed of [1,27,2944,517,7010]){
      const b=arena(chapter,room,seed)
      noOverlap(b)
      if(!b.flagship)continue
      assert.ok(!b.blocked(b.player,b.flagship))
      assert.ok(Math.abs(b.player.x-b.flagship.x)<1e-6&&b.flagship.z<b.player.z)
      // An escort may be called when the player is near the outer rim.
      b.player.x=seed%2?49:-49
      b.player.z=0
      for(const phase of b.phases)if(phase.support)b.spawn(phase.support)
      noOverlap(b)
    }
  }
})

test('campaign shields and hulls match reconnaissance, with the same wave totals and damage tiers',()=>{
  const damage=[
    [.72,.98,1.24,1.48,1.72],
    [1.4,1.56,1.72,1.88,2],
    [1.38,1.46,1.52,1.58,1.66]
  ]
  for(const [chapter,map] of CHAPTERS.entries()){
    for(const [i,formation] of map.rooms.entries()){
      const b=arena(chapter,i+1),p=b.player
      for(const [j,code] of [...formation].entries()){
        const spec=code==='B'?map.bosses[(i+1)/GUARD_INTERVAL-1]:map.fleet[code]
        const enemy=b.enemies[j],intel=chapterShip(spec,i+1)
        const total=spec.shield+(code==='B'?spec.hp*2:Math.round(spec.hp*3*(1+.009*i)))
        assert.equal(enemy.hp,Math.round(total/5))
        assert.equal(enemy.shield,total-enemy.hp)
        assert.deepEqual([enemy.max,enemy.shieldMax],[enemy.hp,enemy.shield])
        assert.deepEqual([intel.max,intel.shield],[enemy.hp,enemy.shield])
      }
      b.damage(p,{kind:'pulse',x:p.x,z:p.z,damage:10,friend:false})
      assert.ok(Math.abs(p.max-p.hp-10*damage[chapter][Math.floor(i/GUARD_INTERVAL)])<1e-8)
    }
  }
})

test('the open loading frame, fork and twin hulls have physical gaps',()=>{
  // The slag carrier has a wider port hull, shifting its gap to starboard.
  for(const [chapter,room,gap,station] of [[0,12,0,0],[0,15,0,-25],[2,12,6,0]]){
    const boss=arena(chapter,room).flagship
    const p=patrolProjects[boss.projectId],z=p.zAt(station)
    assert.equal(covers(boss,fromLocal(boss,{x:gap*p.sx,z})),false,p.id)
    const [x,,bridgeZ]=p.bridgeSeat
    assert.ok(covers(boss,fromLocal(boss,{x,z:bridgeZ})),p.id)
  }
  // A pulse can travel between the two prongs before it reaches the deck.
  const boss=arena(0,ROOMS).flagship,p=patrolProjects[boss.projectId]
  const nose=fromLocal(boss,{x:0,z:p.zAt(-45)})
  const dx=-Math.sin(boss.angle),dz=-Math.cos(boss.angle),unit=p.sz*boss.scale
  assert.equal(intercept(nose,dx,dz,boss,.07,33*unit),Infinity)
  assert.ok(intercept(nose,dx,dz,boss,.07)<45*unit)
})

test('every fleet can hit the opposite rim with both fixed guns and turrets',()=>{
  const hits=new Set()
  for(const [chapter,map] of CHAPTERS.entries())for(const spec of Object.values(map.fleet)){
    const e=chapterShip(spec,1)
    const b=arena(chapter,1,44,(name,event)=>{
      if(name!=='impact')return
      const {kind,mount}=event.shot
      hits.add(mount==null?kind:e.turrets[mount].model)
    })
    Object.assign(b.player,{z:RADIUS,angle:Math.PI})
    // Inherited retreat velocity must not shorten the projectile's reach.
    Object.assign(e,{z:-RADIUS,vz:-4})
    b.rocks=[{kind:'rock',x:0,z:0,r:4}]
    const aim=surface(b.player,e)
    assert.equal(batteries(b,e,.1,aim),false,e.projectId)
    b.rocks=[]
    assert.ok(batteries(b,e,.1,aim),e.projectId)
    for(const s of b.shots){
      assert.ok(Number.isFinite(s.life))
      while(s.life>0)b.projectile(s,dt)
    }
    assert.ok(b.player.hp<b.player.max,e.projectId)
  }
  assert.deepEqual(hits,new Set(['pulse','gatling','cutter','flak','beam','plasma','bullet','laser','missile']))
})

test('a boss warns and fires across the entire arena, with cover stopping both',()=>{
  for(const covered of [false,true]){
    const b=arena(0,3),e=b.flagship
    Object.assign(e,{x:0,z:-RADIUS,nextVolley:0})
    Object.assign(b.player,{z:RADIUS})
    b.rocks=covered?[{kind:'rock',x:0,z:0,r:3}]:[]
    updateBoss(b,e,dt)
    const {paths,start,duration}=e.volley
    const center=paths.find(p=>p.angle===0)
    assert.equal(center.z+center.range>0,!covered)
    b.time=start+duration
    updateBoss(b,e,dt)
    for(const s of b.shots)b.projectile(s,s.life)
    assert.equal(b.player.hp<b.player.max,!covered)
  }
})

test('each phase advertises fixed, asteroid-clipped paths before firing',()=>{
  const patterns=new Set()
  for(const chapter of CHAPTERS.keys())for(const room of [3,6,9,12,15]){
    const events=[]
    const b=arena(chapter,room,33,name=>events.push(name)),e=b.flagship
    for(const phase of [null,...b.phases]){
      if(phase){
        const left=Math.floor((e.max+e.shieldMax)*phase.at)
        e.hp=Math.min(e.max,left)
        e.shield=left-e.hp
        b.step(dt)
        assert.equal(e.pattern,phase.pattern)
      }
      patterns.add(e.pattern)
      e.nextVolley=0
      updateBoss(b,e,dt)
      const {paths,start,duration}=e.volley
      assert.ok(paths.length>=2&&duration>=1,e.pattern)
      for(const p of paths)assert.equal(p.range,rayLimit(b,p,p.angle,2*RADIUS,p.r*.4).range)
      b.player.x+=.3
      b.time=start+duration-.01
      updateBoss(b,e,dt)
      assert.equal(b.shots.length,0)
      b.time=start+duration
      updateBoss(b,e,dt)
      assert.equal(e.volley,null)
      assert.equal(b.shots.length,paths.length)
      for(const [i,s] of b.shots.entries()){
        const p=paths[i]
        assert.equal(s.friend,false)
        assert.deepEqual([s.x,s.z,s.r,s.angle],[p.x,p.z,p.r,p.angle])
        assert.ok(Number.isFinite(s.vx)&&Number.isFinite(s.vz)&&s.life>0)
      }
      b.shots.length=0
    }
    assert.equal(b.phases.length,0)
    assert.equal(events.filter(n=>n==='hostile').length,events.filter(n=>n==='charge').length)
  }
  assert.equal(patterns.size,12)
})

test('EMP interrupts a charging boss and prevents an invisible delayed volley',()=>{
  const b=arena(2,ROOMS),e=b.flagship
  e.nextVolley=0
  updateBoss(b,e,dt)
  assert.ok(e.volley)
  b.damage(e,{kind:'emp',x:e.x,z:e.z,damage:1,friend:true})
  b.step(dt)
  assert.equal(e.volley,null)
  b.time+=2
  updateBoss(b,e,dt)
  assert.equal(b.shots.length,0)
  assert.ok(e.nextVolley>0)
})

test('a stunned boss cannot recharge until EMP expires, then draws only its phase reserve',()=>{
  const b=arena(1,3),e=b.flagship
  b.damage(e,{kind:'emp',x:e.x,z:e.z,damage:4,friend:true})
  for(let i=0;i<330;i++)b.step(dt)
  assert.ok(e.disabled>0)
  assert.equal(e.shield,0)
  assert.equal(b.phases.length,1)
  for(let i=0;i<10;i++)b.step(dt)
  assert.equal(e.disabled,0)
  assert.equal(e.hp,e.max-4)
  assert.equal(e.shield,90)
  assert.equal(b.phases.length,0)
})

test('the first boss improves the next expedition even after a loss, but its bonus card stays behind',()=>{
  const state=stateFrom(),p=state.profiles[0]
  startChapter(p)
  const run=p.run
  Object.assign(run,{room:3,xp:CHAPTERS[0].levels[1],picks:['hull','charge']})
  const b=new ChapterBattle(p)
  b.damage(b.flagship,{kind:'pulse',x:0,z:0,damage:5000,friend:true})
  b.step(dt)
  settle(p,b)
  const [item]=run.loot
  assert.equal(item.type,'turret')
  assert.equal(item.wave,3)
  const pending=stateFrom(JSON.parse(serializeState(state))).profiles[0]
  assert.equal(pending.run,null)
  assert.deepEqual(pending.fit,p.fit)
  assert.equal(b.player.turrets.filter(t=>!t.empty).length,1)
  assert.ok(choose(run,offer(run)[0]))
  delete run.gate
  const next=new ChapterBattle(p)
  assert.equal(next.player.turrets.filter(t=>!t.empty).length,1)
  next.damage(next.player,{kind:'pulse',x:0,z:0,damage:5000})
  next.step(dt)
  settle(p,next)
  const saved=stateFrom(JSON.parse(serializeState(state))).profiles[0]
  assert.equal(saved.run,null)
  assert.equal(saved.best[0],3)
  assert.equal(saved.credits,p.credits)
  assert.deepEqual(saved.fit,pending.fit)
  assert.ok(install(saved.fit,'starboard',item.id))
  assert.equal(startChapter(saved),'started')
  const again=new ChapterBattle(saved)
  assert.equal(again.room,1)
  assert.deepEqual(again.run.picks,[])
  assert.equal(again.run.xp,0)
  assert.equal(again.player.turrets.filter(t=>!t.empty).length,2)
})

test('an enemy cuts back when a pilot circles the same asteroid at matching speed',()=>{
  const b=arena(0,14),e=b.enemies.find(o=>o.projectId==='FA5')
  b.rocks=[{kind:'rock',x:0,z:0,r:1.8}]
  const move=(x,z)=>{
    Object.assign(e,{x,z,vx:0,vz:0})
    Object.assign(b.player,{x:-x,z:-z})
    flyEnemy(b,e,dt)
    assert.equal(e.detour,b.rocks[0])
    return e.avoid
  }
  const side=move(0,-8)
  assert.equal(move(8,0),side)
  assert.equal(move(0,8),-side)
  assert.equal(move(0,8),-side)
})

test('shield flashes follow the offset field around every deck and rotating mount',()=>{
  for(const p of Object.values(patrolProjects)){
    if(!p.yard)continue
    const kind=frames[p.classId].kind
    const model=patrolHull(kind,p.classId,false,p.id,true,false)
    const {center,size}=fitFleetShield(p,model.geo)
    const ratio=(x,y,z)=>((x-center.x)/size.x)**2+(y/size.y)**2+((z-center.z)/size.z)**2
    const pos=model.geo.attributes.position
    let max=0
    for(let j=0;j<pos.count;j++)max=Math.max(max,ratio(pos.getX(j),pos.getY(j),pos.getZ(j)))
    for(const [x,y,z] of p.mounts)max=Math.max(max,ratio(x,y+.79,z))
    assert.ok(max<1,p.id)
    const ship={classId:p.classId,projectId:p.id,kind,x:0,z:0,pitch:0,angle:Math.PI,bank:0,scale:1}
    const hit=ripple(ship,1,false,{x:center.x,z:center.z,height:0,vx:0,vz:1})
    assert.ok(Math.abs(hit.x-center.x)<1e-6)
    assert.ok(Math.abs(hit.z-(center.z-size.z))<1e-6,p.id)
  }
})
