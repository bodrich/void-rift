// Compare a fresh simulation driven by the recorded inputs with the regular
// 100 ms samples and the complete hit log from atlas-takes.mjs.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {patrolGame} from './patrol-sweep.mjs'
import {railReplay} from './patrol-replay.js'
import * as guns from '../src/arsenal.js'

const round=v=>Number(v.toFixed(5))
const films=['r2','r2-top_clean','r7','r10','scouts','rail','rail-turn','rail-lead',
  'rail_alt','rail-lead_alt','rail_break','rail-lead_break']
function verify(file){
  const video=JSON.parse(readFileSync('docs/qa40-48/after/'+file+'.json'))
  const game=patrolGame(video.seed),p=game.player
  const g=game.groupsById[file==='r7'?'R7':file==='r10'?'R10':'R2']
  let tape
  if(file.startsWith('rail')){
    const mode=file==='rail-lead_break'?'break':video.name.split('-')[1]
    tape=railReplay(game,guns,mode)
  }else Object.assign(p,{x:g.x,z:g.z+24,vx:0,vz:0})
  game.populate()
  const hits=[]
  game.emit=(kind,o)=>{
    if(kind==='impact')hits.push([round(game.time),o.target.id??'player',o.shot.kind,round(o.absorbed),round(o.loss)])
  }
  let tick=0,poses=0,velocities=0,largest=0
  for(const frame of video.timeline){
    while(tick<Math.round(frame[0]*120)){
      game.step(1/120,tape?.controls(tick/120))
      tick++
    }
    const actors=new Map(game.enemies.map(e=>[e.id,e]))
    assert.equal(actors.size,frame[8].length,file+' @ '+frame[0])
    for(const [id,x,z,angle,hp,shield,project,vx,vz] of [frame[7],...frame[8]]){
      const e=id?actors.get(id):p
      assert.ok(e,file+' missing '+id+' @ '+frame[0])
      assert.equal(e.projectId??null,project)
      const speedError=vx===undefined&&vz===undefined?0:Math.max(Math.abs(vx-e.vx),Math.abs(vz-e.vz))
      if(vx!==undefined)velocities++
      const delta=Math.max(Math.abs(x-e.x),Math.abs(z-e.z),Math.abs(angle-e.angle),
        speedError,Math.abs(hp-e.hp),Math.abs(shield-e.shield))
      largest=Math.max(largest,delta)
      assert.ok(delta<1e-5,file+' '+id+' @ '+frame[0]+' differs by '+delta)
      poses++
    }
  }
  while(tick<Math.round((Math.ceil(video.seconds*video.rate)-1)*120/video.rate)){
    game.step(1/120,tape?.controls(tick/120))
    tick++
  }
  assert.deepEqual(hits,video.events.filter(e=>e.kind==='impact').map(e=>[
    round(e.t),e.id??'player',e.gun,round(e.shield),round(e.hull)]),file)
  return {file,seed:video.seed,frames:video.timeline.length,poses,velocities,hits:hits.length,largest}
}
const requested=process.argv.slice(2)
const reports=(requested.length?requested:films).map(file=>{
  const summary=verify(file)
  console.log(summary.file,summary.poses,summary.hits,summary.largest)
  return summary
})
if(!requested.length)writeFileSync('docs/qa40-48/patrol/films.json',JSON.stringify(reports)+'\n')
