import {axes,sectors,intersection,circuit,optics,mod,spin,phaseGap,shadows,targetShadow,voxels,messages,destinations} from './puzzles.js'

const path=(d,active=true,dash='')=>`<path d="${d}" class="${active?'live':'dim'}" stroke-dasharray="${dash}"/>`
const text=(x,y,s,color='')=>`<text x="${x}" y="${y}" class="${color}">${s}</text>`
const circle=(x,y,r,lit=true)=>`<circle cx="${x}" cy="${y}" r="${r}" class="${lit?'live':'dim'}"/>`
const wrap=html=>`<svg class="ar-screen" viewBox="0 0 480 228" aria-hidden="true">
 <defs><pattern id="ar-grid" width="20" height="20" patternUnits="userSpaceOnUse">
 <path d="M0 20V0H20" stroke="#96baff" stroke-width=".5" opacity=".21"/></pattern>
 <pattern id="ar-stripe" width="5" height="5" patternUnits="userSpaceOnUse">
 <path d="M0 0L5 5" stroke="#ff85be" stroke-width="2"/></pattern></defs>
 <rect width="480" height="228" fill="url(#ar-grid)"/>
 <path d="M0 19V0H19 M461 0H480V19 M0 209V228H19 M461 228H480V209" stroke="#ce8dff" stroke-width="3"/>
 ${html}</svg>`
const hit=(x,y,a,w=50,h=w)=>`<rect class="ar-hit" data-hit="${a}" x="${x-w/2}" y="${y-h/2}" width="${w}" height="${h}" rx="7"/>`
const labels=['А','Б','В','Г','Д']
const symbols=['△','＋','◇']
const radial=(r,t)=>[240+r*Math.sin(t*Math.PI/6),112-r*Math.cos(t*Math.PI/6)]
function rings(s,alt){
  let html=''
  for(const [n,r] of [65,93].entries()){
    html+=circle(240,112,r,false)
    for(let i=0;i<12;i++)html+=path('M'+radial(r-4,i)+'L'+radial(r+4,i),false)
    for(let i=2;i>=0;i--){
      const t=mod((s.time+i)*(n?spin(alt):s.rate)+(n?0:s.phase))
      const [x,y]=radial(r,t)
      html+=`<g opacity="${[1,.52,.25][i]}">${path('M'+radial(34,t)+'L'+[x,y],true,i?'4 6':'')}${circle(x,y,i?4:9)}</g>`
    }
  }
  return html+text(240,119,Math.min(3,s.aligned)+' / 3','big')+text(59,47,'Внешняя')+
    text(59,72,(alt?'−':'+')+'1','big')+text(418,47,'Внутри')+text(418,72,String(s.rate),'big')+
    text(63,174,'Сдвиг')+text(63,195,phaseGap(s,alt)+' / 12')+text(415,174,'Шаг')+text(415,195,s.time)
}
function fragment(s,alt){
  const cube=voxels(s).sort((a,b)=>a[0]+a[2]-a[1]-(b[0]+b[2]-b[1]))
  const block=cube.map(([x,y,z])=>{
    const a=65+(x-z)*24,b=71+(x+z)*10+y*23
    return `<g transform="translate(${a} ${b})" stroke="#a2f5ff" stroke-width="1">
    <path d="M0 0l24 10 0 23-24-10Z" fill="#23668c"/>
    <path d="M24 10l24-10 0 23-24 10Z" fill="#142959"/>
    <path d="M0 0l24-10 24 10-24 10Z" fill="#6fceee"/></g>`
  }).join('')
  let html=block+text(90,38,'Фрагмент '+labels[s.piece])
  const target=targetShadow(alt)
  shadows(s).forEach((mask,i)=>{
    const x=200+i*145
    html+=text(x+50,38,i?'Сверху':'Спереди')
    for(let j=0;j<9;j++){
      const part=mask>>j&1,needs=target[i]>>j&1
      const fill=part?needs?'#47edee':'#ff4d98':needs?'url(#ar-stripe)':'#1a2849'
      html+=`<rect x="${x+34*(j%3)}" y="${61+34*Math.floor(j/3)}" width="30" height="30" fill="${fill}"/>`
      if(part&&!needs)html+=text(x+15+34*(j%3),82+34*Math.floor(j/3),'×','big')
    }
    html+=text(x+50,193,mask===target[i]?'Совпало':'Расхождение',mask===target[i]?'ok':'bad')
  })
  return html
}
export function board(p,s){
  const {alt}=p
  let html='',moves=[]
  switch(p.id){
    case 'P1':{
      const c=circuit(s)
      html=text(65,185,'Генератор')+text(74,40,c.load+' / 4',c.load>4?'bad':'big')+
        path('M56 148H138')+circle(52,148,11)+
        `<g transform="rotate(${90*s.elbow} 155 148)">${path('M138 148H155V130',!s.elbow)}</g>`+
        path('M155 130V75H202',!s.elbow)+path(s.rail?'M220 57V93':'M202 75H238',c.rail)+
        path('M238 75H286V163H329',c.rail)+path('M286 75V37H376',c.gate)+
        path('M286 99H376',c.spot)+path('M355 163H376',c.archive)+
        path(s.bridge?'M329 163H355':'M329 193H355',c.archive,'4 3')
      ;[c.gate,c.spot,c.archive].forEach((on,i)=>{
        const y=[37,99,163][i]
        html+=circle(376,y,6,on)+text(426,y+5,['Шлюз 2','Фара 1','Архив 2'][i],on?'ok':'')
      })
      moves=['Угол ↻','Линия ↻','Перемычка','Ветка · '+['Шлюз','Обе','Фара'][s.branch]]
      if(alt)moves.push('Обход')
      html+=hit(155,148,0)+hit(220,75,alt?4:1)+hit(342,178,2,54,64)+hit(376,65,3,178,100)
      break
    }
    case 'P2':{
      const c=optics(s,alt)
      const y=alt?171:54
      html=circle(240,114,103,false)+circle(240,114,92,false)+path('M34 111H138',s.main)+
        path('M34 111L126 187H381',s.ghost,'5 7')+circle(390,187,8,c.ghost)+circle(390,187,14,c.ghost)+
        path('M138 111L'+(c.across?'295 '+y:s.first?'218 212':'212 18'),s.main)+
        path('M295 '+y+'L'+(c.hit?'395 105':s.second?'399 44':'352 210'),c.across)+
        path('M395 93L407 114H383Z',c.hit)+text(431,110,'Цель')+text(42,91,'Маяк')+
        text(145,80,'I','caption')+text(295,y-24,'II','caption')+text(236,211,alt?'Запасной контур':'Купол 01','caption')
      ;[[138,111,s.first],[295,y,s.second]].forEach(([x,y,n])=>{
        html+=`<path stroke="#fcb9ff" stroke-width="6" d="M${x-17} ${y}h34" transform="rotate(${(n-1)*44+25} ${x} ${y})"/>`
      })
      html+=path('M80 99v24',s.main)+path('M66 150l17 -21',s.ghost)+
        hit(138,111,0,62)+hit(295,y,1,62)+hit(80,107,2,42,34)+hit(73,148,3,42,36)
      moves=['Зеркало I ↻','Зеркало II ↻','Шторка А · '+(s.main?'откр.':'закр.'),'Шторка Б · '+(s.ghost?'откр.':'закр.')]
      break
    }
    case 'P3':{
      let targets=''
      axes.forEach(([[x,y],[u,v]],i)=>{
        const a=Math.atan2(v-y,u-x)*180/Math.PI
        const len=Math.hypot(u-x,v-y)
        html+=`<g transform="translate(${x} ${y}) rotate(${a})">
        <path d="M-7 -10H${i===2?'12l5 8 7 -8H':''}${len-14}L${len+8} 0 ${len-14} 10H-7L0 0Z" fill="#396185" stroke="#8ddcff"/>
        ${path('M0 0H'+len,false)}
        ${s.lines[i]?path('M0 0H'+s.lines[i]*410,true,'6 5'):''}</g>`+
          text(x-19,y-10,labels[i]+'•','caption')+
          `<g transform="translate(${u+16} ${v-8}) rotate(${a})">${text(0,5,'▸','caption')}</g>`
        if(s.pin===i*2)html+=circle(x,y,16)
        if(s.pin===i*2+1)html+=circle(u,v,16)
        targets+=hit(x,y,i*2,42,36)+hit(u,v,i*2+1,42,34)
        moves.push(labels[i]+' • корма',labels[i]+' ▸ нос')
      })
      const cross=intersection(s)
      if(cross)html+=circle(...cross,21)
      if(s.photo)html+=path('M461 168L280 122',true,'13 9')+text(397,205,'Старый след')
      sectors(alt).forEach(([x,y],i)=>{
        html+=`<circle cx="${x}" cy="${y}" r="12" fill="#091a33"/>`+circle(x,y,13,s.area===i)+text(x,y+5,i+1)
        targets+=hit(x,y,6+i,34)
        moves.push('Квадрат '+(i+1))
      })
      if(p.solved)html+='<path fill="#7cfdf0" stroke="#FFF" d="M216 91L235 79L257 82L273 92L260 101L234 103Z"/>'+text(242,68,'314-К','ok')
      html+=targets
      moves.push('Архивный кадр','Стереть оси')
      break
    }
    case 'P4':
      html=text(240,27,'Задержка   +'+(alt?2:1)+'   /   6 долей')
      symbols.forEach((sign,j)=>{
        html+=text(46,71+j*53,sign,'big')
        for(let i=0;i<6;i++){
          const on=j?((j===1?s.mid:s.bottom)>>i)&1:i%3===0
          const x=108+i*61
          html+=`<g data-beat="${i}">${circle(x,65+j*53,20,on)}${text(x,71+j*53,on?sign:'·',on?'ok':'')}</g>`
          if(!j)html+=text(x,211,i+1)
          else html+=hit(x,65+j*53,(j-1)*6+i)
          if(j)moves.push(sign+' '+(i+1)+(on?' ✓':''))
        }
      })
      break
    case 'P5':
      html=path('M36 110H260M260 110V44H334M260 110V178H334',false)+text(69,37,'Шаг '+s.step,'big')
      s.queue.forEach((n,i)=>{
        const x=202-i*75
        html+=`<rect x="${x-33}" y="85" width="66" height="50" fill="#102647" stroke="${['#62ffeb','#ffb777','#eea8ff'][n]}"/>`+
          text(x,115,['Стекло','Лом','Архив'][n])
      })
      destinations.forEach((d,i)=>{
        const x=345,y=44+44*i
        html+=path('M260 110L'+x+' '+y,s.route===i)+circle(x,y,6,[s.pocket,s.bin,s.read,s.glass][i])+
          text(409,y+5,i===3&&s.step<(alt?3:4)?'С шага '+(alt?3:4):d,s.route===i?'ok':'')+hit(398,y,i,152,42)
      })
      html+=text(119,186,s.pocket?'Карман · стекло':'Карман свободен')
      moves=[...destinations,'Шаг →']
      break
    case 'P6':html=rings(s,alt)+hit(240,112,4,80,52);moves=['Фаза −','Фаза +','Ход −','Ход +','Шаг →'];break
    case 'P7':html=fragment(s,alt)+hit(91,115,0,157,190);moves=['Деталь →','Ось X ↻','Ось Y ↻',s.locked?'Снять фиксацию':'Фиксировать вид'];break
    case 'P8':
      html=text(240,47,'ЭХО    /    БОРТОВОЙ КАНАЛ')+path('M44 113H306',false)
      const extra=s.order.length>4
      for(let i=0;i<=(extra?5:4);i++){
        const repeat=i===(extra?5:4),n=repeat?s.duplicate:s.order[i]
        const x=repeat?430:44+(extra?71:82)*i
        html+=circle(x,113,29,n>=0)+text(x,119,labels[n]??'·','big')+
          text(x,177,repeat?'Повтор':i===4?'Лишнее':i+1,i===4&&!repeat?'bad':'')
        if(n>=0||repeat)html+=hit(x,113,n>=0?n:5,66)
      }
      moves=(alt?[4,3,1,0,2]:[1,4,0,3,2]).map(i=>({a:i,label:labels[i]+'  '+messages[i].join('  /  ')}))
      moves.push({a:5,label:'Последнее → Повтор'})
      break
  }
  return {html:wrap(html),moves:moves.map((m,i)=>typeof m==='string'?{label:m,a:i}:m)}
}
