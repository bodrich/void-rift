import {test} from 'node:test'
import assert from 'node:assert/strict'
import {SLOTS,CATALOG,defaultLoadout,createFit,fits,cargo,itemFor,install,resolveLoadout,tune} from '../src/equipment.js'

const slot=key=>SLOTS.find(item=>item.key===key)
const ids=fit=>[...Object.values(fit.installed),...cargo(fit).map(item=>item.id)].sort()

test('the frigate has seven occupied sockets and a unique cargo entry for every spare',()=>{
  const fit=createFit(),equipment=defaultLoadout()
  assert.equal(Object.keys(fit.installed).length,7)
  assert.deepEqual(equipment.turrets.map(t=>t.size),['L','L','L'])
  assert.equal(equipment.shield.size,'L')
  assert.equal(equipment.engine.size,'M')
  assert.equal(equipment.repair.size,'L')
  assert.equal(new Set(ids(fit)).size,CATALOG.length)
  for(const item of CATALOG){
    assert.ok(['S','M','L'].includes(item.size))
    assert.ok(SLOTS.some(slot=>fits(slot,item)))
  }
  assert.equal(cargo(fit).length,21)
  assert.equal(cargo(fit,slot('gun')).length,10)
  assert.equal(cargo(fit,slot('aft')).length,6)
})

test('slot and size constraints prevent incompatible or duplicate installations',()=>{
  const fit=createFit(),before=structuredClone(fit)
  assert.equal(install(fit,'port','gatling'),false)
  assert.equal(install(fit,'aft',fit.installed.port),false)
  assert.equal(install(fit,'shield','octa'),false)
  assert.equal(install(fit,'missing','rail'),false)
  assert.equal(install(fit,'repair','missing'),false)
  assert.deepEqual(fit,before)
  assert.equal(fits(slot('shield'),{type:'shield',size:'M'}),false)
  assert.equal(fits({...slot('gun'),size:'S'},itemFor(fit,'flak')),false)
  assert.equal(fits({...slot('gun'),size:'M'},itemFor(fit,'gatling')),true)
  assert.equal(fits(slot('gun'),{type:'gun',size:'XL'}),false)
})

test('all eleven course weapons can be mounted, one at a time, with cargo conserved',()=>{
  const fit=createFit(),all=ids(fit)
  const options=cargo(fit,slot('gun')).concat(itemFor(fit,fit.installed.gun))
  for(const item of options){
    assert.equal(install(fit,'gun',item.id),true)
    assert.deepEqual(resolveLoadout(fit).gun,item)
    assert.deepEqual(ids(fit),all)
    assert.equal(cargo(fit,slot('gun')).length,10)
  }
  assert.equal(options.filter(g=>g.heavy).length,6)
  assert.equal(new Set(options.map(g=>g.kind)).size,11)
})

test('damage and fire rate can change independently, stay with each turret and survive save / restore',()=>{
  const fit=createFit(),id=fit.installed.port,base=itemFor(fit,id)
  assert.ok(tune(fit,id,'damageLevel',2))
  const power=itemFor(fit,id)
  assert.ok(power.damage>base.damage)
  assert.equal(power.interval,base.interval)
  assert.ok(tune(fit,id,'rateLevel',3))
  const tuned=itemFor(fit,id)
  assert.equal(tuned.damage,power.damage)
  assert.ok(tuned.interval<base.interval)
  assert.ok(install(fit,'port','missile-2'))
  assert.equal(resolveLoadout(fit).turrets[0].level,1)
  assert.deepEqual(cargo(fit).find(item=>item.id===id),tuned)
  const restored=createFit(JSON.parse(JSON.stringify(fit)))
  assert.ok(install(restored,'aft',id))
  assert.deepEqual(resolveLoadout(restored).turrets[2],tuned)
  assert.equal(defaultLoadout().turrets[0].level,1)
})

test('engine, shield and repair levels affect the actual stats exposed to battle',()=>{
  const fit=createFit(),base=resolveLoadout(fit)
  for(const key of ['shield','engine','repair'])assert.ok(tune(fit,fit.installed[key],'level',3))
  const raised=resolveLoadout(fit)
  assert.ok(raised.engine.thrust>base.engine.thrust)
  assert.ok(raised.engine.speed>base.engine.speed)
  assert.ok(raised.engine.handling>base.engine.handling)
  assert.ok(raised.shield.regen>base.shield.regen)
  assert.ok(raised.shield.capacity>base.shield.capacity)
  assert.ok(raised.repair.regen>base.repair.regen)
  const options=type=>CATALOG.filter(item=>item.type===type)
  assert.deepEqual(options('engine').map(e=>e.nozzles),[2,4,8])
  assert.equal(new Set(options('shield').map(e=>e.kind)).size,3)
  assert.equal(new Set(options('turret').filter(t=>t.kind==='laser').map(t=>t.color)).size,3)
})

test('invalid saves cannot inject stats, duplicate items or bypass level limits',()=>{
  const fit=createFit()
  fit.installed.port=fit.installed.aft
  fit.upgrades.quad={level:99,speed:Infinity,name:'<injected>'}
  fit.upgrades.gatling={level:3}
  fit.upgrades['laser-0']={damageLevel:-2,rateLevel:2.5}
  assert.deepEqual(createFit(fit),createFit())
  assert.deepEqual(createFit({installed:{gun:'beam'}}),createFit())
  for(const value of [0,4,-1,2.4,'2',null,NaN])assert.equal(tune(fit,'quad','level',value),false)
  assert.equal(tune(fit,'laser-0','level',3),false)
  assert.equal(tune(fit,'gatling','rateLevel',3),false)
  assert.equal(tune(fit,'missing','damageLevel',3),false)
})
