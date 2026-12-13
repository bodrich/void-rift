// Run from the project root with Chrome, playwright-core and FFmpeg installed.
// PLAYWRIGHT_CORE and FFMPEG may point to the module entry and binary respectively.
//   work=$(mktemp -d)
//   node scripts/trailer/render.mjs "$work" [--preview]
//   node scripts/trailer/score.mjs "$work"
//   node scripts/trailer/encode.mjs "$work" "$work/trailer.mp4"
// SHOTS=atlas,ore renders just those shots. Reruns always start from a cut.
import {createServer} from 'vite'
import {resolve,join} from 'node:path'
import {mkdir,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {campaignFixture} from '../campaign-fixture.mjs'
import {shots,cuts,fps} from './edit.mjs'
const {chromium}=await import(process.env.PLAYWRIGHT_CORE?pathToFileURL(process.env.PLAYWRIGHT_CORE):'playwright-core')
const dest=resolve(process.argv[2]),preview=process.argv.includes('--preview')
const out=join(dest,preview?'boards':'frames')
const width=+(process.env.WIDTH||(preview?1280:1920)),height=width*9/16
const selected=process.env.SHOTS?.split(',')
await mkdir(out,{recursive:true})
const server=await createServer({configFile:false,cacheDir:join(dest,'.vite'),
  server:{host:'127.0.0.1',port:5317,hmr:false,watch:null,open:false},optimizeDeps:{include:['three']}})
let browser
try{
  await server.listen()
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--disable-background-timer-throttling','--mute-audio']})
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1})
  const client=await page.context().newCDPSession(page)
  const errors=[]
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text())}})
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)})
  // Only this isolated browser gets the clock and the pilot controls.
  await page.addInitScript(()=>{
    window.seed=73189
    Math.random=()=>((window.seed=Math.imul(window.seed,1664525)+1013904223>>>0)/4294967296)
  })
  await page.route('**/src/main.js*',async route=>{
    const response=await route.fetch()
    const body=(await response.text()).replaceAll('requestAnimationFrame(run)','void 0')
      .replace('Math.floor(Math.random()*2**31)','5')
    await route.fulfill({response,body:body+`
      import {stage} from '/scripts/trailer/film.js'
      window.film=stage({view,fx,cursor,drawHud,signals,radio,instruments,lighting,profiles,
        start(saved){
          if(saved&&!profiles.save(structuredClone(saved),1))throw Error(profiles.message)
          changeScreen('flight',saved?'continue':'new',true)
          phase=1
          $('#instruments').hidden=false
          game.departing=false
          return game
        }})
    `})
  })
  await page.goto(server.resolvedUrls.local[0],{waitUntil:'networkidle',timeout:60000})
  if(errors.length)throw Error(errors[0])
  await page.addStyleTag({content:'*{transition:none!important;animation:none!important}'})
  await page.evaluate(data=>film.prepare(data),campaignFixture())
  const begin=Date.now()
  for(const [i,[name,at]] of shots.entries()){
    if(selected&&!selected.includes(name))continue
    const length=(cuts[i+1]-at)*fps
    await page.evaluate(i=>film.begin(i),i)
    const samples=process.env.TIMES?process.env.TIMES.split(',').map(Number).map(t=>Math.round((t-at)*fps)):
      [.01,.19,.38,.58,.78,.98].map(k=>Math.floor(length*k))
    for(let j=0;j<length;j++){
      if(preview&&!samples.includes(j))continue
      const n=at*fps+j
      await page.evaluate(j=>film.advance(j),j)
      // Compositor capture includes the WebGL scene, effects canvas, SVG dial
      // and DOM instruments in one pass. No HUD reconstruction in post.
      const {data}=await client.send('Page.captureScreenshot',{format:'jpeg',quality:96,fromSurface:true})
      if(errors.length)throw Error(errors[0])
      await writeFile(join(out,String(n).padStart(4,'0')+'.jpg'),Buffer.from(data,'base64'))
    }
    const stats=await page.evaluate(()=>film.report())
    await writeFile(join(out,name+'.json'),JSON.stringify(stats,null,2))
    console.log(name,at*fps,Math.round((Date.now()-begin)/100)/10+'s',stats.summary)
  }
}finally{
  await browser?.close()
  await server.close()
}
