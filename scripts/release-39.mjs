// Integration pass through the real standalone UI, with network disabled.
// Only the start positions of the legs are supplied via valid save files.
import assert from 'node:assert/strict'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {oldFleet} from './fleet-fixture.mjs'
import {sector,snapshot} from './campaign-fixture.mjs'
import {validProfile} from '../src/profile.js'
import {transact,createCampaign,getLoadout} from '../src/inventory.js'
import {initLife} from '../src/sector-life.js'
import {initIndustry} from '../src/industry.js'
import {portAxis,portBeacon} from '../src/sector.js'
import {berth,coupler,HULLS} from '../src/fleet.js'
import {distance} from '../src/flight.js'
import {DEFAULT_VIEW} from '../src/flight-camera.js'

const {chromium}=await import(process.env.PLAYWRIGHT_CORE?pathToFileURL(process.env.PLAYWRIGHT_CORE):'playwright-core')
const url=pathToFileURL(resolve(process.env.BUILD||'dist/index.html'))
const out=resolve(process.env.OUTPUT||'/tmp/vr39-release')
await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']})
const report={hash:createHash('sha256').update(await readFile(url)).digest('hex'),browser:browser.version(),offline:true,errors:[],network:[]}
const vault='void-rift-vault-2-1'
const page=await browser.newPage({offline:true,viewport:{width:1280,height:720},reducedMotion:'reduce'})
page.setDefaultTimeout(14000)
page.on('pageerror',e=>{report.errors.push(e.stack);console.error(e.stack)})
page.on('console',e=>{if(e.type()==='error')report.errors.push(e.text())})
page.on('request',r=>{if(/^https?:/.test(r.url()))report.network.push(r.url())})
const go=s=>page.locator(s).first().click()
const press=key=>page.keyboard.press(key)
const wait=ms=>page.waitForTimeout(ms)
const shot=async name=>{
  console.log(name)
  await wait(110)
  await page.screenshot({path:resolve(out,name+'.jpg'),quality:92})
}
const disk=async()=>{
  const c=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).auto[0].data,vault)
  assert.ok(validProfile(c))
  return c
}
const start=async data=>{
  if(data)await page.evaluate(([key,data])=>{
    localStorage.setItem('void-rift-settings-v1',JSON.stringify({enabled:true,voices:100,music:25,sfx:75,ambient:65}))
    const row={data,name:'Маршрут',date:new Date().toISOString(),sequence:1}
    localStorage.setItem(key,JSON.stringify({id:1,version:2,revision:1,callsign:'Орион',auto:[row],manual:{}}))
  },[vault,data])
  await page.reload()
  await go('nav [data-action=continue]')
  await wait(350)
}
function campaign(){
  const c={...createCampaign(),seed:5,target:'B2',port:'B2',docked:true,credits:3000}
  initIndustry(c)
  const g=sector(c)
  initLife(g)
  return g
}
async function old(){
  const c=JSON.parse(oldFleet.exports.B2).snapshot.data
  await start(c)
  await page.locator('#hangar').waitFor()
  await shot('legacy-cruiser')
  const fleet=report.fleet={initial:[c.ship,c.world.player.x,c.world.player.z],boarded:[]}
  const board=async ship=>{
    await go('#fleet-switch')
    await go('[data-hull="'+ship+'"]')
    if(ship==='dreadnought'){
      const id=Object.values(HULLS).find(x=>x.classId===ship&&x.key!==ship&&!c.parked[x.key]).key
      await go('#fleet [data-design="'+id+'"]')
      assert.equal(await page.locator('#fleet [data-buy-hull]').count(),0)
      assert.match(await page.locator('#fleet footer').innerText(),/не продаётся/i)
      fleet.unavailable=id
      await shot('legacy-unavailable')
      await go('#fleet [data-design="'+ship+'"]')
    }
    await go('#fleet [data-board]')
    await wait(270)
    const d=await disk()
    assert.equal(d.ship,ship)
    assert.deepEqual(d.installed,ship===c.ship?c.installed:c.parked[ship].installed)
    assert.deepEqual(d.personnel,c.personnel)
    assert.deepEqual(d.yard.paints,c.yard.paints)
    const gap=distance(coupler(d.world.player),portBeacon('B2'))
    assert.ok(gap<.0001)
    fleet.boarded.push({ship,gap,slots:Object.keys(d.installed).length})
    await shot('board-'+ship)
  }
  await board('dreadnought')
  await board('cruiser')
  await go('[data-action=undock]')
  await page.locator('#transmission:visible').waitFor()
  fleet.transmission=await page.locator('#transmission').innerText()
  assert.match(fleet.transmission,/Буксир отошёл/)
  await shot('legacy-flight')
  await press('5')
  await go('[data-cmd="tab:log"]')
  assert.match(await page.locator('dialog[open]').innerText(),/Буксир отошёл/)
  await shot('legacy-log')
}
async function cargo(){
  const g=campaign(),c=g.campaign
  assert.ok(transact(c,{action:'buy',kind:'drill'}))
  assert.ok(transact(c,{action:'equip',id:c.items.at(-1).id,slot:'port'}))
  g.refit(getLoadout(c))
  c.docked=false
  const rock=g.mining.rocks.get('Y5-1')
  Object.assign(g.player,{x:rock.x+9,z:rock.z,angle:-Math.PI/2})
  c.camera={range:21,inclination:48,bearing:Math.PI/2}
  await start(snapshot(g))
  // The current flight view deliberately ignores the legacy camera in the save.
  const focus=async(d,h=0,side=0)=>{
    const tilt=DEFAULT_VIEW.inclination*Math.PI/180
    const factor=360/(Math.tan(22*Math.PI/180)*(DEFAULT_VIEW.range-side*Math.cos(tilt)-h*Math.sin(tilt)))
    await page.mouse.move(640-d*factor,360+factor*(side*Math.sin(tilt)-h*Math.cos(tilt)))
  }
  await focus(9)
  await page.mouse.down({button:'right'})
  await wait(140)
  await page.mouse.up({button:'right'})
  await focus(9)
  await page.mouse.down()
  await wait(2550)
  await shot('Y5-drilling')
  await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).auto[0].data.loot.some(d=>d.veinId==='Y5-1'),vault)
  await page.mouse.up()
  const drop=(await disk()).loot.find(d=>d.veinId==='Y5-1')
  await focus(rock.x+9-drop.x,.23,drop.z-rock.z)
  await page.keyboard.down('v')
  await wait(350)
  await shot('Y5-tractor')
  await page.waitForFunction(({vault,id})=>JSON.parse(localStorage.getItem(vault)).auto[0].data.cargo.some(d=>d.id===id),{vault,id:drop.id})
  await page.keyboard.up('v')
  await press('i')
  const hold=page.locator('.cargo-manifest[open]')
  await hold.locator('.cargo-row').filter({hasText:'Шеелит'}).click()
  await hold.getByRole('button',{name:'Отметить на продажу'}).click()
  await shot('Y5-marked')
  const marked=await disk(),before=marked.cargo.find(i=>i.id===drop.id)
  assert.equal(before.marked,1)
  const checkpoints=report.cargo={ore:before.kind,id:before.id,before:before.quantity,credits:marked.credits}
  for(const port of ['B3','B2']){
    const copy=await disk(),axis=portAxis(port)
    copy.docked=true;copy.port=port
    Object.assign(copy.world.player,berth(copy),{vx:0,vz:0,angle:Math.atan2(axis.x,axis.z)})
    assert.ok(validProfile(copy))
    await start(copy)
    if(port==='B3')await page.getByRole('button',{name:'Трюм',exact:true}).click()
    else await go('[data-action=hold]')
    const text=await hold.innerText()
    assert.match(text,/На продажу ×1/i)
    if(port==='B3'){
      assert.match(text,/B3 · ЛИТЕЙНАЯ/i)
      assert.equal(await hold.getByRole('button',{name:/Продать/}).count(),0)
      await shot('B3-marked')
    }else{
      await hold.getByRole('button',{name:'Продать выбранное'}).click()
      await hold.getByRole('button',{name:'Подтвердить продажу'}).click()
      await shot('B2-receipt')
    }
  }
  await start()
  await go('[data-action=hold]')
  await shot('B2-reloaded')
  const after=await disk()
  checkpoints.after=after.cargo.find(i=>i.id===drop.id).quantity
  checkpoints.delta=after.credits-marked.credits
  checkpoints.sales=after.finance.rows.filter(x=>x.category==='Добыча').map(x=>[x.ref,x.amount])
  assert.equal(checkpoints.after,before.quantity-1)
  assert.equal(checkpoints.delta,35)
  assert.deepEqual(checkpoints.sales.map(x=>x[1]),[35])
}
async function approach(){
  const g=campaign(),c=g.campaign,q=portBeacon('B2')
  c.camera={bearing:-1.1,inclination:23,range:23}
  c.docked=false
  Object.assign(g.player,{x:q.x-23,z:q.z,angle:Math.PI/2})
  Object.assign(c.life.flights[0],{x:q.x-13,z:q.z+4,angle:-Math.PI/2,load:4,kind:'glass',wait:0,status:'В пути'})
  const initial=snapshot(g)
  report.approach=[]
  for(const label of ['hud','clean','reduced']){
    await start(initial)
    await page.emulateMedia({reducedMotion:label==='reduced'?'reduce':'no-preference'})
    if(label==='clean')await press('h')
    assert.equal(await page.locator('body.cinematic').count(),label==='clean'?1:0)
    await page.keyboard.down('w')
    await wait(1700)
    await shot('approach-'+label)
    await wait(870)
    await page.keyboard.up('w')
    await shot('pier-'+label)
    report.approach.push(label)
    if(label==='reduced'){
      await page.keyboard.down('a')
      await wait(830)
      await page.keyboard.up('a')
      await shot('bank-reduced')
    }
    await page.emulateMedia({reducedMotion:'reduce'})
  }
}
async function extras(){
  await page.reload()
  const saved=()=>page.evaluate(key=>localStorage.getItem(key),vault)
  const initial=await saved()
  const prefs=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('void-rift-settings-v1')))
  report.training=[]
  for(const mode of ['free','start']){
    await go('nav [data-action='+mode+']')
    await page.locator('[data-action=pause]:visible').waitFor()
    await wait(410)
    await press('Escape')
    await go('[data-panel=pause] [data-action=settings]')
    const orbit=mode==='free'?'amber':'blue',tracing=mode!=='free'
    await page.selectOption('#orbit',orbit)
    await page.locator('#tracing').setChecked(tracing)
    await press('Escape')
    await go('[data-panel=pause] [data-action=resume]')
    const p=await prefs()
    assert.equal(p.orbit,orbit)
    assert.equal(p.tracing,tracing)
    await wait(350)
    await press('f')
    await page.locator('#photo').waitFor()
    await press('t')
    await wait(120)
    await shot(mode+'-photo')
    const subject=await page.locator('#subject').innerText()
    await press('Escape')
    await page.locator('#photo').waitFor({state:'hidden'})
    await wait(310)
    await shot(mode+'-flight')
    await press('Escape')
    await go('[data-panel=pause] [data-action=home]')
    await page.locator('nav [data-action=new]').waitFor()
    assert.equal(await saved(),initial)
    report.training.push({mode,orbit,tracing,subject})
  }
}
try{
  await page.goto(url.href)
  await shot('menu')
  if(!process.env.ONLY||process.env.ONLY==='cargo')await cargo()
  if(!process.env.ONLY||process.env.ONLY==='fleet')await old()
  if(!process.env.ONLY||process.env.ONLY==='approach')await approach()
  if(!process.env.ONLY||process.env.ONLY==='extras')await extras()
  assert.deepEqual(report.network,[])
  assert.deepEqual(report.errors,[])
  report.pass=true
} catch(e){
  await shot('failed')
  report.failure=e.message
  throw e
}finally{
  await writeFile(resolve(out,'release.json'),JSON.stringify(report,null,2))
  await browser.close()
}
