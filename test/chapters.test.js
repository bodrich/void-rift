import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fullFit} from './loadout.js'
import {Controls} from '../src/bindings.js'
import {Battle} from '../src/battle.js'
import {CHAPTERS,ROOMS,MAX_LEVEL,ChapterBattle,choose,equipment,levelProgress,newRun,offer,reward,runLevel,settle} from '../src/chapters.js'
import {available,restoreProfile,stateFrom,upgrade} from '../src/profile.js'

const dt=1/120
const fresh=()=>{
  const p=restoreProfile()
  p.run=newRun(0,443)
  return p
}
const shot=(game,e)=>game.damage(e,{kind:'pulse',x:e.x,z:e.z,damage:5000,friend:true})
const finish=game=>{
  for(const e of game.enemies)shot(game,e)
  game.step(dt)
}
function crossGate(p){
  const before=structuredClone(p.fit)
  const b=new ChapterBattle(p)
  assert.equal(b.gate.phase,'approach')
  Object.assign(b.player,{x:b.gate.x,z:b.gate.z})
  for(let i=0;i<240&&p.run.gate;i++)b.step(dt)
  assert.equal(b.gate.phase,'crossed')
  assert.equal(settle(p,b),0)
  assert.deepEqual(p.fit,before)
}

test('LMB fires exactly both side turrets and the aft turret, Space only the fixed gun',()=>{
  for(const [codes,expected] of [
    [[],[]],[['Mouse2'],[]],[['Mouse0'],['pulse','pulse','missile']],
    [['Space'],['gatling']],[['Mouse0','Space'],['pulse','pulse','missile','gatling']]
  ]){
    const controls=new Controls(),b=new ChapterBattle({...fresh(),fit:fullFit()})
    for(const code of codes)controls.start(code)
    const {angle}=b.player
    b.step(dt,{...controls.sample(),ax:Math.sin(angle)*18,az:Math.cos(angle)*18})
    assert.deepEqual(b.shots.map(s=>s.kind),expected,codes.join('+'))
  }
})

test('taps are latched once, held triggers release independently and pause clears both',()=>{
  const c=new Controls()
  assert.equal(c.start('Mouse2'),false)
  c.start('Mouse0')
  c.release('Mouse0')
  assert.equal(c.sample().fire,true)
  assert.equal(c.sample().fire,false)
  c.start('Space')
  c.start('Mouse0')
  c.sample()
  c.release('Mouse0')
  assert.equal(c.sample().fire,false)
  assert.equal(c.sample().primary,true)
  c.start('Mouse0')
  c.sample()
  c.release('Space')
  assert.equal(c.sample().fire,true)
  assert.equal(c.sample().primary,false)
  c.clear()
  assert.equal(c.sample().fire||c.sample().primary,false)
})

test('stopping and aiming never cause an uncommanded shot',()=>{
  const b=new ChapterBattle(fresh()),c=new Controls()
  c.start('KeyW')
  for(let i=0;i<200;i++){
    if(i===45){c.release('KeyW');c.start('KeyX')}
    if(i===115)c.release('KeyX')
    b.step(dt,{...c.sample(),target:b.enemies[0]})
    assert.ok(!b.shots.some(s=>s.friend))
  }
  assert.equal(Math.hypot(b.player.vx,b.player.vz),0)
})

test('each chapter grants eight levels by wave 13–14, plus choices at 5 and 10, crediting each battle once',()=>{
  let p=restoreProfile()
  assert.equal(MAX_LEVEL,8)
  for(const [chapter,map] of CHAPTERS.entries()){
    assert.equal(p.chapter,chapter)
    assert.equal(available(p,chapter),true)
    assert.equal(map.rooms.length,ROOMS)
    if(chapter<2)assert.equal(available(p,chapter+1),false)
    p.run=newRun(chapter,252)
    assert.equal(runLevel(p.run),0)
    const levels=[],bonuses=[]
    for(let i=1;i<=ROOMS;i++){
      const b=new ChapterBattle(p)
      assert.equal(b.player.ship,'frigate')
      assert.equal(b.wave,i)
      assert.equal(b.system,map.system)
      assert.equal(!!b.flagship,i%5===0)
      assert.ok(b.enemies.length>0)
      for(let j=0;j<20;j++)b.step(dt,{fire:false,primary:false})
      finish(b)
      assert.equal(b.end,i===ROOMS?'won':'cleared')
      const before=p.credits,previous=runLevel(p.run)
      assert.equal(settle(p,b),reward(chapter,i))
      assert.equal(settle(p,b),0)
      assert.equal(p.credits,before+reward(chapter,i))
      assert.equal(p.best[chapter],i)
      if(i===ROOMS){
        assert.equal(p.run,null)
        assert.equal(b.run.picks.length,10)
        assert.equal(b.run.pending,false)
        assert.equal(runLevel(b.run),8)
        break
      }
      const level=runLevel(p.run)
      if(level>previous){
        assert.equal(level,previous+1)
        assert.ok(p.run.pending)
        levels.push(i)
      }else if(p.run.pending)bonuses.push(i)
      const saved=p.run
      p=restoreProfile(JSON.parse(JSON.stringify(p)))
      assert.deepEqual(p.run,saved)
      if(p.run.pending){
        assert.equal(p.run.room,i)
        assert.throws(()=>new ChapterBattle(p),/усиление/)
        const options=offer(p.run)
        assert.equal(new Set(options).size,3)
        assert.deepEqual(options,offer(saved))
        assert.equal(choose(p.run,'unknown'),false)
        assert.ok(choose(p.run,options[0]))
      }
      assert.equal(choose(p.run,offer(p.run)[0]),false)
      assert.equal(p.run.room,i+1)
      assert.equal(p.run.picks.length,level+Math.floor(i/5))
      assert.deepEqual(restoreProfile(p).run,p.run)
      crossGate(p)
    }
    assert.equal(levels.length,8)
    assert.equal(levels[0],1)
    assert.ok([13,14].includes(levels.at(-1)))
    assert.deepEqual(bonuses,[5,10])
  }
  assert.deepEqual(p.best,[15,15,15])
  assert.equal(p.chapter,2)
})

test('live XP is provisional, carries over on clear and stops at level eight',()=>{
  const p=fresh(),b=new ChapterBattle(p)
  assert.deepEqual(levelProgress(p.run),{level:0,current:0,needed:2})
  shot(b,b.enemies[0])
  assert.deepEqual(levelProgress(p.run,b.kills),{level:0,current:1,needed:2})
  assert.deepEqual(levelProgress(restoreProfile(p).run),{level:0,current:0,needed:2})
  finish(b)
  settle(p,b)
  assert.deepEqual(levelProgress(p.run),{level:1,current:0,needed:3})
  const run={...p.run,kills:11}
  assert.deepEqual(levelProgress(run),{level:3,current:1,needed:5})
  assert.deepEqual(levelProgress({...run,kills:100}),{level:8,current:0,needed:0})
})

test('legacy extra cards survive automatic transitions, missing earned cards are rejected',()=>{
  const p=fresh()
  Object.assign(p.run,{room:8,kills:20,picks:Array(7).fill('charge'),health:.5})
  for(const room of [8,9,10,11]){
    const b=new ChapterBattle(p)
    assert.equal(b.room,room)
    finish(b)
    settle(p,b)
    if(p.run.pending)choose(p.run,offer(p.run)[0])
    crossGate(p)
    assert.deepEqual(restoreProfile(p).run,p.run)
  }
  assert.equal(p.run.room,12)
  assert.equal(p.run.picks.length,10)
  assert.ok(p.run.health>.67)
  assert.equal(restoreProfile({run:{...p.run,picks:[]}}).run,null)
})

test('boss thresholds trigger escorts or a shield recharge exactly once per phase',()=>{
  for(const chapter of [0,1,2]){
    const p=fresh()
    Object.assign(p.run,{chapter,room:ROOMS})
    const b=new ChapterBattle(p),boss=b.flagship
    const before=b.enemies.length
    assert.equal(b.leaderName,CHAPTERS[chapter].boss)
    assert.ok(boss.z<b.player.z&&!b.blocked(b.player,boss))
    boss.hp=1
    boss.shield=0
    b.step(dt)
    if(chapter===1)assert.equal(boss.shield,boss.shieldMax)
    else assert.equal(b.enemies.length,before+2)
    boss.shield=0
    b.step(dt)
    assert.equal(b.flagship,boss)
    assert.equal(b.phases.length,0)
    assert.equal(boss.shield,chapter===1?boss.shieldMax:0)
    assert.equal(b.enemies.length,before+[2,0,4][chapter])
    boss.shield=0
    b.step(dt)
    assert.equal(boss.shield,0)
    assert.equal(b.enemies.length,before+[2,0,4][chapter])
  }
})

test('loss drops temporary perks only, training cannot settle a campaign run',()=>{
  const p=fresh()
  assert.ok(upgrade(p,'port','damageLevel'))
  assert.equal(p.credits,150)
  assert.equal(upgrade(p,'port','damageLevel'),false)
  assert.equal(upgrade(p,'gun','damageLevel'),false)
  const b=new ChapterBattle(p)
  finish(b)
  settle(p,b)
  assert.ok(choose(p.run,offer(p.run)[0]))
  const trial=new Battle()
  trial.end='lost'
  assert.equal(settle(p,trial),0)
  crossGate(p)
  const loss=new ChapterBattle(p)
  shot(loss,loss.player)
  loss.step(dt)
  assert.equal(loss.end,'lost')
  settle(p,loss)
  assert.equal(p.run,null)
  assert.deepEqual(p.best,[1,0,0])
  assert.equal(p.credits,150+reward(0,1))
  assert.equal(equipment(restoreProfile(p)).turrets[0].damageLevel,2)
})

test('low health does not add a retired repair card and upgrades keep the current HP fraction',()=>{
  const p=fresh(),r=p.run
  r.health=.31
  r.pending=true
  assert.equal(offer(r).includes('repair'),false)
  assert.equal(choose(r,'repair'),false)
  assert.equal(r.health,.31)
  Object.assign(r,{pending:false,room:6,picks:['charge','hull','speed','doubleHull','doubleDamage']})
  const boosted=new ChapterBattle(p).player,base=new ChapterBattle(fresh()).player
  assert.equal(boosted.loadout.turrets[0].damage,base.loadout.turrets[0].damage*2.1)
  assert.equal(boosted.max,Math.round(base.max*2.1))
  assert.equal(boosted.boostMax,base.boostMax)
  assert.equal(boosted.shieldMax,base.shieldMax)
  assert.equal(boosted.hp,Math.ceil(boosted.max*r.health))
})

test('isolated profile slots reject invalid chapter, ship and run data',()=>{
  const state=stateFrom({index:99,profiles:[{best:[1,15,15],ship:2,run:newRun(1)},null,{run:{...newRun(0),picks:['invalid']}}]})
  assert.equal(state.index,0)
  assert.equal(state.profiles[0].ship,0)
  assert.deepEqual(state.profiles[0].best,[1,0,0])
  assert.ok(state.profiles.every(p=>p.run===null))
  state.profiles[0].fit.installed.engine='twin'
  assert.equal(state.profiles[1].fit.installed.engine,'quad')
})

test('legacy ship choices migrate to Vector without losing loadout, credits or the current run',()=>{
  for(const ship of [1,2]){
    const previous=fresh()
    previous.best=[15,15,3]
    previous.chapter=2
    previous.ship=ship
    previous.run={...newRun(2,723),room:2,picks:['charge'],earned:40,health:.73}
    assert.ok(upgrade(previous,'port','damageLevel'))
    const restored=restoreProfile(JSON.parse(JSON.stringify(previous)))
    assert.equal(restored.ship,0)
    assert.equal(equipment(restored).ship,'frigate')
    assert.equal(new ChapterBattle(restored).player.ship,'frigate')
    assert.equal(restored.credits,previous.credits)
    assert.deepEqual(restored.run,previous.run)
    assert.deepEqual(restored.fit,previous.fit)
    assert.deepEqual(restored.best,previous.best)
  }
})
