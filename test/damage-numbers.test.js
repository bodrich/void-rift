import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Battle} from '../src/battle.js'
import {Effects} from '../src/effects.js'
import {hitSignal} from '../src/signals.js'
import {DamageNumbers,numberPosition} from '../src/damage-numbers.js'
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
  assert.deepEqual(numbers.items.map(n=>[n.style.color,n.amount]),[['#55f5ff',20],['#eeff47',22]])
  hit(999)
  assert.equal(enemy.hp,0)
  assert.equal(numbers.items.reduce((sum,n)=>sum+n.amount,0),114)
  assert.equal(numbers.items.at(-1).style.color,'#eeff47')
  numbers.update(1)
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
  assert.ok(numbers.items.every(n=>n.style.color==='#ff338c'))
  numbers.update(1)
  assert.equal(numbers.items.length,2)
  numbers.update(.25)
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
  assert.equal(numbers.items[0].amount,80.5)
  assert.equal(numbers.items[0].style.color,'#eeff47')
  for(let i=0;i<9;i++){numbers.update(.15);hit(3.65)}
  assert.equal(numbers.items.length,3)
  assert.equal(new Set(numbers.items.map(n=>n.lane)).size,3)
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
  assert.equal(numbers.items[0].amount,46)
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
