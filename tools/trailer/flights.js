import {newRun,CHAPTERS,bossAt} from '../../src/chapters.js'
import {createFit,trainingFit} from '../../src/equipment.js'
import {distance,heading,turn} from '../../src/flight.js'

// Chapter index, wave, turret layout, gear rank, upgrade level, strafe direction,
// preferred range, available skills, encounter seed, initial warp exit.
const setups=[
  [0, 8,'LLM',1, 2, 1, 8,'chain twin split hull thermal glide speed', 3957,true],
  [0, 6,'BBM',1, 2,-1,11,'twin thermal hull speed ricochet', 6201],
  [0,14,'MML',2, 5, 1, 9,'fan split rush belt speed chain hull reflect glide thermal charge field twin',1275],
  [0,15,'LBL',2, 2,-1,10,'wings charge chain twin hull fan ricochet thermal cryo speed field belt reflect glide',8091],
  [1,13,'LLL',1, 2,-1, 8,'belt fan speed twin chain hull cryo focus glide reflect thermal split',2753],
  [1, 6,'BMB',1, 1, 1, 9,'wings heavy chain hull thermal',4518,true],
  [1,12,'MLM',2, 4,-1,10,'twin heavy ricochet fan hull belt speed chain reflect glide split',3458],
  [1,15,'LLB',3, 5, 1,11,'wings chain hull thermal field belt fan twin charge ricochet split speed multi cryo',2671],
  [2,10,'MMM',2, 2, 1, 8,'chain twin fan thermal belt speed split wings hull',2345],
  [2, 9,'BLL',2, 3,-1,10,'cryo twin belt chain split speed ricochet hull',8573],
  [2,14,'MBL',3, 6, 1, 9,'heavy charge chain field twin fan rush speed reflect belt wings thermal hull',9237],
  [2,15,'LLM',5,10,-1,10,'hull fan charge wings twin multi ricochet thermal belt heavy speed field chain split',4499]
]
export function sortie(index){
  const [chapter,room,layout,rank,level,side,range,skills,seed,arriving=false]=setups[index]
  const run={...newRun(chapter,seed),room,picks:skills.split(' ')}
  const map=CHAPTERS[chapter]
  for(const [i,wave] of map.rooms.slice(0,room-1).entries()){
    for(const code of wave)run.xp+=(code==='B'?bossAt(map,i+1):map.fleet[code]).xp
  }

  const fit=trainingFit(createFit())
  const [port,starboard,aft]=Array.from(layout,c=>({L:'laser',M:'missile',B:'bullet'})[c]+'-'+rank)
  Object.assign(fit.installed,{port,starboard,aft,gun:'gatling-'+rank,
    shield:'aegis-9',engine:'quad-2',repair:'nano-3'})
  for(const kind of ['laser','bullet','missile','gatling']){
    fit.upgrades[kind]={damageLevel:level,rateLevel:level}
  }
  fit.upgrades.aegis={moduleLevel:100,regenLevel:100}

  let target,previous=0
  function pilot(game){
    const {player:p,time:t}=game
    if(!target?.hp||(target.boss&&index===11&&game.enemies.length>1)){
      const cost=e=>(e.boss&&index===11?100:0)+distance(p,e)+5*Math.abs(turn(p.angle,heading(p,e)))+(game.blocked(p,e)?10:0)
      target=game.enemies.filter(e=>e.hp>0).sort((a,b)=>cost(a)-cost(b))[0]
    }
    if(!target||game.gate)return {input:{}}
    const d=distance(p,target)
    const ahead=Math.max(0,d-3)/28
    const course=heading(p,{x:target.x+target.vx*ahead,z:target.z+target.vz*ahead})
    const error=turn(p.angle,course)
    const steer=error-p.omega*(.11+.17*Math.abs(p.omega))
    const f=p.vx*Math.sin(p.angle)+p.vz*Math.cos(p.angle)
    const delta=d-range-.74*f
    const bank=side*(Math.cos((t+index*.34)*(.72+index%3*.12))>-.22?1:-1)
    if(t-previous>3.1&&p.primary.heat<.08)previous=t
    return {target,input:{
      steer:Math.abs(steer)<.038?0:Math.sign(steer),
      throttle:Math.abs(error)>1.1?0:Math.abs(delta)>1?Math.sign(delta):0,
      boost:d>14&&Math.abs(error)<.42&&f<4&&index%3!==1,
      strafe:bank,fire:true,primary:Math.abs(error)<.45&&(t-previous)%2.95<2.12
    }}
  }
  return {profile:{run,fit},pilot,arriving}
}
