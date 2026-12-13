import {chapter,gateAction,gateTarget,addresses,epilogue} from './quest-gate.js'
import {board,jobs,sign,submitJob,cancelJob,returnOre,jobTarget} from './quest-contracts.js'
import {distance} from './flight.js'
import {lengthText} from './course.js'
import {inAtlas,dockId} from './quest-signals.js'
import {BY_ID} from './sector.js'

const btn=(k,title,style='',disabled=false)=>'<button data-q="post:'+k+'" class="'+style+'" '+(disabled?'disabled':'')+'>'+title+'</button>'
const note=t=>'<p class="q-meta">'+t+'</p>'
const names=['B1','B2','B3','B4']
export function aftermath(q,row){
  const a=row.choices
  return ({
    24:['B2','Новая служба у девятого окна · '+jobs[a.ending]?.[0]+' · сейчас'],
    43:['B3',a.vent==='wait'?'После смены · семь контейнеров стекла за период':'Экспресс-приём груза до пересчёта'],
    45:['P1','Ремонтный челнок открывает обход с '+(a.support==='left'?'востока':'запада')+' · со следующего рейса'],
    56:['B4',(a.first==='post'?'Почта':'Топливо')+' идёт первой · второй караван ждёт 30 с']
  })[q.n]
}
function gatePage(j,g){
  const c=g.campaign,t=gateTarget(g)
  const {step,index,close,o,pos,remote}=t
  const gate=c.extras?.gate,address=remote?'atlas':gate?.address
  const list=chapter.map((s,i)=>'<p class="q-meta">'+(i===step[0]?'◆ ':i<step[0]?'✓ ':'◇ ')+(i+1)+' · '+s+'</p>').join('')
  const orders=c.cargo.filter(v=>v.book).map(v=>v.book.port+' · '+Math.ceil(v.book.until-c.industry.time)+' с')
  const installed=index>=9?'Преобразователь · север'+(index>=10?' / линза · юг':''):''
  const lines=(gate?.seals??[]).map(p=>'<p>'+p.id+' · '+p.name+' / '+p.volume+' мест</p>').join('')
  let page='<small>G1 / СЕВ · '+(step[0]+1)+' / 7</small><h3>'+chapter[step[0]]+'</h3>'+
    '<div class="q-progress">'+chapter.map((_,i)=>'<i class="'+(i<step[0]?'lit':i===step[0]?'now':'')+'"></i>').join('')+'</div>'+
    note(o.id+' · '+(o.type==='station'?'Стыковка':'Панель на расстоянии до 200 м')+' · '+lengthText(distance(g.player,pos)))+
    (index<14?'<p>'+step[2]+'</p>':note('Линия · '+addresses[address]+' · бесплатно'))+
    note('Сигнал Q022 · '+(c.quests.cases.Q022.choices.lights==='left'?'янтарный, слева':'лазурный, справа'))+
    (index<8?'<small>Для обоих компонентов нужны три места в трюме.</small>':'')+lines+(installed?note(installed):'')
  if(!close)page+=btn('course:gate','Взять курс · '+o.id,'q-primary')
  else if(index===4)page+=note((g.key?.('capture')??'V')+' · луч у люка')
  else if(index<14)page+=Object.entries(step[3]).map(([key,v])=>btn('gate:'+index+':'+key,v)).join('')
  else{
    const active=c.extras?.contract,m=c.frontier?.[c.system]?.mission
    const escort=m&&!m.closed
    const obligation=escort?'Идёт экспедиция · выполнено этапов '+m.index:
      active?'Контракт Атласа · '+jobs[active.kind][0]:'Обязательных рейсов нет'
    if(!remote)page+=['solveig','cinnabar'].map(id=>btn('gate:14:'+id,addresses[id],id===address?'q-on':'')).join('')
    page+='<p>'+obligation+'</p>'+note(orders.length?'Бронь · '+orders.join(' / '):'Брони нет')+
      (escort?btn('gate:14:handoff','Передать диспетчеру без оплаты · рейс начнётся заново'):
        btn('gate:14:jump','Подтвердить переход · '+addresses[address],'q-primary'))
  }
  return {list,page}
}
function jobPage(j,g){
  const c=g.campaign,x=c.extras,t=x?.contract
  if(!inAtlas(c))return {list:'',page:'<h3>Заявки «Атласа»</h3><p>Вернитесь через местные врата. Условия принятых заявок сохранены.</p>'}
  const port=j.jobPort??dockId(c)??'B2'
  const list=names.map(id=>btn('port:'+id,id+' · '+BY_ID[id].name+' / '+lengthText(distance(g.player,BY_ID[id])),port===id?'q-selected':'')).join('')
  let page='<h3>Контракты · '+port+'</h3>'
  if(x?.pending.length)page+=btn('return','Забрать руду на B3 · '+x.pending.reduce((n,p)=>n+p.quantity,0))
  if(t){
    const dest=jobTarget(g),key='submit:'+t.id+':'+t.step
    page+='<section class="q-task"><small>'+t.id+' · '+t.amount+' CR</small><h4>'+jobs[t.kind][0]+'</h4><p>'+jobs[t.kind][2]+'</p>'+
      note(t.waypoints.map((p,i)=>(i<t.step?'✓ ':'')+p.id).join(' → '))+
      (t.kind==='mine'?note('Принято · '+t.accepted.reduce((n,a)=>n+a.quantity,0)+' / 4'):'')+
      (t.kind==='cargo'?note('Пломбы · '+t.seals.join(' / ')):'')+
      (t.kind==='quiet'?note('Код накладной · '+t.code):'')+
      (t.kind==='watch'?note('Начало волны · '+(c.quests.cases.Q022.choices.lights==='left'?'левый борт':'правый борт')):'')+
      (dest?btn('course:job',(t.lost?'К каравану · ':'Взять курс · ')+(dest.id??'буй')+' / '+lengthText(distance(g.player,dest))):'')
    if(t.kind==='quiet'&&t.step===1)page+=[t.code+7,t.code,t.code-9].map(code=>btn(key+':'+code,'Код '+code)).join('')
    else if(t.kind==='watch'&&t.step===1)page+=btn(key+':left','Слева')+btn(key+':right','Справа')
    else if(t.kind==='survey'&&dest||t.kind==='rescue'&&!t.step)page+=note(t.kind==='survey'?'Сканирование автоматически при скорости до 40 м/с':
      (g.key?.('capture')??'V')+' · скорость до 8 м/с · удерживать 1,5 с')
    else page+=btn(key,t.kind==='mine'?'Сдать партию':dest?'Подтвердить этап':'Передать отчёт','q-primary')
    page+=btn('abandon',t.kind==='escort'?'Передать диспетчеру':'Отказаться')+'</section>'
  }else{
    page+=note('До смены витрины '+Math.ceil(600-(c.industry?.time??g.time)%600)+' с · подписать в доке')
    for(const offer of board(g,port)){
      const [name,amount,label]=jobs[offer.kind]
      const calc=offer.kind==='mine'?'60 + 2 × 20 + 140 за руду':offer.kind==='cargo'?'60 + 20':'60 + '+offer.waypoints.length+' × 20 + 20 за риск'
      page+='<section class="career-cell"><h4>'+name+' · '+amount+' CR</h4>'+note(port+' → '+offer.waypoints.map(v=>v.id).join(' → '))+
        '<p>'+label+'</p><small>'+calc+'</small>'+
        (offer.kind==='open'?'<label>Запись окна <select data-window>'+Array.from({length:9},(_,n)=>'<option>'+(n+1)+'</option>').join('')+'</select></label>':'')+
        (port!==dockId(c)?btn('course:'+port,'Взять курс'):btn('sign:'+offer.id,'Подписать','q-primary'))+'</section>'
    }
  }
  if(x?.contracts.length)page+='<h4>Последние расчёты</h4>'+x.contracts.slice(-6).reverse().map(v=>note(v.id+' · +'+v.amount+' CR')).join('')
  return {page,list}
}
export function postscript(j){
  const g=j.chart.game
  if(!epilogue(g.campaign))return {list:'',page:'<h3>Линия закрыта</h3><p>Завершите Q024 и осмотрите изменившийся причал.</p>'}
  const {list,page}=j.filter==='gate'?gatePage(j,g):jobPage(j,g)
  return {list,page:(j.message?'<p class="q-hint" role="status">'+j.message+'</p>':'')+page}
}
export function postAction(j,k){
  const g=j.chart.game,c=g.campaign,[,op,id,value,answer]=k.split(':')
  j.message=''
  if(op==='course'){
    const gate=id==='gate'?gateTarget(g):null
    const p=gate?.pos??(id==='job'?jobTarget(g):null)
    const o=gate?.o??g.points.find(site=>site.id===(p?.id??id))
    if(!o&&!p)return
    const dest=!p?o:o?.type==='station'&&(gate||p.dock)?o:
      {x:p.x,z:p.z,id:gate?'G1-L':'Q-C',name:gate?'Обратный адрес':'Цель контракта',type:'call'}
    j.chart.change(dest);j.exit();return
  }
  if(op==='gate'){
    const err=gateAction(g,Number(id),value)
    if(value==='jump'&&!err)return
    j.message=err
  }else if(op==='port')j.jobPort=id
  else if(op==='sign'){
    if(!sign(g,id,Number(j.$('[data-window]')?.value??1)))j.message='Условия сменились. Проверьте трюм и док.'
  }else if(op==='submit')j.message=submitJob(g,id,Number(value),answer)
  else if(op==='abandon'&&!cancelJob(c))j.message='Верните груз в док отправителя. Сданная руда возвращается на B3.'
  else if(op==='return'&&!returnOre(c))j.message='Подойдите к B3 и освободите место.'
  if(op!=='port'&&!j.message)j.save()
  j.display()
}
