// Validate paired footage from the same scripted clock. Verify the physical
// events independently from the number of purely visual notifications.
import {readFile,writeFile,readdir,open} from 'node:fs/promises'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
const base=resolve('docs/qa40-48')
const files=async folder=>(await readdir(resolve(base,folder))).filter(f=>f.endsWith('.mp4')).sort()
const json=async (folder,id)=>JSON.parse(await readFile(resolve(base,folder,id+'.json')))
// These silent, fast-start MP4s have one video track and a short v0 media header.
// Read its sample table without decoding video or relying on a desktop media player.
async function inspectVideo(file){
  const fd=await open(file,'r')
  const header=Buffer.alloc(65536)
  let size
  try{
    size=(await fd.stat()).size
    await fd.read(header,0,header.length,0)
  }finally{await fd.close()}
  function atom(parent,name){
    let at=parent?parent+8:0
    const end=parent?parent+header.readUInt32BE(parent):header.length
    while(at+8<=Math.min(end,header.length)){
      const bytes=header.readUInt32BE(at)
      assert.ok(bytes>=8&&at+bytes<=size,file)
      if(header.toString('ascii',at+4,at+8)===name)return at
      at+=bytes
    }
    assert.fail(file+' missing '+name)
  }
  const track=atom(atom(0,'moov'),'trak'),media=atom(track,'mdia')
  const mdhd=atom(media,'mdhd'),tkhd=atom(track,'tkhd')
  const stsz=atom(atom(atom(media,'minf'),'stbl'),'stsz')
  const end=tkhd+header.readUInt32BE(tkhd)
  const width=header.readUInt16BE(end-8),height=header.readUInt16BE(end-4)
  assert.equal(header[mdhd+8],0,file)
  const seconds=header.readUInt32BE(mdhd+24)/header.readUInt32BE(mdhd+20)
  const frames=header.readUInt32BE(stsz+16)
  assert.ok(frames&&seconds&&width&&height,file)
  return {width,height,frames,rate:frames/seconds}
}
const A=await files('before'),B=await files('after')
const pairs=A.filter(f=>B.includes(f))
const result={pairs,additional:B.filter(f=>!A.includes(f)),unmatched:A.filter(f=>!B.includes(f)),controlled:{},hud:{},media:{}}
assert.deepEqual(result.unmatched,[])
for(const file of result.additional)result.media[file]=await inspectVideo(resolve(base,'after',file))
for(const file of pairs){
  const id=file.slice(0,-4)
  for(const folder of ['before','after']){
    const path=resolve(base,folder,file)
    const video=await inspectVideo(path)
    if(folder==='before')result.media[file]=video
    else assert.deepEqual(video,result.media[file],path)
    if(id==='shots-mono')continue // compilation, verified against the individual takes
    const r=await json(folder,id)
    if(id==='gate'){assert.ok(r.blocked&&r.same&&!r.flare);continue}
    assert.equal(video.frames,Math.ceil(r.seconds*r.rate),file)
    assert.ok(Math.abs(video.rate-r.rate)<1e-6,file)
    assert.equal(r.error,0)
    assert.ok(r.timeline.length>1)
    assert.ok(r.timeline.every(t=>Number.isFinite(t[0])&&t[7].slice(1,6).every(Number.isFinite)))
  }
  if(!id.startsWith('pass_fixed'))continue
  const a=await json('before',id),b=await json('after',id)
  const eventLog=r=>r.events.filter(e=>!['spark','scrape'].includes(e.kind)).map(e=>
    [e.kind,e.t,e.x,e.z,e.id,e.shield,e.hull,e.friend])
  assert.deepEqual(eventLog(a),eventLog(b),id)
  const sample=r=>r.timeline.map(t=>[...t.slice(0,4),t[7].slice(0,7),t[8].map(row=>row.slice(0,7)),t[14]])
  assert.deepEqual(sample(a),sample(b),id+' trajectory')
  result.controlled[id]={events:eventLog(b),sources:[...new Set(b.timeline.map(t=>t[11]).filter(Boolean))]}
}
for(const id of ['hud_60','hud_small_60','hud_planet_60','hud_sun_60']){
  const r=await json('after',id)
  const samples=r.timeline.filter(t=>[.5,1.2,1.7,2].includes(t[0])).map(t=>[t[0],t[9]])
  assert.equal(samples.length,4)
  for(const [,rows] of samples.slice(0,3)){
    assert.equal(rows.length,1)
    assert.deepEqual(rows[0].slice(0,2),[16,9])
  }
  assert.equal(samples[3][1].length,0)
  result.hud[id]=samples
}
for(const file of ['r2','r2-top_clean','scouts','r7','r10','rail','rail-turn','rail-lead']){
  const a=await json('before',file),b=await json('after',file)
  assert.equal(b.seed,a.seed)
  assert.deepEqual(b.timeline[0][7].slice(1,4),a.timeline[0][7].slice(1,4))
}
await writeFile(resolve(base,'audit.json'),JSON.stringify(result,null,2)+'\n')
console.log(pairs.length,'pairs,',result.additional.length,'additional, unmatched',result.unmatched)
