// Run with node scripts/economy-audit.js. The pilot lives in this test only.
// Simulated ticks are counted separately from assumed human/menu delays.
import assert from 'node:assert/strict'
import {createCampaign,getLoadout,transact} from '../src/inventory.js'
import {SectorBattle} from '../src/simulation.js'
import {Mining} from '../src/mining.js'
import {DOCK,START,BY_ID} from '../src/sector.js'
import {distance,heading,turn} from '../src/flight.js'
import {Manoeuvre,approach} from '../src/docking.js'
import {beginRecovery,completeRecovery} from '../src/economy.js'
import {validProfile} from '../src/profile.js'

const dt=1/120
const ui={fit:6,sale:4,confirm:1}
const speed=p=>Math.hypot(p.vx,p.vz)
const fixed=n=>n.toFixed(2)
function seedRandom(){
  let seed=9841
  return ()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
}

function pilot(c){
  const contacts=[]
  const game=new SectorBattle((name,o)=>{
    if(name==='archive'||name==='defeat')game.mining.reward(name,o)
    if(name==='contact')contacts.push(o.id)
    if(name==='lost')beginRecovery(c)
  },getLoadout(c),c)
  // Isolate guaranteed income from random trophy prices.
  game.mining=new Mining(game,()=>.99)
  const p=game.player
  let ticks=0
  function step(input={}){
    game.step(dt,input)
    game.mining.step(dt,input)
    assert.ok(++ticks<240/dt,'Route exceeded four minutes')
  }
  function wait(seconds,input){
    for(let i=0;i<Math.round(seconds/dt);i++)step(input)
  }
  function berth(mode){
    const views={bearing:0,inclination:46,range:28.8}
    const m=new Manoeuvre(game,mode,views)
    if(mode==='in')assert.ok(approach(game)?.allowed)
    let done=false
    do {
      done=m.step(game,dt,views)
      if(mode==='rescue')ticks++
      else step({docking:true})
    }while(!done)
    c.docked=mode!=='out'
    if(c.docked){
      if(mode==='rescue')completeRecovery(c)
      game.refit(getLoadout(c))
    }
  }
  // Turn from rest, then fly and brake to a stop. No boost or pose changes.
  function leg(q,stop=0){
    while(!game.end){
      const angle=turn(p.angle,heading(p,q))
      if(Math.abs(angle)<.001&&Math.abs(p.omega)<.01)break
      const steer=Math.abs(angle)>p.omega**2/(2*2.52)?Math.sign(angle):0
      step({steer,brake:true})
    }
    while(!game.end&&distance(p,q)>stop+speed(p)**2/16.6)step({throttle:1})
    while(!game.end&&speed(p)>.001)step({brake:true})
    if(!game.end)assert.ok(Math.abs(distance(p,q)-stop)<.35,'Failed to stop at '+JSON.stringify(q))
  }
  return {game,contacts,step,wait,berth,leg,time:()=>ticks*dt}
}

function work(route,run,precise){
  const {game:g,step,wait,leg}=run,c=g.campaign
  if(route==='P3'){
    step({interact:true})
    assert.ok(g.ruins.find(o=>o.id==='P3').visited)
    wait(1.5)
    leg(BY_ID.P3.cache)
    step({interact:true})
    assert.equal(c.rewards.archives.P3,BY_ID.P3.cache.reward)
  }else if(route==='R6'){
    const group=g.groupsById.R6,p=g.player
    while(group.members.length&&!g.end){
      const target=group.members[0]
      const delta=turn(p.angle,heading(p,target))
      step({fire:true,primary:Math.abs(delta)<.12,brake:true,steer:Math.sign(delta-p.omega*.25),
        target,ax:target.x-p.x,az:target.z-p.z})
    }
    assert.equal(g.kills,2)
    assert.equal(c.credits,600)
    assert.ok(c.rewards.patrols.R6.cleared)
    while(Math.abs(p.omega)>.001||speed(p)>.001)step({brake:true})
  }else{
    const rockId='Y5-1',vein=c.veins[rockId]
    step({alt:true,rockId})
    assert.ok(vein.scanned)
    wait(1.5)
    for(let i=0;i<3;i++){
      while(!c.loot.length)step({rockId,fire:true,precise})
      const input={capture:true,lootId:c.loot[0].id}
      if(!i){
        wait(.8,input)
        assert.ok(g.mining.lock)
        wait(.7)
        assert.equal(c.cargo.length,0)
        assert.equal(g.mining.reserved,0)
      }
      while(c.loot.length)step(input)
      assert.equal(c.cargo.length,i+1)
    }
    assert.equal(vein.sections,0)
    assert.equal(c.cargo.reduce((n,item)=>n+item.quantity,0),precise?9:6)
  }
  assert.equal(g.end,'')
}

function sortie(route,precise=false){
  const c={...createCampaign(),docked:true,seed:9841}
  const mining=route==='Y5',start=c.credits
  if(mining){
    assert.ok(transact(c,{action:'buy',kind:'drill'}))
    assert.ok(transact(c,{action:'equip',id:c.items.at(-1).id,slot:'port'}))
  }
  const fitted=c.credits,run=pilot(c)
  Object.assign(run.game.player,DOCK,{angle:Math.PI/2})
  run.berth('out')
  if(mining)run.leg(START)
  run.leg(mining?BY_ID.Y5.approach:BY_ID[route],route==='R6'?14:0)
  const outbound=run.time()
  work(route,run,precise)
  const task=run.time()-outbound
  assert.deepEqual(run.contacts,route==='R6'?['R6']:[])
  run.game.snapshot()
  assert.ok(validProfile(c))

  // Each branch starts from the same position, hold, ledger and damage.
  function finish(mode){
    Math.random=seedRandom()
    const copy=structuredClone(c),back=pilot(copy),g=back.game
    const expected=structuredClone(c.cargo)
    let danger=0,tow=0
    if(mode==='normal'){
      if(mining)back.leg(START)
      back.leg(DOCK,8)
      assert.deepEqual(back.contacts,[])
      back.berth('in')
    }else{
      if(mode==='instant'){
        // Counterfactual lower bound on the cost of wrecking a ship.
        g.damage(g.player,{x:g.player.x,z:g.player.z,damage:1000})
        back.step()
      }else{
        const nearest=g.groups.filter(o=>o.members.length)
          .sort((a,b)=>distance(g.player,a)-distance(g.player,b))[0]
        back.leg(nearest,10)
        while(!g.end)back.step({brake:true})
      }
      assert.equal(g.end,'lost')
      danger=back.time()
      while(g.resultTime<=1.14)back.step()
      const before=back.time()
      back.berth('rescue')
      tow=back.time()-before
      assert.equal(copy.deaths,1)
      assert.equal(completeRecovery(copy),0)
    }
    assert.deepEqual(copy.cargo,expected)
    const penalty=c.credits-copy.credits
    assert.equal(penalty,mode==='normal'?0:Math.floor(c.credits/20))
    if(mining){
      const selections=copy.cargo.map(({id,quantity})=>({id,quantity}))
      assert.ok(transact(copy,{action:'sellOre',selections}))
      assert.equal(copy.cargo.length,0)
    }
    g.snapshot()
    assert.ok(validProfile(copy))
    const menus=(mining?ui.fit+ui.sale:0)+(mode==='normal'?0:ui.confirm)
    const total=outbound+task+back.time()+menus
    const earned=copy.credits-fitted,net=copy.credits-start
    return {mode,route:route+(mining?(precise?' +':' −'):''),contacts:back.contacts.join(','),
      outbound:fixed(outbound),task:fixed(task),danger:fixed(danger),tow:fixed(tow),back:fixed(back.time()),menus,total:fixed(total),
      penalty,earned,net,credits:copy.credits,rate:fixed(earned*60/total),netRate:fixed(net*60/total)}
  }
  return ['normal','instant','patrol'].map(finish)
}

const original=Math.random
try{
  const results=[]
  for(const [route,precise] of [['P3'],['Y5'],['Y5',true],['R6']]){
    Math.random=seedRandom()
    results.push(...sortie(route,precise))
  }
  console.table(results)
}finally{Math.random=original}
