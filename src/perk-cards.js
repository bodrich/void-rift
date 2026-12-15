import {t} from './i18n.js'
import {PERKS,TIERS,level} from './perks.js'

function highlight(text){
  return text.replace(/[±+−]?\d+(?:[.,]\d+)?(?:%|°| [мсms](?!\p{L}))?/giu,n=>`<strong>${n}</strong>`)
}

const insignia={
  common:'M12 4 20 12 12 20 4 12Z M12 8 8 12 12 16 16 12Z',
  rare:'M12 1 15 9 23 12 15 15 12 23 9 15 1 12 9 9Z',
  epic:'M12 0 16 12 12 24 8 12Z M0 5 8 9 5 12 8 15 0 19 3 12Z M24 5 16 9 19 12 16 15 24 19 21 12Z',
  legendary:'M12 0 14 8 21 3 17 10 24 12 17 14 21 21 14 16 12 24 10 16 3 21 7 14 0 12 7 10 3 3 10 8Z M12 8 10 12 12 16 14 12Z'
}

export function perkCard(run,key,index){
  const {name,tier,description,repeat}=PERKS[key]
  const count=level(run,key)
  const hint=repeat?`<span class="repeat">${count?t.offer.taken(count):t.offer.repeat}</span>`:''
  return `<button type="button" class="perk" data-tier="${tier}" data-action="take:${key}" aria-keyshortcuts="${index+1}">
    <kbd>${index+1}</kbd>
    <span class="perk-copy">
      <span class="rarity"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${insignia[tier]}"/></svg>${TIERS[tier].name}${hint}</span>
      <b>${name}</b><span class="perk-effect">${highlight(description)}</span>
    </span>
    <canvas width="920" height="600" aria-hidden="true" data-preview="${key}"></canvas>
  </button>`
}

export function pickedPerks(run){
  if(!run?.picks.length)return ''
  const rows=[...new Set(run.picks)].map(key=>{
    const {name,description,tier}=PERKS[key],count=level(run,key)
    return `<div data-tier="${tier}"><b>${name}${count>1?' ×'+count:''}</b> ${description}</div>`
  })
  return `<details class="picked"><summary>${t.offer.picked} (${run.picks.length})</summary>${rows.join('')}</details>`
}
