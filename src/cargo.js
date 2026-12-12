export const CARGO_CAPACITY=24
export const MINERALS={
  scheelite:{kind:'scheelite',name:'Шеелит',price:35,color:'#fff2b4'},
  tantalite:{kind:'tantalite',name:'Танталит',price:55,color:'#ffa547'},
  sperrylite:{kind:'sperrylite',name:'Сперрилит',price:85,color:'#c9dcff'},
  atlas:{kind:'atlas',name:'Кристалл «Атлас»',price:120,color:'#39ffdb'}
}

export function cargoUsed(campaign){
  return campaign.cargo.reduce((sum,item)=>sum+item.volume,0)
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
    const ore=item.type==='mineral'
    const key=ore?item.kind:item.id
    const row=rows.get(key)??{key,item,quantity:0,volume:0,sources:new Set()}
    row.sources.add(item.source)
    row.quantity+=ore?item.quantity:1
    row.volume+=item.volume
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
  if(!row||row.quantity<count)return null
  let item=row.item
  if(item.type!=='mineral')campaign.cargo.splice(campaign.cargo.indexOf(item),1)
  else {
    let remaining=count
    const sources=new Set()
    for(let i=campaign.cargo.length-1;i>=0&&remaining;i--){
      const record=campaign.cargo[i]
      if(record.type!=='mineral'||record.kind!==key)continue
      sources.add(record.source)
      const n=Math.min(remaining,record.quantity)
      remaining-=n
      record.volume=record.quantity-=n
      if(!record.quantity)campaign.cargo.splice(i,1)
    }
    item=mineral('drop-'+(receipt+1),key,count,[...sources].join(' · '))
  }
  recordTransfer(campaign,'jettison',item)
  return item
}
