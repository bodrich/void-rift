// Standalone, repeatable stop-to-stop tests. No renderer or autopilot is
// installed in the game. Run with node scripts/sector-audit.js.
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
import {pilotHull} from '../src/battle.js'
import {createFit,resolveLoadout} from '../src/equipment.js'
import {distance,heading,integrate,resolve} from '../src/flight.js'
import {BOUNDS,BY_ID,POINTS,START,createRocks,Obstacles} from '../src/sector.js'
import {SectorBattle} from '../src/simulation.js'

const routes=[
  'B2 R6 G1 R8','R6 Y5','B2 P4 R4 Y1 R2 P3 R3 Y2 R1 P1',
  'P4 R5 Y3 B1 P2','R5 P5','P4 Y4 R7 Y6 P6 B4 P8 R10 Y8 P7 R9 B3','B4 Y9','P8 Y7'
]
export const links=routes.flatMap(route=>{
  const ids=route.split(' ')
  return ids.slice(1).map((id,i)=>[ids[i],id])
})
export const engines=['quad','twin','octa']
export const legLimit=60
const dt=1/120
function loadout(engine){
  const fit=createFit()
  fit.installed.engine=engine
  return resolveLoadout(fit)
}

export function graph(){
  const engine=loadout('octa').engine
  const cap=7.55*engine.speed,a=5.28*engine.thrust
  const edges=[],adjacent={},nearest={}
  for(const [i,p] of POINTS.entries()){
    adjacent[p.id]??=[]
    for(const q of POINTS.slice(i+1)){
      const d=distance(p,q),seconds=d/cap+cap/(2*a)+cap/16.6
      edges.push({from:p.id,to:q.id,d,seconds})
      for(const [x,y] of [[p,q],[q,p]]){
        if(!nearest[x.id]||nearest[x.id].d>d)nearest[x.id]={adjacent:y.id,d,seconds}
        if(seconds<=legLimit)(adjacent[x.id]??=[]).push(y.id)
      }
    }
  }
  const reachable=new Set(['B2'])
  for(const id of reachable)for(const next of adjacent[id])reachable.add(next)
  return {nearest,edges,reachable}
}

// Use the open field edge facing the other endpoint. Drilling inside the
// field is a separate task. The station's waypoint is the actual berth.
function approach(p,q){
  if(p.type!=='field')return p.approach||p
  const k=(p.r+3.5)/distance(p,q)
  return {x:p.x+(q.x-p.x)*k,z:p.z+(q.z-p.z)*k}
}

export function flights(){
  const rows=[],terrain=new Obstacles(createRocks())
  for(const engine of engines){
    const fit=loadout(engine)
    for(const [a,b] of links)for(const [from,to] of [[a,b],[b,a]]){
      const start=approach(BY_ID[from],BY_ID[to]),end=approach(BY_ID[to],BY_ID[from])
      const p=pilotHull(fit,start.x,start.z,heading(start,end))
      p.bounds=BOUNDS
      const before=performance.now()
      let steps=0,brake=false,speed=0,collisions=0
      while(steps<(legLimit+5)/dt){
        brake||=distance(p,end)<=speed*speed/16.6
        integrate(p,dt,1,0,0,brake,false)
        for(const o of terrain.query(p.previous,p,3.4))if(resolve(p,o))collisions++
        speed=Math.hypot(p.vx,p.vz)
        steps++
        if(brake&&speed<=.1)break
      }
      rows.push({engine,from,to,d:distance(start,end),seconds:steps*dt,wall:performance.now()-before,
        error:distance(p,end),speed,collisions})
    }
  }
  return rows
}

export function starts(){
  const rows=[]
  for(const engine of engines){
    const fit=loadout(engine)
    for(const id of ['S1','B2','Y5','R6']){
      const events=[]
      const game=new SectorBattle((name,o)=>{
        if(['collision','contact','shield','damage'].includes(name))events.push({name,id:o.id,t:game.time})
      },fit)
      const p=game.player,q=BY_ID[id]??START
      if(id!=='S1')p.angle=heading(p,q)
      let brake=false,speed=0
      for(let i=0;i<60/dt;i++){
        if(id==='S1'){game.step(dt);continue}
        brake||=distance(p,q)<=speed*speed/16.6
        game.step(dt,{throttle:1,brake})
        speed=Math.hypot(p.vx,p.vz)
        if(brake&&speed<=.1)break
      }
      const contacts=events.filter(e=>e.name==='contact')
      const hit=events.find(e=>e.name==='shield'||e.name==='damage')
      rows.push({engine,id,seconds:game.time,distance:distance(p,q),hp:p.hp,shield:p.shield,
        contacts:contacts.map(e=>e.id),collisions:events.filter(e=>e.name==='collision').length,
        warning:contacts[0]?.t,hit:hit?.t})
    }
  }
  return rows
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {edges,nearest,reachable}=graph(),rows=flights(),initial=starts()
  assert.equal(edges.length,496)
  assert.equal(reachable.size,32)
  assert.equal(rows.length,186)
  assert.ok(rows.every(r=>r.error<=1&&r.speed<=.1&&!r.collisions&&r.seconds<=legLimit))
  console.log('# Контрольный полёт по сектору «Атлас»\n')
  console.log('Измерено в Node.js '+process.version+' ('+process.platform+' / '+process.arch+
    ') командой `node scripts/sector-audit.js`. Шаг физики 1/120 с. Прогоны без графики и звука.\n')
  console.log('## Связность\n')
  console.log('Проверены все '+edges.length+' пар по центрам. Из B2 на «Орбите» доступны '+reachable.size+
    ' метки по цепочке перелётов до '+legLimit+' с.\n')
  console.log('| Метка | Ближайшая | Метры | Расчёт, с |\n|---|---|---:|---:|')
  for(const p of POINTS){
    const n=nearest[p.id]
    console.log('| '+[p.id,n.adjacent,Math.round(n.d*20),n.seconds.toFixed(1)].join(' | ')+' |')
  }
  console.log('\n## Замер по связям из раздела 6.1\n')
  console.log('В таблице указано игровое время от старта до торможения на тяге Mk I. '+
    'Начальный курс направлен к цели. Патрули отключены, учитываются все 229 камней и обе опоры G1. '+
    'Для каждой стороны поля выбрана точка в 70 м от кромки со стороны маршрута. '+
    'Для B2 используется маяк причала. У остальных меток свободен центр.\n')
  console.log('Пройдены '+rows.length+' участков. Максимальная ошибка остановки '+
    (Math.max(...rows.map(r=>r.error))*20).toFixed(2)+' м, скорость '+
    (Math.max(...rows.map(r=>r.speed))*20).toFixed(2)+' м/с. Столкновений не было. '+
    'На расчёт движения всех рейсов ушло '+rows.reduce((sum,r)=>sum+r.wall,0).toFixed(1)+
    ' мс реального времени. Ускоренный прогон не измеряет частоту кадров в браузере.\n')
  console.log('| Старт | Цель | Метры | Контур, с | Вектор, с | Орбита, с |\n|---|---|---:|---:|---:|---:|')
  for(const {from,to,d} of rows.filter(r=>r.engine==='quad')){
    const times=rows.filter(r=>r.from===from&&r.to===to).map(r=>r.seconds.toFixed(2))
    console.log('| '+[from,to,Math.round(d*20),...times].join(' | ')+' |')
  }
  console.log('\n## Первые вылеты с патрулями\n')
  console.log('Каждый вылет начинается в S1, замер до центра как в разделе 1.4. '+
    'S1 в столбце цели означает минуту без управления. Пилот не ведёт ответный огонь. '+
    'Моменты предупреждения и первого попадания отсчитываются от старта.\n')
  console.log('| Двигатель | Цель | Время, с | Контакт | Сигнал, с | Попадание, с | Корпус | Щит | Столкновения |\n|---|---|---:|---|---:|---:|---:|---:|---:|')
  for(const r of initial){
    const name=loadout(r.engine).engine.name.split(' /')[0]
    console.log('| '+[name,r.id,r.seconds.toFixed(2),r.contacts.join(', ')||'—',
      r.warning?.toFixed(2)??'—',r.hit?.toFixed(2)??'—',r.hp,r.shield,r.collisions].join(' | ')+' |')
  }
  console.log('\nРучной пролёт, непрерывность изображения, работу камеры и параметры отрисовки этот тест не проверяет.')
}
