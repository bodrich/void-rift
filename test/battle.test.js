import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Battle,BOOST,SHIELD,HULL,RADIUS,WAVES,ROCKS,covers,resolve,turn} from '../src/battle.js'
import {createFit,install,resolveLoadout} from '../src/equipment.js'

const run=(game,seconds,keys={},rate=120)=>{
  for(let i=0;i<Math.round(seconds*rate);i++)game.step(1/rate,keys)
}
const speed=p=>Math.hypot(p.vx,p.vz)
const free=()=>new Battle(undefined,true)
const close=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol, a+' and '+b)

test('thrust builds progressively, coasts and brakes without instant velocity jumps',()=>{
  const g=free(),p=g.player
  run(g,.25,{throttle:1})
  assert.ok(speed(p)>1&&speed(p)<1.5)
  run(g,.75,{throttle:1})
  const before=speed(p)
  run(g,.6)
  assert.ok(speed(p)>before*.85 && speed(p)<before)
  run(g,.8,{brake:true})
  close(speed(p),0)
  run(g,.5,{throttle:-1})
  assert.ok(p.vx*Math.sin(p.angle)+p.vz*Math.cos(p.angle)<0)
})

test('aiming brings the broadside pair to bear and stops the opposite turret',()=>{
  const g=free(),p=g.player,a=p.angle
  run(g,1.33,{ax:Math.cos(a)*15,az:-Math.sin(a)*15})
  close(p.angle,a)
  const [port,starboard,aft]=p.turrets
  assert.ok(!port.blocked&&!aft.blocked)
  assert.equal(starboard.blockReason,'arc')
  close(starboard.yaw,starboard.maxYaw)
  assert.notEqual(p.turrets[0].angle,p.turrets[2].angle)
  close(speed(p),0)
})

test('yaw is acceleration limited, induces bank and preserves lateral drift',()=>{
  const g=free(),p=g.player
  run(g,1,{throttle:1})
  run(g,.16,{steer:1})
  assert.ok(p.omega>0&&p.omega<.37)
  run(g,.78,{steer:1})
  assert.ok(p.bank>.09)
  assert.ok(Math.abs(turn(Math.atan2(p.vx,p.vz),p.angle))>.25)
  run(g,1.6,{brake:true})
  close(p.omega,0);close(p.bank,0,.01)
})

test('lateral jets and overdrive consume and recover energy separately',()=>{
  const g=free(),p=g.player
  run(g,.6,{strafe:1})
  close(p.vx*Math.sin(p.angle)+p.vz*Math.cos(p.angle),0)
  run(g,.8,{boost:true})
  close(p.boost,BOOST-.8)
  assert.ok(speed(p)>8)
  run(g,2,{brake:true})
  close(p.boost,BOOST)
  p.x=RADIUS-.2;p.vx=10
  run(g,.8)
  assert.ok(Math.hypot(p.x,p.z)<=RADIUS)
})

test('the same throttle and steering input produce similar paths at 60 and 120 Hz',()=>{
  const a=free(),b=free()
  for(const input of [{throttle:1},{steer:-1,throttle:1},{strafe:1},{brake:true}]){
    run(a,.7,input,60);run(b,.7,input,120)
  }
  close(a.player.x,b.player.x,.042);close(a.player.z,b.player.z,.042)
})

test('off-centre collision at the bow applies angular impulse and prevents overlap',()=>{
  const {player:p}=free()
  Object.assign(p,{x:0,z:0,angle:0,vx:5,vz:2})
  const obstacle={kind:'rock',x:1.23,z:2.65,r:.8}
  assert.ok(resolve(p,obstacle))
  assert.ok(Math.abs(p.omega)>.3)
  assert.ok(p.vx<5)
  assert.ok(covers(p,{x:p.x,z:p.z+2.7}))
  assert.ok(!covers(p,{x:p.x+2.6,z:p.z}))
})

test('solid asteroids stop projectiles on the shared flight plane',()=>{
  const g=free(),b={...ROCKS[0],vx:10,vz:0,age:0,life:3,friend:true,kind:'pulse',r:.1}
  g.projectile(b,1/120)
  assert.equal(b.life,0)
})

test('both forward mounts fire while the railgun charges and the aft turret holds',()=>{
  const fit=createFit()
  install(fit,'gun','rail')
  const g=new Battle(undefined,true,resolveLoadout(fit)),p=g.player
  const aim={ax:Math.sin(p.angle)*18,az:Math.cos(p.angle)*18,heavy:true,fire:true}
  run(g,.14,aim)
  assert.equal(g.shots.filter(s=>s.kind==='pulse').length,2)
  assert.equal(g.shots.filter(s=>s.kind==='missile').length,0)
  assert.equal(p.turrets[2].blockReason,'arc')
  assert.ok(p.primary.charge>0)
  run(g,.42,aim)
  assert.equal(g.beams.filter(s=>s.kind==='rail').length,1)
  assert.ok(p.primary.cooldown>3 && speed(p)>.47)
})

test('plasma splash destroys nearby frigates exactly once',()=>{
  const g=new Battle()
  g.enemies.length=2
  const [a,b]=g.enemies
  Object.assign(a,{x:2,z:0,hp:50})
  Object.assign(b,{x:5,z:0,hp:50})
  g.projectile({x:2,z:0,vx:0,vz:0,life:.5,kind:'plasma',damage:115,r:.4,friend:true,age:0},1/120)
  run(g,.08)
  assert.equal(g.kills,2)
  assert.equal(g.enemies.length,0)
  run(g,5)
  assert.equal(g.wave,2)
})

test('shield absorbs damage and recharges, hull damage persists',()=>{
  const g=free(),p=g.player
  g.damage(p,{x:0,z:6,damage:SHIELD+25})
  run(g,4)
  assert.equal(p.shield,0)
  run(g,2)
  assert.ok(p.shield>20)
  assert.equal(p.hp,HULL-25)
})
test('free flight never spawns waves and does not auto-complete',()=>{
  const g=free()
  run(g,100)
  assert.equal(g.enemies.length,0)
  assert.equal(g.end,'')
})
test('inactive player loses and terminal states freeze simulation',()=>{
  const g=new Battle()
  run(g,60)
  assert.equal(g.end,'lost')
  const t=g.time
  run(g,3,{fire:true})
  assert.equal(g.time,t)
  assert.equal(g.player.hp,0)
  assert.equal(g.shots.length,0)
})
test('strafing and prioritising nearby attackers can clear the expanded waves',t=>{
  t.mock.method(Math,'random',()=>.5)
  const fit=createFit()
  assert.ok(install(fit,'shield','prism'))
  const g=new Battle(undefined,false,resolveLoadout(fit))
  assert.deepEqual(WAVES.map(w=>w.length),[12,14,15])
  assert.equal(g.enemies[0].hp,222)
  const score=e=>Math.hypot(e.x-g.player.x,e.z-g.player.z)+3*e.gun
  let e
  for(let i=0;i<3000&&!g.end;i++){
    if(!e?.hp)e=g.enemies.slice().sort((a,b)=>score(a)-score(b))[0]
    const aim=e?{ax:e.x-g.player.x,az:e.z-g.player.z,alt:true,fire:true}:{}
    const error=e?turn(g.player.angle,Math.atan2(aim.ax,aim.az)):0
    const steer=Math.min(1,Math.max(-1,error*1.7-g.player.omega*.54))
    run(g,.15,{...aim,steer,primary:!!e,strafe:1})
  }
  assert.equal(g.end,'won')
  assert.equal(g.kills,WAVES.flat().length)
  assert.equal(g.enemies.length,0)
})

test('damage on a depleted shield leaves up to six marks in local coordinates',()=>{
  const g=free(),p=g.player
  const hit=()=>g.damage(p,{x:p.x+Math.sin(p.angle),z:p.z+Math.cos(p.angle),damage:1})
  hit()
  assert.equal(p.burns.length,0)
  p.shield=0
  for(let i=0;i<7;i++){
    p.angle+=.74
    g.time+=1
    hit()
  }
  assert.equal(p.burns.length,6)
  assert.equal(p.burns[0].when,2)
  for(const mark of p.burns){
    close(mark.x,0,.0001)
    close(mark.z,-1/p.scale,.0001)
  }
})

test('a volley reports absorption, breach and hull hits separately, rocks never confirm',()=>{
  const hits=[]
  const g=new Battle((kind,data)=>{if(kind==='impact')hits.push(data)})
  const [v]=g.enemies
  const hit=body=>g.projectile({x:body.x,z:body.z,vx:1,vz:0,kind:'pulse',friend:true,age:0,
    height:.4,r:.11,life:1,damage:7},1/120)
  hit({x:-15,z:-5})
  assert.equal(hits.length,0)
  for(let i=0;i<4;i++)hit(v)
  assert.deepEqual(hits.map(h=>[h.absorbed,h.broken,!!h.mark]),[
    [7,false,false],[7,false,false],[6,true,true],[0,false,true]
  ])
  assert.ok(hits.every(h=>h.target===v&&h.direct))
  assert.equal(hits[2].mark,v.burns[0])
  assert.equal(v.hp,v.max-8)
})

test('a plasma blast identifies just one direct contact for the beam',()=>{
  const hits=[]
  const g=new Battle((kind,data)=>{if(kind==='impact')hits.push(data)})
  const [a,b]=g.enemies
  Object.assign(a,{x:2,z:0})
  Object.assign(b,{x:5,z:0})
  g.projectile({x:2,z:0,height:.56,vx:0,vz:0,kind:'plasma',friend:true,age:0,r:.4,life:.5,damage:115},1/120)
  assert.deepEqual(hits.map(h=>h.direct),[true,false])
  assert.ok(hits.every(h=>h.broken))
})
