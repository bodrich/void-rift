// Keep raw frame times alongside an event-aligned plot; match independent
// browser runs by resolution, scene and trial, never by frame number.
import {readFile,writeFile,readdir} from 'node:fs/promises'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'

const dir=resolve(process.env.OUTPUT||'docs/qa40-48/benchmark')
const rows=[]
for(const name of (await readdir(dir)).sort()){
  if(!/^(combat|route)-(720|1080)-[AB]\d+.json$/.test(name))continue
  const r=JSON.parse(await readFile(resolve(dir,name)))
  assert.equal(name,r.id+'.json')
  assert.ok(r.ok&&!r.errors.length&&r.dpr===1)
  assert.equal(r.intervals.length,r.frames)
  assert.deepEqual(r.buffer,[r.width,r.height])
  assert.ok(r.tracing&&r.samples===4&&r.type===1016&&!r.error&&r.seconds===30&&!r.late.length)
  rows.push(r)
}
const revisions=['A','B'].map(version=>{
  const hashes=new Set(rows.filter(r=>r.revision===version).map(r=>r.hash))
  assert.equal(hashes.size,1,'inconsistent build for '+version)
  return [...hashes][0]
})
assert.notEqual(...revisions)
assert.equal(new Set(rows.map(r=>[r.device,r.version,r.seed].join('/'))).size,1)
const fmt=n=>Number.isFinite(Number(n))?String(n).replace('.',','):String(n)
const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)]
const peak=(set,fn)=>Math.max(...set.map(fn))
const table=['| Сцена · размер | Серия | Медиана | p95 | p99 | Худший | Вызовы, медиана / пик | Частицы | Объёмы | Программы | Геометрии / текстуры | JS, МиБ |',
  '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|']
const panel=[],findings=[]
const timeline=(list,h,combat)=>{
  const x=t=>94+35*t
  const ceiling=Math.max(50,Math.ceil(peak(list,r=>r.elapsedMS[2])/25)*25)
  const y=ms=>164-126*ms/ceiling
  const s=['<rect width="1190" height="198" rx="10" fill="#14233b"/>']
  const text=(x,y,v,color='#cedced',font=12)=>s.push('<text x="'+x+'" y="'+y+'" fill="'+color+'" font-size="'+font+'">'+v+'</text>')
  const line=(x,y,u,v,c='#354761',d='')=>s.push('<path stroke="'+c+'" '+d+' d="M'+x+','+y+'L'+u+','+v+'"/>')
  text(18,23,(combat?'Бой':'Маршрут')+' · '+h+'p','#fff',16)
  text(519,23,'А    До 45','#ffb96a',14)
  text(661,23,'Б    После 48','#56e2ef',14)
  text(940,23,'Максимум за каждые 100 мс')
  for(let j=0;j<=4;j++){
    const v=j*ceiling/4
    text(17,y(v)+4,fmt(+v.toFixed(1))+' мс')
    line(x(0),y(v),x(30),y(v))
  }
  for(let j=0;j<=30;j+=5){
    text(x(j)-6,184,j+' с')
    line(x(j),38,x(j),164)
  }
  const marks=combat?Array.from({length:6},(_,k)=>[.43,.6,1.24,1.67,2.21,2.56,3.31,3.74,4.21].map(t=>[5*k+t,t===2.21||t===2.56])).flat():
    [10.5,10.68,11.62,12.34,13.05].map(t=>[t,t===13.05])
  for(const [t,kill] of marks)line(x(t),37,x(t),164,kill?'#ff718f':'#72829b','stroke-dasharray="3 4"')
  for(const rev of ['A','B']){
    const data=new Array(300).fill(0)
    for(const r of list.filter(r=>r.revision===rev)){
      let t=0
      for(const dt of r.intervals){
        const index=Math.min(data.length-1,Math.floor(t/100))
        data[index]=Math.max(dt,data[index])
        t+=dt
      }
    }
    const points=data.map((n,i)=>x((i+.5)/10).toFixed(1)+','+y(n).toFixed(1)).join(' ')
    s.push('<polyline points="'+points+'" fill="none" stroke="'+(rev==='A'?'#ffb96a':'#56e2ef')+'" stroke-width="'+
      (rev==='A'?3.4:1.6)+'" stroke-linejoin="round" opacity=".94"/>')
  }
  return '<g transform="translate(0 '+panel.length*208+')">'+s.join('')+'</g>'
}
for(const scene of ['route','combat'])for(const h of [720,1080]){
  const list=rows.filter(r=>r.scene===scene&&r.height===h)
  if(list.length<6&&process.env.PARTIAL)continue
  assert.ok(list.length>=6&&list.length%2===0)
  const title=(scene==='route'?'Маршрут':'Бой')+' · '+h+'p'
  panel.push(timeline(list,h,scene==='combat'))
  const p95=[]
  for(const version of ['A','B']){
    const set=list.filter(r=>r.revision===version)
    assert.equal(set.length,list.length/2)
    for(let k=1;k<=set.length;k++)assert.ok(set.some(r=>r.id.endsWith('-'+version+k)))
    const med=fn=>median(set.map(fn)),max=fn=>peak(set,fn)
    const runs=set.map(r=>'['+r.id.split('-').at(-1)+']('+r.id+'.json)').join(' ')
    p95.push(med(r=>r.elapsedMS[1]))
    table.push('| '+[title,runs,med(r=>r.elapsedMS[0]),p95.at(-1),med(r=>r.p99MS),max(r=>r.elapsedMS[2]),
      med(r=>r.frameStats[0][1])+' / '+max(r=>r.frameStats[0][3]),max(r=>r.frameStats[2][3]),
      max(r=>r.frameStats[3][3]),max(r=>r.last.programs),max(r=>r.last.geometries)+' / '+max(r=>r.last.textures),
      Math.ceil(max(r=>r.maxHeap)/1048576)].map(fmt).join(' | ')+' |')
  }
  const delta=(p95[1]/p95[0]-1)*100
  findings.push('| '+title+' | '+p95.map(fmt).join(' | ')+' | '+fmt(delta.toFixed(2))+' % |')
}
const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1190 '+(panel.length*208)+'" font-family="system-ui, sans-serif">'+panel.join('')+'</svg>'
await writeFile(resolve(dir,'timing.svg'),svg)
const sample=rows.find(r=>typeof r.cpu==='string'&&r.cpu)||rows[0]
const hits=rows.filter(r=>r.scene==='route'&&r.height===1080).map(r=>{
  let elapsed=0
  const frames=r.intervals.map(dt=>{
    const start=elapsed
    elapsed+=dt
    return {start,dt}
  })
  const window=t=>fmt(Math.max(...frames.filter(q=>q.start>=t-2&&q.start<t+160).map(q=>q.dt)))
  return '| '+r.id.split('-').at(-1)+' | '+[10500,10680,11620,12340,13050].map(window).join(' | ')+' |'
}).join('\n')
const details=rows.map(r=>'| ['+r.id+']('+r.id+'.json) | '+[r.frames,r.elapsedMS[0],r.elapsedMS[1],r.p99MS,r.elapsedMS[2]].map(fmt).join(' | ')+
  ' | '+r.runs.map(v=>v.geometries+' / '+v.textures).join(' → ')+' |').join('\n')
const combat=rows.filter(r=>r.scene==='combat').map(r=>{
  let elapsed=0
  const startup=[],action=[]
  for(const dt of r.intervals){
    const segment=elapsed<430?startup:action
    segment.push(dt)
    elapsed+=dt
  }
  return '| '+[r.id,Math.max(...startup),Math.max(...action),action.filter(ms=>ms>34).length,action.length].map(fmt).join(' | ')+' |'
}).join('\n')
const doc=`# Время кадра · 14 декабря 2026

На ${sample.cpu} работал Chrome ${sample.version} с Metal через ANGLE. Выбраны 4× MSAA, плавающая точка RGBA16F, трассировка и DPR 1. Во всех ${rows.length} сериях проверен фактический размер буфера. Для каждого замера открывался отдельный браузер. После трёх прогревочных кругов записаны 30 секунд интервалов requestAnimationFrame. Это время между кадрами, включая ожидание обновления экрана. Время GPU и полную видеопамять драйвера этот способ не измеряет.

Серия A использует рабочий снимок непосредственно перед графическими изменениями 45, включая уже внесённые на тот момент изменения параллельных этапов. В серии B включены новые модели и эффекты. Тест использует Vite и сохраняет контрольную сумму соответствующего автономного HTML для идентификации снимка.

| Снимок | SHA-256 |
|---|---|
| A | <code>${revisions[0]}</code> |
| B | <code>${revisions[1]}</code> |

| Сценарий | p95 A, мс | p95 B, мс | Изменение |
|---|---:|---:|---:|
${findings.join('\n')}

![Интервалы и моменты событий](timing.svg)

Розовые линии отмечают разломы, серые пунктирные — попадания. Толстая медная линия показывает максимум для исходной версии, тонкая голубая — для новой. При совпадении видны обе. На маршруте смена сцены каждые 5 с, последовательно старт, B2, пробой, G1, B3 и обход десяти участков. В бою 12 кораблей и 18 движущихся снарядов. В каждом отрезке по 5 с удары приходятся на 0,43 / 0,60 / 1,24 / 1,67 / 2,21 / 2,56 / 3,31 / 3,74 / 4,21 с, два разлома на 2,21 и 2,56 с. Повтор задаёт положения и события, стоимость выбора маршрута ИИ измерена [отдельно](../41-42.md).

## Нагрузка

Время дано в миллисекундах. Медианы и перцентили объединены медианой по повторам, худший кадр и пики взяты по всей серии. Счётчик частиц включает отправленные в рендер экземпляры, в том числе свободные места буфера, и осколки. JS — максимум среди ежесекундных отсчётов. Число геометрий, текстур и программ берётся в конце прогона.

${table.join('\n')}

## Окна попаданий на маршруте в Full HD

В каждой ячейке максимальный интервал в мс среди кадров, начатых в течение 160 мс после события. Положение кадра восстановлено по сумме записанных интервалов с допуском 2 мс на округление. Последний столбец соответствует разрушению.

| Прогон | 10,50 с | 10,68 с | 11,62 с | 12,34 с | 13,05 с |
|---|---:|---:|---:|---:|---:|
${hits}

## Старт плотного боя

Первая отметка удара в сценарии приходится на 0,43 с. Здесь кадры разделены по времени начала относительно этой отметки. Порог 34 мс отделяет интервалы длиннее двух обновлений экрана при 60 Гц с запасом на округление. Сводная таблица выше включает весь прогон с первой отметки времени сразу после разреженного прогрева.

| Прогон | До 0,43 с, максимум в мс | С 0,43 с, максимум в мс | Длиннее 34 мс с 0,43 с | Всего с 0,43 с |
|---|---:|---:|---:|---:|
${combat}

## Отдельные прогоны

| Журнал | Кадры | Медиана | p95 | p99 | Худший | Геометрии и текстуры по трём кругам прогрева |
|---|---:|---:|---:|---:|---:|---|
${details}

[Сценарий](../../../scripts/effects-qa.mjs) · [Очередь прогонов](../../../scripts/benchmark-48.mjs) · [Сборка графика](../../../scripts/benchmark-report-48.mjs)
`
await writeFile(resolve(dir,'README.md'),doc)
console.log(findings.join('\n'))
