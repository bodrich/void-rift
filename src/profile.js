import {validPuzzles} from './puzzles.js'
import {validQuests} from './quests.js'
import {portAxis,portBeacon,portStation} from './sector.js'
import {berth,shipSpec} from './fleet.js'
import {validView} from './flight-camera.js'
import {migrateChart} from './chart-migration.js'
import {getLoadout,validInventory} from './inventory.js'
import {validateWorld} from './simulation.js'
import {validMining} from './mining.js'
import {validCampaignExtras} from './campaign-extras.js'
import {validRecovery} from './economy.js'
import {validIndustry} from './industry.js'
import {validLife} from './sector-life.js'
import {validTravel} from './star-routes.js'
import {systems} from './systems.js'

const VERSION=1
export const SAVE_KEY='void-rift-campaign',PREVIOUS=SAVE_KEY+'-previous'

// Only transform a parsed copy, never the live campaign or the raw backup.
export function migrateProfile(c){
  migrateChart(c)
  // The old four-length cruiser parked 13.9582 units behind the local beacon.
  const p=c?.world?.player
  if(c?.docked!==true||!p||typeof c.ship!=='string'||(c.port!==undefined&&typeof c.port!=='string')||p.ship!==c.ship||shipSpec(c)?.classId!=='cruiser'||
    p.vx!==0||p.vz!==0||!portStation(c.port)||!Number.isFinite(p.x)||!Number.isFinite(p.z))return
  const dock=portBeacon(c.port),axis=portAxis(c.port)
  if(Math.hypot(p.x-dock.x+axis.x*13.9582,p.z-dock.z+axis.z*13.9582)<=1e-6)
    Object.assign(p,berth(c))
}

function validPilot(c){
  const p=c.world.player
  if((p.ship??'frigate')!==(c.ship??'frigate'))return false
  if(c.docked){
    const DOCK=berth(c)
    if(Math.hypot(p.x-DOCK.x,p.z-DOCK.z)>1e-6||p.vx||p.vz)return false
  }else if(!c.installed.engine)return false
  // restore() fills missing parts with full HP. A mismatched equipment
  // snapshot must fall back to the previous record instead of healing damage.
  const loadout=getLoadout(c),{parts}=systems('player',1,0,loadout)
  return p.shield<=loadout.shield.capacity&&parts.length===p.parts.length&&
    parts.every(part=>p.parts.some(saved=>saved.type===part.type&&saved.index===part.index&&saved.hp<=part.max))
}

function validReceipt({id,action,amount}){
  if(!id)return action==='start'&&amount===300
  if(action==='buy'||action==='buyHull')return amount<0
  if(action==='sell'||action==='sellOre'||action==='sellCargo')return amount>0
  return amount===0&&['equip','remove','restore','insert','extract','transfer','board','borrow'].includes(action)
}

export function validProfile(c){
  try{
    return validView(c.camera)&&validPuzzles(c)&&validQuests(c)&&validInventory(c)&&validateWorld(c.world)&&validMining(c)&&
      Number.isSafeInteger(c.seed)&&c.seed>=0&&typeof c.docked==='boolean'&&
      validPilot(c)&&validReceipt(c.receipt)&&
      validTravel(c)&&validLife(c)&&validIndustry(c)&&validCampaignExtras(c)&&
      (!!c.recovery===(c.world.end==='lost'))&&validRecovery(c)&&(!c.recovery||!c.docked)
  }catch{return false}
}
function decode(raw){
  try{
    const record=JSON.parse(raw)
    if(typeof record?.version==='number'&&record.version>VERSION)return {future:true}
    if(record?.version===VERSION&&record.data&&record.data.veins===undefined){
      const {data}=record
      if(data.cargo===undefined)data.cargo=[]
      if(data.minerals===undefined)data.minerals=[]
      if(data.previousTurrets===undefined)data.previousTurrets=null
    }
    if(record?.version===VERSION)migrateProfile(record.data)
    if(record?.version===VERSION&&Number.isSafeInteger(record.sequence)&&record.sequence>0&&
       validProfile(record.data))return record
  }catch{}
}

// Never shift unreadable data over the last known-good record. If the storage
// quota is exceeded the in-memory snapshot can still be resumed or retried.
export class Profiles{
  sequence=0
  message=''
  constructor(storage){
    try{
      this.storage=storage??window.localStorage
      const raw=this.storage.getItem(SAVE_KEY)
      const previous=this.storage.getItem(PREVIOUS)
      const current=decode(raw),fallback=decode(previous)
      if(current?.future||fallback?.future){
        this.readOnly=true
        this.message='Сохранение из более новой версии. Запись отключена.'
      }else if(current||fallback){
        const newest=!current||fallback?.sequence>current.sequence?fallback:current
        const {data,sequence}=newest
        this.data=data
        this.sequence=sequence
        if(!current)this.message='Основная запись повреждена. Восстановлена резервная копия.'
        else if(newest===fallback)this.message='Восстановлена более свежая резервная копия.'
      }else if(raw||previous)this.message='Не удалось восстановить кампанию.'
    }catch{this.message='Хранилище недоступно. Прогресс останется только в этом окне.'}
  }
  resume(){return structuredClone(this.data)}
  save(data){
    const record={version:VERSION,sequence:this.sequence+1,data}
    let serialized
    try{
      if(!validProfile(data))throw Error('Invalid profile')
      serialized=JSON.stringify(record)
      const snapshot=decode(serialized)
      if(!snapshot?.data)throw Error('Invalid serialized profile')
      this.data=snapshot.data
    }catch{
      this.message='Не удалось проверить состояние кампании. Запись пропущена.'
      return false
    }
    if(this.readOnly)return false
    try{
      const store=this.storage??=window.localStorage
      const raw=store.getItem(SAVE_KEY),current=decode(raw)
      const previous=decode(store.getItem(PREVIOUS))
      if([current,previous].some(copy=>copy?.future||copy?.sequence>this.sequence)){
        this.message='В другом окне появилась новая запись. Автосохранение приостановлено.'
        return false
      }
      if(current&&(!previous||current.sequence>previous.sequence))store.setItem(PREVIOUS,raw)
      store.setItem(SAVE_KEY,serialized)
      this.sequence=record.sequence
      this.message=''
      return true
    }catch{
      this.message='Не удалось записать прогресс. Копия осталась в памяти окна.'
      return false
    }
  }
}
