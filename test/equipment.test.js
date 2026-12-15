import {test} from 'node:test'
import assert from 'node:assert/strict'
import {SLOTS,LEVELS,MODULE_MAX,defaultLoadout,createFit,fits,cargo,itemFor,install,remove,resolveLoadout,tune,tracks,
  bossLoot,chapterLoot,merge,mergePlan} from '../src/equipment.js'
import {PRIMARY} from '../src/arsenal.js'
import {Battle} from '../src/battle.js'
import {encounterRandom} from '../src/sector.js'
import {restoreProfile,upgrade,quote} from '../src/profile.js'
import {ChapterBattle,ROOMS,newRun,settle,offer} from '../src/chapters.js'
import {fullFit} from './loadout.js'
import {itemPower} from '../src/power.js'

const slot=key=>SLOTS.find(item=>item.key===key)
const carried=fit=>cargo(fit).reduce((sum,m)=>sum+m.count,0)
const reload=fit=>createFit(JSON.parse(JSON.stringify(fit)))

test('a new profile owns only a level I port machine gun and engine, both installed',()=>{
  const fit=createFit(),gear=defaultLoadout()
  assert.deepEqual(fit.installed,{port:'bullet-0',starboard:null,aft:null,gun:null,shield:null,engine:'quad',repair:null})
  assert.deepEqual(fit.inventory,{'bullet-0':1,quad:1})
  assert.deepEqual(cargo(fit),[])
  assert.deepEqual(reload(fit),fit)
  assert.equal(gear.turrets[0].level,1)
  assert.equal(gear.engine.level,1)
  for(const m of [gear.shield,gear.repair,gear.gun,...gear.turrets.slice(1)])assert.ok(m.empty)
  const p=restoreProfile()
  p.run=newRun(0,41)
  for(const game of [new Battle(),new ChapterBattle(p)]){
    const h=game.player
    assert.equal(h.shieldMax,0)
    assert.equal(h.parts.filter(m=>m.type==='turret').length,1)
    h.hp--
    h.sinceHit=50
    game.step(1/120,{fire:true,primary:true,ax:Math.sin(h.angle)*18,az:Math.cos(h.angle)*18})
    assert.deepEqual(game.shots.map(s=>s.kind),['bullet'])
    assert.equal(h.shield,0)
    assert.equal(h.hp,h.max-1)
  }
})

test('slot, size and ownership checks prevent incompatible or duplicate installations',()=>{
  const fit=createFit(),before=structuredClone(fit)
  for(const [key,id] of [['port','gatling'],['aft','bullet-0'],['shield','octa'],['missing','rail'],
    ['repair','missing'],['gun','rail'],['port','bullet-0']])assert.equal(install(fit,key,id),false)
  assert.equal(remove(fit,'port'),false)
  assert.equal(remove(fit,'engine'),false)
  assert.deepEqual(fit,before)
  assert.equal(fits(slot('shield'),{type:'shield',size:'M'}),false)
  assert.equal(fits({...slot('gun'),size:'S'},{type:'gun',size:'M'}),false)
  assert.equal(fits({...slot('gun'),size:'M'},itemFor(fit,'gatling')),true)
  assert.equal(fits(slot('gun'),{type:'gun',size:'XL'}),false)
  fit.inventory['bullet-0']++
  assert.ok(install(fit,'aft','bullet-0'))
  assert.equal(install(fit,'starboard','bullet-0'),false)
  assert.deepEqual(reload(fit),fit)
  assert.ok(remove(fit,'port'))
  assert.equal(carried(fit),1)
  assert.deepEqual(reload(fit),fit)
})

test('only the autocannon, Aegis, Contour and Nanoswarm can drop or be equipped in their slots',()=>{
  const fit=createFit()
  for(const [key,id,wave,retired] of [
    ['gun','gatling',9,Object.keys(PRIMARY).filter(k=>k!=='gatling')],
    ['shield','aegis',6,['flux','prism']],
    ['engine','quad',null,['twin','octa']],
    ['repair','nano',12,['field']]
  ]){
    for(const kind of retired){
      fit.inventory[kind]=3
      assert.equal(itemFor(fit,kind),null)
      assert.equal(install(fit,key,kind),false)
      assert.equal(merge(fit,kind),false)
    }
    if(wave){
      for(const roll of [0,.5,.999])assert.equal(bossLoot(fit,wave,()=>roll).kind,id)
      assert.ok(install(fit,key,id))
    }else fit.inventory.quad++
    assert.deepEqual([...new Set(cargo(fit,slot(key)).map(m=>m.kind))],[id])
    assert.deepEqual(resolveLoadout(fit)[key],itemFor(fit,id))
  }
})

test('loot always contains 3–7 pieces, allows repeats and gives level II about 20% of the time',()=>{
  const fit=createFit(),random=encounterRandom(56,'drops'),kinds=new Set(),sizes=new Set()
  let total=0,rare=0
  for(let i=0;i<2000;i++){
    const loot=chapterLoot(fit,random)
    sizes.add(loot.length)
    assert.ok(new Set(loot.map(m=>m.kind)).size>=2)
    for(const m of loot){
      assert.ok([1,2].includes(m.level))
      assert.ok(SLOTS.some(s=>fits(s,m)))
      kinds.add(m.kind)
      rare+=Number(m.level===2)
      total++
    }
  }
  assert.deepEqual(kinds,new Set(['laser','bullet','missile','gatling','aegis','quad','nano']))
  assert.deepEqual([...sizes].sort(),[3,4,5,6,7])
  assert.ok(Math.abs(rare/total-.2)<.015)
  assert.equal(carried(fit),total)
  assert.deepEqual(reload(fit),fit)
})

test('only completed campaign runs pay final loot, once per win, including repeat clears',()=>{
  const p=restoreProfile()
  for(const end of ['cleared','lost','won','won']){
    const run=p.run=newRun(0,931)
    if(end==='won')run.room=ROOMS
    const b=new ChapterBattle(p)
    b.end=end
    const before=carried(p.fit)
    settle(p,b)
    assert.equal(settle(p,b),0)
    assert.equal(carried(p.fit),before+(end==='won'?b.loot.length:0))
    if(end!=='won')assert.equal(b.loot,undefined)
    assert.deepEqual(restoreProfile(p).fit,p.fit)
  }
  const trial=new Battle()
  trial.end='won'
  const before=structuredClone(p.fit)
  assert.equal(settle(p,trial),0)
  assert.deepEqual(p.fit,before)
})

test('three identical copies advance exactly one level for all models, never past X',()=>{
  const base=['bullet-0','laser-0','missile-0','gatling','aegis','quad','nano']
  for(const start of base){
    let fit=createFit(),id=start
    const type=itemFor(fit,id).type
    const key=SLOTS.find(s=>s.type===type).key
    fit.inventory[id]=3
    if(fit.installed[key]!==id)assert.ok(install(fit,key,id))
    for(let level=1;level<=10;level++){
      const gear=itemFor(fit,id)
      assert.equal(gear.level,level)
      assert.ok(gear.name.endsWith(' '+LEVELS[level-1]))
      assert.ok(fits(slot(key),gear))
      fit.inventory[id]=3
      if(level===10){
        assert.equal(merge(fit,id,key),false)
        assert.equal(fit.inventory[id],3)
        break
      }
      assert.equal(merge(fit,id,key),true)
      assert.equal(fit.inventory[id],undefined)
      id=fit.installed[key]
      assert.equal(fit.inventory[id],1)
      fit=reload(fit)
      const next=itemFor(fit,id)
      assert.equal(next.kind,gear.kind)
      assert.ok(itemPower(next)>itemPower(gear),id)
      const stats={turret:['damage'],gun:['damageFactor'],shield:['capacity','regen'],engine:['thrust','speed','handling'],repair:['regen']}
      for(const k of stats[type])assert.ok(next[k]>gear[k])
      if(type==='turret')assert.ok(next.interval<gear.interval)
    }
  }
})

test('stock and socket merges spend exactly the indicated copies, preserving other gear',()=>{
  const fit=createFit()
  Object.assign(fit.inventory,{'laser-0':2,'laser-1':1,'missile-0':1,gatling:4})
  const before=structuredClone(fit)
  assert.equal(merge(fit,'laser-0'),false)
  assert.equal(merge(fit,'gatling','port'),false)
  assert.equal(merge(fit,'unknown'),false)
  assert.deepEqual(fit,before)
  assert.ok(merge(fit,'gatling'))
  assert.equal(fit.inventory.gatling,1)
  assert.equal(fit.inventory['gatling-1'],1)
  assert.equal(fit.installed.gun,null)
  fit.inventory['laser-0']=5
  for(const key of ['port','starboard','aft'])assert.ok(install(fit,key,'laser-0'))
  assert.equal(merge(fit,'laser-0'),false)
  assert.deepEqual(mergePlan(fit,'laser-0','aft').clear,[])
  assert.ok(merge(fit,'laser-0','aft'))
  assert.equal(fit.installed.aft,'laser-1')
  assert.equal(fit.inventory['laser-1'],2)
  assert.equal(fit.installed.port,fit.installed.starboard)
  fit.inventory['laser-0']++
  assert.deepEqual(mergePlan(fit,'laser-0','port').clear,[slot('starboard')])
  assert.ok(merge(fit,'laser-0','port'))
  assert.equal(fit.installed.port,'laser-1')
  assert.equal(fit.installed.starboard,null)
  assert.deepEqual(reload(fit),fit)
})

test('module ranks are shared across sockets, levels, future drops and saves only within a model',()=>{
  const p=restoreProfile()
  p.credits=1200
  const fit=p.fit
  Object.assign(fit.inventory,{'laser-0':4,'laser-1':1})
  assert.ok(install(fit,'starboard','laser-0'))
  assert.ok(install(fit,'aft','laser-1'))
  const base=resolveLoadout(fit)
  assert.ok(upgrade(p,'aft','damageLevel'))
  assert.equal(quote(p,'starboard','damageLevel').price,300)
  assert.ok(upgrade(p,'starboard','damageLevel'))
  assert.ok(upgrade(p,'aft','rateLevel'))
  assert.ok(upgrade(p,'aft','damageLevel'))
  assert.equal(p.credits,150)
  assert.ok(merge(fit,'laser-0','starboard'))
  const restored=reload(fit),gear=resolveLoadout(restored)
  assert.deepEqual(gear.turrets[0],base.turrets[0])
  for(const laser of [...gear.turrets.slice(1),itemFor(restored,'laser-9'),...cargo(restored)]){
    assert.equal(laser.damageLevel,4)
    assert.equal(laser.rateLevel,2)
    assert.ok(laser.damage>base.turrets[1].damage)
    assert.ok(laser.interval<base.turrets[1].interval)
  }
  assert.equal(itemFor(createFit(),'laser-1').damageLevel,1)
})

test('all upgrade tracks can reach 100, survive a reload and stop charging at the cap',()=>{
  assert.equal(MODULE_MAX,100)
  const p=restoreProfile()
  p.fit=fullFit()
  for(const slot of ['port','gun','engine','repair','shield']){
    const id=p.fit.installed[slot]
    for(const key of tracks(itemFor(p.fit,id))){
      assert.ok(tune(p.fit,id,key,99))
      assert.deepEqual(quote(p,slot,key),{id,price:14850,rank:100})
      p.credits=14849
      assert.equal(upgrade(p,slot,key),false)
      assert.equal(p.credits,14849)
      p.credits=30000
      assert.ok(upgrade(p,slot,key))
      const saved=restoreProfile(JSON.parse(JSON.stringify(p)))
      assert.equal(itemFor(saved.fit,id)[key],100)
      assert.equal(quote(saved,slot,key),undefined)
      assert.equal(upgrade(saved,slot,key),false)
      assert.equal(saved.credits,15150)
    }
  }
})

test('Aegis capacity and recharge have independent prices and persist across merges and reloads',()=>{
  const p=restoreProfile()
  p.fit.inventory.aegis=3
  assert.ok(install(p.fit,'shield','aegis'))
  const stats=()=>{const s=resolveLoadout(p.fit).shield;return [s.capacity,s.regen,s.delay]}
  assert.deepEqual(stats(),[150,9,6])
  assert.ok(upgrade(p,'shield','moduleLevel'))
  p.fit=reload(p.fit)
  assert.deepEqual(stats(),[168,9,6])
  assert.equal(quote(p,'shield','moduleLevel').price,300)
  assert.equal(quote(p,'shield','regenLevel').price,150)
  assert.ok(upgrade(p,'shield','regenLevel'))
  assert.equal(p.credits,0)
  assert.deepEqual(stats(),[168,9.9,6])
  assert.ok(merge(p.fit,'aegis','shield'))
  p.fit=reload(p.fit)
  assert.deepEqual(stats(),[188,10.89,6])
  assert.equal(itemFor(p.fit,'aegis-9').regenLevel,2)
  assert.equal(tune(p.fit,'quad','regenLevel',4),false)
  assert.equal(upgrade(p,'shield','regenLevel'),false)
})

test('Nanoswarm repair rate and delay upgrade independently across tiers and saves',()=>{
  const p=restoreProfile()
  p.fit.inventory.nano=3
  assert.ok(install(p.fit,'repair','nano'))
  const stats=()=>{const r=resolveLoadout(p.fit).repair;return [r.regen,r.delay]}
  assert.deepEqual(stats(),[1,8])
  assert.ok(upgrade(p,'repair','delayLevel'))
  p.fit=reload(p.fit)
  assert.deepEqual(stats(),[1,7.6])
  assert.equal(quote(p,'repair','delayLevel').price,300)
  assert.equal(quote(p,'repair','moduleLevel').price,150)
  assert.ok(upgrade(p,'repair','moduleLevel'))
  assert.equal(p.credits,0)
  assert.deepEqual(stats(),[1.25,7.6])
  assert.ok(merge(p.fit,'nano','repair'))
  p.fit=reload(p.fit)
  assert.deepEqual(stats(),[1.563,7.6])
  assert.equal(itemFor(p.fit,'nano-9').delayLevel,2)
  assert.equal(tune(p.fit,'quad','delayLevel',3),false)
})

test('Shipyard copies convert to Nanoswarm at the same tier without upgrading the new delay',()=>{
  const fit=createFit({
    installed:{repair:'field-3'},
    inventory:{field:2,'field-3':1,'nano-3':2,'field-10':1,'field-0':1},
    upgrades:{field:{moduleLevel:8},nano:{moduleLevel:5}}
  })
  assert.equal(fit.installed.repair,'nano-3')
  assert.deepEqual(fit.inventory,{...createFit().inventory,nano:2,'nano-3':3})
  assert.equal(fit.upgrades.field,undefined)
  const repair=resolveLoadout(fit).repair
  assert.equal(repair.moduleLevel,8)
  assert.equal(repair.delayLevel,1)
  assert.equal(repair.delay,8)
  assert.deepEqual(reload(fit),fit)
})

test('retired equipment keeps its tiers, quantities, slots and best paid ranks on load',()=>{
  const saved={
    installed:{port:'bullet-0',gun:'rail-9',engine:'twin-3',shield:'prism-1'},
    inventory:{'bullet-0':1,'rail-9':1,'beam-9':2,gatling:1,'octa-3':3,'twin-3':1,
      quad:1,'aegis-1':2,'prism-1':1,flux:3,'rail-01':9,'flux-0':1,'twin-10':1},
    upgrades:{rail:{damageLevel:7},gatling:{damageLevel:4},octa:{moduleLevel:6},twin:{moduleLevel:3},
      prism:{moduleLevel:8},aegis:{moduleLevel:3},flux:{moduleLevel:101}}
  }
  const fit=createFit(saved)
  assert.deepEqual(fit.installed,{...createFit().installed,gun:'gatling-9',engine:'quad-3',shield:'aegis-1'})
  assert.deepEqual(fit.inventory,{'bullet-0':1,'gatling-9':3,gatling:1,'quad-3':4,quad:1,'aegis-1':3,aegis:3})
  assert.deepEqual(fit.upgrades,{gatling:{damageLevel:7},quad:{moduleLevel:6},aegis:{moduleLevel:8,regenLevel:8}})
  assert.deepEqual(reload(fit),fit)
  assert.ok(merge(fit,'aegis-1','shield'))
  assert.equal(fit.installed.shield,'aegis-2')
  assert.equal(itemFor(fit,'aegis-2').regenLevel,8)
})

test('a merged course weapon stacks its module and run bonuses in combat',()=>{
  const p=restoreProfile()
  p.fit.inventory.gatling=3
  assert.ok(install(p.fit,'gun','gatling'))
  assert.ok(upgrade(p,'gun','damageLevel'))
  assert.ok(merge(p.fit,'gatling','gun'))
  p.run={...newRun(0),picks:['doubleDamage']}
  const b=new ChapterBattle(p)
  b.step(1/120,{primary:true})
  const damage=b.shots.find(s=>s.course).damage
  assert.ok(Math.abs(damage-PRIMARY.gatling.damage*1.16*1.12*2)<.01)
})

test('new offers exclude course weapon perks without a gun and survive refitting',()=>{
  const p=restoreProfile()
  for(let seed=0;seed<80;seed++){
    const r=p.run=newRun(0,seed)
    p.fit.installed.gun=null
    settle(p,{run:r,room:1,end:'cleared',kills:2,xp:6,player:{x:0,z:0,angle:0,hp:1,max:1}})
    const hand=offer(r)
    assert.equal(hand.length,3)
    assert.ok(hand.every(id=>!['twin','multi','heavy','cryo','focus','fan','wings'].includes(id)))
    p.fit.inventory.gatling=1
    assert.ok(install(p.fit,'gun','gatling'))
    assert.deepEqual(offer(r),hand)
    assert.equal(restoreProfile(p).run,null)
  }
})

test('old profiles retain fitted gear and paid spares, taking the best module ranks per model',()=>{
  const installed={port:'laser-0',starboard:'laser-1',aft:'missile-0',gun:'gatling',shield:'flux',engine:'quad',repair:'nano'}
  assert.deepEqual(restoreProfile({fit:{installed,upgrades:{}}}).fit,createFit())
  const fit=restoreProfile({kills:10,fit:{installed,upgrades:{
    'laser-0':{damageLevel:2,rateLevel:3},'laser-1':{damageLevel:3},'laser-2':{rateLevel:2},quad:{level:2},
    flux:{level:3},prism:{level:2},field:{level:3}
  }}}).fit
  assert.deepEqual(fit.installed,{...installed,shield:'aegis'})
  assert.deepEqual(fit.upgrades.laser,{damageLevel:3,rateLevel:3})
  assert.deepEqual(fit.upgrades.aegis,{moduleLevel:3,regenLevel:3})
  assert.equal(itemFor(fit,'quad').moduleLevel,2)
  assert.equal(itemFor(fit,'nano').moduleLevel,3)
  assert.equal(itemFor(fit,'nano').delayLevel,1)
  assert.deepEqual(cargo(fit).map(m=>m.id),['aegis','nano','laser-2'])
  assert.deepEqual(reload(fit),fit)
})

test('invalid saves cannot inject stats, duplicate mounts or bypass level limits',()=>{
  const fit=createFit()
  fit.installed.starboard=fit.installed.port
  fit.installed.shield='rail'
  Object.assign(fit.inventory,{'laser-10':1,'laser-01':1,unknown:5,rail:-1,prism:1.5,flux:'1',twin:0})
  fit.upgrades.quad={moduleLevel:101,speed:Infinity,name:'<injected>'}
  fit.upgrades.bullet={damageLevel:-2,rateLevel:2.5}
  assert.deepEqual(createFit(fit),createFit())
  assert.deepEqual(createFit({installed:{gun:'beam'}}),createFit())
  for(const value of [0,101,-1,2.4,'2',null,NaN])assert.equal(tune(fit,'quad','moduleLevel',value),false)
  assert.equal(tune(fit,'bullet-0','level',3),false)
  assert.equal(tune(fit,'missing','damageLevel',3),false)
  const loaded=fullFit()
  for(const key of ['engine','repair','shield']){
    const id=loaded.installed[key]
    assert.ok(tune(loaded,id,'moduleLevel',3))
    assert.equal(itemFor(loaded,id).level,1)
    assert.equal(itemFor(loaded,id).moduleLevel,3)
  }
})
