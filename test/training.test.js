import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Battle,RADIUS,WAVES,WAVE_SIZE} from '../src/battle.js'
import {equipment,newRun,settle} from '../src/chapters.js'
import {SLOTS,LEVELS,trainingCatalog,trainingFit,install,remove,tune,itemFor} from '../src/equipment.js'
import {stateFrom} from '../src/profile.js'
import {home,panelContent} from '../src/ui.js'

test('training exposes every level of the seven available models, independently of ownership',()=>{
  const p=stateFrom().profiles[0],before=structuredClone(p)
  const fit=trainingFit(p.fit),models=new Set()
  for(const slot of SLOTS){
    for(const model of trainingCatalog(slot)){
      models.add(model.kind)
      assert.equal(model.ids.length,LEVELS.length)
      for(const [i,id] of model.ids.entries()){
        if(fit.installed[slot.key]!==id)assert.ok(install(fit,slot.key,id))
        const gear=itemFor(fit,fit.installed[slot.key])
        assert.equal(gear.kind,model.kind)
        assert.equal(gear.level,i+1)
        assert.equal(gear.type,slot.type)
      }
    }
  }
  assert.deepEqual(models,new Set(['laser','bullet','missile','gatling','aegis','quad','nano']))
  assert.equal(install(fit,'shield','gatling'),false)
  assert.deepEqual(p,before)
})

test('matching turrets share free module edits without changing the saved ship, run or rewards',()=>{
  const p=stateFrom().profiles[0]
  p.run=newRun(0,42)
  assert.ok(tune(p.fit,'bullet-0','rateLevel',2))
  const before=structuredClone(p),fit=trainingFit(p.fit)
  assert.deepEqual(equipment({fit}),equipment(p))
  for(const slot of ['port','starboard','aft'])assert.ok(install(fit,slot,'bullet-9'))
  assert.ok(tune(fit,'bullet-9','rateLevel',100))
  assert.ok(install(fit,'gun','gatling-9'))
  assert.ok(install(fit,'shield','aegis-9'))
  assert.ok(tune(fit,'aegis-9','regenLevel',100))
  const game=new Battle(undefined,false,equipment({fit}),1)
  assert.ok(game.player.loadout.turrets.every(t=>t.rateLevel===100&&t.level===10))
  assert.equal(game.player.primary.kind,'gatling')
  assert.equal(game.player.shieldMax,itemFor(fit,'aegis-9').capacity)
  assert.equal(game.player.loadout.shield.regenLevel,100)
  assert.equal(game.player.loadout.shield.moduleLevel,1)
  assert.ok(remove(fit,'gun'))
  assert.equal(game.player.primary.kind,'gatling')
  game.damage(game.enemies[0],{x:0,z:0,damage:1000})
  game.step(1/120)
  assert.equal(game.end,'won')
  assert.equal(settle(p,game),0)
  assert.deepEqual(p,before)
})

test('training shifts scout and heavy durability to shields without shielding the starting pilot',()=>{
  const game=new Battle(undefined,false,undefined,5)
  const stats=e=>[e.hp,e.max,e.shield,e.shieldMax]
  assert.deepEqual(stats(game.player),[180,180,0,0])
  assert.deepEqual(stats(game.enemies[0]),[121,121,484,484])
  assert.deepEqual(stats(game.enemies[1]),[48,48,194,194])
})

test('scouts and heavies can return fire across the training arena',()=>{
  const game=new Battle(undefined,false,undefined,5)
  Object.assign(game.player,{x:RADIUS,z:0,angle:-Math.PI/2})
  for(const e of game.enemies.slice(0,2)){
    // The middle round of the scout burst has no spread.
    Object.assign(e,{x:1-RADIUS,z:0,vx:-4,vz:0,angle:Math.PI/2,gun:0,burst:2})
    const hp=game.player.hp
    game.attack(e,1/120)
    for(const s of game.shots.splice(0))game.projectile(s,s.life)
    assert.ok(game.player.hp<hp,e.kind)
  }
})

test('custom training spawns exactly the requested total and ends after the last kill',()=>{
  for(const count of [1,7,WAVE_SIZE,WAVE_SIZE+1,2*WAVE_SIZE,53]){
    const game=new Battle(undefined,false,undefined,count)
    const waves=Math.ceil(count/WAVE_SIZE)
    assert.equal(game.waveCount,waves)
    for(let i=1;i<=waves;i++){
      assert.equal(game.wave,i)
      assert.equal(game.enemies.length,Math.min(count-game.kills,WAVE_SIZE))
      for(const e of game.enemies)game.damage(e,{x:e.x,z:e.z,damage:1000})
      game.step(1/120)
      if(i<waves){
        assert.equal(game.end,'')
        game.step(game.between)
      }
    }
    assert.equal(game.kills,count)
    assert.equal(game.end,'won')
  }
  assert.deepEqual(WAVES.map(w=>w.length),[12,14,15])
})

test('zero means free flight, large totals are lazy, invalid counts are rejected',()=>{
  const start=count=>new Battle(undefined,false,undefined,count)
  const game=start(0)
  for(let i=0;i<600;i++)game.step(1/60,{throttle:1})
  assert.equal(game.wave,0)
  assert.equal(game.enemies.length,0)
  assert.equal(game.end,'')
  assert.equal(start(Number.MAX_SAFE_INTEGER).enemies.length,WAVE_SIZE)
  for(const n of [-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])assert.throws(()=>start(n),RangeError)
})

test('the arena shows its own gear, power and wave settings without exposing them in the hangar',()=>{
  const state=stateFrom(),training={fit:trainingFit(state.profiles[0].fit),count:31}
  assert.ok(install(training.fit,'gun','gatling-9'))
  assert.ok(tune(training.fit,'gatling-9','damageLevel',100))
  const html=home(state,'arena','gun',undefined,training)
  assert.match(html,/Автопушка X/)
  assert.match(html,/id="enemies"[^>]+value="31"/)
  assert.match(html,/Волн — 3/)
  assert.match(html,/data-action="waves"/)
  assert.match(html,/type="range" min="1" max="100" step="1" value="100" data-track="damageLevel"/)
  assert.doesNotMatch(html,/data-action="(merge|combine|upgrade):|data-cost/)
  assert.match(panelContent('power',state,training),/Курсовое орудие/)
  assert.doesNotMatch(panelContent('power',state),/Курсовое орудие/)
  assert.doesNotMatch(home(state,'bay','gun'),/Автопушка X|id="enemies"/)
})

test('the hangar and training show separate Aegis controls with the actual recharge rate',()=>{
  const state=stateFrom(),fit=state.profiles[0].fit
  fit.inventory.aegis=1
  assert.ok(install(fit,'shield','aegis'))
  const bay=home(state,'bay','shield')
  assert.match(bay,/data-action="upgrade:moduleLevel"[^>]*><b>Ёмкость<\/b>/)
  assert.match(bay,/data-action="upgrade:regenLevel"[^>]*><b>Скорость восстановления<\/b>/)
  assert.match(bay,/Восстановление 9\/с/)
  const training={fit:trainingFit(fit),count:0}
  assert.ok(tune(training.fit,'aegis','regenLevel',2))
  const arena=home(state,'arena','shield',undefined,training)
  assert.match(arena,/value="1" data-track="moduleLevel"/)
  assert.match(arena,/value="2" data-track="regenLevel"/)
  assert.match(arena,/Восстановление 9,9\/с/)
  assert.equal(home(state,'bay','shield'),bay)
})

test('Nanoswarm has separate rate and delay controls in the hangar and training',()=>{
  const state=stateFrom(),fit=state.profiles[0].fit
  fit.inventory.nano=1
  assert.ok(install(fit,'repair','nano'))
  const bay=home(state,'bay','repair')
  assert.match(bay,/data-action="upgrade:moduleLevel"[^>]*><b>Скорость ремонта<\/b>/)
  assert.match(bay,/data-action="upgrade:delayLevel"[^>]*><b>Задержка ремонта<\/b>/)
  assert.match(bay,/Ремонт 1\/с · Задержка 8 с/)
  const training={fit:trainingFit(fit),count:0}
  assert.ok(tune(training.fit,'nano','delayLevel',100))
  const arena=home(state,'arena','repair',undefined,training)
  assert.match(arena,/value="1" data-track="moduleLevel"/)
  assert.match(arena,/value="100" data-track="delayLevel"/)
  assert.match(arena,/Ремонт 1\/с · Задержка 2,35 с/)
  assert.equal(home(state,'bay','repair'),bay)
})
