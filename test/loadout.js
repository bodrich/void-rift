import {createFit,resolveLoadout} from '../src/equipment.js'
import {primaryState} from '../src/arsenal.js'

// Combat tests that exercise every system give the pilot a complete rig.
export function fullFit(spares=[]){
  const installed={port:'laser-0',starboard:'laser-0',aft:'missile-0',
    gun:'gatling',engine:'quad',shield:'aegis',repair:'nano'}
  const inventory={}
  for(const id of [...Object.values(installed),...spares])inventory[id]=(inventory[id]??0)+1
  return createFit({installed,inventory})
}

export const fullLoadout=()=>resolveLoadout(fullFit())

// Exercise the shared combat simulation without putting retired models
// back in the player's catalogue, inventory or rewards.
export function testPrimary(player,kind){
  if(kind===player.primary.kind)return
  const heavy=['rail','grenade','plasma','emp','salvo','swarm'].includes(kind)
  const gun={...player.loadout.gun,kind,heavy}
  player.loadout.gun=gun
  player.primary=player.primaries[0]=primaryState(gun,player.loadout.perks)
}
