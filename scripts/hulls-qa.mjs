// Use a temporary browser profile. Only the local, offline build is opened.
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {SectorBattle} from '../src/simulation.js'
import {Mining} from '../src/mining.js'
import {createCampaign,getLoadout} from '../src/inventory.js'
import {FLEET,HULLS,VARIANTS,berth} from '../src/fleet.js'
import {validProfile,SAVE_KEY} from '../src/profile.js'

const {chromium}=await import(process.env.PLAYWRIGHT_CORE?pathToFileURL(process.env.PLAYWRIGHT_CORE):'playwright-core')
const out=process.env.OUTPUT||'/private/tmp/vr18-shop'
await mkdir(out,{recursive:true})
const c={...createCampaign(),seed:432,docked:true,credits:12000}
const g=new SectorBattle(()=>{},getLoadout(c),c)
g.mining=new Mining(g)
Object.assign(g.player,berth(c),{angle:Math.PI/2})
g.snapshot()
assert.ok(validProfile(c))
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
  const page=await browser.newPage({viewport:{width:1366,height:768}})
  const errors=[]
  page.setDefaultTimeout(15000)
  page.on('pageerror',e=>{errors.push(e.stack);console.error(e)})
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text())})
  await page.addInitScript(({c,key})=>{
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({data:c,version:1,sequence:1}))
  },{c,key:SAVE_KEY})
  const click=selector=>page.locator(selector).first().click()
  const choose=(filter,value)=>page.locator('[data-select='+filter+']').selectOption(value)
  const save=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)).data,SAVE_KEY)
  const shot=async name=>{
    await page.waitForTimeout(650)
    await page.screenshot({path:out+'/'+name+'.jpg',quality:93})
    console.log(name)
  }
  await page.goto(new URL('../dist/index.html',import.meta.url).href)
  await click('button[data-action=continue]')
  await click('#hangar header [data-tab=shop]')
  await shot('shop')
  await click('[data-hull-shop]')
  await click('[data-design=frigate]')
  await click('[data-refit]')
  assert.equal(await page.locator('#hangar').getAttribute('data-tab'),'ship')
  await click('[data-fleet]')
  for(const key of Object.keys(FLEET)){
    await click('[data-hull='+key+']')
    assert.equal(await page.locator('.catalog-list [data-design^="'+key+'-"]').count(),VARIANTS[key].length)
  }
  await choose('rarity','5')
  assert.ok(await page.locator('[data-buy-hull]').isDisabled())
  await choose('stock','1')
  await page.locator('.no-hulls').waitFor()
  await click('[data-hull=frigate]')
  const model='frigate-rush-pole',other='frigate-freight-delta'
  await choose('role','1')
  assert.equal(await page.locator('.catalog-list [data-design]').count(),5)
  await choose('role','0')
  await choose('rarity','5')
  assert.equal(await page.locator('.catalog-list [data-design]').count(),3)
  await click('[data-design="'+model+'"]')
  const plan=()=>page.locator('.blueprint img').first().getAttribute('src')
  const before=await plan()
  await shot('catalog')
  await click('[data-buy-hull]')
  assert.equal((await save()).ship,'frigate')
  assert.equal((await save()).credits,c.credits-HULLS[model].price)
  await click('[data-transfer]')
  await shot('transfer')
  await click('[data-board]')
  await shot('frigate')
  assert.equal((await save()).ship,model)
  await click('[data-slot=mod1]')
  await click('#filters [data-tab=shop]')
  await click('#detail [data-op=buy]')
  await click('#detail [data-op=equip]')
  const first=await save()
  assert.ok(first.installed.mod1&&validProfile(first))
  await shot('module')
  await click('[data-fleet]')
  await choose('order','1')
  await click('[data-design="'+other+'"]')
  assert.notEqual(before,await plan())
  await shot('freight')
  await page.setViewportSize({width:390,height:844})
  await choose('model',model)
  await choose('model',other)
  await shot('compact')
  await click('[data-buy-hull]')
  await shot('compact-transfer')
  for(const [width,height] of [[320,568],[844,390],[948,532],[1024,768],[390,844]]){
    await page.setViewportSize({width,height})
    const overflow=await page.evaluate(()=>[...document.querySelectorAll('#fleet,#fleet header,#fleet footer,.fleet-catalog,.fleet-options')]
      .filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.className||el.id||el.tagName))
    assert.deepEqual(overflow,[],width+' × '+height+' '+overflow)
  }
  await click('[data-board]')
  const parked=await save()
  assert.equal(parked.ship,other)
  assert.equal(parked.parked[model].installed.mod1,first.installed.mod1)
  assert.ok(validProfile(parked))
  for(let i=0;i<3;i++){
    await page.reload()
    await click('button[data-action=continue]')
    assert.equal((await save()).ship,other)
    await click('[data-fleet]')
    await choose('stock','2')
    assert.deepEqual((await page.locator('[data-select=model] option').evaluateAll(opts=>opts.map(o=>o.value))).sort(),
      ['frigate',model,other].sort())
    if(i===2)await shot('owned')
    await choose('model',model)
    assert.equal(await page.locator('.fleet-options h4').first().textContent(),HULLS[model].model)
  }
  await click('[data-board]')
  assert.equal((await save()).installed.mod1,first.installed.mod1)
  await page.setViewportSize({width:1366,height:768})
  await click('[data-action=undock]')
  await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).data.docked===false,SAVE_KEY)
  await shot('flight')
  const final=await save()
  assert.ok(validProfile(final))
  assert.equal(final.world.player.ship,model)
  assert.deepEqual(errors,[])
}finally{await browser.close()}
