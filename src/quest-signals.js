import {BY_ID} from './sector.js'
import {distance,surface} from './flight.js'
import {QUESTS} from './quest-catalog.js'

// The relays are fixed independently of patrol generation, heading and life.
// At 900 m from the patrol centre the listening radius ends outside pursuit.
const bearings=[.15,1.37,2.34,-.68,-1.42,2.72,.45,2.35,-.88,-1.9]
const relays=Object.fromEntries(bearings.map((angle,i)=>{
  const id='R'+(i+1),o=BY_ID[id]
  return [id,{x:o.x+45*Math.cos(angle),z:o.z+45*Math.sin(angle)}]
}))
export const inAtlas=c=>!c.system||c.system==='atlas'
export const dockId=c=>c.docked?(c.port??'B2'):null
export function signalPoint(id){
  const o=BY_ID[id]
  if(!o)return
  if(o.type==='patrol')return relays[id]
  if(o.type==='gate')return {x:o.x+18,z:o.z}
  return o.cache??o.approach??o
}
export const signalLabel=id=>({
  station:id==='B2'?'Стыковка с «Атласом»':'В пределах 200 м от безопасной зоны',
  field:'До кромки поля 160 м · бур не требуется',
  ruin:'Открыть архив и вернуться к панели · 180 м',
  patrol:'Внешний ретранслятор · 180 м',
  gate:'Восточный участок обода · 200 м'
})[BY_ID[id]?.type]
export const gap=(p,o)=>p.kind==='player'?surface(p,o).distance:distance(p,o)
export function withinSignal(g,id){
  const c=g.campaign,o=BY_ID[id]
  if(!inAtlas(c)||!o)return false
  if(id==='B2')return dockId(c)==='B2'
  if(c.docked)return dockId(c)===id
  if(o.type==='station')return gap(g.player,o)<=o.safe+10
  if(o.type==='field')return gap(g.player,o)<=o.r+8
  if(o.type==='ruin'&&!g.ruins?.find(p=>p.id===id)?.opened)return false
  return gap(g.player,signalPoint(id))<=(o.type==='gate'?10:9)
}
export function localOffers(g){
  const b=g.campaign.quests
  return QUESTS.filter(q=>q.n>24&&!b.cases[q.id]&&withinSignal(g,q.source))
}
