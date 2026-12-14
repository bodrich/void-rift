import {test} from 'node:test'
import assert from 'node:assert/strict'
import {renderTransients} from '../src/timbre.js'

test('chapter transitions swell gently and fade before the next scroll step',()=>{
  let clip
  renderTransients((name,pcm,rate)=>{
    if(name==='glide')clip={pcm,rate}
  })
  const {pcm,rate}=clip
  assert.ok(pcm.every(Number.isFinite))
  const peak=(from,to)=>pcm.subarray(Math.round(from*rate),Math.round(to*rate))
    .reduce((max,v)=>Math.max(max,Math.abs(v)),0)
  const body=peak(.03,.14)
  assert.ok(body>.5)
  assert.ok(peak(0,.01)<body*.08)
  assert.ok(peak(.29,pcm.length/rate)<body*.04)
  assert.ok(Math.abs(pcm.at(-1))<.0001)
})
