import test from 'node:test'
import assert from 'node:assert/strict'
import {SLOTS} from '../src/equipment.js'
import {Battle} from '../src/battle.js'
import {restore} from '../src/systems.js'
import {ship,syncDamage} from '../src/hulls.js'
import {createCampaign,findItem,getLoadout,MODELS,quote,resale,stats,transact,trophy,validInventory,warehouse} from '../src/inventory.js'
import {compatible,MODULES,modifiers} from '../src/modifications.js'
import {offers} from '../src/shop.js'
import {mineral,cargoUsed} from '../src/cargo.js'

const stocked=()=>({...createCampaign(),credits:100000})
const apply=(c,action,args={})=>{
  assert.ok(transact(c,{action,...args}),action)
  assert.ok(validInventory(c),action)
}
const buy=(c,kind,mk=1,sockets=1)=>{
  apply(c,'buy',{kind,mk,sockets})
  return c.items.at(-1)
}
const insert=(c,target,kind,mk=2)=>{
  const part=buy(c,kind,mk)
  apply(c,'insert',{id:target.id,module:part.id})
  return part
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' ~= '+b)
const save=c=>JSON.parse(JSON.stringify(c))

test('campaign fit is distinct from the demo and each of seven seats can be left vacant',()=>{
  const c=createCampaign()
  assert.equal(c.credits,300)
  assert.equal(warehouse(c).length,0)
  assert.deepEqual(c.items.map(i=>i.kind),['laser','laser','bullet','gatling','flux','quad','nano'])
  assert.ok(c.items.every(i=>i.mk===1&&i.sockets.length===1&&!i.sockets[0]))
  const engine=c.installed.engine
  for(const {key} of SLOTS)apply(c,'remove',{slot:key})
  assert.equal(warehouse(c).length,7)
  assert.ok(!transact(c,{action:'sell',id:engine}))
  const vacant=getLoadout(save(c))
  assert.ok([vacant.gun,vacant.shield,vacant.repair,vacant.engine,...vacant.turrets].every(item=>item.empty))
  const mesh=ship('player',vacant)
  assert.equal(mesh.userData.engines.length,0)
  apply(c,'equip',{id:engine,slot:'engine'})
  const g=new Battle(()=>{},true,getLoadout(c)),p=g.player
  assert.equal(p.parts.some(t=>t.type==='turret'),false)
  p.hp=100
  for(let i=0;i<1800;i++)g.step(1/120,{primary:true,fire:true,alt:true})
  assert.deepEqual([p.hp,p.shield,g.shots.length,g.beams.length],[100,0,0,0])
  syncDamage(mesh,p)
  assert.ok(mesh.material.uniforms.damaged.value.every(Number.isFinite))
})

test('purchase is atomic and receipt replay cannot create items or credit',()=>{
  const c={...createCampaign(),credits:2200}
  const operation={action:'buy',kind:'laser',quantity:2,sockets:3}
  assert.ok(transact(c,operation,1))
  assert.equal(c.credits,100)
  const [a,b]=warehouse(c)
  assert.notEqual(a.id,b.id)
  assert.equal(resale(a),630)
  assert.equal(transact(c,operation,1),false)
  apply(c,'sell',{id:a.id})
  assert.equal(c.credits,730)
  const before=save(c)
  for(const op of [{action:'sell',id:a.id},operation,...[0,-1,2.5,Infinity].map(quantity=>({...operation,quantity}))]){
    assert.equal(transact(c,op),false)
  }
  assert.deepEqual(c,before)
  assert.equal(quote('bullet',1,2),653)
})

test('the shop has 12 variants per model, all module classes and filters on final price',()=>{
  const c=stocked()
  for(const model of MODELS){
    for(let mk=1;mk<=3;mk++){
      const values=[]
      for(let sockets=1;sockets<=4;sockets++){
        const item=buy(c,model.kind,mk,sockets)
        const {id,...spec}=stats(c,item)
        values.push(spec)
        assert.equal(item.price,quote(item.kind,mk,sockets))
      }
      assert.ok(values.every(v=>JSON.stringify(v)===JSON.stringify(values[0])))
      c.credits=100000
    }
  }
  assert.equal(MODULES.length,26)
  for(const mod of MODULES){
    assert.ok(MODELS.some(i=>compatible(i,mod)),mod.kind)
    assert.deepEqual([1,2,3].map(mk=>quote(mod.kind,mk)),[150,450,1200])
  }
  const list=offers(createCampaign(),SLOTS[0],{kind:'laser',type:'turret'},
    {type:'all',mk:1,sockets:1,matching:true,affordable:true})
  assert.ok(list.some(i=>i.kind==='drill'))
  assert.ok(!list.some(i=>i.kind==='laser'))
  assert.ok(list.every((i,n)=>!n||i.price>=list[n-1].price))
})

test('three independent Mk I lasers, nine removable modules and an in-place swap survive save/load',()=>{
  const c=stocked(),guns=[]
  for(const slot of ['port','starboard','aft']){
    const item=buy(c,'laser',1,3)
    apply(c,'equip',{slot,id:item.id})
    guns.push(item)
  }
  const [a,b,d]=guns
  const booster=insert(c,a,'power',3)
  insert(c,a,'power',3)
  insert(c,a,'cycle')
  insert(c,b,'coolant')
  insert(c,b,'coolant')
  insert(c,b,'sink')
  insert(c,d,'disruptor')
  insert(c,d,'disruptor')
  insert(c,d,'cycle')
  const fit=getLoadout(c),[left,right,aft]=fit.turrets
  near(left.damage,13)
  near(1/left.interval,8.96)
  near(left.damage/left.interval,116.48)
  near(right.heatPerShot,.7/24)
  near(right.cooling,2.55)
  near(aft.shieldBonus,1.4)
  near(aft.hullBonus,1)
  assert.deepEqual(getLoadout(save(c)),fit)
  apply(c,'equip',{slot:'port',id:d.id})
  assert.equal(c.installed.aft,a.id)
  apply(c,'remove',{slot:'starboard'})
  assert.equal(getLoadout(c).turrets[1].empty,true)
  assert.equal(getLoadout(c).turrets[2].id,a.id)
  apply(c,'extract',{id:a.id,module:booster.id})
  apply(c,'extract',{id:b.id,module:b.sockets[0]})
  apply(c,'insert',{id:b.id,module:booster.id})
  assert.ok(!transact(c,{action:'insert',id:a.id,module:booster.id}))
  apply(c,'sell',{id:b.id})
  assert.ok(warehouse(c).includes(booster))
  assert.ok(validInventory(save(c)))
})

test('caps, incompatible effects and strict emergency repair threshold',()=>{
  const c=stocked()
  const shield=buy(c,'flux',1,4)
  for(let i=0;i<4;i++)insert(c,shield,'density',3)
  near(stats(c,shield).protection,.6)
  assert.deepEqual(stats(c,shield).capped,['protection'])
  const mods=Array.from({length:4},()=>({kind:'coolant',mk:3}))
  const laser={type:'turret',kind:'laser'}
  assert.equal(modifiers(laser,mods).totals.heat,-70)
  assert.deepEqual(modifiers(laser,mods),modifiers(laser,mods.reverse()))
  const heavy=buy(c,'emp')
  const bad=buy(c,'disruptor')
  assert.equal(transact(c,{action:'insert',id:heavy.id,module:bad.id}),false)
  const repair=buy(c,'nano',1,3)
  insert(c,repair,'emergency')
  insert(c,repair,'service')
  apply(c,'equip',{slot:'repair',id:repair.id})
  const p=new Battle(()=>{},true,getLoadout(c)).player
  p.sinceHit=10
  p.parts[0].hp=0
  p.hp=p.max*.3
  restore(p,1)
  near(p.hp,p.max*.3+1)
  near(p.parts[0].hp,1.2)
  p.hp=30
  restore(p,1)
  near(p.hp,31.35)
  near(p.parts[0].hp,1.2+1.2*1.35)
})

test('one drill replaces three mounts, shared references cannot be split and a sold turret is not cloned',()=>{
  const c=stocked()
  const gun=c.installed.gun,laser=c.installed.port
  const bullet=buy(c,'bullet'),drill=buy(c,'drill',1,4)
  apply(c,'equip',{slot:'starboard',id:bullet.id})
  apply(c,'remove',{slot:'aft'})
  apply(c,'equip',{slot:'port',id:drill.id})
  assert.deepEqual(c.previousTurrets,[laser,bullet.id,null])
  assert.equal(c.installed.gun,gun)
  assert.ok(!transact(c,{action:'sell',id:drill.id}))
  assert.deepEqual(MODULES.filter(mod=>compatible(drill,mod)).map(mod=>mod.kind),['coolant','sink','optics'])
  insert(c,drill,'optics')
  const fit=getLoadout(c)
  near(fit.drill.range*20,276)
  near(fit.drill.seconds,5)
  const mesh=ship('player',fit)
  assert.ok(mesh.userData.drill)
  assert.ok(mesh.userData.drill.geometry.attributes.position.array.every(Number.isFinite))
  const battle=new Battle(()=>{},true,fit)
  battle.step(1/120,{fire:true,alt:true})
  assert.equal(battle.shots.length,0)
  battle.step(1/120,{primary:true})
  assert.equal(battle.shots.length,1)
  apply(c,'sell',{id:bullet.id})
  apply(c,'remove',{slot:'aft'})
  assert.equal(warehouse(c).filter(i=>i.kind==='drill').length,1)
  const loaded=save(c)
  apply(loaded,'restore')
  assert.deepEqual(getLoadout(loaded).turrets.map(i=>i.id),[laser,undefined,undefined])
})

test('mixed cargo sale, partial transfer and trophy appraisal are atomic',()=>{
  const c={...createCampaign(),docked:true}
  apply(c,'buy',{kind:'drill'})
  const prize=trophy('R6-prize','laser',1,3,'R6')
  c.cargo.push(mineral('s','scheelite',8,'Y5'),mineral('t','tantalite',4,'Y5'),prize)
  assert.equal(cargoUsed(c),16)
  const before=save(c)
  for(const selections of [
    [{id:'s',quantity:8},{id:prize.id,quantity:1}],
    [{id:'s',quantity:8},{id:'s',quantity:8}],
    [{id:'s',quantity:4},{id:'t',quantity:5}]
  ])assert.equal(transact(c,{action:'sellOre',selections}),false)
  assert.deepEqual(c,before)
  apply(c,'transfer',{selections:[{id:'s',quantity:5},{id:prize.id,quantity:1}]})
  assert.equal(cargoUsed(c),7)
  assert.equal(findItem(c,prize.id),prize)
  const sale={action:'sellOre',selections:[{id:'s',quantity:3},{id:'t',quantity:4},{id:c.minerals[0].id,quantity:5}]}
  const receipt=c.receipt.id+1
  assert.ok(transact(c,sale,receipt))
  assert.equal(c.credits,500)
  assert.ok(!transact(c,sale,receipt))
  apply(c,'sell',{id:prize.id})
  assert.equal(c.credits,1130)
  assert.equal(cargoUsed(c),0)
})

test('save validation rejects malformed item data, missing sockets and duplicate ownership',()=>{
  const c=stocked()
  const mod=insert(c,c.items[0],'power')
  const invalid=[
    copy=>copy.items[0].sockets.push('unknown'),
    copy=>copy.items[1].sockets[0]=mod.id,
    copy=>copy.installed.starboard=copy.installed.port,
    copy=>copy.items.pop(),
    copy=>copy.items[0].name='<unsafe>',
    copy=>copy.items[0].type='gun',
    copy=>copy.items.at(-1).price=-1,
    copy=>copy.cargo.push(mineral('a','scheelite',25,'Y5')),
    copy=>copy.minerals.push(mineral(mod.id,'scheelite',1,'Y5')),
    copy=>copy.credits=NaN,
    copy=>copy.loot=[{item:mineral('B2-0001','atlas',3,'Y7')}]
  ]
  for(const change of invalid){
    const copy=save(c)
    change(copy)
    assert.equal(validInventory(copy),false)
  }
})

test('8.9 firing trials against an isolated shield and hull run for 30 simulated seconds per build',()=>{
  const cases=[
    ['port',[['power',3],['power',3],['cycle',2]],9,24],
    ['starboard',[['coolant',2],['coolant',2],['sink',2]],8,35],
    ['aft',[['disruptor',2],['disruptor',2],['cycle',2]],9,24]
  ]
  for(const [index,[slot,parts,initial,burst]] of cases.entries()){
    const c=stocked()
    for(const key of ['port','starboard','aft'])apply(c,'remove',{slot:key})
    const turret=buy(c,'laser',1,3)
    for(const [kind,mk] of parts)insert(c,turret,kind,mk)
    apply(c,'equip',{id:turret.id,slot})
    const fit=getLoadout(c)
    let shots=0,initialShots=0,heatTime=0
    const g=new Battle((name,e)=>{if(name==='muzzle'&&e.friend)shots++},true,fit)
    g.nextWave()
    g.enemies.length=1
    const target=g.enemies[0],z=index===2?9:-9
    Object.assign(target,{x:0,z,vx:0,vz:0,angle:0,hp:50000,shield:1200,shieldMax:1200,disabled:50})
    const p=g.player,dt=1/120
    // Keep the firing platform stationary and isolate the mount under test.
    const tick=fire=>{
      Object.assign(p,{x:0,z:0,angle:Math.PI,vx:0,vz:0})
      g.step(dt,{fire,target,ax:0,az:z})
    }
    for(let i=0;i<150;i++)tick(false)
    for(let i=0;i<3600;i++){
      tick(true)
      if(!heatTime&&p.turrets[index].overheated){
        heatTime=(i+1)*dt
        assert.equal(shots,burst)
      }
      if(i===119)initialShots=shots
    }
    for(let i=0;i<150;i++)tick(false)
    const spec=fit.turrets[index]
    assert.equal(initialShots,initial)
    assert.equal(target.shield,0)
    near(50000-target.hp,shots*spec.damage-1200/(1.6*spec.shieldBonus))
    assert.ok(Math.abs(heatTime-(burst-1)*spec.interval)<=2*dt,slot+' · '+heatTime)
  }
})
