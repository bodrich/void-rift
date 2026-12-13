import {postFinance} from './finance.js'
import {lot,itemID,at,freeSpace,addStock,reserved,nonnegative,positive,materials,takeMaterials} from './trade.js'

export const FIRMS=Object.fromEntries([
  ['cells','Складские ячейки','B2',600,40,15,'Аренда площади','B2'],
  ['relay','Ретранслятор','B1',900,60,15,'Сводки цен из посещённых доков','B2'],
  ['sort','Сортировочная линия','B3',1200,110,60,'Выпускает запчасти из утиля','B2'],
  ['mail','Курьерская служба','B4',1800,120,45,'Срочная почта при свободном маршруте','B2'],
  ['mine','Артель старателей','Y5',2400,140,60,'Четыре единицы шеелита с отдельной делянки','B3'],
  ['mill','Плавильный цех','B3',3000,300,200,'Пять единиц сплава по договору с B4','B4'],
  ['garden','Оранжерея','B1',3600,220,100,'Потребляет стекло и упаковку','B4'],
  ['repair','Ремонтный док','B2',4200,280,140,'Запчасти по себестоимости','B2'],
  ['hub','Грузовой терминал','B4',5400,330,180,'Приоритетная перевалка караванов','B3'],
  ['lab','Оптическая лаборатория','B1',7200,480,300,'Дополнительные заказы после разведки скола','B2'],
  ['tug','Буксирная компания','B2',9000,560,360,'Личный вызов занимает одну смену','B2'],
  ['yard','Гражданская верфь','B3',12000,840,600,'Собственные грузовые челноки','B4']
].map(([id,name,port,price,gross,expense,description,buyer])=>[id,{id,name,port,price,gross,expense,description,buyer,
  capital:['mine','mill','sort','lab','garden','yard'].includes(id)?expense:0}]))
export const UPGRADES={control:200,network:400,storage:300,power:600}
export const SPECIALISTS={standard:['Управляющий',0],logistics:['Логист',6],engineer:['Инженер',8],accountant:['Бухгалтер',5]}
export const capacity=f=>f.storage?4:2
const firms=c=>c.industry.firms
const payroll=f=>SPECIALISTS[f.specialist][1]
export const distributable=f=>Math.max(0,f.cash-f.reserve)
export const chartered=c=>Object.values(firms(c)).some(f=>f.shipment)
function record(c,f,label,profit,opts={}){
  postFinance(c,0,label,{company:f.id,port:FIRMS[f.id].port,category:'Предприятия',profit,...opts})
}
function transfer(c,f,sum,label){
  if(!Number.isSafeInteger(sum)||!sum||sum>f.cash||c.credits+sum<0)return false
  f.cash-=sum
  postFinance(c,sum,label+' · '+FIRMS[f.id].name,{company:f.id,category:'Перевод',transfer:true,profit:0})
  return true
}
export function buyFirm(c,id){
  const a=FIRMS[id],i=c.industry
  if(!a||!i||firms(c)[id]||!i.visited[a.port]&&!at(c,a.port)||c.credits<a.price+a.capital||c.recovery)return false
  const f=firms(c)[id]={id,port:a.port,cash:0,reserve:a.capital,next:i.time+300,shift:0,history:[],specialist:'standard',
    mode:'save',supply:'contract',stock:[],products:[],minimum:0,status:'Первая смена',paused:false}
  postFinance(c,-a.price,'Покупка доли · '+a.name,{category:'Имущество',profit:0})
  if(a.capital)transfer(c,f,-a.capital,'Оборотные средства')
  return true
}
export function obligations(c,id){
  const f=firms(c)[id]
  if(!f)return false
  if(f.busy||f.products.length||f.stored)return true
  if(['mine','mill'].includes(id)){
    if(firms(c).mill?.shipment||(c.personnel?.trips??[]).some(t=>t.kind==='company'))return true
    if(firms(c).mill?.stock.some(s=>s.network)||firms(c).mill?.products.some(s=>s.network))return true
  }
  return false
}
export function sellFirm(c,id){
  const f=firms(c)[id],a=FIRMS[id]
  if(!f||obligations(c,id)||c.recovery)return false
  const price=Math.floor(a.price*7/10)
  if(f.cash)transfer(c,f,f.cash,'Закрытие кассы')
  for(const stock of f.stock){
    if(stock.kind==='ore'){
      c.minerals.push({id:stock.id,kind:'scheelite',type:'mineral',name:'Шеелит',quantity:4,volume:4,
        price:35,source:'Артель Y5',cost:stock.cost})
    }else c.industry.store.push(stock)
  }
  postFinance(c,price,'Продажа доли · '+a.name,{category:'Имущество',profit:price-a.price})
  delete firms(c)[id]
  return true
}
function upgrade(c,f,key,automatic=false){
  const amount=UPGRADES[key]
  if(!positive(amount)||f[key]||key==='network'&&!f.control||!automatic&&c.credits<amount)return false
  if(automatic){
    if(f.cash-f.reserve<amount||f.limit<amount)return false
    f.cash-=amount
    f.limit-=amount
    record(c,f,'Переоснащение из кассы',0,{detail:key+' · '+amount+' CR'})
  }else postFinance(c,-amount,'Модернизация · '+FIRMS[f.id].name,{category:'Имущество',profit:0})
  f[key]=true
  return true
}
export function manage(c,id,action,value){
  const f=firms(c)[id]
  if(!f||c.recovery)return false
  switch(action){
    case 'deposit':return positive(value)&&transfer(c,f,-value,'Пополнение кассы')
    case 'collect':return transfer(c,f,distributable(f),'Вывод прибыли')
    case 'upgrade':return upgrade(c,f,value)
    case 'sell':return sellFirm(c,id)
    case 'pause':f.paused=!f.paused;break
    case 'specialist':if(!Object.hasOwn(SPECIALISTS,value))return false;f.specialist=value;break
    case 'reserve':case 'minimum':case 'detour':
      if(!f.control||!nonnegative(value))return false
      f[action]=value;break
    case 'mode':if(!['save','dividend'].includes(value))return false;f.mode=value;break
    case 'reinvest':
      if(!positive(UPGRADES[value?.key])||!positive(value.limit)||f[value.key]||value.limit<UPGRADES[value.key])return false
      f.mode='invest';f.target=value.key;f.limit=value.limit;break
    case 'supply':
      if(!['mill','mine'].includes(id)||!['contract','hold','network','personal','fleet'].includes(value)||
        f.shipment||value==='network'&&!f.network)return false
      f.supply=value
      if(id==='mill'&&firms(c).mine&&['network','personal','fleet'].includes(value))firms(c).mine.supply='hold'
      break
    case 'local':
      if(!['hub','sort','yard','mail'].includes(id))return false
      f.local=!f.local;break
    case 'store':{
      if(!at(c,'B2')||id!=='cells')return false
      if(f.stored){
        if(f.stored.volume>freeSpace(c))return false
        c.cargo.push(f.stored);delete f.stored
      }else{
        const item=c.cargo.find(x=>x.type==='trade'&&x.id===value&&!x.book&&!x.sealed&&!x.pinned&&!x.company)
        if(!item)return false
        f.stored=c.cargo.splice(c.cargo.indexOf(item),1)[0]
      }
      break
    }
    case 'take':{
      if(!at(c,FIRMS[id].port)||!f.stock.length||!['sort','repair'].includes(id))return false
      const x=f.stock[0]
      if(freeSpace(c)<x.volume)return false
      c.cargo.push(f.stock.shift());break
    }
    case 'parts':
      if(id!=='repair'||!at(c,'B2')||c.credits<50||f.stock.length>=capacity(f))return false
      f.stock.push(lot(c,'parts',1,50))
      postFinance(c,-50,'Запчасти по себестоимости',{category:'Торговля',profit:0})
      break
    case 'recycle':{
      if(!at(c,'B3')||id!=='sort'||f.stock.length>=capacity(f)||f.cash<20)return false
      const x=c.cargo.find(x=>x.id===value&&x.type==='scrap'&&!x.locked&&!x.marked&&!x.pinned&&!x.quest)
      if(!x)return false
      x.volume-=x.volume/x.quantity
      if(!--x.quantity)c.cargo.splice(c.cargo.indexOf(x),1)
      f.stock.push(lot(c,'parts',1,20))
      f.cash-=20;record(c,f,'Разбор утиля',0,{detail:'20 CR в себестоимость'})
      break
    }
    default:return false
  }
  return true
}

function ready(c,fee){
  const {mine,mill}=firms(c)
  return !!(mill&&mine&&mine.stock.length&&!mill.shipment&&mill.stock.length<capacity(mill)&&
    mill.cash>=140+fee&&!mill.paused)
}
export const canFreight=c=>!!c.industry&&ready(c,12)
function dispatch(c,mode,fee){
  if(!ready(c,fee))return null
  const {mine,mill}=firms(c)
  const raw=mine.stock.shift()
  mine.cash+=140
  mill.cash-=140+fee
  record(c,mine,'Внутренняя отгрузка',140,{lot:raw.id,transfer:true})
  record(c,mill,'Получено от артели',-140,{lot:raw.id,transfer:true})
  if(fee)record(c,mill,'Доставка руды',0,{lot:raw.id,detail:'Вложено в партию · '+fee+' CR'})
  mill.shipment={raw,mode,fee,stage:'На погрузке'}
  return raw.id
}
export function startFreight(c){
  return dispatch(c,'fleet',12)
}
export function pickupFreight(c,id){
  const shipment=firms(c).mill?.shipment
  if(!shipment||shipment.raw.id!==id||shipment.stage!=='На погрузке')return false
  shipment.stage='В пути'
  return true
}
export function deliverFreight(c,id){
  const mill=firms(c).mill,s=mill?.shipment
  if(!s||s.raw.id!==id||s.stage!=='В пути'||mill.stock.length>=capacity(mill))return false
  if(s.mode==='personal'){
    const k=c.cargo.findIndex(x=>x.id===id&&x.company==='mill')
    if(!at(c,'B3')||k<0)return false
    c.cargo.splice(k,1)
  }
  mill.stock.push({...s.raw,network:true,fee:s.fee})
  delete mill.shipment
  return true
}
export function loadPersonal(game){
  const c=game.campaign
  if(!game.atMine||c.docked||freeSpace(c)<4||game.mining?.reserved)return false
  const id=dispatch(c,'personal',0)
  if(!id)return false
  pickupFreight(c,id)
  c.cargo.push({...firms(c).mill.shipment.raw,company:'mill',sealed:'B3'})
  return true
}
function processProduct(c,f){
  const output=f.products[0]
  if(!output||f.minimum>60||c.industry.stock.B4.alloy+reserved(c,'B4','alloy')>75)return false
  addStock(c,'B4','alloy',5,output.id)
  f.products.shift()
  f.cash+=300
  // The carrier and the mine already paid for the input. Their cost
  // becomes a realised expense only when this particular output sells.
  if(output.network)record(c,firms(c).mine,'Себестоимость руды',-output.rawCost,{lot:output.parent})
  record(c,f,'Договор · Сплав ×5',300-output.cost+(output.network?140:0),
    {lot:output.id,port:'B4',detail:'Выручка 300 CR · затраты цеха '+output.cost+' CR'})
  return true
}
function payOwners(c,f){
  if(f.mode==='dividend'&&distributable(f)>0)transfer(c,f,distributable(f),'Дивиденды')
  if(f.mode==='invest'&&upgrade(c,f,f.target,true))f.mode='save'
}
function shift(c,f){
  const a=FIRMS[f.id]
  f.shift++
  f.next+=300
  let gross=a.gross,expense=a.expense
  const adjust=payroll(f)-(f.power?15:0)
  const stop=reason=>{
    if(f.status!==reason)c.industry.alert=a.name+' · '+reason
    f.status=reason
    f.history.push({shift:f.shift,gross:0,expense:0,profit:0,status:reason})
  }
  if(f.paused)return stop('На паузе')
  if(f.busy){f.busy=false;return stop('Собственный буксир занят')}
  if(f.stored)return stop('Ячейка занята')
  if(f.id==='mill'){
    if(f.products.length){
      if(!processProduct(c,f))return stop(f.minimum>60?'Ставка ниже порога':'Склад B4 заполнен')
      f.history.push({shift:f.shift,gross:300,expense:0,profit:300})
      f.status='Отгружено на B4'
      payOwners(c,f)
      return
    }
    if(!f.stock.length&&f.supply!=='contract')return stop(f.shipment?'Сырьё в пути':'Нет шеелита')
    const own=f.stock[0],fee=own?.fee??20
    const cost=40+adjust+(own?0:160)
    if(cost>f.cash)return stop('Не хватает '+(cost-f.cash)+' CR')
    const raw=own?f.stock.shift():lot(c,'ore',4,140,'Y5')
    f.cash-=cost
    record(c,f,'Плавка · '+raw.id,0,{lot:raw.id,detail:'Вложено в партию · '+cost+' CR'})
    f.products.push({...lot(c,'alloy',5,40+adjust+140+fee,'B3'),parent:raw.id,network:!!own,rawCost:raw.cost})
    gross=processProduct(c,f)?300:0
    expense=140+fee+40+adjust
  }else{
    if(f.id==='mail'&&f.local&&!c.life?.event)gross+=20
    if(f.id==='lab'&&c.industry.survey.discovered)gross+=30
    if(f.id==='hub'&&f.local)gross-=10
    if(f.id==='yard'&&f.local)gross-=12
    if(f.id==='sort'&&f.local){
      if(f.stock.length>=capacity(f))return stop('Склад заполнен')
      gross=0
    }
    if(f.id==='mine'&&f.supply!=='contract'){
      if(f.stock.length>=capacity(f))return stop('Склад заполнен')
      gross=0
    }
    expense+=adjust
    if(f.specialist==='accountant'&&gross>0&&gross<=expense)return stop('Убыточный договор')
    if(a.capital&&expense>f.cash)return stop('Не хватает '+(expense-f.cash)+' CR')
    if(f.minimum>gross&&gross>0)return stop('Ставка ниже порога')
    if(f.id==='garden'){
      if(!c.industry.stock.B1.glass||!c.industry.stock.B1.wrap){
        if(f.specialist!=='engineer')return stop('Нужны стекло и упаковка')
        expense+=12
        if(f.cash<expense)return stop('Не хватает '+(expense-f.cash)+' CR')
      }else{
        addStock(c,'B1','glass',-1);addStock(c,'B1','wrap',-1)
      }
    }
    if(f.id==='mine'&&!gross)f.stock.push(lot(c,'ore',4,expense,'Y5'))
    if(f.id==='sort'){
      if(!gross)f.stock.push(lot(c,'parts',1,0,'B3'))
      else addStock(c,'B2','parts',1)
    }
    f.cash+=gross-expense
    record(c,f,a.name+' · смена '+f.shift,f.id==='mine'&&!gross?0:gross-expense,{detail:gross+' − '+expense+' CR'})
  }
  f.status=gross?'Договор исполнен':'Продукция на складе'
  f.history.push({shift:f.shift,gross,expense,profit:gross-expense})
  payOwners(c,f)
}
export function stepCompanies(c,patrol=false){
  const i=c.industry,all=firms(c),{mill,hub,yard}=all
  const cargo=mill?.shipment
  if(cargo?.mode==='network'&&cargo.arrival<=i.time){
    if(patrol&&!cargo.delay){
      cargo.delay=true
      if(mill.detour>=8&&mill.cash>=8){
        mill.cash-=8
        record(c,mill,'Обход патруля',-8)
      }else{cargo.arrival+=60;i.alert='Задержка руды · 60 с'}
    }
    if(cargo.arrival<=i.time&&!deliverFreight(c,cargo.raw.id))cargo.arrival=i.time+60
  }
  for(const f of Object.values(all))if(f.next<=i.time+1e-7){
    shift(c,f)
    if(f.history.length>6)f.history.shift()
  }
  if(mill?.supply==='network'&&!mill.paused&&!mill.shipment){
    const fee=Math.max(0,20-(hub?.local?6:0)-(yard?.local?8:0)-(mill.specialist==='logistics'?10:0))
    const id=dispatch(c,'network',fee)
    if(id){pickupFreight(c,id);mill.shipment.arrival=i.time+180}
  }
}
