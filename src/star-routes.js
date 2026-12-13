import {BY_ID,GATE,Obstacles} from './sector.js'
import {distance,surface} from './flight.js'
import {validMarkers} from './markers.js'
import {seedVeins,validMining} from './mining.js'

const layouts={
  solveig:[['SB1','B1','Оттепель'],['SB2','B3','Спектр'],['SY1','Y4','Порог тени'],['SY2','Y1','Грани Фара'],['SG1','G1','Обратная линия']],
  cinnabar:[['KB1','B1','Горн'],['KB2','B3','Порог'],['KY1','Y5','Первый разлом'],['KY2','Y7','Рудный след'],['KY3','Y8','Дуга печей'],['KG1','G1','Обратная линия']]
}
export const localPoints=system=>layouts[system]?.map(([id,asset,name])=>({...BY_ID[asset],asset,id,name}))
const fields=['loot','veins','scanned','surveyTime']
export function validTravel(c){
  const system=c.system??'atlas'
  if(!validMarkers(c)||!['atlas','solveig','cinnabar'].includes(system))return false
  const remote=system!=='atlas',points=localPoints(system)
  if(c.docked&&(remote?!points.some(o=>o.id===c.port&&o.type==='station'):!/^B[1-4]$/.test(c.port??'B2')))return false
  const t=c.target
  if(t!=null&&!(typeof t==='string'?(remote?points.some(o=>o.id===t):Object.hasOwn(BY_ID,t)):
    t.system===system&&c.marks?.[system]?.some(p=>p.id===t.pin)))return false
  if(remote&&!c.worlds?.atlas)return false
  if(c.worlds){
    const taken=new Set(c.loot.map(o=>o.id))
    for(const [id,state] of Object.entries(c.worlds)){
      if(id===system||!['atlas','solveig','cinnabar'].includes(id)||!state||Object.keys(state).length!==fields.length||
        !fields.every(k=>Object.hasOwn(state,k))||!validMining({...c,...state,system:id}))return false
      for(const d of state.loot){if(taken.has(d.id))return false;taken.add(d.id)}
    }
  }
  return true
}
export function enterSystem(g){
  const points=localPoints(g.campaign.system)
  if(!points)return
  g.remote=true;g.points=points
  g.locations=new Map(points.map(o=>[o.asset,o]))
  g.terrain=new Obstacles(g.rocks.filter(o=>g.locations.has(o.field)))
  g.atlasGroups=g.groups;g.atlasRuins=g.ruins
  g.groups=[];g.ruins=[];g.enemies=[];g.targets=[];g.groupsById={}
}
// Prepare an independent snapshot. The active battle is replaced only after
// the full destination record has passed validation and durable write-back.
export function travelSnapshot(g,address){
  const original=g.campaign,source=original.system??'atlas'
  if(original.docked||g.end||g.mining?.lock||g.signals?.active?.phase||original.extras?.gate?.proofs.length!==14||
    (source==='atlas'?!Object.hasOwn(layouts,address):address!=='atlas'))throw Error('Переход недоступен')
  const expedition=original.frontier?.[source]?.mission
  if(expedition&&!expedition.closed)throw Error('Передайте экспедицию диспетчеру')
  if(surface(g.player,{x:GATE.x-18,z:GATE.z}).distance>10)throw Error('Подойдите к западному пульту')
  if(original.extras?.contract?.kind==='escort'||Object.values(original.quests.cases).some(r=>r.convoy&&r.status==='active'))throw Error('Завершите сопровождение')
  const c=structuredClone(original)
  const exit={x:GATE.x,z:GATE.z+42}
  if(address==='atlas'&&c.world.groups.some(q=>q.members.some(m=>distance(m,exit)<g.player.extent+6)))throw Error('Выход занят. Дождитесь свободного створа')
  const worlds=c.worlds??={}
  worlds[source]=Object.fromEntries(fields.map(k=>[k,c[k]]))
  Object.assign(c,worlds[address]??{loot:[],scanned:{},surveyTime:{},veins:seedVeins(g.rocks)})
  delete worlds[address]
  Object.assign(c,{system:address,docked:false,port:address==='atlas'?'B2':address==='solveig'?'SB1':'KB1',target:null,route:null})
  if(c.industry)delete c.industry.route
  Object.assign(c.world.player,exit,{vx:0,vz:0,angle:0,omega:0,bank:0,pitch:0})
  return c
}
