import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Battle} from '../src/battle.js'
import {Effects} from '../src/effects.js'
import {hitSignal} from '../src/signals.js'
import {DamageNumbers,numberPosition,damageText,losses,rowAlpha} from '../src/damage-numbers.js'
import {box,overlaps} from '../src/hud-layout.js'

function fixture(){
  const numbers=new DamageNumbers()
  const fx={numbers,marker:0,view:{center:{x:0,z:0}},impulse(){}}
  const emit=(name,event)=>Effects.prototype.emit.call(fx,name,event)
  const game=new Battle(emit)
  const enemy=game.enemies[0]
  const hit=(damage,opts={})=>game.damage(enemy,{friend:true,x:enemy.x,z:enemy.z,damage,...opts})
  return {game,enemy,numbers,hit,emit}
}

test('impact uses the actual shield depletion and capped hull loss even during hit-marker cooldown',()=>{
  const {enemy,numbers,hit}=fixture()
  Object.assign(enemy,{shield:20,hp:94})
  hit(6,{shieldFactor:2})
  hit(15,{shieldFactor:2,hullBonus:2})
  assert.deepEqual(losses(numbers.items[0]).map(n=>[n.style.color,n.amount]),[['#38F5FF',20],['#FF398D',22]])
  hit(999)
  assert.equal(enemy.hp,0)
  assert.equal(numbers.items[0].loss+numbers.items[0].absorbed,114)
  assert.ok(!numbers.items[0].heavy)
  numbers.update(1.55)
  assert.equal(numbers.items.length,0)
})

test('only player hits with positive damage make numbers, including splash on separate enemies',()=>{
  const {game,enemy,numbers,hit}=fixture()
  game.damage(game.player,{x:0,z:2,damage:8,friend:false})
  hit(8,{friend:false})
  hit(0)
  assert.equal(numbers.items.length,0)
  const other=game.enemies[1]
  for(const target of [enemy,other]){
    target.shield=0
    game.damage(target,{friend:true,x:enemy.x,z:enemy.z,damage:80},target===enemy)
  }
  assert.deepEqual(numbers.items.map(n=>n.target),[enemy,other])
  assert.ok(numbers.items.every(n=>n.heavy))
  numbers.update(1)
  assert.equal(numbers.items.length,2)
  numbers.update(.8)
  assert.equal(numbers.items.length,0)
})

test('bursts add fractional amounts before rounding and never become heavy by accumulation',()=>{
  const {enemy,numbers,hit}=fixture()
  enemy.shield=0
  enemy.hp=500
  hit(40.25)
  numbers.update(.1)
  hit(40.25)
  assert.equal(numbers.items.length,1)
  assert.equal(numbers.items[0].loss,80.5)
  assert.equal(numbers.items[0].heavy,false)
  assert.equal(damageText(numbers.items[0].loss),'81')
  assert.equal(damageText(.00001),'<1')
  for(let i=0;i<11;i++){numbers.update(.15);hit(3.65)}
  assert.equal(numbers.items.length,3)
  assert.ok(numbers.items.every(n=>n.loss>0))
  numbers.clear()
  assert.equal(numbers.items.length,0)
})

test('signal encounters display the phase-limited loss and ignore closed or non-damaging phases',()=>{
  const {emit,numbers}=fixture()
  const boss={boss:true,kind:'heavy',x:0,z:0}
  const active={x:0,z:0,id:0,phase:2,hp:200,window:0}
  const g={boss,signals:{active},player:{x:3,z:5},emit}
  const shot={x:2,z:1,damage:200,friend:true}
  assert.equal(hitSignal(g,boss,shot),false)
  Object.assign(active,{id:2,phase:1,step:0})
  hitSignal(g,boss,shot)
  assert.equal(numbers.items.length,0)
  Object.assign(active,{id:0,phase:2,window:5})
  hitSignal(g,boss,shot)
  assert.equal(numbers.items.length,1)
  assert.equal(numbers.items[0].loss,46)
  assert.deepEqual(numbers.items[0].anchor,{x:2,z:1})
})

test('numbers at the upper edge fit around the tag, reticle and each other',()=>{
  const view={w:480,h:320},b=box(372,108,52,44),tag=box(370,17,167,25)
  const dial={footer:133,occupied:[tag,box(240,160,70,70)]}
  const cursor={x:372,y:108}
  for(const [dx,width,height] of [[0,34,25],[-42,74,38],[42,40,25]]){
    const spot=numberPosition(view,dial,cursor,{b,tag,visible:[],dx,rise:19,width,height})
    assert.ok(spot.left>=0&&spot.top>=0&&spot.bottom<=view.h-dial.footer&&spot.right<=view.w)
    assert.ok(!overlaps(spot,b)&&!dial.occupied.slice(0,-1).some(r=>overlaps(spot,r)))
  }
})

test('a nearby patrol contact is not mistaken for the ship taking damage',()=>{
  const view={w:1280,h:720},b=box(890,240,106,90),other=box(890,145,97,74)
  const tag=box(620,163,334,48)
  const dial={footer:125,occupied:[tag]}
  const spot=numberPosition(view,dial,b,{b,tag,visible:[{b},{b:other}],dx:0,rise:27,width:51,height:33})
  assert.ok(![tag,b,other].some(r=>overlaps(spot,r)))
  assert.ok(Math.hypot(spot.x-b.x,spot.y-b.y)<120)
})

test('40 | a mixed burst, right-open window, quiet interval and heavy fade use simulation time',()=>{
  const n=new DamageNumbers(),target={kind:'scout',hp:100},shot={friend:true}
  const hit=(absorbed,loss)=>n.hit({target,shot,absorbed,loss})
  hit(6,0)
  for(const [s,h] of [[8,0],[2,4],[0,5]]){n.update(.15);hit(s,h)}
  const first=n.items[0]
  assert.deepEqual(losses(first).map(q=>q.amount),[16,9])
  assert.equal(rowAlpha(first),1)
  n.update(.35);hit(0,80)
  assert.equal(n.items.length,2)
  const second=n.items[1]
  assert.ok(second.heavy)
  n.update(.9);assert.equal(rowAlpha(first),1)
  n.update(.15);assert.ok(Math.abs(rowAlpha(first)-.5)<1e-8)
  n.update(.15);assert.deepEqual(n.items,[second])
  n.update(.6);assert.deepEqual(n.items,[])
})

test('40 | oldest fading row leaves first, off-screen contacts yield before the focus',()=>{
  const n=new DamageNumbers()
  const hit=target=>n.hit({target,shot:{friend:true},loss:80})
  const a={hp:800}
  for(let i=0;i<3;i++){hit(a);n.update(.79);hit(a);n.update(.01)}
  const oldest=n.items[0]
  assert.ok(rowAlpha(oldest)<1)
  hit(a)
  assert.equal(n.items.length,3)
  assert.ok(!n.items.includes(oldest))
  n.clear()
  for(let i=0;i<36;i++)hit({hp:100})
  const [focus,other,hidden]=n.items
  focus.focus=hidden.offscreen=true
  hit(a)
  assert.equal(n.items.length,36)
  assert.ok(!n.items.includes(hidden))
  hit(a);hit({hp:100})
  assert.ok(n.items.includes(focus)&&!n.items.includes(other))
})

test('40 | a finishing hit stays put and a completely obstructed label is omitted',()=>{
  const n=new DamageNumbers(),target={hp:0,x:1,z:2}
  n.hit({target,shot:{friend:true},loss:.03})
  Object.assign(target,{x:7,z:-7,hp:120})
  n.hit({target,shot:{friend:true},loss:2})
  assert.deepEqual(n.items[0].anchor,{x:1,z:2})
  assert.equal(n.items.length,2)
  const dial={footer:60,occupied:[box(240,160,480,320)]}
  assert.equal(numberPosition({w:480,h:320},dial,{x:0,y:0},
    {b:box(220,160,20,20),visible:[],width:55,height:22}),undefined)
  assert.equal(dial.occupied.length,1)
})
