// A local playback and scoring smoke test. No votes are persisted.
import {pathToFileURL} from 'node:url'
import {strict as assert} from 'node:assert'
const {chromium}=await import(process.env.PLAYWRIGHT_CORE||'playwright-core')
const browser=await chromium.launch({channel:'chrome',headless:true})
const page=await browser.newPage({acceptDownloads:true})
try{
  await page.context().setOffline(true)
  await page.goto(pathToFileURL('docs/qa40-48/hulls/index.html').href)
  await page.click('#start')
  for(let i=0;i<40;i++){
    await page.waitForFunction(()=>document.querySelector('#film').readyState>=2)
    const data=await page.evaluate(()=>{
      const video=document.getElementById('film')
      for(const key of ['kind','bow','shape'])document.querySelector('input[name='+key+']').click()
      return [video.videoWidth,video.videoHeight,video.duration]
    })
    assert.deepEqual(data,[480,384,2])
    await page.click('#submit')
  }
  assert.equal(await page.isVisible('#save'),true)
  const [file]=await Promise.all([page.waitForEvent('download'),page.click('#save')])
  assert.equal(file.suggestedFilename(),'atlas-46-1.json')
  const bytes=await file.createReadStream()
  let text=''
  for await(const chunk of bytes)text+=chunk.toString('utf8')
  const trial=JSON.parse(text)
  assert.deepEqual(Object.keys(trial),['participant','answers'])
  assert.equal(new Set(trial.answers.map(a=>a.clip)).size,40)
  const result=await page.evaluate(()=>{
    const forms=[1,2,3,4,5].map(participant=>({participant,answers:order(participant).map(q=>({
      clip:q.clip,bow:q.bow,kind:q.kind,shape:String(q.forms.indexOf(q.index))}))}))
    const full=score(forms).includes('40 из 40')
    for(const f of forms.slice(0,2)){
      const q=f.answers.find(a=>a.clip==='03')
      q.bow=q.bow==='up'?'down':'up'
    }
    const flawed=score(forms).includes('39 из 40')
    let duplicate=false
    try{score([...forms.slice(0,-1),forms[0]])}catch{duplicate=true}
    return {full,flawed,duplicate}
  })
  assert.deepEqual(result,{full:true,flawed:true,duplicate:true})
  console.log('Offline, 40 clips decoded, export, 4/5 threshold and duplicate rejection OK. Synthetic votes only.')
}finally{
  await browser.close()
}
