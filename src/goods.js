// Free-market lots have their own identifiers, even for identical goods.
// Joining two lots would lose both provenance and the cost of a partial sale.
export const GOODS=Object.fromEntries([
  ['glass','Техническое стекло',1,50,[0,40,80,40],[-4,0,6,-2]],
  ['optics','Оптика',1,90,[80,40,20,0],[6,-1,-1,-4]],
  ['parts','Запчасти',2,80,[10,72,40,40],[-3,5,-2,0]],
  ['wrap','Упаковка',2,40,[40,8,40,72],[0,-4,-2,6]],
  ['alloy','Сплав',1,60,[40,40,64,40],[0,-1,5,-4]],
  ['kit','Заверенный комплект',2,450],
  ['exchanger','Теплообменник',1,0],
  ['sink','Теплоотвод II в таре',1,270],
  ['sensors','Датчики под пломбой',1,0],
  ['ore','Шеелит артели',1,35]
].map(([kind,name,size,price,stock,change])=>[kind,{kind,name,size,price,stock,change}]))
export const COMMODITIES=Object.values(GOODS).filter(o=>o.stock)
export function validGoods(x){
  const good=Object.hasOwn(GOODS,x?.kind)&&GOODS[x.kind]
  return x?.type==='trade'&&!!good&&typeof x.id==='string'&&x.id.length>0&&
    x.name===good.name&&x.price===good.price&&typeof x.source==='string'&&
    Number.isSafeInteger(x.quantity)&&x.quantity>0&&x.quantity<=96&&x.volume===x.quantity*good.size&&
    Number.isSafeInteger(x.cost)&&x.cost>=0&&(!x.units||Array.isArray(x.units)&&x.units.length===x.quantity&&
      x.units.every(n=>Number.isSafeInteger(n)&&n>=0)&&x.units.reduce((s,n)=>s+n,0)===x.cost)
}
