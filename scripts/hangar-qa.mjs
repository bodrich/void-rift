// Isolated Chrome profiles for inspection at B2. No real user's storage is touched.
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {SectorBattle} from '../src/simulation.js'
import {createCampaign,getLoadout,trophy,transact} from '../src/inventory.js'
import {mineral} from '../src/cargo.js'
import {DOCK} from '../src/sector.js'
import {validProfile,SAVE_KEY} from '../src/profile.js'
import {Mining} from '../src/mining.js'

const {chromium}=await import(process.env.PLAYWRIGHT_CORE?pathToFileURL(process.env.PLAYWRIGHT_CORE):'playwright-core')
const url=process.env.GAME_URL||'http://127.0.0.1:5289/'
if(!['localhost','127.0.0.1'].includes(new URL(url).hostname))throw Error('Use local Vite')
const out=process.env.OUTPUT||'/private/tmp/atlas-dock'
await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true})
const errors=[],frames=[]
function profile(modified){
  const c={...createCampaign(),seed:432,docked:true,target:'B2'}
  c.cargo=[mineral('f1','scheelite',8,'Y5'),mineral('f2','tantalite',4,'Y3'),trophy('loot-r6','laser',1,3,'R6-1')]
  if(modified){
    c.credits=10000
    const buy=(kind,sockets=1)=>{
      assert.ok(transact(c,{action:'buy',kind,mk:2,sockets}))
      return c.items.at(-1).id
    }
    const id=buy('laser',4)
    for(const kind of ['power','cycle','coolant','sink'])assert.ok(transact(c,{action:'insert',id,module:buy(kind)}))
  }
  const g=new SectorBattle(()=>{},getLoadout(c),c)
  g.mining=new Mining(g)
  Object.assign(g.player,{x:DOCK.x,z:DOCK.z,angle:Math.PI/2})
  g.snapshot()
  assert.ok(validProfile(c))
  return c
}

async function run(modified){
  const viewport=modified?{width:1920,height:1080}:{width:1280,height:720}
  const page=await browser.newPage({viewport})
  page.on('pageerror',e=>{errors.push(e.stack);console.error(e)})
  await page.addInitScript(({c,key})=>{
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({data:c,version:1,sequence:1}))
  },{c:profile(modified),key:SAVE_KEY})
  await page.goto(url)
  await page.evaluate(()=>document.fonts.ready)
  const click=selector=>page.locator(selector).first().click()
  const shot=async(name,wait=320)=>{
    await page.waitForTimeout(wait)
    const info=await page.evaluate(()=>{
      const box=document.querySelector('#flight')
      const panels=[...document.querySelectorAll('#hangar,#detail,#filters,#unloading,#hangar header,#cargo button')]
      return {width:innerWidth,height:innerHeight,canvas:[box.width,box.height],
        overflow:panels.filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.id||el.tagName),
        disk:document.querySelector('#disk').hidden?'':document.querySelector('#disk span').textContent}
    })
    assert.deepEqual(info.overflow,[])
    assert.equal(info.disk,'')
    const file='V09_'+name+'.png'
    await page.screenshot({path:out+'/'+file})
    frames.push({file,...info})
    console.log(file)
  }
  const load=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)).data,SAVE_KEY)
  await click('button[data-action=continue]')
  await page.locator('#hangar').waitFor()
  if(!modified){
    await shot('01_start',730)
    await click('header [data-tab=shop]')
    await shot('02_shop')
    await page.selectOption('[data-filter=mk]','2')
    assert.ok(await page.locator('[data-op=buy]').isDisabled())
    await shot('03_price')
    await page.selectOption('[data-filter=mk]','1')
    await click('[data-op=buy]')
    await shot('04_stock')
    await click('[data-confirm=equip]')
    await shot('05_confirm')
    await click('[data-op=equip]')
    await shot('06_drill',750)
    await click('#unload')
    await click('[data-list=cargo][data-row="0"]')
    await click('[data-list=cargo][data-row="1"]')
    await shot('07_sale')
    await click('[data-op=sellOre]');await click('[data-op=approveCargo]')
    await click('[data-op=unloadAll]');await click('[data-op=approveCargo]')
    await click('[data-stock]:has-text("loot-r6")')
    await click('[data-confirm=sell]')
    await click('[data-op=sell]')
    assert.equal((await load()).credits,1130)
    await click('[data-slot=port]')
    await click('[data-confirm=restore]')
    await click('[data-op=restore]')
    await click('header [data-tab=mods]')
    await click('#filters [data-tab=shop]')
    await shot('08_modules')
    await click('[data-op=buy]')
    await shot('09_modpreview')
    await click('[data-op=insert]')
    await click('[data-op=extract]')
    await click('header [data-tab=ship]')
    await click('[data-slot=engine]')
    await click('[data-op=remove]')
    await click('[data-action=undock]')
    await shot('10_noengine',1140)
    const saved=await load()
    assert.ok(validProfile(saved)&&saved.docked&&!saved.installed.engine&&saved.credits===980)
    await page.reload()
    await click('button[data-action=continue]')
    await click('[data-slot=engine]')
    await click('[data-item="0"]')
    await click('[data-op=equip]')
    await click('[data-slot=port]')
    await page.setViewportSize({width:948,height:532})
    await shot('11_compact')
  }else{
    await click('header [data-tab=stock]')
    await click('#cargo button:has-text("Лазерная")')
    await shot('15_comparison')
    await click('[data-op=equip]')
    await click('header [data-tab=mods]')
    await shot('16_modules',840)
    await page.setViewportSize({width:1280,height:720})
    await shot('17_modules')
    await page.setViewportSize({width:948,height:532})
    await click('header [data-tab=shop]')
    await shot('12_compactshop')
    await page.setViewportSize({width:390,height:844})
    await shot('13_mobile')
    await click('[data-item="0"]')
    await shot('14_mobiledetail')
    await click('#detail [data-back]')
    await page.setViewportSize({width:1280,height:720})
    await click('[data-action=undock]')
    await page.waitForFunction(key=>!JSON.parse(localStorage.getItem(key)).data.docked,SAVE_KEY)
    assert.ok(validProfile(await load()))
  }
  await page.close()
}
try{
  await run(false)
  await run(true)
  assert.deepEqual(errors,[])
}finally{
  await writeFile(out+'/V09_captures.json',JSON.stringify({browser:browser.version(),errors,frames},null,2))
  await browser.close()
}
