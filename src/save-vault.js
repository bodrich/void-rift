import {Profiles,migrateProfile,validProfile,SAVE_KEY,PREVIOUS} from './profile.js'
import {shipSpec} from './fleet.js'

const ROOT='void-rift-vault-2'
const MAX_SIZE=4*1024*1024
export const systemName=id=>({solveig:'Сольвейг',cinnabar:'Киноварь'})[id]||'Атлас'
const stamp=()=>new Date().toISOString()
const key=id=>ROOT+'-'+id
const empty=id=>({id,version:2,revision:0,callsign:'Пилот '+id,auto:[],manual:{}})
const rows=p=>[...p.auto,...Object.values(p.manual)]
const wrap=(data,name,sequence)=>({data:structuredClone(data),sequence,name,date:stamp()})
export function summary(c){
  const minute=Math.floor(c.world.time/60)
  return [systemName(c.system),c.docked?c.port??'B2':'X '+Math.round(c.world.player.x*20)+' м / Z '+Math.round(c.world.player.z*20)+' м',
    shipSpec(c).name,c.credits+' CR',Object.values(c.quests?.cases??{}).filter(q=>q.status==='done').length+'/73',
    Math.floor(minute/60)+' ч '+minute%60+' мин'].join('  ·  ')
}
// A transport checksum catches truncation or accidental edits. It does not
// confer trust. Validate every imported field independently of the checksum.
export function checksum(value){
  let h=2166136261
  for(let i=0;i<value.length;i++)h=Math.imul(h^value.charCodeAt(i),16777619)
  return (h>>>0).toString(16).padStart(8,'0')
}
export function exportSnapshot(snapshot){
  if(!validProfile(snapshot.data))throw Error('Запись не прошла проверку')
  const body={version:2,created:stamp(),summary:summary(snapshot.data),snapshot}
  return JSON.stringify({...body,checksum:checksum(JSON.stringify(body))})
}
function verify(r){
  try{migrateProfile(r?.data)}catch{return false}
  return typeof r?.date==='string'&&Number.isFinite(Date.parse(r.date))&&
    Number.isSafeInteger(r.sequence)&&r.sequence>0&&typeof r.name==='string'&&r.name.length<=48&&validProfile(r.data)
}
export function importSnapshot(json){
  if(typeof json!=='string'||new Blob([json]).size>MAX_SIZE)throw Error('Файл больше 4 МиБ')
  const {checksum:expected,...body}=JSON.parse(json,(key,value)=>{
    if(['__proto__','constructor','prototype'].includes(key))throw Error('Недопустимый ключ')
    return value
  })
  if(body.version!==2)throw Error('Неизвестная версия файла')
  if(expected!==checksum(JSON.stringify(body)))throw Error('Контрольная сумма не совпадает')
  if(!verify(body.snapshot))throw Error('Повреждена структура кампании или ссылки на имущество')
  return body.snapshot
}
export class Vault{
  slots=[]
  message=''
  constructor(store){
    try{this.store=store??window.localStorage}catch{}
    for(let id=1;id<=3;id++)this.slots.push(this.read(id))
    try{
      this.id=Number(this.store.getItem(ROOT))||1
      if(!this.current)this.id=1
      const legacy=new Profiles(this.store)
      if(!this.slots[0].raw&&!this.store.getItem(ROOT+'-migrated')&&legacy.data){
        const p=empty(1)
        p.auto.push(wrap(legacy.data,'Перенос',legacy.sequence))
        if(this.write(p))this.store.setItem(ROOT+'-migrated','1')
        this.message||=legacy.message
      }
      if(legacy.readOnly||legacy.message&&!legacy.data){
        this.originals=[SAVE_KEY,PREVIOUS].map(k=>this.store.getItem(k)).filter(Boolean)
        this.message='Исходная запись доступна для выгрузки в профилях.'
      }
      this.message||=this.current.error||''
      this.lastExport=this.store.getItem(ROOT+'-export')
    }catch{this.message='Хранилище недоступно. Кампанию можно выгрузить в файл.'}
  }
  get current(){return this.slots[this.id-1]}
  get data(){return this.pending?.data??this.current.auto[0]?.data}
  get sequence(){return this.current.auto[0]?.sequence??0}
  get free(){return this.slots.find(p=>!p.auto.length&&!p.error&&!Object.keys(p.manual).length&&p.id!==this.pending?.id)}
  get readOnly(){return !this.free&&!this.data}
  resume(){return structuredClone(this.data)}
  read(id){
    let raw
    try{
      raw=this.store?.getItem(key(id))??null
      if(!raw)return {...empty(id),raw}
      const p=JSON.parse(raw)
      if(p.version!==2||p.id!==id||typeof p.callsign!=='string'||!Number.isSafeInteger(p.revision)||
        !Array.isArray(p.auto)||p.auto.length>2||!p.manual||typeof p.manual!=='object'||Array.isArray(p.manual)||Object.keys(p.manual).some(k=>!/^([1-5])$/.test(k)))throw Error()
      const before=rows(p).length
      p.auto=p.auto.filter(verify).sort((a,b)=>b.sequence-a.sequence)
      for(const [k,r] of Object.entries(p.manual))if(!verify(r))delete p.manual[k]
      if(rows(p).length<before){
        if(!rows(p).length)throw Error()
        this.message='Восстановлена резервная копия. Часть записей повреждена.'
      }
      return {...p,raw}
    }catch{return {...empty(id),raw,error:'Не удалось прочитать профиль. Скачайте оригинал.'}}
  }
  // An open quote can outlive its profile revision. Check before mutating the
  // live inventory as well as immediately before persisting the result.
  isCurrent(id=this.id){
    const slot=this.slots[id-1]
    if(!slot||slot.error)return false
    if((this.store?.getItem(key(id))??null)===slot.raw)return true
    this.conflict=id
    this.message='Профиль изменён в другом окне. Выгрузите свою копию или откройте свежую.'
    return false
  }
  canTrade(){
    try{return this.isCurrent()}
    catch{
      // With storage blocked the game already offers an in-memory file export.
      return this.conflict!==this.id
    }
  }
  // A single localStorage entry contains the revision, both automatic
  // records and the manual index. Never displace a valid copy on failure.
  write(next){
    const slot=this.slots[next.id-1]
    if(slot.error){this.message=slot.error;return false}
    const {raw,error,...body}=next
    body.revision=slot.revision+1
    try{
      const packed=JSON.stringify(body)
      if(!this.isCurrent(next.id))return false
      this.store.setItem(key(next.id),packed)
      if(this.store.getItem(key(next.id))!==packed)throw Error()
      this.slots[next.id-1]={...body,raw:packed}
      this.message=''
      this.conflict=null
      return true
    }catch{
      this.message='Нет места или запись запрещена. Последняя копия в памяти, доступна выгрузка.'
      return false
    }
  }
  select(id){
    this.id=id
    this.pending=null
    try{this.store.setItem(ROOT,String(id))}catch{}
  }
  save(data,id=this.id,callsign){
    let copy
    try{
      copy=JSON.parse(JSON.stringify(data))
      if(!validProfile(copy))throw Error()
    }catch{this.message='Не удалось проверить состояние кампании. Запись пропущена.';return false}
    const p=this.slots[id-1]
    const sequence=(p.auto[0]?.sequence??0)+1
    const r=wrap(copy,'Авто · '+sequence,sequence)
    const ok=this.write({...p,callsign:callsign||p.callsign,auto:[r,...p.auto.slice(0,1)]})
    if(ok)this.select(id)
    else if(id===this.id)this.pending={id,...r}
    return ok
  }
  manual(id,k,name,data){
    if(!/^[1-5]$/.test(k)||!validProfile(data))return false
    const p=this.slots[id-1],snapshot=wrap(data,name.trim().slice(0,48)||'Запись '+k,(p.auto[0]?.sequence??0)+1)
    return this.write({...p,manual:{...p.manual,[k]:snapshot}})
  }
  remove(id){
    if(!this.write(empty(id)))return false
    if(this.id===id)this.select(this.slots.find(p=>p.auto.length)?.id??id)
    return true
  }
  duplicate(data){
    const source=JSON.stringify(data)
    for(const slot of this.slots)for(const entry of rows(slot)){
      if(JSON.stringify(entry.data)===source)return {slot,entry}
    }
  }
  exported(){
    this.lastExport=stamp()
    try{this.store.setItem(ROOT+'-export',this.lastExport)}catch{}
  }
}
