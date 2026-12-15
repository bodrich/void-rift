import {t} from './i18n.js'
import {encounterRandom} from './sector.js'

export const FIELD_RADIUS=12 // 240 m
export const TIERS={
  common:{get name(){return t.rarity.common},weight:50},
  rare:{get name(){return t.rarity.rare},weight:30},
  epic:{get name(){return t.rarity.epic},weight:15},
  legendary:{get name(){return t.rarity.legendary},weight:5}
}
const tiers={
  reflect:'common',charge:'common',hull:'common',speed:'common',
  twin:'rare',ricochet:'rare',heavy:'rare',split:'rare',thermal:'rare',chain:'rare',cryo:'rare',focus:'rare',
  rush:'epic',fan:'epic',belt:'epic',wings:'epic',field:'epic',
  multi:'legendary',doubleDamage:'legendary',doubleHull:'legendary'
}
export const PERKS=Object.fromEntries(Object.entries(tiers).map(([key,tier])=>[key,{
  tier,repeat:['charge','hull','speed'].includes(key),
  get name(){return t.perks[key].name},
  get description(){
    const {description}=t.perks[key]
    return key==='field'?description(FIELD_RADIUS*20):description
  }
}]))

export const level=(run,key)=>run?.picks.filter(p=>p===key).length??0
const pools=Object.entries(TIERS).map(([tier,{weight}])=>({
  weight,keys:Object.keys(PERKS).filter(id=>PERKS[id].tier===tier)
}))

// A ship without a course weapon only gets applicable skills.
const gunOnly=new Set(['twin','heavy','cryo','focus','fan','wings','multi'])
export function offer(run){
  const random=encounterRandom(run.seed,'supply/'+run.room)
  const available=pools.map(({weight,keys})=>({
    weight,keys:keys.filter(id=>(!run.noGun||!gunOnly.has(id))&&(PERKS[id].repeat||!run.picks.includes(id)))
  }))
  const result=[]
  // Draw rarity first. Only exhausted tiers lose their weight. The three
  // repeatable perks guarantee a full hand even at the end of a long run.
  while(result.length<3){
    const active=available.filter(p=>p.keys.length)
    let roll=random()*active.reduce((sum,p)=>sum+p.weight,0)
    const {keys}=active.find(p=>(roll-=p.weight)<0)
    result.push(...keys.splice(Math.floor(random()*keys.length),1))
  }
  return result
}

export function applyPerks(gear,run){
  const has=id=>run.picks.includes(id)
  const power=(1+.05*level(run,'charge'))*(has('doubleDamage')?2:1)
  gear.perks=new Set(run.picks)
  gear.power=power
  gear.hullFactor=(1+.05*level(run,'hull'))*(has('doubleHull')?2:1)
  gear.engine.speed*=1+.05*level(run,'speed')
  for(const t of gear.turrets){
    if(t.empty)continue
    t.damage*=power
    if(has('belt')){
      t.damage*=.85
      t.interval/=1.4
    }
  }
  if(gear.gun.empty)return
  gear.gun.damageFactor*=power*(has('heavy')?1.25:1)
  if(has('heavy'))gear.gun.rateFactor=.88
}
