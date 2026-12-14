import {test} from 'node:test'
import assert from 'node:assert/strict'
import {MAX_ENERGY,ENERGY_INTERVAL,energyStatus,restoreProfile,stateFrom,startChapter} from '../src/profile.js'
import {ROOMS,newRun,choose,offer,settle} from '../src/chapters.js'
import {chapterAction,missionInfo} from '../src/ui.js'

const now=Date.now(),step=ENERGY_INTERVAL

test('legacy profiles discard checkpoints, start full and spend independently',()=>{
  const run={...newRun(0,42),room:9,health:.5,picks:['hull']}
  const [a,b,c]=stateFrom({profiles:[{run},null,{energyFullAt:'invalid'}]}).profiles
  for(const p of [a,b,c])assert.deepEqual(energyStatus(p,now),{amount:MAX_ENERGY,seconds:0})
  assert.equal(a.run,null)
  assert.equal(startChapter(a,now),'started')
  assert.deepEqual(a.run,newRun(0,a.run.seed))
  assert.equal(energyStatus(a,now).amount,MAX_ENERGY-1)
  assert.equal(energyStatus(b,now).amount,MAX_ENERGY)
})

test('another start keeps partial charge, offline time refills to the cap without banking surplus',()=>{
  const p=restoreProfile()
  startChapter(p,now)
  const old=p.run
  Object.assign(old,{room:25,pending:true,picks:['speed'],xp:450})
  assert.equal(startChapter(p,now+step/2),'started')
  assert.notEqual(p.run,old)
  assert.deepEqual(p.run,newRun(0,p.run.seed))
  const saved=restoreProfile(JSON.parse(JSON.stringify(p)))
  assert.equal(saved.run,null)
  assert.deepEqual(energyStatus(saved,now+step-1),{amount:MAX_ENERGY-2,seconds:1})
  assert.deepEqual(energyStatus(saved,now+step),{amount:MAX_ENERGY-1,seconds:step/1000})
  assert.deepEqual(energyStatus(saved,now+10*step),{amount:MAX_ENERGY,seconds:0})
  startChapter(saved,now+10*step)
  assert.equal(saved.energyFullAt,now+11*step)
})

test('previewing a locked chapter preserves the active run and consumes no energy',()=>{
  const p=restoreProfile({chapter:1})
  const active=p.run=newRun(0,123)
  assert.equal(startChapter(p,now),'locked')
  assert.equal(p.run,active)
  assert.deepEqual(p.run,newRun(0,123))
  assert.equal(p.energyFullAt,0)
  p.best[0]=ROOMS
  assert.equal(startChapter(p,now),'started')
  assert.equal(p.run.chapter,1)
  assert.equal(p.energyFullAt,now+step)
})

test('the last energy point covers cards and gates but never buys another run',()=>{
  const p=restoreProfile()
  for(let i=0;i<MAX_ENERGY;i++)assert.equal(startChapter(p,now),'started')
  const run=p.run,deadline=p.energyFullAt
  assert.equal(startChapter(p,now),'empty')
  assert.equal(p.run,run)
  settle(p,{run,room:1,end:'cleared',kills:2,xp:6,player:{hp:1,max:1,x:0,z:0,angle:0}})
  assert.ok(choose(run,offer(run)[0]))
  assert.ok(run.gate)
  assert.equal(p.energyFullAt,deadline)
  const saved=restoreProfile(p)
  assert.equal(saved.run,null)
  assert.equal(startChapter(saved,now),'empty')
  delete run.gate
  settle(p,{run,room:2,end:'lost',kills:0,xp:0})
  assert.equal(startChapter(p,now+step-1),'empty')
  assert.equal(p.run,null)
  assert.equal(startChapter(p,now+step),'started')
  assert.equal(p.energyFullAt,deadline+step)
  assert.equal(p.run.room,1)
})

test('at zero only paid actions are disabled, including retry and next chapter',()=>{
  const state=stateFrom(),p=state.profiles[0]
  p.energyFullAt=now+MAX_ENERGY*step
  assert.match(missionInfo(p),/class="cta" disabled data-cost/)
  assert.match(missionInfo(p),/Нет энергии/)
  assert.doesNotMatch(missionInfo(p,true),/disabled|data-cost/)
  p.run=newRun(0)
  assert.doesNotMatch(missionInfo(p),/Продолжить|data-action="new"/)
  assert.match(missionInfo(p),/class="cta" disabled/)
  for(const key of ['retry','next'])assert.match(chapterAction(p,key,'Вылет'),/disabled data-cost/)
})
