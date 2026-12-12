import assert from 'node:assert/strict'
import {createPuzzle,finishPuzzle,check,guide,play} from '../src/puzzles.js'
export function solveArchive(g,site){
  const p=(g.campaign.puzzles??={})[site.id]=createPuzzle(site.id)
  for(let i=0;i<30&&check(p);i++)play(p,guide(p))
  assert.ok(finishPuzzle(g,site,p))
}
