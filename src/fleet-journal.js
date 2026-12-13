import {CREW,SKILLS,operational,flightEffects,trait} from './fleet-effects.js'
import {career,hire,assign,assigned,busy,crewLimit,selectSkills,milestones,routes,tripBlock,dispatch,remaining,
  tripPosition,recall,PLANS,decodePlan,salvage,assemble} from './fleet-career.js'
import {HULLS,PROTOTYPES,shipSpec} from './fleet.js'
import {at,materials} from './trade.js'
import {GOODS} from './goods.js'
import {MINERALS} from './cargo.js'
import {resale,warehouse,updateFlightEffects} from './inventory.js'
import {escapeText,money} from './shop.js'
import {PARAMETERS} from './modifications.js'

const btn=(key,label,on=false,disabled=false)=>'<button data-q="fleet:'+key+'" class="'+(on?'q-on':'')+'" '+(disabled?'disabled':'')+'>'+label+'</button>'
const note=text=>'<p class="q-meta">'+text+'</p>'
const box=(header,text)=>'<section class="career-cell"><h4>'+header+'</h4>'+text+'</section>'
const hullNames=c=>[shipSpec(c).key,...Object.keys(c.parked??{})]
const label=k=>SKILLS[k.slice(0,-1)][k.at(-1)][0]
function pilot(j,c,p){
  const skills=j.tree??p.skills,next=milestones.find(id=>!p.awards.includes(id))
  return '<h3>Пилот · '+(p.awards.length-skills.length)+' очк.</h3>'+
    note(p.awards.length+' / 8 · '+(next?'Ближайшая цель · '+(next==='archives'?'Открыть три архива':next):'Все рубежи пройдены'))+
    '<div class="career-grid">'+Object.entries(SKILLS).map(([k,[name,...nodes]],i)=>box('0'+(i+1)+' / '+name,
      nodes.map(([text],n)=>{
        const id=k+(n+1),selected=skills.includes(id)
        return btn('skill:'+id,(selected?'✓ ':n?'↳ ':'◇ ')+text,selected,
          !c.docked||!selected&&(skills.length===p.awards.length||n>0&&!skills.includes(k+'1')))
      }).join(''))).join('')+'</div>'+
    (c.docked?(j.tree?note('Сейчас · '+(p.skills.map(label).join(' / ')||'Нет навыков'))+
      note('После · '+(skills.map(label).join(' / ')||'Нет навыков'))+btn('confirm','Подтвердить',true)+btn('cancel','Отмена'):'')+
      btn('reset','Сбросить бесплатно'):note('Выбор и сброс доступны в любом доке.'))
}
function crew(j,c,p,key){
  const s=HULLS[key],roster=assigned(c,key),hold=c.parked?.[key]??c,open=at(c,'B2')&&!busy(c,key)
  const board={...c,...hold,ship:key},effects=flightEffects(board)
  const totals=Object.entries(effects).flatMap(([type,row])=>Object.entries(row).map(([k,n])=>
    (type==='shield'?'Щит · ':'')+PARAMETERS[k]+' '+(n>0?'+':'')+n+'%')).join(' / ')
  return '<h3>'+s.name+'</h3>'+note('Каюты '+roster.length+'/'+crewLimit(s)+' · '+money(c.credits)+' · '+(busy(c,key)?'В пути':'Смена на B2'))+
    (trait(s)?note(trait(s).label):'')+(totals?note(totals):'')+
    '<div class="career-grid">'+Object.entries(CREW).map(([id,[name,fee,benefit,type]])=>{
      const person=p.crew[id],aboard=person?.ship===key,trip=person&&busy(c,person.ship)
      const status=person?.ship?HULLS[person.ship].name:person?'Резерв':'После найма · '+money(c.credits-fee)
      const waiting=!operational(board,type,key===c.ship?j.chart.game.player:null)
      return box(name,'<p>'+benefit+'</p>'+note(status)+(waiting?'<small>'+(type==='drill'?'Нет бура':type==='engine'?'Двигатель отключён':'Ожидает установки')+'</small>':'')+
        (!person&&c.credits>=fee&&c.credits-fee<300&&!c.items.some(i=>i.type==='drill')?'<small>На бур Mk I не хватит '+money(300+fee-c.credits)+'</small>':'')+
        (!person?btn('hire:'+id,'Нанять · '+money(fee),false,!open||c.credits<fee):trip?note('Возвращение · '+remaining(trip)+' с'):
          btn('assign:'+id,aboard?'В резерв':'Назначить',aboard,!open||!aboard&&roster.length>=crewLimit(s))))
    }).join('')+'</div>'
}
function fleet(j,c,p,key){
  const trip=busy(c,key),engine=warehouse(c).find(i=>i.type==='engine')
  let body=''
  if(trip){
    const pos=tripPosition(trip)
    body=box(routes[trip.kind].title,note(pos.state+' · '+pos.leg+' · '+remaining(trip)+' с')+
      '<p>'+CREW[trip.pilot][0]+' · '+(trip.loaded?'Груз на борту':trip.delivered?'Груз передан':'Порожний')+'</p>'+
      (trip.recalled?note('Отзыв принят'):btn('recall:'+trip.id,'Отозвать',false,trip.kind==='mail'&&trip.delivered)))
  }else if(key===shipSpec(c).key)body=note('Активный корабль остаётся у вас. Выберите второй корпус в списке или купите его на верфи B2.')
  else{
    if(!c.parked[key].installed.engine)body+=engine?btn('motor:'+engine.id,'Поставить со склада · '+engine.name,false,!at(c,'B2')):note('Нужен отдельный двигатель · от 900 CR на B2')
    for(const [kind,route] of Object.entries(routes)){
      const error=tripBlock(c,key,kind)
      const info=kind==='mail'?'Оплата пилота и обслуживание −12 CR. Сдача на 150-й секунде. Возврат +40 CR на 300-й. Отзыв до сдачи без оплаты.':
        'Из кассы цеха −12 CR. Погрузка на 60-й секунде, передача на 240-й. При отзыве текущий круг завершается.'
      body+=box(route.title,note('300 с · '+route.volume+' места')+'<p>'+info+'</p>'+
        (error?note(error):btn('send:'+kind,'Подтвердить рейс',true)))
    }
  }
  return '<h3>'+HULLS[key].name+'</h3>'+body+'<h4>Расчёты</h4>'+
    p.completed.slice(-6).reverse().map(t=>note(HULLS[t.ship].name+' · '+routes[t.kind].title+' · +'+t.amount+' CR')).join('')
}
function research(j,c,p,key){
  const s=HULLS[key],id=s.prototypeId,plan=PLANS[id],known=p.plans.includes(id),picked=j.picked??[]
  const parts=plan.parts.map(k=>(c.quests.contacts.includes(k)?'✓ ':'◇ ')+k).join(' · ')
  const rows=Object.entries({...plan.needs,kit:plan.trophies-picked.length}).map(([k,n])=>{
    const cargo=materials(c,k),store=materials({...c,port:'B2',docked:true},k,true)-cargo
    return '<p>'+(GOODS[k]??MINERALS[k]).name+' × '+n+' · трюм '+cargo+' / B2 '+store+'</p>'
  }).join('')
  return '<h3>'+s.name+'</h3>'+note(parts+' · '+plan.description)+'<p>Трюм '+s.capacity+' · прочность '+s.hp+
    ' · 1 × '+s.size+' · общий бур</p>'+box('Комплектация B2',rows+'<small>Комплект на B4 можно заменить свободным трофеем с патруля. Выньте все модули. Сплавы и теплообменники выпускает B3.</small>')+
    (p.built[id]?note('Построен · квитанция № '+p.built[id].receipt):
      !known?btn('decode:'+id,'Сопоставить фрагменты · B1',false,!at(c,'B1')||!plan.parts.every(k=>c.quests.contacts.includes(k))):
      '<h4>Детали со склада</h4>'+salvage(c).map((x,i)=>btn('scrap:'+i,escapeText(x.name)+' / '+escapeText(x.id)+' · выкуп '+money(resale(x)),picked.includes(x.id),
        !picked.includes(x.id)&&picked.length>=plan.trophies)).join('')+
      note('Сборка · '+money(s.price)+' · без двигателя')+btn('build:'+id,'Списать материалы и собрать на B2',true,!at(c,'B2')))
}
export const careerTabs={pilot:'Пилот',crew:'Экипаж',fleet:'Флот',research:'Исследования'}
export function careerPage(j){
  const c=j.chart.game.campaign,p=career(c),tab=j.filter
  const keys=tab==='research'?PROTOTYPES.map(s=>s.key):hullNames(c)
  const key=j.vessel=keys.includes(j.vessel)?j.vessel:keys[0]
  const list=tab==='pilot'?milestones.map(id=>'<p class="q-meta">'+(p.awards.includes(id)?'◆ ':'◇ ')+(id==='archives'?'Три архива':id)+'</p>').join(''):
    keys.map(k=>btn('hull:'+k,HULLS[k].name+(busy(c,k)?' · '+remaining(busy(c,k))+' с':''),k===key)).join('')
  return {list,page:(j.message?'<p role="status" class="q-hint">'+j.message+'</p>':'')+
    ({pilot,crew,fleet,research})[tab](j,c,p,key)}
}
export function careerAction(j,k){
  const g=j.chart.game,c=g.campaign,p=career(c),ship=j.vessel,[,op,id]=k.split(':')
  j.message=''
  const scroll=j.$('article').scrollTop
  let changed
  switch(op){
    case 'skill':{
      const branch=id.slice(0,-1)
      const tree=j.tree??=[...p.skills]
      if(tree.includes(id))j.tree=tree.filter(s=>s!==id&&!(id.endsWith('1')&&s.startsWith(branch)))
      else tree.push(id)
      break
    }
    case 'confirm':changed=selectSkills(c,j.tree);j.tree=null;break
    case 'reset':j.tree=[];break
    case 'cancel':j.tree=null;break
    case 'hull':j.vessel=id;j.picked=[];break
    case 'hire':changed=hire(c,id);break
    case 'assign':changed=assign(c,id,p.crew[id]?.ship===ship?null:ship);break
    case 'send':changed=dispatch(c,ship,id);break
    case 'recall':changed=recall(c,id);break
    case 'motor':{
      const h=c.parked[ship]
      changed=at(c,'B2')&&h&&!busy(c,ship)&&!h.installed.engine&&warehouse(c).some(i=>i.id===id&&i.type==='engine')
      if(changed)h.installed.engine=id
      break
    }
    case 'decode':changed=decodePlan(c,id);break
    case 'scrap':{
      const item=salvage(c)[Number(id)],picked=j.picked??=[]
      if(item)j.picked=picked.includes(item.id)?picked.filter(k=>k!==item.id):[...picked,item.id]
      break
    }
    case 'build':changed=assemble(c,id,j.picked);if(changed)j.picked=[];break
  }
  if(changed){updateFlightEffects(g,true);j.save()}
  if(changed===false)j.message='Проверьте баланс, свободное место и наличие материалов.'
  j.display()
  j.$('article').scrollTop=op==='hull'?0:scroll
}
