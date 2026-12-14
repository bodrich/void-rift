// PLAYWRIGHT_CORE=<path> FFMPEG=<path> node scripts/patrol-46.mjs [pilot|sheets|passes]
import {createServer} from 'vite'
import {writeFile,mkdir} from 'node:fs/promises'
import {spawnSync} from 'node:child_process'
import {patrolProjects} from '../src/patrol-profiles.js'
import {encounterRandom} from '../src/sector.js'
const {chromium}=await import(process.env.PLAYWRIGHT_CORE||'playwright-core')
const output=process.env.OUTPUT||'docs/qa40-48/hulls'
const ffmpeg=process.env.FFMPEG||'ffmpeg'
const pilot=process.argv.includes('pilot')
const server=await createServer({server:{host:'127.0.0.1',port:5376,hmr:false},cacheDir:'node_modules/.vite-46',configFile:false})
await server.listen()
console.log('studio',server.resolvedUrls.local[0])
const browser=await chromium.launch({channel:'chrome',headless:true})
const decode=uri=>Buffer.from(uri.split(',')[1],'base64')
function encode(images,path){
  const result=spawnSync(ffmpeg,['-loglevel','error','-y','-f','image2pipe','-vcodec','mjpeg','-framerate','24',
    '-i','-','-an','-pix_fmt','yuv420p','-c:v','libx264','-crf','20','-movflags','+faststart',path],
    {input:Buffer.concat(images.map(decode))})
  if(result.status)throw Error(result.stderr.toString())
  if(result.error)throw result.error
}
try{
  await mkdir(output,{recursive:true})
  const page=await browser.newPage()
  const errors=[]
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/studio.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}))
  await page.goto(server.resolvedUrls.local[0]+'studio.html')
  if(process.argv.includes('passes')){
    await page.evaluate(async()=>{window.studio=await import('/scripts/patrol-passages.js')})
    const metrics={warm:await page.evaluate(()=>studio.warm())}
    for(const old of [true,false]){
      metrics[old?'legacy':'projects']=await page.evaluate(old=>studio.bench(old),old)
      console.log('bench',old)
    }
    await writeFile(output+'/performance.json',JSON.stringify(metrics))
    for(const label of ['R7a','R7b','scouts','L01','L02','L03','L04','L05','L06','detail']){
      const {frames,detail}=await page.evaluate(k=>studio.capture(k),label)
      encode(frames,output+'/'+label+'.mp4')
      console.log(label)
      if(detail.length)await writeFile(output+'/detail.json',JSON.stringify(detail))
    }
  }else{
    await page.evaluate(async()=>{window.studio=await import('/scripts/patrol-studio.js')})
    const ids=pilot?['S09','F02','C03','L02']:Object.keys(patrolProjects)
    console.log(ids.length)
    const views=await page.evaluate(ids=>studio.views(ids),ids)
    for(const [i,key] of ['top','side','aft'].entries()){
      console.log(key,views[i].pairs.slice(0,4))
      await writeFile(output+'/'+(pilot?'pilot-':'')+key+'.jpg',decode(views[i].sheet))
    }
    if(pilot){
      const clips=await page.evaluate(ids=>studio.framesFor(ids,true),ids)
      encode(clips,output+'/pilot.mp4')
    }else if(!process.argv.includes('sheets')){
      const rng=encounterRandom(46,'studio')
      const order=ids.map(id=>[id,rng()]).sort((a,b)=>a[1]-b[1])
      await mkdir(output+'/clips',{recursive:true})
      const key=[]
      for(const [i,[id]] of order.entries()){
        const reverse=rng()<.5,n=String(i+1).padStart(2,'0')
        const near=views[0].pairs.filter(a=>a.includes(id)).slice(0,3).map(a=>a[0]===id?a[1]:a[0])
        const options=[id,...near].map(x=>[x,rng()]).sort((a,b)=>a[1]-b[1]).map(([x])=>x)
        const clips=await page.evaluate(([id,rev])=>studio.framesFor([id],false,rev),[id,reverse])
        encode(clips,output+'/clips/'+n+'.mp4')
        key.push({clip:n,id,classId:patrolProjects[id].classId,reverse,options})
        console.log(n,id)
      }
      const questions=key.map(({clip,id,classId,reverse,options})=>({clip,index:ids.indexOf(id),
        kind:classId,bow:reverse?'down':'up',forms:options.map(k=>ids.indexOf(k))}))
      await writeFile(output+'/questions.js','const ids='+JSON.stringify(ids)+',questions='+JSON.stringify(questions)+'\n')
      await writeFile(output+'/results.json',JSON.stringify({ids,key,
        comparisons:views.map(v=>v.pairs)},null,1))
    }
  }
  if(errors.length)throw Error(errors.join('\n'))
}finally{
  await browser.close()
  await server.close()
}
