import {createFit,resolveLoadout} from '../src/equipment.js'

// Combat tests that exercise every system give the pilot a complete rig.
export function fullFit(spares=[]){
  const installed={port:'laser-0',starboard:'laser-0',aft:'missile-0',
    gun:'gatling',engine:'quad',shield:'flux',repair:'nano'}
  const inventory={}
  for(const id of [...Object.values(installed),...spares])inventory[id]=(inventory[id]??0)+1
  return createFit({installed,inventory})
}

export const fullLoadout=()=>resolveLoadout(fullFit())
