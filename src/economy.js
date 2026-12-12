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
  }else if(name==='defeat'){
    const {group,generation,total,last,kind}=source
    let roster=ledger.patrols[group]
    if(!roster||roster.generation<generation){
      roster=ledger.patrols[group]={generation,paid:{},cleared:false}
    }
    if(generation!==roster.generation||Object.hasOwn(roster.paid,id))return null
    amount=kind==='heavy'?250:100
    // A null entry is a recorded unsuccessful roll, not an unclaimed kill.
    roster.paid[id]=rollDrop(source)?.id??null
    if(last&&!roster.cleared){
      bonus={1:0,2:100,3:150,4:225,5:300}[total]
      roster.cleared=true
    }
  }else return null
  campaign.credits+=amount+bonus
  return {id,amount,bonus}
}

export function deathPenalty(campaign){
  return campaign.recovery?.penalty??Math.floor(campaign.credits/20)
}

export function beginRecovery(campaign){
  if(!campaign.recovery){
    const id=(campaign.deaths??0)+1
    campaign.recovery={id,penalty:deathPenalty(campaign)}
  }
  return campaign.recovery
}

// Call at the berth, in the same save as the repaired hull and docked pose.
export function completeRecovery(campaign){
  const event=campaign.recovery
  if(!event)return 0
  campaign.credits-=event.penalty
  campaign.deaths=event.id
  campaign.recovery=null
  return event.penalty
}
