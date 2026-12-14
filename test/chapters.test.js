import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fullFit} from './loadout.js'
import {Controls} from '../src/bindings.js'
import {Battle} from '../src/battle.js'
import {CHAPTERS,ROOMS,GUARD_INTERVAL,MAX_LEVEL,ChapterBattle,choose,equipment,levelProgress,newRun,offer,reward,runLevel,settle} from '../src/chapters.js'
import {SAVE_KEY,available,restoreProfile,stateFrom,serializeState,upgrade} from '../src/profile.js'

const dt=1/120
const fresh=()=>{
  const p=restoreProfile()
  p.run=newRun(0,443)
  return p
}
const shot=(game,e)=>game.damage(e,{kind:'pulse',x:e.x,z:e.z,damage:2*(e.max+e.shield),friend:true})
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

test('only enemies use the new split, and only damage beyond their shield reaches the hull',()=>{
  const stats=e=>[e.hp,e.max,e.shield,e.shieldMax]
  const b=new ChapterBattle(fresh()),e=b.enemies[0]
  assert.deepEqual(stats(b.player),[180,180,0,0])
  const equipped=new ChapterBattle({...fresh(),fit:fullFit()})
  assert.deepEqual(stats(equipped.player),[180,180,100,100])
  assert.deepEqual(stats(e),[42,42,168,168])
  const hit=damage=>b.damage(e,{kind:'pulse',x:e.x,z:e.z,damage,friend:true})
  hit(166)
  assert.deepEqual(stats(e),[42,42,2,168])
  hit(3)
  assert.deepEqual(stats(e),[41,42,0,168])
  hit(41)
  assert.equal(b.kills,1)
})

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

function checkBossPhases(b,spec){
  const boss=b.flagship
  assert.equal(b.leaderName,spec.name)
  assert.ok(boss.z<b.player.z&&!b.blocked(b.player,boss))
  for(const phase of spec.phases){
    const count=b.enemies.length,pattern=boss.pattern
    const threshold=Math.floor((boss.max+boss.shieldMax)*phase.at)
    boss.hp=Math.min(boss.max,threshold+1)
    boss.shield=threshold+1-boss.hp
    b.step(dt)
    assert.equal(boss.pattern,pattern)
    assert.equal(b.enemies.length,count)
    assert.equal(boss.hp+boss.shield,threshold+1)
    b.damage(boss,{kind:'pulse',x:boss.x,z:boss.z,damage:1,friend:true,secondary:true})
    const remaining=boss.shield+spec.shield*(phase.shield??0)
    b.step(dt)
    assert.equal(boss.pattern,phase.pattern)
    assert.equal(boss.shield,remaining)
    const expected=count+(phase.support?.length??0)
    assert.equal(b.enemies.length,expected)
    b.step(dt)
    assert.equal(boss.shield,remaining)
    assert.equal(b.enemies.length,expected)
    assert.equal(b.flagship,boss)
  }
  assert.equal(b.phases.length,0)
}

const levelWaves=[1,2,4,5,7,8,10,11,13,14]
const bossDrops=[[3,'turret'],[6,'shield'],[9,'gun'],[12,'repair']]

for(const escorts of [true,false]){
  test('15 waves, four bonus choices and one payment per battle '+(escorts?'with all boss phases':'with instant boss kills'),()=>{
    const p=restoreProfile()
    assert.equal(MAX_LEVEL,levelWaves.length)
    assert.equal(ROOMS,15)
    assert.equal(GUARD_INTERVAL,3)
    for(const [chapter,map] of CHAPTERS.entries()){
      assert.equal(p.chapter,chapter)
      assert.ok(available(p,chapter))
      assert.equal(map.rooms.length,ROOMS)
      assert.equal(available(p,chapter+1),false)
      const r=p.run=newRun(chapter,252)
      assert.equal(runLevel(r),0)
      const levels=[],bonuses=[]
      for(let i=1;i<=ROOMS;i++){
        const b=new ChapterBattle(p)
        assert.equal(b.player.ship,'frigate')
        assert.equal(b.wave,i)
        assert.equal(b.waveCount,ROOMS)
        assert.equal(b.system,map.system)
        assert.equal(!!b.flagship,i%GUARD_INTERVAL===0)
        assert.ok(b.enemies.length>0)
        if(b.flagship){
          const spec=map.bosses[i/GUARD_INTERVAL-1]
          assert.equal(b.flagship.superboss,i===ROOMS)
          assert.equal(b.flagship.projectId,spec.projectId)
          if(escorts)checkBossPhases(b,spec)
        }
        const xp=b.enemies.reduce((n,e)=>n+e.xp,0),startXP=r.xp
        finish(b)
        assert.equal(b.xp,xp)
        assert.equal(b.end,i===ROOMS?'won':'cleared')
        const before=p.credits,previous=runLevel(r)
        assert.equal(settle(p,b),reward(chapter,i))
        assert.equal(settle(p,b),0)
        assert.equal(p.credits,before+reward(chapter,i))
        assert.equal(p.best[chapter],i)
        assert.equal(r.xp,startXP+xp)
        if(i===ROOMS){
          assert.equal(p.run,null)
          assert.equal(r.picks.length,MAX_LEVEL+4)
          assert.equal(r.pending,false)
          assert.equal(runLevel(r),MAX_LEVEL)
          assert.equal(p.cleared,chapter+1)
          assert.deepEqual(r.loot.slice(0,bossDrops.length).map(m=>[m.wave,m.type]),bossDrops)
          assert.deepEqual(r.loot.slice(bossDrops.length),b.loot)
          break
        }
        assert.equal(p.cleared,chapter)
        const level=runLevel(r)
        if(level>previous){
          assert.equal(level,previous+1)
          assert.ok(r.pending)
          levels.push(i)
        }else if(r.pending)bonuses.push(i)
        if(r.pending){
          assert.equal(r.room,i)
          assert.throws(()=>new ChapterBattle(p),/усиление/)
          const options=offer(r)
          assert.equal(new Set(options).size,3)
          assert.deepEqual(options,offer(r))
          assert.equal(choose(r,'unknown'),false)
          assert.ok(choose(r,options[0]))
        }
        assert.equal(choose(r,offer(r)[0]),false)
        assert.equal(r.room,i+1)
        assert.equal(r.picks.length,level+Math.floor(i/GUARD_INTERVAL))
        assert.equal(restoreProfile(p).run,null)
        crossGate(p)
      }
      assert.deepEqual(levels,levelWaves)
      assert.deepEqual(bonuses,[3,6,9,12])
      assert.equal(r.earned,[2536,3087,3634][chapter])
    }
    assert.deepEqual(p.best,[15,15,15])
    assert.equal(p.chapter,2)
  })
}

test('live XP counts each ship once, carries over on clear and stops at the level cap',()=>{
  const p=fresh(),b=new ChapterBattle(p)
  assert.deepEqual(levelProgress(p.run),{level:0,current:0,needed:6})
  shot(b,b.enemies[0])
  shot(b,b.enemies[0])
  assert.equal(b.xp,3)
  assert.deepEqual(levelProgress(p.run,b.xp),{level:0,current:3,needed:6})
  assert.equal(p.run.xp,0)
  finish(b)
  settle(p,b)
  const [first,second,third,fourth]=CHAPTERS[0].levels
  assert.deepEqual(levelProgress(p.run),{level:1,current:0,needed:second-first})
  const run={...p.run,xp:third+1}
  assert.deepEqual(levelProgress(run),{level:3,current:1,needed:fourth-third})
  assert.deepEqual(levelProgress({...run,xp:5000}),{level:MAX_LEVEL,current:0,needed:0})
})

test('old and new saves discard the live run in every slot, even on a card or at a gate',()=>{
  const state=stateFrom()
  for(const [i,p] of state.profiles.entries()){
    p.run=newRun(0,i)
    if(i>0){
      const b=new ChapterBattle(p)
      finish(b)
      settle(p,b)
      if(i===2)assert.ok(choose(p.run,offer(p.run)[0]))
    }
  }
  const before=structuredClone(state)
  const raw=JSON.parse(serializeState(state))
  assert.deepEqual(state,before)
  for(const profile of raw.profiles)assert.equal('run' in profile,false)
  for(const saved of [state,raw]){
    const restored=stateFrom(saved)
    for(const [i,p] of restored.profiles.entries()){
      assert.deepEqual(p,{...before.profiles[i],run:null})
    }
  }
})

test('the shorter campaign starts in a separate save and only full chapters unlock the next one',()=>{
  assert.notEqual(SAVE_KEY,'void-rift-runs-v1')
  const p=restoreProfile({best:[14,15,15],cleared:3})
  assert.deepEqual(p.best,[14,0,0])
  assert.equal(available(p,1),false)
  const done=restoreProfile({best:[15,15,3]})
  assert.equal(done.cleared,2)
  assert.ok(available(done,2))
  assert.deepEqual(restoreProfile(done),done)
  assert.deepEqual(restoreProfile({best:[16,15,15]}).best,[0,0,0])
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

test('legacy ship choices migrate to Vector and keep loadout, credits and unlocked chapters only',()=>{
  for(const ship of [1,2]){
    const previous=fresh()
    delete previous.cleared
    previous.best=[15,15,3]
    previous.chapter=2
    previous.ship=ship
    previous.run={...newRun(2,723),room:2,picks:['charge'],earned:40,health:.73}
    assert.ok(upgrade(previous,'port','damageLevel'))
    const restored=restoreProfile(JSON.parse(JSON.stringify(previous)))
    assert.equal(restored.ship,0)
    assert.equal(equipment(restored).ship,'frigate')
    assert.ok(available(restored,2))
    assert.equal(restored.credits,previous.credits)
    assert.equal(restored.run,null)
    assert.deepEqual(restored.fit,previous.fit)
    assert.deepEqual(restored.best,previous.best)
  }
})
