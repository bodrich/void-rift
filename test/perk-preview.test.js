import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PERKS} from '../src/perks.js'
import {perkPreviews} from '../src/perk-preview.js'

// Record geometry so these checks also run in Node without a browser or GPU.
function card(preview){
  const commands=[],ctx={}
  for(const op of ['setTransform','save','restore','translate','rotate','scale','fillRect',
    'beginPath','moveTo','lineTo','closePath','arc','fill','stroke']){
    ctx[op]=(...args)=>{
      assert.ok(args.every(Number.isFinite),preview+' '+op)
      commands.push([op,...args])
    }
  }
  return {
    dataset:{preview},width:920,height:600,getContext:()=>ctx,
    frame:()=>JSON.stringify(commands.splice(0))
  }
}

test('every upgrade has its own animated scene and a stable reduced-motion frame',()=>{
  const cards=Object.keys(PERKS).map(card)
  const draw=perkPreviews({
    querySelector:()=>({prepend(){}}),
    querySelectorAll:()=>cards
  },{cloneNode:()=>({removeAttribute(){}})})
  const frames=()=>cards.map(c=>c.frame())
  frames() // Discard initial canvas transforms.
  draw(0,true)
  const stills=frames()
  assert.equal(new Set(stills).size,cards.length)
  draw(1,true)
  for(const frame of frames())assert.equal(frame,'[]')
  draw(1.37,false)
  frames().forEach((frame,i)=>{
    assert.ok(frame.includes('"fill"')&&frame!==stills[i],cards[i].dataset.preview)
  })
  draw(2,true)
  assert.deepEqual(frames(),stills)
})
