import {btn,esc,ConsolePanel} from './console.js'
import {exportSnapshot,importSnapshot,summary} from './save-vault.js'

const date=d=>new Date(d).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'})
const info=r=>`<small>${esc(date(r.date))}   /   № ${r.sequence}</small><h3>${esc(r.name)}</h3><p>${esc(summary(r.data))}</p>`
function download(json,name){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([json],{type:'application/json'}))
  a.download='Void-Rift-'+name+'.json'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
export class ProfilesPanel extends ConsolePanel{
  constructor(vault,options){
    super('Профили','БОРТОВОЙ АРХИВ   /   СИНХРОНИЗАЦИЯ')
    this.v=vault
    Object.assign(this,options)
  }
  exportPending(){
    if(!this.v.pending)return
    download(exportSnapshot(this.v.pending),this.v.id+'-pending')
    this.v.exported()
  }
  openList(creating=false){
    this.id=creating&&this.v.free?this.v.free.id:this.v.id
    this.creating=creating
    this.show()
    this.list()
  }
  get slot(){return this.v.slots[this.id-1]}
  list(message){
    this.fresh=null
    const p=this.slot,v=this.v,own=v.id===p.id
    const slots=v.slots.map(s=>btn('slot:'+s.id,'0'+s.id+'   '+(s.auto.length||s.error?s.callsign:'Свободно'),s===p?'selected':'')).join('')
    const live=this.live()
    let page=`<div class="line"><div><small>ПРОФИЛЬ 0${p.id}${own&&v.data?'   /   ТЕКУЩИЙ':''}</small>
      <h3>${esc(p.callsign)}</h3></div>${p.auto.length?btn('delete','Удалить','danger',live&&own):''}</div>`
    if(p.error)page+=btn('raw','Скачать оригинал')
    else if(!p.auto.length){
      page+=`<p>Новая кампания в «Атласе» · Фрегат VX-07 · 300 CR</p><label>Позывной <input id="callsign" maxlength="24" value="${esc(p.callsign)}"></label>`+btn('new','Начать полёт','main')
    }
    this.entries={}
    const card=(r,key)=>{
      this.entries[key]=r
      return `<div class="line"><div>${info(r)}</div><div class="actions">${btn('load:'+key,'Загрузить')}${btn('export:'+key,'Выгрузить')}</div></div>`
    }
    if(own&&v.pending)page+=card(v.pending,'pending')
    p.auto.forEach((r,i)=>page+=card(r,'auto'+i))
    if(p.auto.length||Object.keys(p.manual).length){
      page+='<h3>Ручные снимки</h3>'
      for(let i=1;i<=5;i++){
        const r=p.manual[i]
        if(r)page+=card(r,i)
        if(live&&own)page+=`<div class="actions">${btn('save:'+i,(r?'Заменить':'Сохранить как')+' · '+i)}</div>`
      }
    }
    page+=`<input hidden type="file" accept=".json,application/json">`
    v.originals?.forEach((_,i)=>page+=btn('legacy:'+i,'Исходная запись '+(i+1)))
    this.mode='list'
    this.render(page,slots,btn('import','Загрузить из файла')+
      (v.conflict===p.id?btn('refresh','Свежая версия'):''),message||p.error||v.message||
      (this.creating&&!v.free?'Нет свободных мест. Выгрузите снимок перед удалением.':
      v.lastExport?'Последний запрос выгрузки · '+date(v.lastExport):'2 автозаписи  /  5 ручных снимков'))
    this.$('input[type=file]').onchange=async e=>{
      const file=e.target.files[0]
      if(!file)return
      try{
        if(file.size>4194304)throw Error('Файл больше 4 МиБ')
        const r=importSnapshot(await file.text())
        if(!this.open||!e.target.isConnected)return
        const found=v.duplicate(r.data)
        if(found){
          this.id=found.slot.id
          this.confirmLoad(found.entry,'Такая копия уже есть · '+found.slot.callsign)
          return
        }
        this.mode='import';this.entry=r
        this.render(info(r)+`<p>Снимок проверен. Вся кампания переносится целиком.</p>`+
          (v.free?btn('add','Новый профиль · '+v.free.id,'main'):'<p>Свободных профилей нет</p>')+
          (this.slot.auto.length?'<h3>В профиль «'+esc(this.slot.callsign)+'»</h3><div class="actions">'+
            Array.from({length:5},(_,i)=>btn('importTo:'+(i+1),'Снимок '+(i+1))).join('')+'</div>':''))
      }catch(error){this.note('Импорт отклонён · '+error.message)}
    }
  }
  confirmLoad(entry,message){
    this.entry=entry;this.mode='load'
    this.render(info(entry)+'<p>Текущий полёт сохранится перед переходом. Выбранная копия станет новой автозаписью. При загрузке автопилот будет выключен.</p>',
      '',btn('confirm','Загрузить','main'),message)
  }
  act(command){
    const [cmd,n]=command.split(':'),v=this.v,p=this.slot
    switch(cmd){
      case 'back':if(this.mode==='list')this.close();else this.list();return
      case 'slot':this.id=Number(n);this.list();this.page.scrollTop=0;return
      case 'raw':download(p.raw,'original');return
      case 'legacy':download(v.originals[n],'v1-'+n);return
      case 'import':this.$('input[type=file]').click();return
      case 'export':
        download(exportSnapshot(this.entries[n]),p.id+'-'+n)
        v.exported();this.note('Выгрузка запрошена · '+date(v.lastExport));return
      case 'refresh':{
        const fresh=v.read(p.id)
        if(fresh.auto.length){this.fresh=fresh;this.confirmLoad(fresh.auto[0],'Несохранённые изменения этого окна будут потеряны.')}
        else this.note(fresh.error||'Профиль удалён в другом окне')
        return
      }
      case 'load':this.fresh=null;this.confirmLoad(this.entries[n]);return
      case 'confirm':case 'force':case 'new':case 'add':{
        const id=cmd==='add'?v.free?.id:p.id
        if(!id)return this.list('Нет свободных профилей')
        if(!this.fresh&&cmd!=='force'&&this.live()&&!this.save()){
          this.mode='failure';this.failed=cmd
          this.render('<p>'+esc(v.message)+'</p>','',btn('dump','Выгрузить текущую')+btn('back','Отмена')+btn('force','Без записи','danger'));return
        }
        if(cmd==='force')return this.launchAfterFailure()
        if(cmd==='new'){
          const name=this.$('#callsign').value.trim()||p.callsign
          v.select(id);v.current.callsign=name;this.launch(true);return
        }
        if(this.fresh)v.slots[id-1]=this.fresh
        if(v.save(this.entry.data,id))this.launch(false)
        else this.note(v.message)
        this.fresh=null
        return
      }
      case 'dump':if(v.data)download(exportSnapshot({data:v.data,date:new Date().toISOString(),name:'Полёт',sequence:Math.max(1,v.sequence)}),'backup');return
      case 'save':case 'importTo':{
        this.mode='manual';this.number=n
        this.image=cmd==='save'?this.live():this.entry.data
        this.render((p.manual[n]?info(p.manual[n]):'')+'<p>Новая запись · '+esc(summary(this.image))+'</p>'+
          `<label>Название <input maxlength="48" id="snapshot-name" value="${esc(cmd==='save'?'Снимок '+n:this.entry.name)}"></label>`,
          '',btn('store',p.manual[n]?'Заменить':'Сохранить','main'))
        return
      }
      case 'store':if(v.manual(p.id,this.number,this.$('#snapshot-name').value,this.image))this.list('Снимок сохранён');else this.note(v.message);return
      case 'delete':
        this.mode='delete'
        this.render(`<h3>Удалить профиль «${esc(p.callsign)}»?</h3><p>Записей · ${p.auto.length+Object.keys(p.manual).length}. Восстановление возможно только из файла.</p>`,
          '',btn('back','Отмена')+btn('erase','Удалить профиль','danger'));return
      case 'erase':if(v.remove(p.id))this.list('Профиль удалён');else this.note(v.message)
    }
  }
  launchAfterFailure(){
    const v=this.v,id=this.failed==='add'?v.free?.id:this.id
    if(!id)return this.list()
    v.select(id)
    if(this.failed!=='new'&&!v.save(this.entry.data,id)&&!v.pending)return this.note(v.message)
    this.launch(this.failed==='new')
  }
}
