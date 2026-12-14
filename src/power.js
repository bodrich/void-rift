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
    // Beams, bursts and EMP have different jobs. Rate their upgrades on
    // the same scale instead of treating one tick as a whole volley.
    case 'gun':return Math.round(600*item.damageFactor)
    case 'engine':return Math.round(80*(item.thrust+item.speed+item.handling))
    // Credit recovery after the initial delay, over an 8 s shield break
    // or a longer 20 s repair window.
    case 'shield':return Math.round(2*(item.capacity+recovery(item,8)))
    case 'repair':return Math.round(10*recovery(item,20))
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
