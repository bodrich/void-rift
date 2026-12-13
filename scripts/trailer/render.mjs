// Run from the project root with Chrome, playwright-core and FFmpeg installed.
// PLAYWRIGHT_CORE and FFMPEG may point to the module entry and binary respectively.
//   work=$(mktemp -d)
//   node scripts/trailer/render.mjs "$work"
//   node scripts/trailer/score.mjs "$work"
//   node scripts/trailer/encode.mjs "$work" "$work/trailer.mp4"
// Add --preview to render a storyboard. Set REPLACE=1 to redraw existing frames.
import {createServer} from 'vite'
import {resolve,join} from 'node:path'
import {mkdir,writeFile,stat} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {cuts,duration,fps} from './edit.mjs'
const {chromium} = await import(process.env.PLAYWRIGHT_CORE ? pathToFileURL(process.env.PLAYWRIGHT_CORE) : 'playwright-core')
const dest=resolve(process.argv[2]), preview=process.argv.includes('--preview')
const out=join(dest,preview?'boards':'frames')
await mkdir(out,{recursive:true})
const width=+(process.env.WIDTH|| (preview?960:1920)),height=width*17/40
const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:5317,hmr:false,open:false},optimizeDeps:{include:['three']}})
let browser
try {
  await server.listen()
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--disable-background-timer-throttling','--mute-audio']})
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1})
  const errors=[]
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());if(m.type()!=='debug')console.log(m.text().slice(0,900))})
  page.on('pageerror',e=>{console.error(e); errors.push(e.message)})
  const url=server.resolvedUrls.local[0]+'scripts/trailer/stage.html'
  await page.goto(url,{timeout:60000})
  if(errors.length)throw Error(errors[0])
  await page.waitForFunction(()=>window.capture,{},{timeout:30000})
  const start=Date.now()
  const samples=process.env.TIMES?process.env.TIMES.split(',').map(Number):cuts.slice(1).flatMap((end,i)=>[.16,.54,.86].map(t=>cuts[i]+(end-cuts[i])*t))
  const frames=preview?samples.map(t=>Math.round(t*fps)):Array.from({length:fps*duration},(_,i)=>i)
  for (const [i,n] of frames.entries()){
    if(n<+(process.env.START||0)||n>=+(process.env.END||Infinity))continue
    const path=join(out,String(n).padStart(4,'0')+'.jpg')
    if (!preview&&!process.env.REPLACE&&(await stat(path).catch(()=>null))?.size) continue
    const frame=await page.evaluate(([n,k])=>window.capture(n,k),[n,+(process.env.SAMPLES||(preview?1:3))])
    if(errors.length)throw Error(errors[0])
    await writeFile(path,Buffer.from(frame,'base64'))
    if(i%30===0||preview)console.log(n,Math.round((Date.now()-start)/100)*.1,'s')
  }
} finally {
  await browser?.close()
  await server.close()
}
