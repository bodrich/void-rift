export const CARGO_CAPACITY=24
export const MINERALS={
  scheelite:{kind:'scheelite',name:'Шеелит',price:35,color:'#fff2b4'},
  tantalite:{kind:'tantalite',name:'Танталит',price:55,color:'#ffa547'},
  sperrylite:{kind:'sperrylite',name:'Сперрилит',price:85,color:'#c9dcff'},
  atlas:{kind:'atlas',name:'Кристалл «Атлас»',price:120,color:'#39ffdb'}
}

export const SCRAP=Object.fromEntries([
  ['panel','Обгоревшая панель',2,18],['cable','Моток кабеля',1,24],
  ['tank','Пустой баллон',2,32],['glass','Осколок купола',1,28],
  ['shoe','Магнитный башмак',2,56],['log','Кассета бортового журнала',1,70],
  ['radiator','Блок радиатора',4,84],['prism','Навигационная призма',1,95]
].map(([kind,name,size,price])=>[kind,{kind,name,size,price}]))
export const stackable=item=>item.type==='mineral'||item.type==='scrap'
export function scrap(id,kind,quantity,source){
  const {name,price,size}=SCRAP[kind]
  return {id,type:'scrap',kind,name,quantity,price,source,volume:size*quantity}
}
export function validScrap(item){
  const spec=Object.hasOwn(SCRAP,item.kind)&&SCRAP[item.kind]
  return item.type==='scrap'&&!!spec&&spec.name===item.name&&spec.price===item.price&&
    Number.isSafeInteger(item.quantity)&&item.quantity>0&&item.volume===spec.size*item.quantity&&
    typeof item.source==='string'
}
export const locked=item=>!!(item.type==='trade'||item.quest||item.locked||item.origin==='starter')
export const unitSize=item=>item.volume/(item.quantity??1)
export const keyOf=item=>stackable(item)?item.kind:item.id

// Keep the physical lot IDs for marked stacks. Subsequent pickups of the
// same mineral must never silently expand a pilot's sale order.
export function selectLots(c,key,n,onlyMarked=false,list){
  if(!Number.isSafeInteger(n)||n<1||list&&!['cargo','minerals'].includes(list))return []
  const result=[]
  for(const item of c[list??'cargo']){
    if(keyOf(item)!==key||locked(item))continue
    const quantity=Math.min(n,onlyMarked?(item.marked??0):(item.quantity??1))
    if(quantity>0)result.push(list?{list,id:item.id,quantity}:{id:item.id,quantity})
    n-=quantity
    if(!n)break
  }
  return n&&!onlyMarked?[]:result
}
export function markLots(c,key,n){
  const amounts=new Map(selectLots(c,key,n).map(r=>[r.id,r.quantity]))
  if(n!==0&&!amounts.size)return
  for(const item of c.cargo)if(keyOf(item)===key){
    if(amounts.has(item.id))item.marked=amounts.get(item.id)
    else delete item.marked
  }
}

export function cargoUsed(campaign){
  return campaign.cargo.reduce((sum,item)=>sum+item.volume,(campaign.quests?.reserved??0)+(campaign.extras?.reserved??0)+(campaign.life?.event?.boxes??0))
}

export function mineral(id,kind,quantity,source){
  const {name,price}=MINERALS[kind]
  return {id,type:'mineral',kind,name,quantity,price,source,volume:quantity}
}

// The manifest groups minerals for display. Their actual records retain the
// original rock and section until the pilot explicitly splits a stack.
export function manifest(campaign){
  const rows=new Map()
  for(const item of campaign.cargo){
    const ore=stackable(item)
    const key=keyOf(item)
    const row=rows.get(key)??{key,item,quantity:0,volume:0,marked:0,available:0,sources:new Set()}
    row.sources.add(item.source)
    row.quantity+=(ore||item.type==='trade')?item.quantity:1
    row.volume+=item.volume
    if(!locked(item)){
      row.marked+=item.marked??0
      row.available+=item.quantity??1
    }
    rows.set(key,row)
  }
  return [...rows.values()]
}

export function recordTransfer(campaign,action,item){
  const id=(campaign.transfer?.id??0)+1
  campaign.transfer={id,action,itemId:item.id}
}

// No inventory change until a free point has been found and the requested
// quantity is available in full. The UI passes its original receipt number.
export function removeCargo(campaign,key,count,receipt){
  if(receipt!==(campaign.transfer?.id??0)||!Number.isSafeInteger(count)||count<1)return null
  const row=manifest(campaign).find(r=>r.key===key)
  if(!row||row.available<count)return null
  let item=row.item
  if(!stackable(item)){campaign.cargo.splice(campaign.cargo.indexOf(item),1);delete item.marked}
  else {
    let remaining=count
    const sources=new Set()
    for(let i=campaign.cargo.length-1;i>=0&&remaining;i--){
      const record=campaign.cargo[i]
      if(!stackable(record)||record.kind!==key||locked(record))continue
      sources.add(record.source)
      const n=Math.min(remaining,record.quantity)
      remaining-=n
      record.volume-=unitSize(record)*n
      record.quantity-=n
      if(record.marked>record.quantity)record.marked=record.quantity
      if(!record.quantity)campaign.cargo.splice(i,1)
    }
    if(sources.size===1&&item.quantity===0&&row.quantity===count&&count===1){
      item={...item,quantity:1,volume:SCRAP[key]?.size??1}
      delete item.marked
    }else item=(SCRAP[key]?scrap:mineral)('drop-'+(receipt+1),key,count,[...sources].join(' · '))
  }
  recordTransfer(campaign,'jettison',item)
  return item
}
