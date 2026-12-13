import test from 'node:test'
import assert from 'node:assert/strict'
import {Vault,checksum,exportSnapshot,importSnapshot} from '../src/save-vault.js'
import {SAVE_KEY,PREVIOUS} from '../src/profile.js'
import {sector,snapshot} from '../scripts/campaign-fixture.mjs'
import {oldFleet} from '../scripts/fleet-fixture.mjs'
import {berth,coupler} from '../src/fleet.js'
import {BY_ID,START,portBeacon} from '../src/sector.js'

class Store extends Map{
  getItem(k){return this.get(k)??null}
  setItem(k,v){if(this.blocked)throw Error('QuotaExceeded');this.set(k,v)}
}
const data=()=>snapshot(sector())
const raw=(sequence,data)=>JSON.stringify({data,sequence,version:1})

test('24.1 | newest v1 fallback migrates once, originals stay byte identical',()=>{
  const c=data(),s=new Store([[SAVE_KEY,'{'],[PREVIOUS,raw(27,c)]])
  const v=new Vault(s)
  assert.equal(v.sequence,27)
  assert.deepEqual(v.resume(),c)
  assert.ok(v.save(c))
  assert.equal(v.sequence,28)
  assert.equal(s.get(PREVIOUS),raw(27,c))
  assert.equal(s.get(SAVE_KEY),'{')
  assert.ok(v.remove(1))
  assert.equal(new Vault(s).data,undefined)
})
test('24.1 | three profiles keep five named snapshots and two rotating autos each',()=>{
  const s=new Store(),v=new Vault(s),c=data()
  for(let i=1;i<=3;i++){
    assert.equal(v.free.id,i)
    for(let k=1;k<=5;k++){
      c.credits=i*100+k
      assert.ok(v.save(c,i,'Пилот '+i))
      assert.ok(v.manual(i,k,'Снимок '+k,c))
    }
    assert.equal(v.manual(i,6,'Лишний',c),false)
  }
  const restored=new Vault(s)
  assert.equal(restored.id,3)
  assert.equal(restored.free,undefined)
  for(const p of restored.slots){
    assert.equal(Object.keys(p.manual).length,5)
    assert.equal(p.manual[1].data.credits,p.id*100+1)
    assert.deepEqual(p.auto.map(r=>r.data.credits),[p.id*100+5,p.id*100+4])
  }
  restored.remove(3)
  assert.equal(new Vault(s).data.credits,105)
})
test('24.1 | UTF-8 export, duplicate and malformed import never touch local data',()=>{
  const s=new Store(),v=new Vault(s),c=data()
  assert.ok(v.save(c))
  assert.ok(v.manual(1,1,'Маяк «Север» 🪐',c))
  const file=exportSnapshot(v.current.manual[1]),before=JSON.stringify([...s])
  assert.deepEqual(importSnapshot(file),v.current.manual[1])
  assert.equal(v.duplicate(importSnapshot(file).data).slot.id,1)
  assert.throws(()=>importSnapshot(file.replace('Север','Юг')),/сумм/)
  assert.throws(()=>importSnapshot(file.slice(0,-4)))
  assert.throws(()=>importSnapshot('я'.repeat(2097153)),/МиБ/)
  assert.throws(()=>importSnapshot('{"version":4}'),/версия/)
  const {checksum:old,...body}=JSON.parse(file)
  body.snapshot.data.credits=-1
  assert.throws(()=>importSnapshot(JSON.stringify({...body,checksum:checksum(JSON.stringify(body))})),/структур/)
  assert.equal(before,JSON.stringify([...s]))
})
test('24.1 | stale window, failed write, raw corruption and newest row failure',()=>{
  const s=new Store(),first=new Vault(s),c=data()
  assert.ok(first.save(c))
  const second=new Vault(s)
  assert.ok(first.save({...c,credits:502}))
  assert.equal(second.save({...c,credits:500}),false)
  assert.equal(second.conflict,1)
  assert.equal(second.data.credits,500)
  assert.equal(new Vault(s).data.credits,502)
  s.blocked=true
  assert.equal(first.save({...c,credits:504}),false)
  assert.equal(first.data.credits,504)
  assert.equal(new Vault(s).data.credits,502)
  s.blocked=false
  const slot='void-rift-vault-2-1',body=JSON.parse(s.get(slot))
  body.auto[0].data.world.player.parts.pop()
  s.set(slot,JSON.stringify(body))
  assert.deepEqual(new Vault(s).data,c)
  s.set(slot,'{')
  assert.equal(new Vault(s).free.id,2)
  assert.equal(s.get(slot),'{')
})

test('G10/G11 | preflight rejects a stale order before creating a receipt and exposes a fresh profile',()=>{
  const store=new Store(),first=new Vault(store),c=data()
  assert.ok(first.save(c,1,'Эхо'))
  const other=new Vault(store)
  assert.equal(other.canTrade(),true)
  assert.ok(first.save({...c,credits:c.credits-42}))
  assert.equal(other.canTrade(),false)
  assert.equal(other.conflict,1)
  assert.equal(other.pending,undefined)
  assert.equal(other.data.credits,c.credits)
  assert.match(other.message,/другом окне/)
  const fresh=other.read(1)
  other.slots[0]=fresh
  assert.ok(other.save(fresh.auto[0].data))
  assert.equal(other.canTrade(),true)
  assert.equal(other.conflict,null)
  assert.equal(other.data.credits,c.credits-42)
})

test('36 · old exports move to the expanded chart once, checksum first',()=>{
  for(const [name,file] of Object.entries(oldFleet.exports)){
    const original=JSON.parse(file).snapshot,saved=importSnapshot(file),c=saved.data
    assert.equal(c.world.chartScale,3)
    if(c.docked){
      const dock=berth(c)
      assert.ok(Math.hypot(c.world.player.x-dock.x,c.world.player.z-dock.z)<1e-6)
      const node=coupler(c.world.player),q=portBeacon(c.port)
      assert.ok(Math.hypot(node.x-q.x,node.z-q.z)<1e-6)
    }
    const scrap=c.scrap.find(o=>o.id.startsWith('salvage-S1-'))
    assert.ok(Math.abs(scrap.x-START.x-7.8)<1e-6)
    const member=c.world.groups[0].members[0],before=original.data.world.groups[0].members[0]
    assert.ok(Math.abs(member.x-before.x-2*BY_ID.R1.x/3)<1e-6)
    // Coordinates and the chart revision are the only changes.
    const unchanged=row=>JSON.parse(JSON.stringify(row,(k,v)=>['x','z','chartScale'].includes(k)?undefined:v))
    assert.deepEqual(unchanged(saved),unchanged(original),name)
    const twice=importSnapshot(exportSnapshot(importSnapshot(exportSnapshot(saved))))
    assert.deepEqual(twice,saved,name)
  }
  const original=oldFleet.exports.B2
  assert.throws(()=>importSnapshot(original.replace('-57.7082','-48.984325')),/сумм/)
  for(const change of [
    c=>c.world.player.z+=.05,c=>c.world.player.vx=.001,c=>c.world.player.ship='frigate',
    c=>c.world.player.parts.pop(),c=>c.port='B9',c=>c.port='B1',c=>c.system='solveig'
  ]){
    const {checksum:_,...body}=JSON.parse(original)
    change(body.snapshot.data)
    const file=JSON.stringify({...body,checksum:checksum(JSON.stringify(body))})
    assert.throws(()=>importSnapshot(file),/структур/)
  }
})

test('36 · old vault retains auto, manual, raw backup and previous valid auto on failure',()=>{
  const key='void-rift-vault-2-1',store=new Store([[key,oldFleet.vault]])
  const v=new Vault(store),expected=importSnapshot(oldFleet.exports.B2).data
  for(const row of [...v.current.auto,v.current.manual[1]])assert.deepEqual(row.data,expected)
  store.blocked=true
  assert.ok(!v.save(expected))
  assert.equal(store.getItem(key),oldFleet.vault)
  store.blocked=false
  const damaged=JSON.parse(oldFleet.vault)
  damaged.auto[0].data.world.player.z+=.05
  store.setItem(key,JSON.stringify(damaged))
  const recovered=new Vault(store)
  assert.match(recovered.message,/резерв/)
  assert.equal(recovered.sequence,1)
  assert.deepEqual(recovered.resume(),expected)
  assert.ok(recovered.save(expected))
  assert.deepEqual(new Vault(store).resume(),expected)
})
