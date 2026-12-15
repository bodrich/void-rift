import {test} from 'node:test'
import assert from 'node:assert/strict'
import {MODULE_MAX,install,itemFor,merge,remove,tracks,trainingFit,tune} from '../src/equipment.js'
import {CHAPTERS,ROOMS,newRun} from '../src/chapters.js'
import {stateFrom,startChapter,upgrade} from '../src/profile.js'
import {itemPower,shipPower,previewPower} from '../src/power.js'
import {home,missionInfo,mergeScreen,panelContent} from '../src/ui.js'

test('power comes from the fitted ship, independent of loot, temporary bonuses and profile progress',()=>{
  const state=stateFrom(),p=state.profiles[0]
  const starter=shipPower(p.fit)
  assert.equal(starter.total,1000)
  assert.equal(starter.hull,360)
  assert.equal(starter.slots.port,400)
  assert.equal(starter.slots.engine,240)
  p.fit.inventory.gatling=3
  assert.ok(tune(p.fit,'gatling','damageLevel',3))
  assert.ok(merge(p.fit,'gatling'))
  p.run={...newRun(0),room:2,kills:2,health:.1,picks:['doubleDamage']}
  p.credits=9000
  assert.deepEqual(shipPower(p.fit),starter)
  assert.ok(install(p.fit,'gun','gatling-1'))
  const fitted=shipPower(p.fit)
  assert.equal(fitted.total,starter.total+fitted.slots.gun)
  assert.ok(fitted.slots.gun>600)
  const saved=stateFrom(JSON.parse(JSON.stringify(state)))
  assert.deepEqual(shipPower(saved.profiles[0].fit),fitted)
  assert.deepEqual(shipPower(saved.profiles[1].fit),starter)
  assert.ok(remove(p.fit,'gun'))
  assert.deepEqual(shipPower(p.fit),starter)
})

test('every upgrade increases power at every equipment tier, including the fastest turret',()=>{
  const fit=trainingFit(stateFrom().profiles[0].fit)
  for(const id of Object.keys(fit.inventory)){
    for(const key of tracks(itemFor(fit,id))){
      let gear=itemFor(fit,id)
      for(let rank=2;rank<=MODULE_MAX;rank++){
        assert.ok(tune(fit,id,key,rank))
        const next=itemFor(fit,id)
        if(key==='rateLevel')assert.ok(next.interval>0&&next.interval<gear.interval)
        if(key==='delayLevel')assert.ok(next.delay>0&&next.delay<gear.delay)
        assert.ok(itemPower(next)>itemPower(gear),id+' '+key+' '+rank)
        gear=next
      }
      tune(fit,id,key,1)
    }
  }
  assert.equal(itemPower(null),0)
})

test('the hangar previews the last paid level and disables the finished track',()=>{
  const state=stateFrom(),p=state.profiles[0]
  p.credits=30000
  tune(p.fit,'bullet-0','rateLevel',99)
  const before=home(state,'bay','port')
  assert.match(before,/99 → 100/)
  assert.match(before,/14\s850 CR/)
  assert.ok(upgrade(p,'port','rateLevel'))
  const after=home(state,'bay','port')
  assert.match(after,/data-action="upgrade:rateLevel"[^>]*disabled>.*<span>100<\/span>\s*<strong>Макс\.<\/strong>/)
  assert.doesNotMatch(after,/undefined|NaN|Infinity/)
})

test('hangar previews count all affected turrets and never spend copies or credits',()=>{
  const state=stateFrom(),p=state.profiles[0],fit=p.fit
  fit.inventory['bullet-0']=3
  assert.ok(install(fit,'starboard','bullet-0'))
  assert.ok(install(fit,'aft','bullet-0'))
  const before=structuredClone(p),initial=shipPower(fit).total
  assert.match(home(state,'bay','aft'),/Мощность \+144/)
  assert.deepEqual(p,before)
  assert.ok(upgrade(p,'port','damageLevel'))
  assert.equal(shipPower(fit).total,initial+144)

  const upgraded=structuredClone(fit)
  const change=previewPower(fit,f=>merge(f,'bullet-0','port'))
  assert.ok(change<0)
  assert.ok(mergeScreen(fit,'bullet-0','port').includes('Мощность −'+Math.abs(change)))
  assert.deepEqual(fit,upgraded)
  assert.ok(merge(fit,'bullet-0','port'))
  const result=shipPower(fit)
  assert.equal(result.total,initial+144+change)
  assert.equal(result.slots.starboard+result.slots.aft,0)
  assert.equal(result.total,result.hull+Object.values(result.slots).reduce((a,b)=>a+b))
})

test('power is visible across menus and recommendations never block an unlocked chapter',()=>{
  const state=stateFrom(),p=state.profiles[0]
  for(const mode of ['campaign','bay','arena']){
    assert.match(home(state,mode,'port'),/Мощность<\/small><b>1\s000/)
  }
  assert.match(panelContent('power',state),/Корпус[\s\S]*360/)
  assert.doesNotMatch(missionInfo(p,true),/recommended/)
  p.chapter=CHAPTERS.length-1
  assert.match(missionInfo(p),/class="recommended below"/)
  assert.equal(startChapter(p),'locked')
  p.best.fill(ROOMS)
  assert.doesNotMatch(missionInfo(p),/class="cta" disabled/)
  assert.equal(startChapter(p),'started')
})
