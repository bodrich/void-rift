import {signalPoint,withinSignal} from '../src/quest-signals.js'
import assert from 'node:assert/strict'
import {QUESTS} from '../src/quest-catalog.js'
import {accept,current,initQuests,questStep,submit,target,validQuests} from '../src/quests.js'
import {validProfile} from '../src/profile.js'
import {SectorBattle} from '../src/simulation.js'
import {getLoadout,createCampaign} from '../src/inventory.js'
import {Mining} from '../src/mining.js'
import {DOCK} from '../src/sector.js'
import {createPuzzle,finishPuzzle,play,check,guide} from '../src/puzzles.js'

export function sector(c={...createCampaign(),docked:false,seed:1876,target:null}){
  const g=new SectorBattle((event,o)=>{
    if(event==='archive'||event==='defeat')g.mining.reward(event,o)
  },getLoadout(c),c)
  g.mining=new Mining(g)
  initQuests(g)
  return g
}
export function pier(g){
  Object.assign(g.player,DOCK)
  g.campaign.docked=true
  initQuests(g)
}
export function tick(g,dt,input){
  g.time+=dt
  questStep(g,dt,input)
}
export function snapshot(g){
  g.snapshot()
  const c=JSON.parse(JSON.stringify(g.campaign))
  assert.ok(validQuests(c),'quest integrity '+g.campaign.quests.tracked)
  assert.ok(validProfile(c),'save integrity '+g.campaign.quests.tracked)
  return c
}
export function open(g,id){
  const o=g.ruins.find(site=>site.id===id)
  if(o.opened)return
  const p=(g.campaign.puzzles??={})[id]=createPuzzle(id)
  for(let i=0;i<64&&check(p);i++)play(p,guide(p))
  assert.ok(finishPuzzle(g,o,p),id)
  tick(g,.25)
}
export function stations(g,preopen){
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
export function meet(g,id){
  const q=QUESTS[Number(id.slice(1))-1]
  if(q.source==='B2')pier(g)
  else{
    g.campaign.docked=false
    Object.assign(g.player,signalPoint(q.source))
    if(q.source.startsWith('P'))open(g,q.source)
    tick(g,.25)
  }
  assert.ok(withinSignal(g,q.source),id+' at '+q.source)
  assert.ok(accept(g,id),id)
  g.campaign.docked=false
}
export function completeStep(g,variant=0){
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

import {gateTarget,gateAction,gateStep} from '../src/quest-gate.js'
import {initIndustry} from '../src/industry.js'
import {initLife} from '../src/sector-life.js'
import {initFrontier} from '../src/frontier.js'
import {exportSnapshot} from '../src/save-vault.js'
import {pathToFileURL} from 'node:url'
import {mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'

// Build through normal quest reducers, never through a synthetic row or
// balance. The test pilot visits each real sender before accepting work.
export function campaignFixture({variant=0,all=true,gate=true}={}){
  const g=sector(),c=g.campaign
  initIndustry(c);initLife(g);initFrontier(c)
  stations(g,true)
  for(const q of QUESTS.slice(0,all?73:24)){
    if(q.n>24)meet(g,q.id)
    else assert.ok(accept(g,q.id))
    while(current(g))completeStep(g,variant)
  }
  if(gate)for(let i=0;i<14;i++){
    const {o,pos,step}=gateTarget(g)
    c.docked=o.type==='station'
    if(c.docked)c.port=o.id
    Object.assign(g.player,{x:pos.x,z:pos.z,vx:0,vz:0})
    if(i===4)gateStep(g,2,{capture:true})
    else assert.equal(gateAction(g,i,i===5?'cool':i===13?'solveig':step[4]),'')
  }
  return snapshot(g)
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const dir=process.argv[2]??'/private/tmp/atlas-fixtures'
  await mkdir(dir,{recursive:true})
  for(const variant of [0,1,2]){
    const data=campaignFixture({variant})
    const name=data.quests.cases.Q024.choices.ending
    const path=join(dir,name+'.json')
    const file=exportSnapshot({data,date:new Date().toISOString(),name,sequence:1})
    await writeFile(path,file)
    console.log(name,path,Object.keys(data.quests.cases).length,data.extras.gate.address)
  }
}
