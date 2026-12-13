import {postFinance} from './finance.js'
import {bounty,signedEvent} from './watch.js'
import {rescuePort,portBeacon} from './sector.js'
import {cargoUsed} from './cargo.js'
import {distance,turn} from './flight.js'
// Keep only the latest composition per patrol. A delayed event from an older
// composition is stale even after the patrol has respawned.
export function claimReward(campaign,name,source,rollDrop){
  const ledger=campaign.rewards??={archives:{},patrols:{}}
  const {id}=source
  let amount,bonus=0
  if(name==='archive'){
    if(Object.hasOwn(ledger.archives,id))return null
    amount=source.cache.reward
    ledger.archives[id]=amount
  }else if(name==='defeat'||name==='passage'){
    const {group,generation,total,last,kind,ticket}=source
    if(name==='defeat'?!signedEvent(campaign,source):ticket?.result!=='passage')return null
    let roster=ledger.patrols[group]
    if(!roster||roster.generation<generation){
      roster=ledger.patrols[group]={generation,paid:{},cleared:false}
    }
    if(generation!==roster.generation||Object.hasOwn(roster.paid,id)||roster.passed===id)return null
    const base=ticket?.base??bounty[source.classId]??(kind==='heavy'?250:100)
    if(name==='passage'){
      roster.passed=id
      amount=ticket.choice==='credits'?base*.4:0
      postFinance(campaign,amount,'Проход · '+id,{category:'Выкуп',port:group,ref:id,detail:ticket.choice})
      return {id,amount,bonus}
    }
    amount=base*(ticket?.commander?1.5:1)
    // A null entry is a recorded unsuccessful roll, not an unclaimed kill.
    roster.paid[id]=rollDrop?.(source)?.id??null
    if(last&&!roster.cleared&&!roster.passed&&Object.keys(roster.paid).length===total){
      bonus={1:0,2:100,3:150,4:225,5:300}[total]
      roster.cleared=true
    }
  }else return null
  const port=source.group??id,ref=(campaign.system??'atlas')+'/'+id
  postFinance(campaign,amount,(name==='archive'?'Архив · ':'Победа · ')+id,
    {category:name==='archive'?'Архивы':'Бой',port,ref})
  if(bonus)postFinance(campaign,bonus,'Премия за отряд · '+port,{category:'Бой',port,ref:ref+'/squad'})
  return {id,amount,bonus}
}

export const TARIFFS={
  standard:{name:'Базовый',fee:0,percent:5},
  shared:{name:'Попутный',fee:20,percent:1},
  priority:{name:'Приоритетный',fee:60,percent:2}
}
export function activePolicy(c){
  const i=c.industry,p=i?.policies[c.ship]
  return p&&p.until>i.time?p:null
}
export function insure(c,tariff){
  const offer=TARIFFS[tariff],i=c.industry
  if(!i||!c.docked||!offer?.fee||c.recovery||activePolicy(c)||offer.fee>c.credits)return false
  const row=postFinance(c,-offer.fee,'Полис · '+offer.name,{category:'Страхование'})
  i.policies[c.ship]={id:row.id,tariff,until:i.time+1800}
  return true
}
export function towTime(standard,tariff,loaded){
  const base=Math.max(5,standard)
  return tariff==='shared'?base+8:tariff==='priority'&&!loaded?Math.max(5,base*.8):base
}
export function towEstimate(c,p,view,tariff=activePolicy(c)?.tariff??'standard'){
  const loaded=cargoUsed(c)>0,d=distance(p,portBeacon(rescuePort(c)))
  // Include the loaded rigging time. From Y5 a voluntary loss used to
  // deliver cargo faster than flying to B2 with a working engine.
  const base=loaded?d/7.55+13.4:d/52
  const swing=view&&!view.reducedMotion?1.65*Math.abs(turn(view.bearing,-.55)):0
  return Math.max(swing,towTime(base,tariff,loaded))
}
export function deathPenalty(c){
  const tariff=activePolicy(c)?.tariff??'standard'
  return c.recovery?.penalty??Math.floor(c.credits*TARIFFS[tariff].percent/100)
}
export function beginRecovery(c,p=c.world?.player,view){
  if(!c.recovery){
    const id=(c.deaths??0)+1,policy=activePolicy(c),tariff=policy?.tariff??'standard'
    const port=rescuePort(c),tug=c.industry?.firms.tug
    const own=port==='B2'&&!!tug&&!tug.paused&&!tug.busy
    if(own)tug.busy=true
    c.recovery={id,tariff,name:TARIFFS[tariff].name,penalty:deathPenalty(c),wallet:c.credits,own,
      ship:c.ship,policy:policy?.id??null,port,volume:cargoUsed(c),duration:p?towEstimate(c,p,view,tariff):5}
  }
  return c.recovery
}
export function validRecovery(c){
  const e=c.recovery
  if(!e)return e==null
  const p=activePolicy(c)
  if(e.id!==(c.deaths??0)+1||e.penalty>c.credits)return false
  if(e.tariff===undefined)return e.penalty===Math.floor(c.credits/20)
  return e.ship===c.ship&&e.port===rescuePort(c)&&e.wallet===c.credits&&e.volume===cargoUsed(c)&&
    e.tariff===(p?.tariff??'standard')&&e.policy===(p?.id??null)&&Number.isFinite(e.duration)&&e.duration>=5&&
    e.penalty===Math.floor(e.wallet*TARIFFS[e.tariff].percent/100)
}
export function completeRecovery(c){
  const e=c.recovery
  if(!e)return 0
  postFinance(c,-e.penalty,'Буксир · '+(e.name??'Базовый'),{category:'Эвакуация',port:e.port??'B2',ref:e.id})
  if(e.policy)delete c.industry.policies[e.ship]
  c.deaths=e.id
  c.recovery=null
  return e.penalty
}
