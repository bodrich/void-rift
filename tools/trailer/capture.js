import {createServer} from 'vite'
import {mkdir,writeFile,readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {once} from 'node:events'
import {spawn} from 'node:child_process'

const [out,mode='video',...ids]=process.argv.slice(2)
if(!out||!['audio','video'].includes(mode)||ids.some(i=>!/^([0-9]|1[01])$/.test(i))){
  throw Error('Usage: node tools/trailer/capture.js DIRECTORY [video [0 ... 11] | audio]')
}
await mkdir(out,{recursive:true})
const {chromium}=await import(process.env.PLAYWRIGHT||'playwright-core')
const path=file=>resolve(out,file)
const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error'})
let browser
try{
  await server.listen()
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true,
    args:['--enable-gpu','--enable-webgl','--ignore-gpu-blocklist','--mute-audio']})
  const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1})
  page.on('pageerror',e=>console.error(e))
  page.on('console',msg=>{if(msg.type()==='error')console.error(msg.text())})
  // Use the ordinary page, including its styles, overlaid canvases and HUD.
  // Only replace the realtime frame clock, in this one browser session.
  await page.route('**/src/main.js*',async route=>{
    const response=await route.fetch()
    const js=(await response.text()).replaceAll('requestAnimationFrame(tick)','void 0')
    await route.fulfill({response,body:js+'\nwindow.rift={combat,cursor,controls,profile,audio,opts};'})
  })
  await page.goto(server.resolvedUrls.local[0],{waitUntil:'load',timeout:60000})
  await page.waitForFunction(()=>window.rift)
  console.log(await page.evaluate(async()=>{
    const {combat:{view},opts}=window.rift
    await Promise.all(view.skies.map(s=>s.decode()))
    await document.fonts.ready
    opts.grain=5
    view.setGraphics(opts)
    const gl=view.renderer.getContext()
    const info=gl.getExtension('WEBGL_debug_renderer_info')
    return gl.getParameter(info?.UNMASKED_RENDERER_WEBGL??gl.RENDERER)
  }))
  if(mode==='audio'){
    const clips=await Promise.all(Array.from({length:12},async(_,i)=>{
      const {start,frames}=JSON.parse(await readFile(path(i+'.json')))
      if(start<0||frames.length<start+300)throw Error('Incomplete flight '+i)
      // Keep the start of the gate sound even when the edit opens mid-exit.
      return frames.slice(i===0?0:start,start+300)
    }))
    await page.exposeFunction('saveTrack',base64=>writeFile(path('game.wav'),Buffer.from(base64,'base64')))
    await page.evaluate(async clips=>{
      const {captureAudio,audioReplay}=await import('/tools/trailer/audio.js')
      const {audio,opts}=window.rift
      Object.assign(opts,{music:77,sfx:52,ambient:38})
      const preRoll=clips[0].length-300
      const track=await captureAudio(audio,120+preRoll/30)
      let n=0
      for(const clip of clips){
        const play=audioReplay(audio)
        for(const events of clip){
          await track.at(n++/30)
          play(events)
        }
      }
      const data=await track.finish(preRoll/30),reader=new FileReader()
      const loaded=new Promise(resolve=>reader.onload=resolve)
      reader.readAsDataURL(new Blob([data]))
      await loaded
      await window.saveTrack(reader.result.split(',')[1])
    },clips)
  }else{
    await page.evaluate(async()=>{
      const {sortie}=await import('/tools/trailer/flights.js')
      const {audioLog}=await import('/tools/trailer/audio.js')
      const {combat,cursor,controls,profile,audio}=window.rift
      const log=audioLog(audio)
      document.getElementById('frame').hidden=true
      document.body.className='flying'
      let pilot
      window.launch=async index=>{
        const scene=sortie(index),p=profile()
        Object.assign(p,scene.profile)
        pilot=scene.pilot
        // When recording a later shot in isolation, skip the menu fly-out.
        if(!combat.game&&!scene.arriving)combat.launch(p)
        combat.launch(p,null,scene.arriving)
        cursor.x=innerWidth/2
        cursor.y=innerHeight*.31
        await document.fonts.ready
        return [combat.game.map.name,combat.game.room,combat.game.leaderName]
      }
      window.next=()=>{
        const {game,view}=combat
        const {target,input}=pilot(game)
        if(game.time<window.holdFire){input.fire=false;input.primary=false}
        if(target){
          const aim=view.project(target.x,target.z,.25)
          for(const [k,max] of [['x',innerWidth],['y',innerHeight]]){
            cursor[k]=Math.max(8,Math.min(max-8,cursor[k]+(aim[k]-cursor[k])*.65))
          }
        }
        controls.sample=()=>input
        combat.step(1/30)
        audio.tick(true,game.player,game,view.cameraBearing??view.bearing)
        if(view.renderer.getContext().isContextLost())throw Error('WebGL context lost')
        return {events:log.flush(),end:game.end,resultTime:game.resultTime,kills:game.kills,
          boss:game.flagship?.hp,shield:Math.ceil(game.player.shield)}
      }
    })
    const client=await page.context().newCDPSession(page)
    const record=async (index,attempt=0)=>{
      const title=await page.evaluate(index=>window.launch(index),index)
      console.log('Recording',index,title)
      await page.evaluate(t=>{window.holdFire=t},attempt*1.8)
      const frames=[],kills=[]
      const video=spawn(process.env.FFMPEG||'ffmpeg',['-nostdin','-v','error','-y','-f','image2pipe','-framerate','30','-vcodec','mjpeg','-i','-',
        '-vf','scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p',
        '-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709',
        '-c:v','libx264','-preset','veryfast','-crf','12','-threads','4',path(index+'.mp4')],{stdio:['pipe','ignore','inherit']})
      const closed=once(video,'close')
      let state,start=0,bossKill
      const begin=Date.now()
      try{
        for(let n=0;n<(index===11?660:420);n++){
          state=await page.evaluate(()=>window.next())
          const {data}=await client.send('Page.captureScreenshot',{format:'jpeg',quality:96,fromSurface:true,optimizeForSpeed:true})
          const jpeg=Buffer.from(data,'base64')
          if(!video.stdin.write(jpeg))await once(video.stdin,'drain')
          while(state.kills>kills.length)kills.push(n)
          if(state.boss===0)bossKill??=n
          frames.push(state.events)
          if(n%60===0)console.log(index,n,'frames',Math.round((Date.now()-begin)/100)/10+'s','kills',kills,'shield',state.shield)
          if(state.resultTime>.76)break
        }
      }finally{video.stdin.end()}
      if((await closed)[0]!==0)throw Error('Video encoder failed')
      if(frames.length<300){
        if(attempt>=2)throw Error('Short take for shot '+index+' – lower the gear level')
        console.log('Retaking short shot',index)
        return record(index,attempt+1)
      }
      const last=frames.length-300
      start=[0,4,5,9,11].includes(index)?last:Math.min(last,index===8?64:45)
      await writeFile(path(index+'.json'),JSON.stringify({title,start,frames,kills,bossKill,end:state.end}))
      console.log('Finished',index,{frames:frames.length,start,kills,bossKill,end:state.end})
    }
    for(const i of ids.length?ids.map(Number):Array.from({length:12},(_,i)=>i))await record(i)
  }
}finally{
  await browser?.close()
  await server.close()
}
