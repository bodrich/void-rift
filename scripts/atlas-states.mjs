// Test only. Loaded by atlas-takes after the player has entered flight.
import {writeFile} from 'node:fs/promises'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {campaignFixture} from './campaign-fixture.mjs'

export async function checkStates(page,prepare,out){
  await page.setViewportSize({width:1280,height:720})
  await page.evaluate(prepare,{name:'hud',rate:60,hud:true,seconds:3,low:false})
  const data=await page.evaluate(()=>{
    const {g,v,fx,drawFrame}=replay
    drawFrame(54)
    const result={seed:g.campaign.seed,hits:replay.events}
    const item=fx.numbers.items[0]
    result.burst=[item.absorbed,item.loss,item.age,item.quiet,item.side]
    const canvas=document.createElement('canvas')
    canvas.width=v.w;canvas.height=v.h
    const c=canvas.getContext('2d',{willReadFrequently:true})
    result.layers=[0,50,100].map(value=>{
      qa.opts.damage=value
      qa.drawHud()
      c.clearRect(0,0,v.w,v.h)
      qa.instruments.draw(g,v,c,{size:112,occupied:[],footer:66},value)
      const pixels=c.getImageData(0,0,v.w,v.h).data
      let area=0
      for(let i=3;i<pixels.length;i+=4)area+=pixels[i]
      return {value,incomingAlpha:area,selected:[item.absorbed,item.loss,item.side]}
    })
    result.repeated=[]
    for(let i=0;i<8;i++){qa.drawHud();result.repeated.push(item.side)}
    return result
  })
  assert.deepEqual(data.burst.slice(0,2),[16,9])
  assert.equal(data.layers[0].incomingAlpha,0)
  assert.ok(data.layers[1].incomingAlpha>0&&data.layers[1].incomingAlpha<data.layers[2].incomingAlpha)
  assert.equal(new Set(data.layers.map(d=>d.selected.join('/'))).size,1)
  assert.equal(new Set(data.repeated).size,1)
  const ages=()=>page.evaluate(()=>[qa.game.time,...qa.fx.numbers.items.map(row=>row.age)])
  data.before=await ages()
  await page.evaluate(()=>{qa.showPanel('pause');window.freeze=false})
  await page.waitForTimeout(380)
  data.paused=await ages()
  assert.deepEqual(data.paused,data.before)
  await page.evaluate(()=>{window.freeze=true;qa.closePanel();replay.photo()})
  const download=page.waitForEvent('download',{timeout:20000})
  data.photoClear=await page.evaluate(()=>{
    const {fx}=qa
    const layer=fx.ctx.getImageData(0,0,fx.canvas.width,fx.canvas.height).data
    qa.photo.save()
    return !layer.some((v,i)=>i%4===3&&v)
  })
  await (await download).saveAs(resolve(out,'photo.png'))
  data.photo=await ages()
  assert.equal(data.photoClear,true)
  assert.deepEqual(data.before,data.photo)
  data.hidden=await page.evaluate(()=>{
    const {fx,drawFrame}=replay
    replay.photo()
    fx.hideUI=true
    drawFrame(150)
    const middle=fx.numbers.items[0].age
    drawFrame(252)
    fx.hideUI=false
    qa.drawHud()
    return {middle,rows:fx.numbers.items.length}
  })
  assert.ok(data.hidden.middle>1.24)
  assert.equal(data.hidden.rows,0)
  // Exercise a real keyboard/mouse flight and resume the actual rAF clock.
  await page.evaluate(()=>{
    const {g}=qa.restart(false),home=g.groupsById.R2
    Object.assign(g.player,{x:home.x,z:home.z+24,vx:0,vz:0,angle:Math.PI})
    g.populate()
    window.freeze=false
  })
  await page.keyboard.down('w')
  await page.keyboard.down('Shift')
  await page.mouse.move(416,231)
  await page.mouse.down()
  await page.waitForTimeout(830)
  await page.keyboard.up('Shift')
  await page.mouse.move(833,245,{steps:9})
  await page.waitForTimeout(430)
  await page.mouse.up()
  await page.keyboard.up('w')
  await page.screenshot({path:resolve(out,'controls.jpg'),quality:95})
  data.controls=await page.evaluate(()=>{
    window.freeze=true
    const g=qa.game,p=g.player
    const stats={time:g.time,speed:Math.hypot(p.vx,p.vz),shots:g.shots.length,boost:p.boost,active:p.overdrive}
    const {fx,v,instruments}=qa.restart(true)
    stats.clean=[fx.numbers.items.length,instruments.pulses.length,v.fire.blasts.children.filter(q=>q.visible).length]
    return stats
  })
  assert.ok(data.controls.speed>0&&!data.controls.active)
  assert.deepEqual(data.controls.clean,[0,0,0])
  await writeFile(resolve(out,'states.json'),JSON.stringify(data,null,2))
  console.log('states',data.layers,data.controls)
}

export async function gateMovie(page,out){
  const c=campaignFixture({all:false})
  c.docked=false
  await page.setViewportSize({width:1280,height:720})
  await page.evaluate(c=>{
    if(!qa.profiles.save(c,2))throw Error(qa.profiles.message)
    qa.changeScreen('flight','continue',true)
    qa.view.reducedMotion=false
    qa.fx.hideUI=true
    document.body.classList.add('cinematic')
    window.atGate=()=>{
      const g=qa.game,o=g.points.find(q=>q.type==='gate')
      Object.assign(g.player,{x:o.x-18,z:o.z,vx:0,vz:0})
    }
    atGate()
  },c)
  const report=await page.evaluate(()=>{
    const {profiles,game}=qa
    const save=profiles.save
    profiles.save=()=>false
    let blocked
    try{blocked=qa.jumpSystem('solveig')}finally{profiles.save=save}
    return {blocked,same:qa.game===game,flare:document.body.classList.contains('gate-transit'),jumps:[]}
  })
  assert.ok(report.blocked&&report.same&&!report.flare)
  const ff=spawn(process.env.FFMPEG||'ffmpeg',['-loglevel','error','-y','-f','image2pipe','-framerate','30',
    '-vcodec','mjpeg','-i','-','-vcodec','libx264','-preset','veryfast','-crf','20','-pix_fmt','yuv420p','-movflags','+faststart',
    resolve(out,'gate.mp4')],{stdio:['pipe','ignore','inherit']})
  const done=once(ff,'exit')
  try{
    for(const address of ['solveig','cinnabar']){
      const start=await page.evaluate(address=>{
        atGate()
        const g=qa.game
        g.campaign.extras.gate.address=address
        return g.time
      },address)
      for(let i=0;i<108;i++){
        const snap=await page.evaluate(({i,start,address})=>{
          if(i===63){
            const failure=qa.jumpSystem(address)
            if(failure)throw Error(failure)
            document.getElementById('notice').style.opacity=0
            document.body.classList.add('cinematic')
            qa.fx.hideUI=true
            window.jumpEffect=document.getAnimations().find(a=>a.animationName?.startsWith('jump-'))
            if(!jumpEffect)throw Error('missing gate effect')
            jumpEffect.pause()
          }
          if(i>=63)jumpEffect.currentTime=(i-63)*1000/30
          const {game:g,view:v}=qa
          const gate=g.points.find(o=>o.type==='gate')
          g.time=start+i/30
          v.lead.set(gate.x-g.player.x,0,gate.z-g.player.z)
          Object.assign(v,{bearing:.22,inclination:11,range:57,targetRange:57})
          v.fight(g,{x:0,z:0},0)
          qa.drawHud()
          return [g.campaign.system,getComputedStyle(document.body,'::after').animationName]
        },{i,start,address})
        if(i===63){assert.equal(snap[0],address);report.jumps.push(snap)}
        const jpeg=await page.screenshot({type:'jpeg',quality:91})
        if(i===66)await writeFile(resolve(out,address+'.jpg'),jpeg)
        if(!ff.stdin.write(jpeg))await once(ff.stdin,'drain')
      }
      await page.evaluate(()=>{
        document.body.classList.remove('gate-transit')
        atGate()
        const error=qa.jumpSystem('atlas')
        if(error)throw Error(error)
        document.body.classList.remove('gate-transit')
        qa.fx.hideUI=true
        document.body.classList.add('cinematic')
      })
    }
  }finally{ff.stdin.end()}
  assert.equal((await done)[0],0)
  await writeFile(resolve(out,'gate.json'),JSON.stringify(report,null,2))
  console.log(report)
}
