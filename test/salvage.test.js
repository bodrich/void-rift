import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Euler,Quaternion,Vector3} from 'three'
import {cargoUsed,mineral,scrap,manifest,selectLots,markLots} from '../src/cargo.js'
import {createCampaign,getLoadout,offerCargo,transact,trophy,validInventory} from '../src/inventory.js'
import {SectorBattle} from '../src/simulation.js'
import {Mining} from '../src/mining.js'
import {checkScrap,receiver,tractorLock,tractorPath} from '../src/salvage.js'
import {fromLocal,covers,distance} from '../src/flight.js'
import {validProfile} from '../src/profile.js'
import {FLEET} from '../src/fleet.js'

function start(c={...createCampaign(),docked:false,seed:54}){
  const g=new SectorBattle(()=>{},getLoadout(c),c)
  g.mining=new Mining(g)
  return g
}
function saved(g){
  g.snapshot()
  const c=JSON.parse(JSON.stringify(g.campaign))
  assert.ok(validProfile(c))
  return c
}
test('13.2 · 771 CR invoice, partial sale, individual trophy IDs, seal and replay',()=>{
  const c={...createCampaign(),docked:true}
  c.cargo.push(mineral('a','scheelite',5,'Y5'),scrap('b','panel',2,'P1'),trophy('t','laser',1,3,'R6'),
    trophy('other','laser',1,3,'R6'),{...mineral('sealed','scheelite',1,'Y4'),locked:true})
  assert.ok(validInventory(c))
  markLots(c,'scheelite',3)
  markLots(c,'panel',2)
  markLots(c,'t',1)
  const rows=manifest(c)
  assert.equal(rows.find(r=>r.key==='scheelite').available,5)
  assert.equal(rows.length,4)
  const order=offerCargo(c,rows.flatMap(r=>selectLots(c,r.key,r.quantity,true)))
  const initial=structuredClone(c)
  for(const patch of [{receipt:5},{selections:order.selections.concat(order.selections)},
    {selections:order.selections.map(i=>({...i,value:0}))},offerCargo(c,[{id:'sealed',quantity:1}])]){
    assert.equal(transact(c,{...order,...patch}),false)
    assert.deepEqual(c,initial)
  }
  c.docked=false
  assert.equal(transact(c,order),false)
  c.docked=true
  assert.ok(transact(c,order))
  assert.equal(c.receipt.amount,771)
  assert.equal(c.credits,1071)
  assert.equal(c.cargo[0].quantity,2)
  assert.deepEqual(c.cargo.map(i=>i.id),['a','other','sealed'])
  assert.deepEqual(c.minerals,[])
  assert.equal(transact(c,order),false)
  assert.ok(validInventory(c))
})

test('13.2 · a later pickup cannot expand a marked lot, and moving to storage invalidates its old quote',()=>{
  const c={...createCampaign(),docked:true}
  c.cargo.push(scrap('a','radiator',3,'R4'))
  markLots(c,'radiator',2)
  c.cargo.push(scrap('b','radiator',1,'R9'))
  const lots=selectLots(c,'radiator',4,true)
  assert.deepEqual(lots,[{id:'a',quantity:2}])
  const sale=offerCargo(c,lots)
  assert.ok(transact(c,{action:'transfer',selections:lots}))
  assert.equal(cargoUsed(c),8)
  assert.equal(c.minerals[0].volume,8)
  assert.equal(transact(c,sale),false)
  assert.equal(c.credits,300)
})

test('13.3 · single ID through a late abort, reload, capture, jettison, pickup, offscreen renewal',()=>{
  const game=start(),find=game.campaign.scrap[0]
  const input={capture:true,lootId:find.id}
  for(let n=0;n<300&&(!game.mining.lock||game.mining.lock.progress<.86);n++)game.mining.capture(1/120,input)
  assert.equal(game.mining.reserved,2)
  const data=saved(game)
  const invalid=structuredClone(data)
  invalid.scrap[0].safe.x=1e5
  assert.ok(!validProfile(invalid))
  const g=start(data),m=g.mining,c=g.campaign
  assert.equal(m.reserved,0)
  assert.equal(c.cargo.length,0)
  assert.equal(m.drops().filter(o=>o.id===find.id).length,1)
  assert.ok(!covers(g.player,c.scrap[0],.4))
  m.capture(.01,input)
  m.capture(m.lock.seconds-.0101,input)
  m.capture(1/60,{capture:false})
  assert.equal(c.cargo.length,0)
  assert.equal(m.reserved,0)
  g.time+=.5
  m.capture(8,input)
  assert.equal(c.cargo.length,1)
  assert.ok(m.jettison('tank',1))
  const receipt=c.transfer.id
  assert.equal(c.loot[0].id,find.id)
  m.capture(0,{capture:false})
  m.capture(8,input)
  assert.equal(c.transfer.id,receipt+1)
  assert.ok(c.scrap[0].taken)
  g.time+=1801
  checkScrap(g)
  assert.ok(c.scrap[0].taken)
  g.player.z+=145
  g.inView=()=>true
  checkScrap(g)
  assert.ok(c.scrap[0].taken)
  g.inView=()=>false
  checkScrap(g)
  assert.equal(c.scrap[0].cycle,2)
  assert.notEqual(c.scrap[0].id,find.id)
  assert.equal(c.cargo[0].id,find.id)
  assert.ok(validInventory(c))
})

test('13.4 · moving away beyond 320 m, obstruction, overdrive and full hold release the reservation',()=>{
  for(const event of ['range','rock','boost','full']){
    const g=start(),m=g.mining,c=g.campaign
    const input={capture:true,lootId:c.scrap[0].id}
    m.capture(1/60,input)
    assert.equal(m.reserved,2)
    if(event==='range')g.player.x-=25
    if(event==='rock')g.obstacles=()=>[{...c.scrap[0],kind:'rock',r:.7}]
    if(event==='boost')input.boost=true
    if(event==='full')c.cargo.push(mineral('full','scheelite',24,'Y1'))
    m.capture(1/60,input)
    assert.equal(m.reserved,0)
    assert.ok(!c.scrap[0].taken)
  }
})

test('13.4 · four hull sides and five moving banked hulls at 30, 60, 120 Hz',()=>{
  for(const ship of Object.values(FLEET))for(const hz of [30,60,120]){
    const scale=.505*ship.scale
    for(const [x,z] of [[4+6/scale,0],[-4-6/scale,0],[0,-7-6/scale],[0,6+6/scale]]){
      const p={kind:'player',x:1,z:0,angle:.14,scale,ship:ship.key}
      const drop=fromLocal(p,{x,z})
      const lock=tractorLock(p,drop)
      assert.ok(distance(tractorPath(p,lock,0),drop)<1e-6)
      for(let i=0;i<hz*lock.seconds;i++){
        const t=i/(hz*lock.seconds)
        Object.assign(p,{pitch:.09*Math.sin(t*5),bank:.16*Math.sin(t*6),angle:.14+.27*t,x:1+t})
        const point=tractorPath(p,lock,t)
        const inverse=new Quaternion().setFromEuler(new Euler(p.pitch,p.angle+Math.PI,p.bank,'YXZ')).invert()
        const local=point.sub(new Vector3(p.x,0,p.z)).applyQuaternion(inverse).divideScalar(scale)
        if(Math.abs(local.x)<3.55&&local.z>-6.94&&local.z<5.65&&t<.82){
          assert.ok(local.y<=-1-.45/scale,ship.key+' '+local.toArray())
        }
      }
      assert.ok(receiver(p,lock).distanceTo(tractorPath(p,lock,1))<1e-6)
    }
  }
})

test('34.2 · cargo sale and transfer require a real B2 berth, including legacy saves',()=>{
  for(const patch of [{docked:true},{port:'B2'},{port:'B3'},{port:'B4'},{port:'B1'},
    {port:'KB2'},{port:'SB2'},{port:'B2',docked:false},{port:'B2',recovery:{}}]){
    const c={...createCampaign(),docked:true,...patch,cargo:[mineral('a','scheelite',1,'Y5')]}
    const selections=[{id:'a',quantity:1}]
    for(const action of ['sellCargo','sellOre','transfer']){
      const trial=structuredClone(c)
      const op=action==='sellOre'?{action,selections}:offerCargo(c,selections,action)
      const allowed=c.docked&&!c.recovery&&(!c.port||c.port==='B2')
      assert.equal(transact(trial,op),allowed)
      if(!allowed)assert.deepEqual(trial,c)
      else{
        assert.equal(trial.credits,action==='transfer'?300:335)
        assert.equal(cargoUsed(trial),0)
        assert.equal(trial.receipt.id,1)
      }
    }
  }
})

test('34.3 · both sources skip locked stacks, reject overruns and retain original IDs',()=>{
  for(const list of ['cargo','minerals'])for(const reverse of [false,true]){
    const c={...createCampaign(),docked:true,port:'B2'}
    c[list]=[{...mineral('seal','scheelite',1,'Y5'),locked:true},mineral('ore','scheelite',3,'Y5')]
    if(reverse)c[list].reverse()
    const before=structuredClone(c)
    const [{available,quantity}]=manifest({cargo:c[list]})
    assert.deepEqual([quantity,available],[4,3])
    assert.deepEqual(selectLots(c,'scheelite',4,false,list),[])
    const lots=selectLots(c,'scheelite',2,false,list)
    assert.deepEqual(lots,[{list,id:'ore',quantity:2}])
    const op=offerCargo(c,lots)
    for(const patch of [{list:list==='cargo'?'minerals':'cargo'},{quantity:4},{quantity:.5},{volume:0},{value:1},{id:'seal'}]){
      assert.equal(transact(c,{...op,selections:[{...op.selections[0],...patch}]}),false)
      assert.deepEqual(c,before)
    }
    assert.ok(transact(c,op))
    assert.equal(c.credits,370)
    assert.deepEqual(c[list].map(x=>[x.id,x.quantity]),before[list].map(x=>[x.id,1]))
    assert.equal(c.finance.rows[0].ref,1)
  }
})

test('34.3 · a combined quote frees only the hold and cannot substitute a new lot',()=>{
  const c={...createCampaign(),docked:true,port:'B2',cargo:[mineral('a','scheelite',2,'Y5')],
    minerals:[mineral('b','scheelite',3,'Y5')]}
  const lots=[...selectLots(c,'scheelite',1,false,'cargo'),...selectLots(c,'scheelite',2,false,'minerals')]
  const op=offerCargo(c,lots)
  for(const mutate of [
    x=>x.minerals[0].id='replacement',
    x=>x.cargo.push(x.minerals.pop()),
    x=>x.cargo[0].locked=true,
    x=>x.credits++,
    x=>x.receipt.id++
  ]){
    const trial=structuredClone(c)
    mutate(trial)
    const before=structuredClone(trial)
    assert.equal(transact(trial,op),false)
    assert.deepEqual(trial,before)
  }
  assert.ok(transact(c,op))
  assert.deepEqual([c.credits,cargoUsed(c),c.minerals[0].quantity],[405,1,1])
  const after=structuredClone(c)
  assert.equal(transact(c,op),false)
  assert.deepEqual(c,after)
  assert.deepEqual(c.finance.rows.map(r=>[r.ref,r.amount]),[[1,105]])
})
