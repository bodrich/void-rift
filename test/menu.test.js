import {test} from 'node:test'
import assert from 'node:assert/strict'
import {home,panelContent} from '../src/ui.js'
import {perkCard} from '../src/perk-cards.js'
import {stateFrom} from '../src/profile.js'
import {CHAPTERS,PERKS,ROOMS,newRun,offer} from '../src/chapters.js'

test('the preview, shortcut and action describe the same upgrade in saved offer order',()=>{
  const state=stateFrom()
  const run=state.profiles[0].run={...newRun(0,4566),pending:true,kills:2}
  const before=structuredClone(run)
  const html=panelContent('offer',state)
  const captures=regex=>[...html.matchAll(regex)].map(m=>m[1])
  assert.deepEqual(captures(/data-action="take:([^"]+)"/g),offer(run))
  assert.deepEqual(captures(/data-preview="([^"]+)"/g),offer(run))
  assert.deepEqual(captures(/aria-keyshortcuts="(\d)"/g),['1','2','3'])
  assert.match(html,/id="panel-title">Выбери навык</)
  assert.match(home(state,'campaign','port'),/Выбери навык/)
  assert.match(html,/data-action="home"/)
  assert.deepEqual(run,before)
})

test('level and guard offers explain the reward and show the next sector',()=>{
  const state=stateFrom(),p=state.profiles[0]
  p.run={...newRun(0,96),pending:true,kills:2}
  assert.match(panelContent('offer',state),/Уровень 1 \/ 8/)
  Object.assign(p.run,{room:5,kills:13,picks:['hull','speed','charge']})
  const guard=panelContent('offer',state)
  assert.match(guard,/Бонус за стража/)
  assert.match(guard,/Сектор 06/)
  assert.match(home(state,'campaign','port'),/Уровень 3\/8/)
  assert.doesNotMatch(home(state,'arena','port'),/Уровень/)
})

test('the skill offer names the upcoming guard or chapter flagship only before its sector',()=>{
  const state=stateFrom(),p=state.profiles[0]
  for(const [i,chapter] of CHAPTERS.entries()){
    p.run={...newRun(i,96),pending:true,room:4}
    assert.match(panelContent('offer',state),/Страж сектора/)
    p.run.room=5
    assert.ok(panelContent('offer',state).includes(chapter.name))
    p.run.room=ROOMS-1
    assert.ok(panelContent('offer',state).includes(`Флагман «${chapter.boss}»`))
  }
})

test('all upgrade cards preserve their wording and only repeatable bonuses show a count',()=>{
  for(const [id,perk] of Object.entries(PERKS)){
    const html=perkCard({picks:[id,id]},id,0)
    assert.ok(html.includes(`data-preview="${id}"`))
    assert.ok(html.replaceAll(/<\/?strong>/g,'').includes(perk.description))
    assert.equal(html.includes('Взято ×2'),perk.repeat)
  }
  assert.match(perkCard(newRun(0,12),'multi',2),/<strong>0,18 с<\/strong>/)
})

test('only the campaign has chapter navigation, all modes hide the old footer shortcuts',()=>{
  const state=stateFrom()
  for(const mode of ['campaign','bay','arena']){
    const html=home(state,mode,'port')
    const footer=html.match(/<nav class="hints">(.+?)<\/nav>/)[1]
    assert.deepEqual([...footer.matchAll(/data-action="([^"]+)"/g)].map(m=>m[1]),['profile','controls'])
    assert.doesNotMatch(html,/data-action="(ship:|fleet|map|journal|radio)|class="unread"/)
    assert.match(html,/VX-07 «Вектор»/)
    assert.equal(html.includes('class="chapter-picker"'),mode==='campaign')
  }
})

test('a locked planet can be previewed without changing or starting a run',()=>{
  const state=stateFrom(),p=state.profiles[0]
  p.run=newRun(0,13)
  for(const [i,chapter] of CHAPTERS.entries()){
    p.chapter=i
    const html=home(state,'campaign','port')
    assert.equal(html.match(/aria-current="true"/g).length,1)
    assert.equal(html.match(/data-action="preview:/g).length,CHAPTERS.length)
    assert.ok(html.includes(chapter.boss))
    assert.equal(html.includes('class="cta" disabled'),i!==0)
    assert.equal(html.includes('Продолжить'),i===0)
  }
  assert.deepEqual(p.run,newRun(0,13))
})

test('settings open with the secret cargo button hidden and leave the profile untouched',()=>{
  const state=stateFrom()
  state.profiles[0].run=newRun(0,13)
  const before=structuredClone(state)
  const html=panelContent('settings',state)
  assert.match(html,/data-action="revealLoot"[^>]*>VOID RIFT<\/button>/)
  assert.match(html,/data-action="claimLoot"[^>]* hidden>/)
  assert.doesNotMatch(html,/class="loot"/)
  for(const key of Object.keys(state.options))assert.ok(html.includes(`data-option="${key}"`))
  assert.deepEqual(state,before)
})

test('hold and hangar only list owned equipment, grouped by level with actual counts',()=>{
  const state=stateFrom(),fit=state.profiles[0].fit
  assert.match(panelContent('hold',state),/Трюм пуст/)
  assert.doesNotMatch(panelContent('hold',state),/data-action="stock:/)
  const initial=home(state,'bay','port')
  assert.equal(initial.match(/Свободно/g).length,5)
  assert.match(initial,/Пулемётная турель I/)
  assert.doesNotMatch(initial,/Лазерная турель|Установить|undefined|NaN/)
  assert.match(initial,/class="fusion" disabled/)
  Object.assign(fit.inventory,{'laser-0':3,'laser-1':1,'bullet-0':3})
  const hold=panelContent('hold',state)
  assert.match(hold,/в трюме — 6/)
  assert.match(hold,/Лазерная турель I ×3/)
  assert.doesNotMatch(hold,/stock:gun/)
  const locker=home(state,'bay','port')
  assert.match(locker,/data-action="combine:bullet-0:port"/)
  assert.match(locker,/data-action="combine:laser-0"/)
  assert.doesNotMatch(locker,/data-action="combine:laser-1"/)
  assert.match(home(state,'bay','aft'),/data-action="fit:laser-1"/)
})
