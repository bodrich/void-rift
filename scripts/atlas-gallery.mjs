// Exercise the standalone comparison and both branches of the one-view ballot.
// This only verifies the controls. No automatic answer is kept as a pilot result.
import {readFile,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'

const {chromium}=await import(process.env.PLAYWRIGHT_CORE?pathToFileURL(process.env.PLAYWRIGHT_CORE):'playwright-core')
const root=resolve('docs/qa40-48'),local=file=>pathToFileURL(resolve(root,file)).href
const audit=JSON.parse(await readFile(resolve(root,'audit.json')))
const browser=await chromium.launch({channel:'chrome'})
const report={version:browser.version(),offline:true,errors:[],network:[],clips:[],formTest:false}
try{
  const page=await browser.newPage({offline:true,viewport:{width:1310,height:812}})
  page.setDefaultTimeout(10000)
  page.on('pageerror',e=>report.errors.push(e.message))
  page.on('request',r=>{if(/^https?:/.test(r.url()))report.network.push(r.url())})
  await page.goto(local('watch.html')+'#pass_fixed_sun')
  await page.waitForSelector('#play:enabled')
  const clips=await page.locator('option').evaluateAll(els=>els.filter(e=>e.closest('#clips')).map(e=>e.value))
  assert.deepEqual(clips.map(v=>v+'.mp4').sort(),audit.pairs)
  assert.equal(await page.locator('#clips').inputValue(),'pass_fixed_sun')
  await page.getByRole('button',{name:/Пробой/}).click()
  const synced=async()=>page.waitForFunction(()=>{
    const videos=[...document.querySelectorAll('video')]
    return videos.every(v=>v.paused&&v.readyState>=2&&!v.seeking)&&Math.abs(videos[0].currentTime-videos[1].currentTime)<.001
  })
  await synced()
  assert.equal(await page.locator('#seek').inputValue(),'35')
  await page.screenshot({path:resolve(root,'comparison.jpg'),quality:89,fullPage:true})
  await page.click('#forward')
  assert.equal(await page.locator('#seek').inputValue(),'36')
  await page.keyboard.press('ArrowLeft')
  assert.equal(await page.locator('#seek').inputValue(),'35')
  await page.selectOption('#speed','.5')
  await page.click('#play')
  await page.waitForFunction(()=>+document.querySelector('#seek').value>=40)
  await page.click('#play')
  await synced()
  await page.setViewportSize({width:390,height:844})
  await page.click('#next')
  assert.equal(await page.locator('#clips').inputValue(),'pass_fixed_sun_clean')
  await page.click('#prev')
  assert.equal(await page.locator('#clips').inputValue(),'pass_fixed_sun')
  for(const clip of clips){
    await page.selectOption('#clips',clip)
    await page.waitForSelector('#play:enabled')
    const stats=audit.media[clip+'.mp4']
    assert.equal(await page.getAttribute('#seek','max'),String(stats.frames-1),clip)
    await page.locator('#seek').focus()
    await page.keyboard.press('End')
    await synced()
    const result=await page.evaluate(()=>({
      overflow:document.documentElement.scrollWidth>innerWidth,
      videos:[...document.querySelectorAll('video')].map(v=>[v.currentTime,v.videoWidth,v.videoHeight,v.error?.code??0])
    }))
    assert.ok(!result.overflow,clip)
    for(const [time,w,h,error] of result.videos){
      assert.deepEqual([w,h,error],[stats.width,stats.height,0],clip)
      assert.equal(Math.floor(time*stats.rate),stats.frames-1,clip)
    }
    report.clips.push(clip)
  }
  await page.goto(local('pilot-45.html'))
  for(let i=0;i<2;i++){
    await page.click('#action')
    await page.waitForFunction(()=>document.querySelector('video').currentTime>.9)
    if(!i)await page.keyboard.press('Space')
    await page.waitForSelector('#sheet:visible')
    await page.selectOption('#attacker',{index:4})
    await page.selectOption('#direction',{index:5})
    await page.fill('#note','Synthetic QA')
    await page.click('[type=submit]')
  }
  const [download]=await Promise.all([page.waitForEvent('download'),page.click('#action')])
  const tests=JSON.parse(await readFile(await download.path(),'utf8'))
  assert.equal(new Set(tests.map(t=>t.clip)).size,2)
  assert.ok(tests[0].breakTime>0&&tests[1].breakTime===null)
  report.formTest=true
  assert.deepEqual(report.network,[])
  assert.deepEqual(report.errors,[])
  await writeFile(resolve(root,'viewer.json'),JSON.stringify(report,null,2)+'\n')
  console.log(report.clips.length,'pairs and form passed offline')
}finally{await browser.close()}
