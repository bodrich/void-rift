import {test} from 'node:test'
import assert from 'node:assert/strict'
import {QUESTS} from '../src/quest-catalog.js'
import {accept,available,countQuests,current,defer,initQuests,questStep,requirement,
  stash,submit,target,validQuests,command} from '../src/quests.js'
import {plan} from '../src/quest-steps.js'
import {validProfile,Profiles} from '../src/profile.js'
import {SectorBattle} from '../src/simulation.js'
import {getLoadout,createCampaign,transact} from '../src/inventory.js'
import {Mining} from '../src/mining.js'
import {cargoUsed,scrap} from '../src/cargo.js'
import {BY_ID,DOCK} from '../src/sector.js'
import {createPuzzle,finishPuzzle,play,check,guide} from '../src/puzzles.js'
import {beginRecovery,completeRecovery} from '../src/economy.js'

function sector(c={...createCampaign(),docked:false,seed:1876,target:null}){
  const g=new SectorBattle((event,o)=>{
    if(event==='archive'||event==='defeat')g.mining.reward(event,o)
  },getLoadout(c),c)
  g.mining=new Mining(g)
  initQuests(g)
  return g
}
function pier(g){
  Object.assign(g.player,DOCK)
  g.campaign.docked=true
  initQuests(g)
}
function tick(g,dt,input){
  g.time+=dt
  questStep(g,dt,input)
}
function snapshot(g){
  g.snapshot()
  const c=JSON.parse(JSON.stringify(g.campaign))
  assert.ok(validQuests(c),'quest integrity '+g.campaign.quests.tracked)
  assert.ok(validProfile(c),'save integrity '+g.campaign.quests.tracked)
  return c
}
function open(g,id){
  const o=g.ruins.find(site=>site.id===id)
  if(o.opened)return
  const p=(g.campaign.puzzles??={})[id]=createPuzzle(id)
  for(let i=0;i<64&&check(p);i++)play(p,guide(p))
  assert.ok(finishPuzzle(g,o,p),id)
  tick(g,.25)
}
function stations(g,preopen){
  pier(g)
  g.campaign.docked=false
  for(const point of g.points){
    if(['station','field'].includes(point.type)){
      g.player.x=point.x;g.player.z=point.z
      tick(g,.24)
    }
    if(preopen&&point.type==='ruin')open(g,point.id)
  }
}
function completeStep(g,variant=0){
  const c=current(g),{step:s,q,row}=c
  const before=row.step,label=q.id+' / '+before+' / '+s.label
  if(s.type==='archive')open(g,s.place)
  if(s.place){
    const end=target(g,c),p=g.player
    if(s.type==='escort'){
      const x=p.x,z=p.z,n=Math.ceil(Math.hypot(end.x-x,end.z-z)*2)
      for(let i=1;i<=n;i++){
        p.x=x+(end.x-x)*i/n;p.z=z+(end.z-z)*i/n
        tick(g,.1)
      }
    }else{
      p.x=end.x;p.z=end.z
    }
  }
  if(s.hold){
    if(s.window)tick(g,7-g.time%7)
    for(let i=0;i<Math.round(120*s.hold);i++)tick(g,1/120,{capture:true})
  }else{
    let answer=s.answer
    if(s.type==='choice'){
      const values=Object.keys(s.options)
      answer=values[variant%values.length]
    }
    if(s.answer!==undefined){
      assert.ok(submit(g,q.id,before,'?'),label)
      assert.equal(row.step,before)
    }
    assert.equal(submit(g,q.id,before,answer),'',label)
  }
  assert.equal(row.step,before+1,label)
  const balance=g.campaign.credits
  assert.ok(submit(g,q.id,before,null),'duplicate '+label)
  assert.equal(g.campaign.credits,balance)
}

test('73 distinct contracts with local channels, checked objectives and independent receipts',()=>{
  assert.deepEqual(QUESTS.map(q=>q.id),Array.from({length:73},(_,i)=>'Q'+String(i+1).padStart(3,'0')))
  assert.equal(new Set(QUESTS.map(q=>q.name)).size,73)
  assert.equal(QUESTS.slice(0,24).reduce((n,q)=>n+q.reward,0),7990)
  assert.equal(QUESTS.slice(24).reduce((n,q)=>n+q.reward,0),12730)
  for(const q of QUESTS){
    const steps=plan(q.n)
    assert.ok(steps.length>1&&steps.some(s=>['test','order','align','choice','capture','hold'].includes(s.type)))
    for(const s of steps)if(s.type==='order'){
      assert.ok([...s.answer].every(i=>s.items[i]))
      assert.equal(new Set(s.answer).size,s.answer.length)
    }
  }
  const g=sector(),b=g.campaign.quests
  assert.equal(available(b).length,0)
  assert.ok(!accept(g,'Q002'))
  pier(g)
  assert.equal(available(b).length,9)
  assert.ok(accept(g,'Q001'))
  assert.ok(accept(g,'Q033'))
  assert.ok(accept(g,'Q034'))
  assert.ok(defer(g,'Q033'))
  assert.ok(accept(g,'Q001'))
  completeStep(g)
  const next=sector(snapshot(g))
  assert.equal(current(next).row.step,1)
  assert.equal(next.campaign.quests.cases.Q033.status,'paused')
  assert.ok(accept(next,'Q033'))
  assert.ok(defer(next,'Q033',true))
  assert.equal(next.campaign.quests.tracked,null)
})

for(const variant of [0,1,2])test('full campaign, reload at each handoff, ending '+['open','quiet','watch'][variant],()=>{
  let g=sector()
  stations(g,variant>0)
  if(variant===1){
    pier(g)
    const c=g.campaign
    assert.ok(transact(c,{action:'buyHull',kind:'scout'}))
    assert.ok(transact(c,{action:'board',kind:'scout',moves:[{id:c.installed.engine,slot:'engine'}]}))
    g.refit(getLoadout(c));c.docked=false
  }
  const balance=g.campaign.credits
  for(const q of QUESTS){
    assert.ok(accept(g,q.id),q.id)
    while(current(g)){
      completeStep(g,variant)
      const data=snapshot(g)
      if(data.quests.packages.length||q.n===24)g=sector(data)
    }
    assert.ok(!accept(g,q.id))
    assert.equal(countQuests(g.campaign.quests),q.n)
    if(q.n===24){
      // Two locations for the cup are independent of all three endings.
      const point=g.campaign.quests.cases.Q024
      assert.equal(point.choices.ending,['open','quiet','watch'][variant])
    }
  }
  const c=snapshot(g),b=c.quests
  assert.equal(b.reserved,0)
  assert.equal(b.packages.length,0)
  assert.equal(Object.values(b.cases).reduce((sum,row)=>sum+row.receipt.amount,0),20720)
  const archives=Object.values(c.rewards.archives).reduce((sum,n)=>sum+n,0)
  assert.equal(c.credits-balance,20720+(variant?0:archives))
  assert.ok(c.cargo.some(item=>item.kind==='cable'&&item.source==='Q072'))
  assert.equal(c.cargo.some(item=>item.source==='Q038'),variant!==1)
  const data=new Map()
  const profile=new Profiles({getItem:key=>data.get(key),setItem:(k,v)=>data.set(k,v)})
  assert.ok(profile.save(c))
  assert.equal(countQuests(sector(profile.resume()).campaign.quests),73)
  c.quests.cases.Q024.receipt.amount++
  assert.ok(!validProfile(c))
})

test('sealed panels survive interrupted capture, full hold, recovery and storage at B2',()=>{
  const g=sector()
  stations(g)
  const c=g.campaign
  assert.ok(accept(g,'Q038'))
  for(let i=0;i<4;i++)completeStep(g)
  c.cargo.push(scrap('yard-load','cable',23,'Y8'))
  tick(g,2,{capture:true})
  assert.match(requirement(g,current(g)),/трюме/)
  assert.equal(c.quests.reserved,0)
  c.cargo.length=0
  tick(g,.5,{capture:true})
  assert.ok(g.questHold.lock.progress>0)
  tick(g,.5,{capture:false})
  assert.equal(g.questHold,null)
  completeStep(g)
  assert.equal(cargoUsed(c),2)
  const id=c.quests.packages[0].id
  g.player.hp=0;g.end='lost';beginRecovery(c)
  const rescue=sector(snapshot(g))
  completeRecovery(rescue.campaign)
  rescue.refit(getLoadout(rescue.campaign))
  pier(rescue)
  assert.ok(stash(rescue,id))
  assert.equal(cargoUsed(rescue.campaign),0)
  const resumed=sector(snapshot(rescue))
  assert.match(requirement(resumed,current(resumed)),/Заберите/)
  assert.ok(stash(resumed,id))
  assert.equal(cargoUsed(resumed.campaign),2)
  completeStep(resumed)
  completeStep(resumed)
  assert.ok(resumed.campaign.cargo.some(item=>item.id===id))
  assert.equal(resumed.campaign.quests.packages.length,0)
  assert.ok(!stash(resumed,id))
  snapshot(resumed)
})

test('convoy waits, loses contact and rejoins at its own checkpoint without moving the pilot',()=>{
  const g=sector()
  stations(g)
  accept(g,'Q027')
  completeStep(g)
  assert.ok(command(g,'Q027','wait'))
  const c=current(g),base=c.row.convoy.base
  Object.assign(g.player,{x:BY_ID.P2.x,z:BY_ID.P2.z+140})
  tick(g,.1)
  assert.equal(c.row.convoy.mode,'wait')
  command(g,'Q027','follow')
  tick(g,.1)
  assert.equal(c.row.convoy.mode,'lost')
  assert.equal(g.player.x,BY_ID.P2.x)
  assert.deepEqual(target(g,c),base)
  Object.assign(g.player,base)
  tick(g,.1)
  assert.equal(c.row.convoy.mode,'follow')
  snapshot(g)
})

test('all six epilogues commit independently from the same hearing and permit post-game work',()=>{
  const g=sector()
  stations(g,true)
  for(const q of QUESTS.slice(0,23)){
    accept(g,q.id)
    while(current(g))completeStep(g,0)
  }
  const before=snapshot(g)
  for(const ending of ['open','quiet','watch'])for(const cup of ['dock','ada']){
    const after=sector(structuredClone(before))
    accept(after,'Q024')
    completeStep(after)
    assert.equal(submit(after,'Q024',1,ending),'')
    assert.equal(submit(after,'Q024',2,cup),'')
    completeStep(after)
    const c=snapshot(after)
    assert.deepEqual(c.quests.cases.Q024.choices,{ending,cup})
    assert.equal(c.credits-before.credits,700)
    assert.equal(countQuests(c.quests),24)
    assert.ok(accept(after,'Q064'))
    assert.ok(!accept(after,'Q024'))
  }
})

test('an old profile restores local offers from its scans and opened archives alone',()=>{
  const g=sector()
  open(g,'P8')
  g.campaign.surveyTime.Y6=g.time
  const c=snapshot(g)
  delete c.quests
  delete c.puzzles
  assert.ok(validProfile(c))
  const resumed=sector(c),ids=available(c.quests).map(q=>q.id)
  assert.ok(ids.includes('Q064')&&ids.includes('Q070')&&!ids.includes('Q001'))
  const balance=c.credits
  initQuests(resumed)
  assert.equal(c.credits,balance)
  assert.ok(accept(resumed,'Q064'))
  assert.ok(!accept(resumed,'Q063'))
  const forged=snapshot(resumed)
  forged.quests.contacts.push('P7')
  assert.ok(!validProfile(forged))
})

test('local pursuit suspends quiet reads and a second tracked case cannot mask boost on Y5',()=>{
  const g=sector()
  stations(g)
  accept(g,'Q071')
  completeStep(g);completeStep(g);completeStep(g);completeStep(g)
  const c=current(g),group=g.groupsById.Y7
  const pos=target(g,c)
  Object.assign(g.player,pos)
  group.state='chase'
  tick(g,3)
  assert.match(requirement(g,c),/контакт/)
  group.state='cleared'
  tick(g,3)
  assert.equal(c.row.status,'done')
  accept(g,'Q037')
  completeStep(g)
  accept(g,'Q033')
  g.player.overdrive=true
  tick(g,.1,{boost:true})
  assert.equal(g.campaign.quests.cases.Q037.step,0)
  assert.equal(g.campaign.quests.tracked,'Q033')
})
