import {test} from 'node:test'
import assert from 'node:assert/strict'
import {ARCHIVES,createPuzzle,check,stateOf,play,guide,validPuzzles,finishPuzzle} from '../src/puzzles.js'
import {board} from '../src/archive-display.js'

function solve(p){
  for(let i=0;i<32&&check(p);i++){
    const a=guide(p)
    assert.ok(board(p,stateOf(p)).moves.some(m=>m.a===a),p.id+' '+a)
    assert.equal(play(p,a),undefined)
  }
  assert.equal(check(p),'',p.id+' '+JSON.stringify(stateOf(p)))
}

for(const id of Object.keys(ARCHIVES)){
  test(id+' · undo, reload, solve from mistakes and replay both variants with a single payout',()=>{
    const o={id,opened:false},payouts=[]
    const g={time:7,emit:(name,site)=>payouts.push([name,site.id])}
    const c={world:{points:[o]},puzzles:{}}
    for(const alt of [false,true]){
      const p=c.puzzles[id]=createPuzzle(id,alt)
      const initial=stateOf(p)
      assert.ok(check(p))
      assert.equal(finishPuzzle(g,o,p),false)
      play(p,guide(p))
      p.actions.pop()
      assert.deepEqual(stateOf(p),initial)
      const moves=board(p,initial).moves
      for(const {a} of moves){
        const changed=structuredClone(p)
        for(let j=0;j<5;j++)play(changed,(a+5*j)%moves.length)
        const loaded=JSON.parse(JSON.stringify(changed))
        assert.deepEqual(stateOf(changed),stateOf(loaded))
        solve(loaded)
      }
      solve(p)
      assert.ok(finishPuzzle(g,o,p))
      assert.equal(finishPuzzle(g,o,p),false)
      assert.equal(guide(p),null)
      assert.ok(validPuzzles(c))
      p.actions.push(120)
      assert.equal(validPuzzles(c),false)
    }
    assert.deepEqual(payouts,[['archive',id]])
  })
}

test('a legacy archive never issues credits and a corrupted solution cannot unlock a new one',()=>{
  const o={id:'P1',opened:true}
  const c={world:{points:[o]}}
  assert.ok(validPuzzles(c))
  const p=createPuzzle(o.id)
  c.puzzles={P1:p}
  solve(p)
  assert.ok(finishPuzzle({emit:assert.fail},o,p))
  o.opened=false
  assert.equal(validPuzzles(c),false)
  o.opened=true
  p.actions=[]
  assert.equal(validPuzzles(c),false)
})
