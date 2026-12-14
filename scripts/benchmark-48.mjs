// Each run has a fresh tab, a fixed render scale and three warm-up laps.
// Keep the unabridged frame intervals for the event-aligned charts.
import {spawn} from 'node:child_process'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
const out=resolve(process.env.OUTPUT||'docs/qa40-48/benchmark')
const before=process.env.SOURCE
assert.ok(before&&resolve(before)!==resolve('.'),'Set SOURCE to the pre-45 snapshot')
await mkdir(out,{recursive:true})
const records=[]
for(const scene of ['route','combat'])for(const h of [720,1080]){
  for(let i=1;i<=Number(process.env.TRIALS||3);i++)for(const version of ['A','B']){
    const id=[scene,h,version+i].join('-')
    const temp=resolve(process.env.TMPDIR||'/tmp','vr48-'+process.pid,id)
    const target=resolve(out,id+'.json')
    const saved=await readFile(target,'utf8').catch(()=>null)
    if(saved&&process.env.RESUME){records.push(JSON.parse(saved));continue}
    const env={...process.env,OUTPUT:temp,HEIGHT:String(h),TAKE:'bench',COMBAT:scene==='combat'?'1':'',
      SECONDS_39:'30',NO_SOFT:'',BYTE:'',SOURCE:version==='A'?before:process.env.CURRENT||''}
    const run=()=>new Promise((ok,fail)=>{
      const child=spawn(process.execPath,['scripts/effects-qa.mjs'],{env,stdio:'inherit'})
      child.on('error',fail)
      child.on('exit',ok)
    })
    let code=await run()
    for(let attempt=1;code===75&&attempt<=2;attempt++){
      console.warn(id,'retry before navigation',attempt)
      code=await run()
    }
    if(code!==0)throw Error('Exit '+code+' in '+temp)
    const r=JSON.parse(await readFile(temp+'/bench.json'))
    assert.ok(r.ok&&r.height===h&&r.seconds===30&&r.error===0)
    assert.deepEqual(r.buffer,[h*16/9,h])
    const record={id,revision:version,scene,...r}
    await writeFile(target,JSON.stringify(record))
    records.push(record)
    console.log(id,r.elapsedMS,r.p99MS,r.frameStats[0],r.last)
  }
}
console.table(records.map(r=>({id:r.id,median:r.elapsedMS[0],p95:r.elapsedMS[1],p99:r.p99MS,worst:r.elapsedMS[2]})))
