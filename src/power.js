import {VECTOR} from './chapters.js'
import {HULLS} from './fleet.js'
import {SLOTS,itemFor} from './equipment.js'

// Permanent hangar rating. The starter's 1,000 points come from the hull
// (360), machine gun (400) and engine (240). Round per slot so the numbers
// in the breakdown and every swap preview add up exactly.
export function itemPower(item){
  if(!item||item.empty)return 0
  switch(item.type){
    case 'turret':return Math.round(12*item.damage/item.interval)
    case 'gun':return Math.round(600*item.damageFactor)
    case 'engine':return Math.round(80*(item.thrust+item.speed+item.handling))
    // Count five seconds of recharge after the Aegis delay. Even the
    // smallest rate increase then adds at least one whole power point.
    case 'shield':return Math.round(2*(item.capacity+recovery(item,11)))
    // Six active seconds at the base delay keep Nanoswarm I at 120 points.
    // Each later 0.05 s delay reduction is worth at least one point.
    case 'repair':return Math.round(20*recovery(item,14))
  }
}

function recovery(item,seconds){
  return item.regen*Math.max(0,seconds-item.delay)
}

export function shipPower(fit){
  const hull=2*HULLS[VECTOR.key].hp
  const slots={}
  let total=hull
  for(const {key} of SLOTS){
    slots[key]=itemPower(itemFor(fit,fit.installed[key]))
    total+=slots[key]
  }
  return {total,hull,slots}
}

// Model-wide upgrades and merges can affect several sockets at once.
export function previewPower(fit,change){
  const copy=structuredClone(fit)
  change(copy)
  return shipPower(copy).total-shipPower(fit).total
}
