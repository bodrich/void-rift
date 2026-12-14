import {test} from 'node:test'
import assert from 'node:assert/strict'
import {MAX_ENERGY,ENERGY_INTERVAL,energyStatus,restoreProfile,stateFrom,startChapter} from '../src/profile.js'
import {ROOMS,newRun,choose,offer,settle} from '../src/chapters.js'
import {chapterAction,missionInfo,panelContent} from '../src/ui.js'

const now=Date.now(),step=ENERGY_INTERVAL

test('legacy profiles start full, keep their saved run and spend independently',()=>{
  const run=newRun(0,42)
  const [a,b,c]=stateFrom({profiles:[{run},null,{energyFullAt:'invalid'}]}).profiles
  for(const p of [a,b,c])assert.deepEqual(energyStatus(p,now),{amount:MAX_ENERGY,seconds:0})
  assert.equal(startChapter(a,false,now),'resume')
  assert.deepEqual(a.run,run)
  assert.equal(startChapter(b,false,now),'started')
  assert.equal(energyStatus(b,now).amount,MAX_ENERGY-1)
  assert.equal(energyStatus(a,now).amount,MAX_ENERGY)
})

test('another start keeps partial charge, offline time refills to the cap without banking surplus',()=>{
  const p=restoreProfile()
  startChapter(p,false,now)
  startChapter(p,true,now+step/2)
  const saved=restoreProfile(JSON.parse(JSON.stringify(p)))
  assert.deepEqual(energyStatus(saved,now+step-1),{amount:MAX_ENERGY-2,seconds:1})
  assert.deepEqual(energyStatus(saved,now+step),{amount:MAX_ENERGY-1,seconds:step/1000})
  assert.deepEqual(energyStatus(saved,now+10*step),{amount:MAX_ENERGY,seconds:0})
  startChapter(saved,true,now+10*step)
  assert.equal(saved.energyFullAt,now+11*step)
})

test('locked chapters and unconfirmed changes preserve both the run and the energy',()=>{
  const p=restoreProfile({chapter:1,run:newRun(0,123)}),previous=p.run
  assert.equal(startChapter(p,true,now),'locked')
  p.best[0]=ROOMS
  assert.equal(startChapter(p,false,now),'restart')
  assert.equal(p.run,previous)
  assert.equal(p.energyFullAt,0)
  assert.equal(startChapter(p,true,now),'started')
  assert.equal(p.run.chapter,1)
  assert.equal(p.energyFullAt,now+step)
})

test('the last point buys the entire run, including saved cards and gate transitions',()=>{
  const p=restoreProfile()
  for(let i=0;i<MAX_ENERGY;i++)assert.equal(startChapter(p,true,now),'started')
  const run=p.run,deadline=p.energyFullAt
  assert.equal(startChapter(p,true,now),'empty')
  assert.equal(p.run,run)
  assert.equal(startChapter(p,false,now),'resume')
  settle(p,{run,room:1,end:'cleared',kills:2,player:{hp:1,max:1,x:0,z:0,angle:0}})
  const saved=restoreProfile(p)
  assert.equal(startChapter(saved,false,now),'resume')
  assert.ok(choose(saved.run,offer(saved.run)[0]))
  assert.ok(saved.run.gate)
  assert.equal(startChapter(saved,false,now),'resume')
  assert.equal(saved.energyFullAt,deadline)
  settle(saved,{run:saved.run,room:2,end:'lost',kills:0})
  assert.equal(startChapter(saved,true,now+step-1),'empty')
  assert.equal(saved.run,null)
  assert.equal(startChapter(saved,true,now+step),'started')
  assert.equal(saved.energyFullAt,deadline+step)
})

test('at zero only paid actions are disabled, including retry and next chapter',()=>{
  const state=stateFrom(),p=state.profiles[0]
  p.energyFullAt=now+MAX_ENERGY*step
  assert.match(missionInfo(p),/class="cta" disabled data-cost/)
  assert.match(missionInfo(p),/Нет энергии/)
  assert.doesNotMatch(missionInfo(p,true),/disabled|data-cost/)
  p.run=newRun(0)
  assert.match(missionInfo(p),/Продолжить/)
  assert.doesNotMatch(missionInfo(p),/class="cta" disabled/)
  assert.match(missionInfo(p),/data-action="new"[^>]*disabled/)
  assert.match(panelContent('restart',state),/data-action="confirm"[^>]*disabled/)
  for(const key of ['retry','next'])assert.match(chapterAction(p,key,'Вылет'),/disabled data-cost/)
})
