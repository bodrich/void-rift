import {HULLS,ownShip} from './fleet.js'

export const colors=['Лёд','Титан','Сталь','Графит','Бездна','Кобальт','Лазурь','Аквамарин','Мята','Малахит','Янтарь','Медь','Киноварь','Фуксия','Сирень','Ирис']
export const enamel=['ecf8ff','9eb8cd','506f89','2b3345','111b41','2347ab','419cf4','31e1ed','74f6b9','0b826e','ffbd45','d57336','c92d36','fd3478','bb96ff','6c46c5']
export const lights=['Ледник','Неон','Пульсар','Рассвет','Магма','Аметист','Полынь','Опал','Огни буксира']
const glow=['7aefff','0cf694','fd2fb5','ffc841','ff5832','984bff','a3fa59','f1f7ff','ff971e']
export const emblems=['Нет','Жила','Кольца','Восход','Дельта','Орбита','Полюс']
export const samples={
  'Синяя орбита':[4,0,0,2,1,1,2,0,0],
  'Янтарный пояс':[11,10,3,2,3,1,3,0,1],
  'Тень':[3,15,5,1,2,0,1,14,1],
  'Боковой ход':[9,8,1,3,2,1,4,10,1]
}
export function palette(a){
  const [primary,accent,light,intensity,stripes,wide,emblem,ink,side]=a
  return {version:1,primary,accent,light,intensity,stripes,wide,emblem,ink,side}
}
export function validPaint(p){
  return !p||p.version===1&&Object.entries({primary:16,accent:16,light:9,intensity:4,stripes:4,wide:2,emblem:7,ink:16,side:2})
    .every(([key,n])=>Number.isInteger(p[key])&&p[key]>=0&&p[key]<n)
}
export function normalizeYard(c){
  const yard=c.yard??={favorites:[],compare:[],paints:{},templates:[]}
  const valid=key=>typeof key==='string'&&Object.hasOwn(HULLS,key)&&
    (!HULLS[key].prototypeId||c.personnel?.plans.includes(HULLS[key].prototypeId))
  for(const key of ['favorites','compare']){
    const prior=Array.isArray(yard[key])?yard[key]:[]
    const unique=[...new Set(prior.filter(valid))]
    yard[key]=key==='compare'?unique.slice(0,4):unique
    if(prior.length!==yard[key].length)yard.warning='Список очищен от повторов и недоступных корпусов.'
  }
  if(!yard.compare.includes(yard.reference))yard.reference=yard.compare[0]??null
  for(const p of [...Object.values(yard.paints),...yard.templates]){
    if(!p||validPaint(p))continue
    if(validPaint({...p,emblem:0})){p.emblem=0;yard.warning='Неизвестная эмблема отключена, цвета сохранены.'}
  }
  return yard
}
export function validYard(c){
  if(!c.yard)return true
  const y=normalizeYard(c)
  return Array.isArray(y.templates)&&y.templates.length<=3&&y.templates.every(validPaint)&&
    y.paints&&typeof y.paints==='object'&&!Array.isArray(y.paints)&&
    Object.entries(y.paints).every(([k,v])=>ownShip(c,k)&&validPaint(v))
}
export const paired=(spec,drill)=>!!drill||['delta','arc'].includes(spec.yard?.id)||spec.classId==='corvette'
export function applyPaint(mesh,spec,fit){
  const p=fit.paint
  if(!p||!validPaint(p))return
  const rgb=hex=>[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255)
  const split=paired(spec,fit.drill)
  Object.assign(mesh.material.uniforms,{
    finishMain:{value:rgb(enamel[p.primary])},finishAccent:{value:rgb(enamel[p.accent])},
    finishGlow:{value:[...rgb(glow[p.light]),p.intensity*.58]},
    finishMark:{value:[...rgb(enamel[p.ink]),p.emblem]},
    finishLayout:{value:[p.stripes,p.wide?.184:.086,split?1:0,p.side||split?1:0]}
  })
  mesh.material.defines={...mesh.material.defines,CUSTOM_FINISH:1}
}
