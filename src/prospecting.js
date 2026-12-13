import {BY_ID,encounterRandom} from './sector.js'
import {distance} from './flight.js'

const fields=['Y2','Y3','Y8','Y4','Y5','Y9']
const composition=id=>fields.indexOf(id)<3?'atlas':'sperrylite'
const valid=n=>Number.isSafeInteger(n)&&n>=0
export function scanRadius(game){
  const skills=game.campaign.personnel?.skills??[],p=game.player
  return 31+(skills.includes('survey1')?2:0)+(skills.includes('survey2')&&Math.hypot(p.vx,p.vz)<=2?2:0)
}
export function validProspecting(c){
  const s=c.industry.survey,r=s.rare
  if(!valid(s.attempt)||!valid(s.misses)||s.misses>3||!Array.isArray(s.history)||!Number.isFinite(s.next)||s.next<600)return false
  if(!r)return true
  const n=Number(r.id.split('-').at(-1))
  return fields.includes(r.field)&&r.kind===composition(r.field)&&valid(n)&&n>0&&n<=BY_ID[r.field].count&&
    r.id===r.field+'-'+n&&!c.veins?.[r.id]&&r.total===2&&[1,2].includes(r.sections)&&valid(r.cycle)&&
    r.cycle===s.attempt&&Number.isFinite(r.until)&&r.until>0&&Number.isFinite(r.progress)&&
    r.progress>=0&&r.progress<1&&Number.isFinite(r.precise)&&r.precise>=0&&r.precise<=r.progress+1e-8&&
    typeof r.scanned==='boolean'&&r.temporary===true
}
function clearFace(g,r){
  // Test candidate drill positions outside the rock, with enough separation
  // for the starter hull and a line of sight to the surface.
  for(let j=0;j<12;j++){
    const a=j*Math.PI/6
    const p={x:r.x+Math.sin(a)*(r.r+5),z:r.z+Math.cos(a)*(r.r+5)}
    if(!g.blocked(p,r,r.id)&&!g.obstacles(p,p,3.5).some(o=>distance(p,o)<o.r+3.5))return true
  }
  return false
}
export function closeRare(c,reason='Отказ'){
  const s=c.industry.survey,v=s.rare
  if(!v)return false
  s.history.push({id:v.id,cycle:v.cycle,time:c.industry.time,reason,scanned:v.scanned,field:v.field})
  s.rare=null
  s.next=c.industry.time+600
  return true
}
export function rareStep(game){
  const c=game.campaign,i=c.industry,s=i.survey,v=s.rare
  if(v){
    if(!v.scanned&&i.time>=v.until)closeRare(c,'Время вышло')
    return
  }
  if(i.time<s.next)return
  if(!s.pending){
    const rand=encounterRandom(c.seed,'rare-atlas-'+(++s.attempt))
    if(rand()>=.25&&s.misses<3){
      s.misses++
      s.history.push({cycle:s.attempt,time:i.time,reason:'Нет сигнала'})
      s.next=i.time+600
      return
    }
    s.pending=true
    s.misses=0
  }
  const byField=fields.map(field=>game.rocks.filter(r=>r.field===field&&!c.veins[r.id]&&
    r.id!=='Y5-1'&&!r.quest&&!r.industrial&&distance(r,game.player)>100+r.r&&
    !game.inView?.(r)&&!game.mining.visible.has(r.id)&&clearFace(game,r))).filter(a=>a.length)
  if(!byField.length){s.next=i.time+1;return}
  const rng=encounterRandom(c.seed,'rare-atlas-rock-'+s.attempt)
  const options=byField[Math.floor(byField.length*rng())]
  const {id,field}=options[Math.floor(options.length*rng())]
  const earlier=c.scanned[id]?c.surveyTime[field]:null
  if(earlier!=null)delete c.scanned[id]
  s.pending=false
  s.rare={id,field,earlier,kind:composition(field),total:2,sections:2,cycle:s.attempt,progress:0,
    precise:0,scanned:false,scannedAt:0,until:i.time+900,temporary:true}
  i.alert='Дозор · Новый скол в '+field+' · поиск 15 минут'
}
