import {gateTarget,epilogue} from './quest-gate.js'
import {board,jobTarget,jobs} from './quest-contracts.js'
import {tripPosition,routes} from './fleet-career.js'
import {BY_ID} from './sector.js'
import {QUESTS} from './quest-catalog.js'
import {current,available} from './quests.js'
import {signalPoint,signalLabel,inAtlas} from './quest-signals.js'
import {distance} from './flight.js'
import {lengthText,risks} from './course.js'

export function mountQuestLayer(chart){
  const btn=document.createElement('button')
  btn.innerHTML='<svg viewBox="-12 -12 24 24"><path d="M0 9L-9 -7H9ZM-2 -4H2L1 1H-1ZM-1 2H1V4H-1Z" fill-rule="evenodd"/></svg>Поручения'
  btn.style.setProperty('--ink','#9bffdf')
  btn.setAttribute('aria-pressed','true')
  btn.onclick=()=>{
    chart.hideQuests=!chart.hideQuests
    btn.setAttribute('aria-pressed',!chart.hideQuests)
    chart.render()
  }
  chart.$('#layers').append(btn)
}
export function questCard(chart,o){
  const g=chart.game,b=g.campaign.quests,button=chart.$('#local-quests')
  button.hidden=true
  if(!o)return
  if(o.type==='gate'&&epilogue(g.campaign)){
    const opened=g.campaign.extras?.gate.proofs.length===14
    chart.$('#detail-text').textContent+='\n'+(opened?'Линия открыта · бесплатный переход':'Обратный адрес · техническая линия')
    button.hidden=false
    button.textContent='Врата · к пульту'
    button.onclick=()=>chart.journal.show(null,'gate')
  }
  if(!inAtlas(g.campaign))return
  if(o.type==='station'&&epilogue(g.campaign)){
    const offers=board(g,o.id)
    chart.$('#detail-text').textContent+='\nКонтракты · '+offers.map(t=>jobs[t.kind][0]+' '+t.amount).join(' / ')
  }
  const fresh=QUESTS.filter(q=>q.n>24&&q.source===o.id&&!b.cases[q.id])
  const steps=available(b).filter(q=>current(g,q.id)?.step.place===o.id||
    q.n<=24&&!b.cases[q.id]&&q.source===o.id)
  const history=QUESTS.filter(q=>b.cases[q.id]?.status==='done'&&
    (q.source===o.id||q.route.match(/[BPYRG]\d+/g)?.includes(o.id)))
  const ids=[...fresh,...steps,...history].map(q=>q.id)
  if(!ids.length)return
  if(fresh.length){
    const coord=signalPoint(o.id),risk=risks(g.player,coord,g.points).map(p=>p.id)
    chart.$('#detail-text').textContent+='\n▽ '+signalLabel(o.id)+' · '+lengthText(distance(g.player,coord))+
      (risk.length?' · Риск '+risk.join(' / '):'')
  }
  button.hidden=false
  button.textContent=[fresh.length&&'Новые здесь · '+fresh.length,steps.length&&'Следующий шаг · '+steps.length,
    history.length&&'История · '+history.length].filter(Boolean).join(' / ')
  button.onclick=()=>chart.journal.show(ids.includes(b.tracked)?b.tracked:null,'local',{ids})
}
export function questLayer(chart,{X,Y,path,ring}){
  const g=chart.game,c=g.campaign,b=c.quests
  let svg=''
  if(!inAtlas(c))return svg
  if(b.cases.Q045?.status==='done'){
    const site=BY_ID.P1,side=b.cases.Q045.choices.support==='left'?1:-1
    const leg={x:site.x+side*14,z:site.z+7}
    svg+=path(site,leg,'#80ffd3','3 6')+path(leg,{x:leg.x+side*6,z:leg.z+13},'#80ffd3','3 6')
  }
  for(const t of c.personnel?.trips??[]){
    const pos=tripPosition(t),points=routes[t.kind].stops.map(id=>BY_ID[id])
    for(let i=1;i<points.length;i++)svg+=path(points[i-1],points[i],'#d797f9','6 5')
    svg+='<circle cx="'+X(pos.x)+'" cy="'+Y(pos.z)+'" r="4" fill="#df9bff"><title>'+pos.state+' · '+pos.leg+'</title></circle>'
  }
  const dest=jobTarget(g),gate=gateTarget(g)
  if(dest)svg+=path(g.player,dest,'#ff957b','5 6')+ring(dest,9,'#ff957b')
  if(gate&&gate.index>0&&gate.index<14)svg+=ring(gate.pos,9,'#98febd')
  if(gate&&gate.index>=1&&gate.index<=10)for(const z of [-30,30])svg+=ring({x:BY_ID.G1.x,z:BY_ID.G1.z+z},5,'#98febd')
  if(!chart.hideQuests){
    const signals=new Set(QUESTS.filter(q=>q.n>24&&!b.cases[q.id]).map(q=>q.source))
    for(const {x,y,o,r} of chart.locations){
      if(!signals.has(o.id))continue
      svg+='<path data-id="'+o.id+'" transform="translate('+(x+r)+' '+(y-r)+')" d="M-5 -4H5L0 5Z" fill="#082e40" stroke="#9bffdf" stroke-width="1.8"/>'
      const pos=signalPoint(o.id)
      if(o===chart.selected&&distance(o,pos)>10)svg+=path(o,pos,'#9bffdf','2 3')+ring(pos,6,'#9bffdf')
    }
  }
  return svg
}
