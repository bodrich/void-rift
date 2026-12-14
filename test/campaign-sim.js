// Optional balance probe. Run separately from the fast unit tests.
// No rendering, no changes to a browser profile, no extra gear or healing.
import {CHAPTERS,ROOMS,ChapterBattle,choose,offer,settle} from '../src/chapters.js'
import {SLOTS,cargo,install,itemFor,merge,tracks} from '../src/equipment.js'
import {clamp,distance,fromLocal,heading,turn} from '../src/flight.js'
import {patrolProjects} from '../src/patrol-profiles.js'
import {itemPower,shipPower} from '../src/power.js'
import {ENERGY_INTERVAL,energyStatus,serializeState,startChapter,stateFrom,upgrade} from '../src/profile.js'
import {encounterRandom} from '../src/sector.js'

const [mode='starter',samples='1',attempts='14']=process.argv.slice(2)
const count=Number(samples),limit=Number(attempts)
if(!['starter','campaign'].includes(mode)||!Number.isSafeInteger(count)||count<1||
    !Number.isSafeInteger(limit)||limit<1)
  throw Error('node test/campaign-sim.js <starter|campaign> <число профилей> [вылетов на профиль в кампании]')

const priority=['doubleDamage','doubleHull','chain','ricochet','thermal','belt','multi','split','heavy',
  'wings','field','fan','focus','cryo','rush','charge','hull','reflect','twin','speed','glide']
const pilots={
  normal:t=>Math.sin(t*.62)>0?1:-1,
  easy:t=>Math.sin(t*.62)>0?.45:-.45,
  circle:()=>1,
  dodge:t=>t%11>5?1:-1,
  still:()=>0
}

// Keep a target until another ship is substantially easier to reach.
// Aim at the bridge, allowing for empty space between split hulls.
function controls(game,previous,pilot){
  const p=game.player
  let target,point,best=Infinity
  for(const e of game.enemies){
    const [x,,z]=patrolProjects[e.projectId].bridgeSeat
    const aim=fromLocal(e,{x,z})
    const score=distance(p,aim)+(game.blocked(p,aim)?90:0)+.009*(e.hp+e.shield)+
      (e===previous?-9:0)+Math.abs(turn(p.angle,heading(p,aim)))*2
    if(score<best){best=score;target=e;point=aim}
  }
  if(!target)return {}
  const d=distance(p,point),lead=d/30
  const facing=heading(p,{x:point.x+target.vx*lead,z:point.z+target.vz*lead})
  const delta=turn(p.angle,facing)
  return {target,ax:point.x-p.x,az:point.z-p.z,fire:true,primary:Math.abs(delta)<.3,
    steer:clamp(delta*2.7-p.omega*.9,-1,1),
    throttle:pilot===pilots.still?0:clamp((d-14)*.14,-.6,.92),
    strafe:game.blocked(p,target)?1:pilot(game.time)}
}

function refit(profile){
  const {fit}=profile
  for(const slot of SLOTS){
    const [best]=cargo(fit,slot).sort((a,b)=>itemPower(b)-itemPower(a))
    if(best&&itemPower(best)>itemPower(itemFor(fit,fit.installed[slot.key])))install(fit,slot.key,best.id)
  }
  for(const item of cargo(fit))if(item.count>=3)merge(fit,item.id)
  for(const key of ['shield','port','starboard','gun','aft','engine','repair']){
    const id=fit.installed[key]
    if(id)for(const track of tracks(itemFor(fit,id)))upgrade(profile,key,track)
  }
}

function fly(profile,seed,pilot,now){
  // Fix random damage spread as well as the wave, offer and drop streams.
  Math.random=encounterRandom(seed,'pilot')
  if(startChapter(profile,now)!=='started')throw Error('Не удалось начать главу')
  const run=profile.run
  run.seed=seed
  for(let wave=1;wave<=ROOMS;wave++){
    const game=new ChapterBattle(profile,undefined,wave>1)
    let input
    for(let i=0;!game.end;i++){
      if(game.time>125)throw Error(`Затяжной бой · ${seed} · волна ${wave}`)
      if(i%12===0)input=controls(game,input?.target,pilot)
      game.step(1/120,input)
    }
    settle(profile,game)
    if(game.end!=='cleared')return {waves:wave-Number(game.end==='lost'),run}
    if(run.pending){
      const hand=offer(run)
      choose(run,priority.find(id=>hand.includes(id))??hand[0])
    }
    // Skip only the flight to the gate. Arrival uses normal movement and timing.
    delete run.gate
  }
}

function starter(){
  const results=[]
  for(const [name,pilot] of Object.entries(pilots)){
    const waves=[]
    for(let seed=1;seed<=count;seed++)waves.push(fly(stateFrom().profiles[0],seed,pilot,0).waves)
    results.push(...waves)
    console.log(name,waves.join(' '))
  }
  results.sort((a,b)=>a-b)
  const middle=results.length/2
  const median=(results[Math.floor(middle)]+results[Math.ceil(middle)-1])/2
  console.log(`Побед ${results.filter(n=>n===ROOMS).length} / ${results.length} · волн ${results[0]}–${results.at(-1)} · медиана ${median}`)
}

function campaign(){
  for(let i=0;i<count;i++){
    let state=stateFrom(),now=0
    for(let attempt=1;attempt<=limit;attempt++){
      const p=state.profiles[0],power=shipPower(p.fit).total
      if(!energyStatus(p,now).amount)now+=ENERGY_INTERVAL
      const seed=10000+i*Math.max(47,limit)+attempt
      const {waves,run}=fly(p,seed,pilots.normal,now)
      console.log(`Профиль ${i+1} · вылет ${attempt} · ${CHAPTERS[run.chapter].name} · мощность ${power} · волн ${waves} · ${run.earned} CR · ${run.loot.map(m=>m.name).join(', ')}`)
      if(p.cleared===CHAPTERS.length)break
      state=stateFrom(JSON.parse(serializeState(state)))
      refit(state.profiles[0])
    }
  }
}

const random=Math.random
try{if(mode==='starter')starter();else campaign()}
finally{Math.random=random}
