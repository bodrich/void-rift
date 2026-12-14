import {test} from 'node:test'
import assert from 'node:assert/strict'
import {ChapterBattle,PERKS,newRun,choose,offer} from '../src/chapters.js'
import {TIERS} from '../src/perks.js'
import {perkCard,pickedPerks} from '../src/perk-cards.js'
import {restoreProfile} from '../src/profile.js'
import {fullFit} from './loadout.js'
import {install} from '../src/equipment.js'
import {pilotDrive,resolve} from '../src/flight.js'
import {primary,PRIMARY} from '../src/arsenal.js'

const dt=1/120
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`)
const advance=(b,steps,input={})=>{for(let i=0;i<steps;i++)b.step(dt,input)}
function range(picks=[],gun='gatling'){
  const p=restoreProfile()
  p.fit=fullFit([gun])
  if(gun!=='gatling')assert.ok(install(p.fit,'gun',gun))
  p.run={...newRun(0,371),picks}
  const b=new ChapterBattle(p)
  b.rocks=[]
  Object.assign(b.player,{x:0,z:0,angle:0})
  b.enemies.forEach((e,i)=>Object.assign(e,{x:6*i,z:14,angle:0,hp:1000,shield:0,disabled:100}))
  return b
}
const shot=(e,attrs={})=>({kind:'pulse',friend:true,damage:10,x:e.x,z:e.z,vx:0,vz:42,...attrs})

test('21 named cards, correct rarity per draw, 3 distinct cards and repeat limits',()=>{
  const cards=Object.keys(PERKS),repeat=['charge','hull','speed']
  assert.deepEqual(cards.filter(k=>PERKS[k].repeat),repeat)
  assert.deepEqual(Object.keys(TIERS).map(tier=>cards.filter(k=>PERKS[k].tier===tier).length),[5,8,5,3])
  assert.deepEqual(Object.values(TIERS).map(t=>t.weight),[50,30,15,5])
  const counts={common:0,rare:0,epic:0,legendary:0}
  for(let seed=0;seed<10000;seed++){
    const run=newRun(0,seed)
    const hand=offer(run)
    assert.equal(new Set(hand).size,3)
    for(const id of hand)counts[PERKS[id].tier]++
  }
  for(const [tier,n] of Object.entries(counts))assert.ok(Math.abs(n/300-TIERS[tier].weight)<1,tier)
  for(const key of cards){
    const run={...newRun(0,83),pending:true}
    while(!offer(run).includes(key)&&run.seed<10000)run.seed++
    assert.ok(choose(run,key))
    run.pending=true
    for(let i=0;i<100;i++){
      run.seed++
      if(!repeat.includes(key))assert.ok(!offer(run).includes(key))
    }
    if(!repeat.includes(key))assert.equal(choose(run,key),false)
    assert.doesNotMatch(perkCard(run,key,0),/undefined/)
  }
  const empty={...newRun(0,52),picks:cards}
  assert.deepEqual(offer(empty).sort(),repeat)
  assert.match(pickedPerks({picks:['hull','hull']}),/ХП \+5% ×2/)
})

test('old saves retain campaign state, new saves reject repeated single-use perks',()=>{
  const base={...newRun(0,27),health:.56,room:5,pending:true,earned:237}
  const old=restoreProfile({run:{...base,picks:['repair','rhythm','boost','critical']}})
  assert.deepEqual(old.run,{...base,picks:['hull','charge','speed','charge']})
  assert.deepEqual(offer(old.run),offer(restoreProfile(JSON.parse(JSON.stringify(old))).run))
  assert.equal(restoreProfile({run:{...base,picks:['fan','fan','speed','speed']}}).run,null)
})

test('5% bonuses add by rank, 100% bonuses double the result, training gear stays unchanged',()=>{
  const b=range(['charge','hull','speed','speed','hull','charge','doubleDamage','doubleHull'])
  const p=b.player,base=range().player
  close(p.max,base.max*2.2)
  close(p.primary.damage,base.primary.damage*2.2)
  close(p.loadout.turrets[1].damage,base.loadout.turrets[1].damage*2.2)
  for(const ship of [p,base])for(let i=0;i<240;i++)pilotDrive(ship,dt,{throttle:1})
  close(p.vz,base.vz*1.1)
})

test('paired channels and the delayed half-power echo support all 11 course weapons',()=>{
  for(const kind of Object.keys(PRIMARY)){
    const b=range(['twin','multi'],kind)
    const target=b.enemies[0]
    const gun=b.player.primary
    const fire=down=>{
      b.time+=dt
      primary(b,dt,{primary:down},{target})
    }
    for(let i=0;i<250&&!gun.echoes.length;i++)fire(true)
    assert.ok(gun.echoes.length,kind)
    const traces=gun.range?b.beams:b.shots
    const count={swarm:16,flak:22}[kind]??2
    assert.equal(traces.length,count,kind)
    assert.notEqual(traces[0].x,traces[1].x)
    if(!gun.range)close(traces[0].damage,gun.damage*.65)
    const loss=1000-target.hp
    for(let i=0;i<21;i++)fire(false)
    if(kind!=='salvo')assert.equal(traces.length,count,kind)
    for(let i=0;i<50;i++)fire(false)
    assert.equal(traces.length,kind==='salvo'?24:2*count,kind)
    assert.equal(gun.echoes.length,0)
    if(gun.range)close(1000-target.hp,1.5*loss)
    else close(traces.at(-1).damage,gun.damage*.65*.5)
  }
})

test('fan has its own timer, wings count whole volleys, echoes and extra channels do not advance them',()=>{
  const b=range(['wings','fan','twin','multi'],'flak'),g=b.player.primary
  for(let i=1;i<=5;i++){
    g.cooldown=0
    b.shots=[]
    b.time=i*.03
    primary(b,dt,{primary:true},{})
    assert.equal(g.volleys,i)
    assert.equal(b.shots.filter(s=>s.secondary).length,i===1||i===5?2:0)
    const direct=b.shots.filter(s=>s.course)
    assert.equal(direct.length,22)
    close(direct[0].damage,g.damage*.65*(i===5?1.6:1))
    if(i===5){
      const wings=b.shots.filter(s=>s.bend)
      assert.equal(wings.length,2)
      for(const wing of wings){
        const vx=wing.vx
        b.projectile(wing,dt)
        assert.ok(Math.abs(wing.vx)<Math.abs(vx))
      }
    }
  }
})

test('heavy and focus affect real impacts at range, including beams',()=>{
  for(const gun of ['rail','pulse','beam']){
    const b=range(['heavy','focus'],gun)
    const g=b.player.primary,base=range([],gun).player.primary
    const target=b.enemies[0]
    target.z=28
    close(g.cycle,base.cycle/.88)
    close(g.r,base.r*1.4)
    close(g.damage,base.damage*1.25)
    advance(b,gun==='rail'?54:1,{primary:true})
    if(gun==='pulse')advance(b,55)
    close(1000-target.hp,g.damage*1.35*(gun==='beam'?base.cycle:1))
    assert.ok(target.vz>0)
  }
})

test('turret bounce is finite and does not redirect hostile or course fire',()=>{
  const b=range(['reflect'])
  b.rocks=[{kind:'rock',x:0,z:4,r:1},{kind:'rock',x:0,z:-4,r:1}]
  for(const flags of [{mount:0},{course:true},{mount:0,friend:false}]){
    const s=shot({x:0,z:2},{...flags,r:.08,age:0,life:2})
    b.projectile(s,.05)
    if(!s.friend||s.course){assert.equal(s.life,0);continue}
    assert.ok(s.vz<0&&s.life>0)
    close(s.damage,7)
    b.projectile(s,.2)
    assert.equal(s.life,0)
  }
})

test('turret ricochet and chain hit a neighbour only once, isolated targets only lose shield',()=>{
  const b=range(['chain','ricochet','thermal','split'])
  const [e,other]=b.enemies
  e.shield=50
  b.damage(e,shot(e,{mount:0}))
  assert.equal(other.hp,979)
  assert.equal(other.burnUntil,undefined)
  assert.equal(b.shots.length,0)
  b.damage(e,shot(e,{mount:0}))
  assert.equal(other.hp,974)
  b.enemies=[e]
  b.time=1
  b.damage(e,shot(e,{mount:0}))
  close(e.shield,2.5)
  b.damage(e,shot(e,{mount:0,damage:2}))
  close(e.shield,.2)
  assert.equal(e.hp,1000)
})

test('solo ricochet scales the absorbed amount and cannot spill through the shield',()=>{
  const b=range(['ricochet']),[e]=b.enemies
  b.enemies=[e]
  e.shield=50
  b.damage(e,shot(e,{mount:0,shieldFactor:2}))
  close(e.shield,27)
  b.damage(e,shot(e,{mount:0,damage:26}))
  assert.equal(e.shield,0)
  assert.equal(e.hp,1000)
})

test('three fragments leave the hit ship, never hitting it again or generating more fragments',()=>{
  const b=range(['split']),[a,next]=b.enemies
  next.x=0
  next.z=21
  b.damage(a,shot(a,{mount:1}))
  assert.equal(b.shots.length,3)
  assert.ok(b.shots.every(s=>s.damage===2&&s.ignore===a&&s.secondary))
  advance(b,80)
  assert.equal(a.hp,990)
  assert.equal(next.hp,998)
  assert.equal(b.shots.length,0)
})

test('thermal refresh does not postpone ticks and cryo respects per-ship cooldown',()=>{
  const b=range(['thermal','cryo']),[e]=b.enemies
  b.damage(e,shot(e,{course:true}))
  advance(b,60)
  close(e.motionFactor,.65)
  b.damage(e,shot(e,{course:true}))
  advance(b,61)
  close(e.hp,975)
  advance(b,310)
  close(e.hp,965)
  assert.equal(e.motionFactor,1)
  assert.equal(e.burnUntil,undefined)
  b.damage(e,shot(e,{course:true}))
  advance(b,1)
  assert.equal(e.motionFactor,1)
  advance(b,180)
  b.damage(e,shot(e,{course:true}))
  advance(b,1)
  close(e.motionFactor,.65)
})

test('240 m field slows only hostile movement in range',()=>{
  const b=range(['field'])
  b.enemies[0].z=10
  advance(b,1)
  close(b.enemies[0].motionFactor,.85)
  close(b.enemies[1].motionFactor,1)
  for(const [x,friend,expected] of [[11,false,.7],[13,false,1],[11,true,1]]){
    const s={x,z:0,vx:0,vz:10,age:0,r:.1,life:1,friend,kind:'pulse'}
    b.projectile(s,.1)
    close(s.z,expected)
  }
})

test('glide cancels the first rock rebound, rush and belt alter actual turret fire',()=>{
  const b=range(['glide','rush','belt']),p=b.player
  const base=range().player
  close(p.turrets[0].cycle,base.turrets[0].cycle/1.4)
  advance(b,59,{boost:true})
  assert.equal(p.rushTime,0)
  advance(b,1,{boost:true,fire:true,az:20})
  assert.equal(p.rushTime,3)
  close(b.shots.find(s=>s.mount===0).damage,base.loadout.turrets[0].damage*.85*1.2)
  const rock={kind:'rock',x:p.x,z:p.z+3.5,r:1}
  p.vx=2;p.vz=8
  resolve(p,rock)
  assert.equal(p.glideTime,2)
  close(p.vx,2)
  close(p.vz,0)
  for(let i=0;i<370;i++)pilotDrive(p,dt,{})
  assert.equal(p.rushTime,0)
  assert.equal(p.glideTime,0)
  assert.ok(p.glideCooldown>0)
})
