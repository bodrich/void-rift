import {closeRare,scanRadius} from './prospecting.js'
import {advanceDrone,launchDrone} from './collector.js'
import {shipSpec} from './fleet.js'
import {validGoods} from './goods.js'
import {validScrap} from './cargo.js'
import {seedScrap,checkScrap,validSalvage,tractorLock,tractorPath,receiver,obstructed,reach} from './salvage.js'
import {covers,distance} from './flight.js'
import {BOUNDS,BY_ID,encounterRandom} from './sector.js'
import {MODELS,trophy} from './inventory.js'
import {claimReward} from './economy.js'
import {MINERALS,cargoUsed,mineral,recordTransfer,removeCargo} from './cargo.js'

const fields=[
  [2,2,1,0],[2,1,1,0],[1,2,1,0],[2,2,0,0],[3,1,0,0],
  [1,2,1,1],[1,2,2,1],[1,1,1,0],[1,1,0,0]
]
const kinds=Object.keys(MINERALS)
const deposits=fields.map(row=>row.flatMap((n,i)=>Array(n).fill(kinds[i])))
const categories=['turret','gun','shield','engine','repair']
// The sight forecasts the current section at the pilot's precision so far.
export const sectionYield=(precise,progress=1)=>progress>0&&precise+1e-8>=.7*progress?3:2
const subset=type=>MODELS.filter(model=>model.type===type)
const pick=(list,rng)=>list[Math.floor(rng()*list.length)]
function roll(limits,rng){
  const n=rng()
  return limits.findIndex(limit=>n<limit)+1
}

export function rollTrophy(enemy,rng=Math.random){
  const heavy=enemy.kind==='heavy'
  if(rng()>=(heavy?.35:.15))return null
  const mk=roll(heavy?[.55,.95,1]:[.9,1],rng)
  const sockets=roll(heavy?[.4,.75,.95,1]:[.65,.95,1],rng)
  const {kind}=pick(subset(pick(categories,rng)),rng)
  return trophy('loot-'+enemy.id,kind,mk,sockets,enemy.id)
}

export function seedVeins(rocks){
  const veins={}
  for(const {id,field} of rocks){
    const [f,i]=id.split('-')
    const kind=deposits[Number(f.slice(1))-1]?.[Number(i)-1]
    if(!kind)continue
    const total=id==='Y5-1'||(Number(i)+Number(f.slice(1)))%2?3:2
    veins[id]={id,field,kind,total,sections:total,cycle:1,progress:0,precise:0,
      scanned:false,scannedAt:0,renewAt:0}
  }
  return veins
}

export function surveyed(campaign,fieldId){
  const rare=campaign.industry?.survey.rare
  return [...Object.values(campaign.veins??{}),...(rare?[rare]:[])].filter(v=>v.field===fieldId&&v.scanned)
    .map(({id,kind,sections,scannedAt})=>({id,kind,sections,scannedAt,
      quantity:sections*2,name:MINERALS[kind].name,price:MINERALS[kind].price}))
}

const count=n=>Number.isSafeInteger(n)&&n>=0
const elapsed=n=>Number.isFinite(n)&&n>=0
const ratio=n=>elapsed(n)&&n<=1
const record=o=>!!o&&typeof o==='object'&&!Array.isArray(o)
function validItem(item){
  if(!item||typeof item.id!=='string'||!item.id||typeof item.source!=='string')return false
  if(item.type==='trade')return validGoods(item)
  if(item.type==='scrap')return validScrap(item)
  if(item.type==='mineral'){
    const ore=typeof item.kind==='string'&&Object.hasOwn(MINERALS,item.kind)&&MINERALS[item.kind]
    return !!ore&&ore.price===item.price&&ore.name===item.name&&item.volume===item.quantity&&
      count(item.quantity)&&item.quantity>0&&item.quantity<=96
  }
  if(!categories.includes(item.type)||!subset(item.type).some(m=>m.kind===item.kind)||
     ![1,2,3].includes(item.mk)||!Array.isArray(item.sockets)||item.sockets.length<1||
     item.sockets.length>4||item.sockets.some(id=>id!==null))return false
  const model=trophy(item.id,item.kind,item.mk,item.sockets.length,item.source)
  return item.price===model.price&&item.volume===model.volume&&item.origin===model.origin&&item.name===model.name
}

function validSurvey({veins,scanned,surveyTime,world}){
  // Profiles predating mining have none of these tables. Restoring a
  // partially missing table would respawn mined sections or lose scans.
  if(veins===undefined)return scanned===undefined&&surveyTime===undefined
  if(!record(veins)||!record(scanned)||!record(surveyTime))return false
  const now=world?.time??Infinity
  if(world&&!elapsed(now))return false
  for(const [field,time] of Object.entries(surveyTime)){
    if(BY_ID[field]?.type!=='field'||!elapsed(time)||time>now)return false
  }
  // Barren rocks can also be scanned. A field's last survey survives renewal.
  for(const [id,value] of Object.entries(scanned)){
    const [field,index]=id.split('-'),n=Number(index)
    if(value!==true||!Object.hasOwn(surveyTime,field)||!count(n)||!n||
      n>BY_ID[field].count||id!==field+'-'+n)return false
  }
  for(const [i,row] of deposits.entries())for(const [j,kind] of row.entries()){
    const field='Y'+(i+1),id=field+'-'+(j+1),v=veins[id]
    if(!v||v.id!==id||v.kind!==kind||v.field!==field||![2,3].includes(v.total)||
      !count(v.cycle)||!v.cycle||!count(v.sections)||v.sections>v.total||
      !ratio(v.progress)||!ratio(v.precise)||v.precise>v.progress||
      !elapsed(v.renewAt)||(v.renewAt>0)!==(v.sections===0)||(!v.sections&&v.progress!==0)||
      !elapsed(v.scannedAt)||v.scannedAt>(surveyTime[field]??0)||
      v.scanned!==Object.hasOwn(scanned,id))return false
  }
  return Object.keys(veins).length===deposits.flat().length
}

function validRewards({rewards,world},items){
  if(!world)return rewards===undefined
  const {archives,patrols}=rewards===undefined?{archives:{},patrols:{}}:rewards??{}
  if(!record(archives)||!record(patrols)||!Array.isArray(world.points)||!Array.isArray(world.groups))return false
  for(const [key,amount] of Object.entries(archives)){
    if(BY_ID[key]?.type!=='ruin'||amount!==BY_ID[key].cache.reward)return false
  }
  if(world.points.some(p=>typeof p?.id!=='string'||p.opened!==Object.hasOwn(archives,p.id)))return false
  if(Object.keys(patrols).some(id=>!world.groups.some(g=>g?.id===id)))return false
  let kills=0
  for(const g of world.groups){
    if(typeof g?.id!=='string'||!count(g.generation))return false
    if(g.state==='pending'){
      if(g.generation||patrols[g.id]||g.members?.length!==0)return false
      continue
    }
    const home=BY_ID[g?.id]
    if(!home||!g.generation||!Array.isArray(g.members))return false
    const total=g.roster?.length??home.scouts+home.heavies,missing=total-g.members.length
    if(!total||missing<0)return false
    const passed=g.watch?.tickets.findIndex(t=>t.result==='passage')??-1
    kills+=(g.roster?g.pastKills:(g.generation-1)*total)+missing-Number(passed!==-1)
    // Until the first loss of a fresh patrol its preceding, fully paid
    // composition remains in the ledger to suppress delayed duplicates.
    const generation=missing?g.generation:g.generation-1
    const r=patrols[g.id]
    if(!generation){
      if(r!==undefined)return false
      continue
    }
    const paid=missing||(g.roster?g.previousSize:total)
    const spared=missing?passed!==-1:!!g.previousPassage
    if(!record(r)||r.generation!==generation||!record(r.paid)||
      r.cleared!==(!spared&&(missing===total||!missing))||Object.keys(r.paid).length!==paid-Number(spared)||
      (spared?r.passed!==(missing?g.id+'-'+generation+'-'+(passed+1):g.previousPassage):r.passed!==undefined))return false
    for(let i=0;i<(missing?total:paid);i++){
      if(missing&&g.members.some(member=>member?.index===i))continue
      const id=g.id+'-'+generation+'-'+(i+1),drop=r.paid[id],key='loot-'+id
      // A successful roll may already have expired or been sold. A failed
      // one must never have a corresponding trophy in any location.
      const item=items.get(key)
      if(id===r.passed){
        if(drop!==undefined||item)return false
        continue
      }
      if(drop!==null&&drop!==key||item&&(drop!==key||item.source!==id))return false
    }
  }
  return kills===world.kills
}

export function validMining(c){
  if(!record(c)||!Array.isArray(c.cargo)||!validSurvey(c))return false
  if(c.veins===undefined){
    if(c.loot!==undefined||c.drillHeat!==undefined||c.transfer!==undefined||c.cargo.length)return false
  }else if(!Array.isArray(c.loot)||!ratio(c.drillHeat))return false
  if(c.overheated!==undefined&&typeof c.overheated!=='boolean')return false
  if(!Array.isArray(c.items??[])||!Array.isArray(c.minerals??[]))return false
  const items=new Map()
  for(const item of [...(c.items??[]),...(c.minerals??[])])items.set(item?.id,item)
  for(const item of [...c.cargo,...(c.loot??[]).map(drop=>drop?.item)]){
    if(!validItem(item)||items.has(item.id))return false
    items.set(item.id,item)
  }
  if(cargoUsed(c)>shipSpec(c).capacity||!validRewards(c,items)||!validSalvage(c,items))return false
  let captures=c.scrap?.filter(d=>d.inTransit).length??0
  if(captures>1)return false
  for(const d of c.loot??[]){
    if(d.id!==d.item.id||!elapsed(d.expires)||![d.x,d.z,d.vx,d.vz].every(Number.isFinite)||
       !within(d)||(d.inTransit!==undefined&&typeof d.inTransit!=='boolean'))return false
    if(d.inTransit&&++captures>1)return false
    if(d.veinId!=null){
      if(typeof d.veinId!=='string'||!Object.hasOwn(c.veins,d.veinId))return false
      const vein=c.veins[d.veinId],section=Number(d.id.split('-').at(-1))
      if(vein.kind!==d.item.kind||vein.field!==d.item.source||!count(section)||
        section<=vein.sections||section>vein.total||d.id!==(c.system&&c.system!=='atlas'?c.system+'-':'')+'ore-'+vein.id+'-'+vein.cycle+'-'+section)return false
    }
  }
  const transfer=c.transfer
  if(transfer!==undefined&&(!count(transfer?.id)||!transfer.id||
    !['extract','pickup','jettison'].includes(transfer.action)||
    typeof transfer.itemId!=='string'||!transfer.itemId))return false
  if(c.deaths!==undefined&&!count(c.deaths))return false
  if(c.recovery!=null&&(!count(c.recovery.penalty)||c.recovery.penalty>c.credits||
      c.recovery.id!==(c.deaths??0)+1))return false
  return true
}

const lifetime=600
const pos=(center,a,d)=>({x:center.x+Math.sin(a)*d,z:center.z+Math.cos(a)*d})
const angle=(a,b)=>Math.atan2(b.x-a.x,b.z-a.z)
const within=p=>Math.abs(p.x)<BOUNDS.x&&Math.abs(p.z)<BOUNDS.z

export class Mining {
  lock=null
  contact=null
  message=''
  until=0
  visible=new Set()
  constructor(game,rng){
    this.game=game
    this.rng=rng
    const c=this.campaign=game.campaign
    c.cargo??=[]
    c.loot??=[]
    c.scrap??=seedScrap(game)
    c.scanned??={}
    c.surveyTime??={}
    c.drillHeat??=0
    c.veins??=seedVeins(game.rocks)
    this.rocks=new Map(game.rocks.map(r=>[r.id,r]))
    this.permanent=Object.values(c.veins)
    this.nextCheck=0
    // A snapshot contains only the moving object's position. Never resume
    // a transfer from a previous session or implicitly confirm the pickup.
    for(const drop of this.drops())if(drop.inTransit)this.release(drop,true)
  }
  get veins(){
    const rare=!this.game.remote&&this.campaign.industry?.survey.rare
    return rare?[...this.permanent,rare]:this.permanent
  }
  vein(id){
    const rare=!this.game.remote&&this.campaign.industry?.survey.rare
    return rare?.id===id?rare:this.campaign.veins[id]
  }
  drops(){return this.game.remote?this.campaign.loot:this.campaign.loot.concat(this.campaign.scrap.filter(o=>!o.taken))}
  get heat(){return this.campaign.drillHeat}
  get reserved(){return this.lock?.drop.item.volume??0}
  get free(){return shipSpec(this.campaign).capacity-cargoUsed(this.campaign)-this.reserved}

  notify(message,denied=false,fragment=null){
    this.message=message
    this.fragment=fragment
    this.until=this.game.time+1.65
    if(denied)this.game.emit('denied',this.game.player)
  }
  // Search outward from the preferred side. Released containers must clear
  // the long bow and tail as well as the nominal radius of the ship.
  freePoint(center,direction,radius=0){
    const g=this.game
    for(let d=radius;d<radius+6+(g.player.extent??0);d+=.4){
      for(let i=0;i<24;i++){
        const q=pos(center,direction+(i%2?1:-1)*Math.ceil(i/2)*Math.PI/12,d)
        if(!within(q)||covers(g.player,q,.28))continue
        if(g.obstacles(q,q,.28).some(r=>distance(q,r)<r.r+.28))continue
        if(center===g.player&&g.blocked(center,q))continue
        return q
      }
    }
    return null
  }
  spawn(item,q,a,veinId=null){
    const drop={id:item.id,item,veinId,x:q.x,z:q.z,
      vx:Math.sin(a)*.58,vz:Math.cos(a)*.58,expires:this.game.time+lifetime}
    this.campaign.loot.push(drop)
    return drop
  }
  reward(name,source){
    return claimReward(this.campaign,name,source,enemy=>{
      const random=this.rng??encounterRandom(this.campaign.seed,enemy.id)
      const item=rollTrophy(enemy,random)
      if(!item)return null
      const a=random()*2*Math.PI
      const q=this.freePoint(enemy,a)
      if(!q)return null
      return this.spawn(item,q,a)
    })
  }
  jettison(key,count,receipt=this.campaign.transfer?.id??0){
    const p=this.game.player
    const a=p.angle+Math.PI/2
    const q=this.freePoint(p,a,2.18*shipSpec(p).scale)
    if(!q)return false
    const item=removeCargo(this.campaign,key,count,receipt)
    if(!item)return false
    const drop=this.spawn(item,q,angle(p,q))
    drop.dumped=true
    this.game.emit('jettison',drop)
    return true
  }
  drift(dt){
    const {game:g,campaign:c}=this
    let expired=false
    for(let i=c.loot.length-1;i>=0;i--){
      const d=c.loot[i]
      if(d.inTransit)continue
      if(g.time>=d.expires){
        c.loot.splice(i,1)
        expired=true
      }else if(d.vx||d.vz){
        const k=Math.exp(-1.12*dt)
        const next={x:d.x+d.vx*(1-k)/1.12,z:d.z+d.vz*(1-k)/1.12}
        if(!within(next)||g.obstacles(d,next,.26).some(r=>distance(next,r)<r.r+.26)||
          Math.hypot(d.vx,d.vz)<.01)d.vx=d.vz=0
        else {
          Object.assign(d,next)
          d.vx*=k
          d.vz*=k
        }
      }
    }
    if(expired)g.emit('expired',g.player)
    if(g.time<this.nextCheck)return
    if(!g.remote)checkScrap(g)
    this.nextCheck=g.time+1
    for(const v of this.veins){
      if(!v.renewAt||g.time<v.renewAt||this.visible.has(v.id))continue
      const r=this.rocks.get(v.id)
      if(distance(r,g.player)<=100+r.r||c.loot.some(d=>d.veinId===r.id))continue
      v.renewAt=0
      v.cycle++
      v.sections=v.total
      v.scanned=false
      delete c.scanned[r.id]
    }
  }
  release(drop,restoring=false){
    const g=this.game,p=g.player
    const pos={x:drop.x,y:drop.y??.23,z:drop.z}
    if(restoring&&drop.safe&&!covers(p,drop.safe,.55))Object.assign(drop,drop.safe)
    else if(covers(p,drop,.55)||drop.y<0){
      const q=this.freePoint(p,angle(p,drop),Math.max(1.1,2*p.scale))??drop.safe
      if(q)Object.assign(drop,q)
    }
    if(!restoring&&pos.y<0)this.returning={drop,pos,start:g.time}
    delete drop.inTransit
    delete drop.y
    delete drop.safe
    this.lock=null
    if(g.time>=drop.expires)this.campaign.loot.splice(this.campaign.loot.indexOf(drop),1)
  }
  stopDrill(){
    if(!this.contact)return
    this.contact=null
    this.game.emit('drillStop',this.game.player)
  }
  cancel(){
    this.collect=this.queued=null
    if(this.lock){
      this.release(this.lock.drop)
      this.game.emit('release',this.game.player)
    }
    this.stopDrill()
    this.needsPress=this.held=this.scanning=this.firing=false
    this.message=''
  }
  // The pickup prompt and the actual lock must use the same receiver and cargo reserve.
  captureIssue(lock,boost=false){
    const {game:g,campaign:c}=this,d=lock.drop
    if(reach(g.player,d)>14)return {message:'Подойдите на 280 м'}
    if(obstructed(g,receiver(g.player,lock),d))return {message:'Путь перекрыт'}
    const free=this.free,need=d.item.volume-free
    if(need>0)return {message:'Свободно '+free+' из '+shipSpec(c).capacity+' мест, нужно ещё '+need,
      hint:free?'Не хватает места в трюме':'Трюм полон'}
    if(this.returning&&g.time-this.returning.start<.29&&d===this.returning.drop)return {message:'Дождитесь выхода груза'}
    if(boost||g.player.overdrive)return {message:'Отключите форсаж'}
  }
  capture(dt,{capture,lootId,boost}){
    const g=this.game,p=g.player
    const start=capture&&!this.held
    this.held=!!capture
    if(start){
      const d=this.drops().find(drop=>drop.id===lootId&&!(drop.expires<=g.time))
      if(!d)return this.notify('Наведите на груз',true)
      const lock=tractorLock(p,d)
      const issue=this.captureIssue(lock,boost)
      if(issue)return this.notify(issue.message,true)
      this.message=''
      this.lock=lock
      d.safe=lock.safe
      d.inTransit=true
      d.vx=d.vz=0
      g.emit('capture',d)
    }
    if(!this.lock)return
    const lock=this.lock,d=lock.drop
    const t=Math.min(1,lock.progress+dt/lock.seconds)
    const next=tractorPath(p,lock,t)
    if(!capture||boost||p.overdrive||reach(p,d)>16||this.free<0||!within(next)||
      obstructed(g,receiver(p,lock),d)||obstructed(g,d,next)){
      this.release(d)
      this.notify('Захват прерван')
      g.emit('release',d)
      return
    }
    Object.assign(d,next)
    if(!covers(p,d,.55)&&d.y>=0)d.safe={x:d.x,z:d.z}
    lock.progress=t
    if(t<1-1e-9)return
    this.accept(lock)
  }
  accept(lock){
    const {game:g,campaign:c}=this,d=lock.drop
    if(lock!==this.lock)return
    if(d.slot!=null){
      const node={...d,taken:true,renewAt:g.time+1800,...lock.safe}
      for(const k of ['item','safe','vx','vz','inTransit','y'])delete node[k]
      c.scrap[d.slot]=node
    }else c.loot.splice(c.loot.indexOf(d),1)
    c.cargo.push(d.item)
    recordTransfer(c,'pickup',d.item)
    if(!lock.drone)this.received={side:lock.side,time:g.time}
    this.lock=null
    this.notify(d.item.name+(d.item.quantity?' ×'+d.item.quantity:'')+' в трюме')
    g.emit('pickup',d)
  }
  inspect(rock){
    const {game:g,campaign:c}=this
    if(!rock||distance(rock,g.player)>scanRadius(g))return this.notify('Выберите камень в пределах радара',true)
    const v=this.vein(rock.id)
    c.scanned[rock.id]=true
    c.surveyTime[rock.field]=g.time
    if(v){
      if(v.temporary)c.industry.survey.discovered=true
      v.scanned=true
      v.scannedAt=g.time
    }else this.notify('Ценной жилы нет')
    g.emit('scan',rock)
  }
  obstruction(rock,point){
    const {game:g,campaign:c}=this
    const v=rock&&this.vein(rock.id)
    if(!v)return 'Нет жилы'
    if(v.temporary&&!v.scanned)return 'Сначала осмотрите скол'
    if(!v.sections)return 'Жила исчерпана'
    if(reach(g.player,point??rock)>g.player.loadout.drill.range)return 'Вне дальности'
    if(g.blocked(g.player,point??rock,rock.id))return 'Путь перекрыт'
    if(c.overheated)return 'Перегрев'
    return ''
  }
  extract(rock,v){
    const {game:g,campaign:c}=this
    const a=angle(rock,g.player)
    const q=this.freePoint(rock,a,rock.r+.48)
    if(!q)return
    const quantity=sectionYield(v.precise)
    const id=(g.remote?c.system+'-':'')+(v.temporary?'rare-':'ore-')+rock.id+'-'+v.cycle+'-'+v.sections
    const item=mineral(id,v.kind,quantity,rock.field)
    const drop=this.spawn(item,q,angle(rock,q),v.temporary?null:rock.id)
    v.precise=v.progress=0
    if(!--v.sections){
      if(v.temporary){closeRare(c,'Старая разведка');this.stopDrill()}
      else v.renewAt=g.time+1200
    }
    recordTransfer(c,'extract',item)
    this.notify(item.name+' ×'+quantity,false,drop)
    g.emit('extract',drop)
  }
  step(dt,input={}){
    const {game:g,campaign:c}=this
    if(g.end||g.player.hp<=0){this.cancel();return}
    this.drift(dt)
    if(this.lock?.drone)advanceDrone(this,dt,input)
    else{
      this.capture(dt,input)
      launchDrone(this,input)
    }
    const {fire,alt,capture,rockId,precise,hit}=input
    const drill=g.player.loadout.drill
    const rock=this.rocks.get(rockId)
    if(!fire)this.needsPress=false
    if(capture&&fire)this.needsPress=true
    if(drill&&alt&&!this.scanning)this.inspect(rock)
    this.scanning=alt
    const cutting=drill&&fire&&!this.needsPress&&!capture
    const blocked=cutting&&this.obstruction(rock,hit)
    if(!cutting||blocked){
      this.stopDrill()
      if(blocked==='Нет жилы'&&!this.firing)this.notify(blocked,true)
      c.drillHeat=Math.max(0,this.heat-dt*.25/(drill?.coolingFactor??1))
      if(this.heat<=.4+1e-8)c.overheated=false
    }else {
      const v=this.vein(rock.id)
      if(!this.contact)g.emit('drill',rock)
      this.contact={rock,hit:hit??rock,precise}
      const increment=Math.min(1-v.progress,dt/drill.seconds)
      v.progress+=increment
      if(precise)v.precise+=increment
      c.drillHeat=Math.min(1,this.heat+dt*.1*(drill.heatFactor??1))
      // The last grain leaves the rock before the thermal cutout trips.
      if(v.progress>=1-1e-8)this.extract(rock,v)
      if(this.heat>=1-1e-8){
        c.drillHeat=1
        c.overheated=true
        this.stopDrill()
        g.emit('overheat',rock)
      }
    }
    this.firing=fire
  }
}
