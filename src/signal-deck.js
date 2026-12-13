import './signals.css'
import {distance,clamp} from './flight.js'
import {pendingOffer,settle,freeSpace} from './patrol-orders.js'
import {dossiers,hasAccess,selectSignal,summon,canSummon,withdraw,signalObjective,polar,sectorAngle,activeGate,stonePositions,gapAngle,sectorGlyphs,arm} from './signals.js'

const diagrams=[
  '<circle r="34" stroke-dasharray="52 19"/><circle r="28" stroke-width="3"/><circle r="12"/>'+
    [0,120,240].map(a=>'<path transform="rotate('+a+')" d="M-3 -11L-5 -32L5 -32L3 -11Z M-9 -37H9"/>').join(''),
  '<path d="M-24 -27H-11L-8 -17V24L-16 33H-24L-29 21V-19Z M24 -27H11L8 -17V24L16 33H24L29 21V-19Z M-8 -8H8V8H-8Z M-22 -19V19 M22 -19V19 M-24 -4H-13 M24 -4H13"/>',
  '<path d="M0 -38L6 -7L0 38L-6 -7Z M-6 4Q-34 -8 -37 -28Q-13 -30 -6 -10Z M6 4Q34 -8 37 -28Q13 -30 6 -10Z M-7 10L-25 29Q-35 16 -28 2Z M7 10L25 29Q35 16 28 2Z"/>'
]
const art=i=>'<svg viewBox="-65 -48 130 96" aria-hidden="true"><g stroke="currentColor" fill="none" stroke-width=".85"><circle opacity=".27" r="42" stroke-dasharray="2 1"/><path opacity=".31" d="M-63 0H63M0 -48V48"/>'+diagrams[i]+'</g></svg>'
const button=(key,title,disabled=false)=>'<button type="button" data-signal="'+key+'"'+(disabled?' disabled':'')+'>'+title+'</button>'
const rounded=value=>Math.round(value*20)+' м'
const badge=n=>'S / 0'+(n+1)

export class SignalDeck{
  constructor({save,view,notice,label}){
    Object.assign(this,{save,view,notice,label})
    this.panel=document.createElement('dialog')
    this.panel.id='large-signals'
    this.panel.setAttribute('aria-label','Крупные сигналы')
    this.hud=document.createElement('div')
    this.hud.id='signal-strip'
    this.pointer=document.createElement('div')
    this.pointer.id='signal-pointer'
    this.pointer.innerHTML='<b>⌃</b><span></span>'
    this.hud.hidden=this.pointer.hidden=true
    document.body.append(this.panel,this.pointer)
    // Keep the objective in the same flow as navigation and alerts so
    // long translations and portrait layouts cannot cover either line.
    const briefing=document.getElementById('briefing')
    if(briefing)briefing.append(this.hud)
    else document.body.append(this.hud)
    this.panel.addEventListener('click',event=>{
      const field=event.target.closest('[data-signal]')
      if(field){event.stopPropagation();this.choose(field.dataset.signal)}
    })
    // Native focus scrolling runs when tabbing, but not when the same
    // focused choice wraps onto a new row during a viewport change.
    new ResizeObserver(()=>this.revealAnswer()).observe(this.panel)
    this.panel.addEventListener('focusin',()=>this.revealAnswer())
    this.panel.oncancel=event=>{event.preventDefault();this.close()}
  }
  revealAnswer(){
    const active=document.activeElement
    if(!this.asking||!this.open||!this.panel.contains(active)||!active.closest('.signal-decisions'))return
    const bounds=this.panel.getBoundingClientRect(),answer=active.getBoundingClientRect()
    const top=this.panel.querySelector('.signal-deadline').getBoundingClientRect().bottom+6
    if(answer.bottom>bounds.bottom-6)this.panel.scrollTop+=answer.bottom-bounds.bottom+6
    else if(answer.top<top)this.panel.scrollTop-=top-answer.top
  }
  get open(){return this.panel.open}
  key(k){return this.label?.(k)??this.game?.key?.(k)??({offer:'1',confirm:'Y',decline:'O',signals:'T'})[k]}
  bind(game){
    this.close()
    this.game=game
    this.hud.hidden=this.pointer.hidden=true
    this.resume=!!game?.signals?.active?.phase
    if(game?.campaign?.docked&&(game.campaign.port??'B2')==='B2')game.campaign.signalAccess=true
  }
  close(){
    this.panel.close()
    this.asking=null
    this.id=null
  }
  show(){
    const game=this.game
    if(!game||game.end)return false
    const g=pendingOffer(game)
    this.asking=g?.watch.offer.id
    const {active:s,won}=game.signals
    const enabled=hasAccess(game.campaign)
    const heading=g?'Запрос прохода':'Крупные сигналы'
    let body=''
    if(g){
      const o=g.watch.offer,space=freeSpace(game),missing=o.count-space
      body='<small class="signal-deadline">'+o.id+' · Срок '+o.time.toFixed(1)+' с · Пауза</small><h3>«Пропустите. Отдам '+o.credits+' CR или кабель»</h3>'+
        '<p>Свободно мест в трюме — '+space+'. За проход вы не получите трофей, зачёт уничтожения и премию за отряд.</p>'+
        '<div class="signal-decisions">'+button('credits','Взять '+o.credits+' CR · '+this.key('confirm'))+
        button('cargo','Кабель ×'+o.count+' · ≈ '+o.count*24+' CR'+(missing>0?' · Нужно ещё '+missing:''),missing>0)+
        button('free','Отпустить бесплатно · '+o.service+' +2')+button('decline','Отказать · '+this.key('decline'))+
        '</div><p>За деньги и груз отношение не меняется. При нарушении договора '+o.service+' снимет 8 очков.</p>'
    }else if(!enabled){
      body='<h3>Нет доступа к каналу</h3><p>Совершите первую стыковку с «Атласом» на B2. Передача добровольная и открыта после финала кампании.</p>'
    }else if(s?.phase||canSummon(game)){
      const d=dossiers[s.id]
      this.id=s.id
      body='<div class="signal-brief">'+art(s.id)+'<div><small>'+badge(s.id)+' · '+(s.practice?'Учебная запись':d.reward+' CR')+
        '</small><h3>'+d.name+'</h3><p>'+d.hints[Math.max(0,s.phase-1)]+'</p><p>'+signalObjective(s,game.player)+'</p></div></div>'+
        '<div class="signal-decisions">'+button(s.phase?'close':'summon',(s.phase?'Продолжить':'Подтвердить вызов')+' · '+this.key('confirm'))+
        button('leave','Отказаться без выплаты')+'</div>'
    }else{
      body='<p>Выберите сигнал, подлетите к маяку и подтвердите вызов. Чтобы уйти, покиньте район на 8 секунд. За повторную встречу выплаты нет.</p><div class="signal-grid">'+
        dossiers.map((d,i)=>{
          const locked=i>won.length,replay=i<won.length
          return '<article class="'+(locked?'locked':'')+'"><small>'+badge(i)+' · '+(locked?'Канал закрыт':replay?'Пройдено':d.reward+' CR')+
            '</small>'+art(i)+'<h3>'+(locked?'Не опознан':d.name)+'</h3>'+
            (locked?'<p>Победите предыдущий корабль.</p>':'<small>'+d.level+'</small><p>'+d.hints.join(' ')+'</p>'+
            (s?.id===i?button('leave','Убрать маяк'):button('mark'+i,replay?'Учебная запись':'Отметить маяк')))+
            '</article>'
        }).join('')+'</div><output></output>'
    }
    this.panel.innerHTML='<div class="signal-shell"><header><h2>'+heading+'</h2>'+button('close','Закрыть · Esc')+'</header>'+body+'</div>'
    if(!this.open)this.panel.showModal()
    this.panel.querySelector('[data-signal=credits], [data-signal=summon], article:not(.locked) button')?.focus()
    return true
  }
  choose(key){
    if(!this.game||!this.open)return
    const game=this.game
    if(key.startsWith('mark')){
      if(!selectSignal(game,Number(key.slice(-1)))){
        this.panel.querySelector('output').textContent='Район занят. Дождитесь освобождения маяка.'
        return
      }
      this.notice?.('Маяк установлен','Вылетите и следуйте бирюзовому указателю.')
    }else if(key==='leave')withdraw(game)
    else if(key==='summon'){
      if(!summon(game))this.notice?.('Район занят','Проверьте направление нового маяка.')
    }else if(key!=='close'&&!settle(game,this.asking,key))return
    this.close()
    if(key!=='close')this.save?.()
  }
  action(key){
    if(!this.game)return false
    if(key==='signals'||key==='offer'&&(pendingOffer(this.game)||canSummon(this.game)))return this.show()
    if(key==='decline'){
      if(this.open){this.choose(this.asking?'decline':'close');return true}
      const g=pendingOffer(this.game)
      if(!g)return false
      const ok=settle(this.game,g.watch.offer.id,'decline')
      if(ok)this.save?.()
      return ok
    }
    if(this.open&&key==='confirm'){
      const active=document.activeElement
      const chosen=active?.dataset.signal
      this.choose(chosen??(this.asking?'credits':'close'))
      return true
    }
    return false
  }
  point(view,goal,name){
    if(!view)return
    const {x,y,behind}=view.project(goal.x,goal.z)
    const cx=view.w*.5,cy=view.h*.5,k=behind?-1:1,dx=(x-cx)*k,dy=(y-cy)*k
    const r=Math.min(1,(cx-54)/Math.max(1,Math.abs(dx)),Math.max(44,cy-122)/Math.max(1,Math.abs(dy)))
    this.pointer.hidden=false
    const left=cx+dx*r,top=cy+dy*r
    const bounds=this.hud.getBoundingClientRect()
    this.pointer.style.left=left+'px'
    this.pointer.style.top=(left<bounds.right+44&&top<bounds.bottom+30?bounds.bottom+30:top)+'px'
    this.pointer.firstElementChild.style.transform='rotate('+Math.atan2(dx,-dy)+'rad)'
    this.pointer.lastElementChild.textContent=name
  }
  update(flying){
    const game=this.game
    this.pointer.hidden=true
    if(!flying||!game||game.end||game.campaign.docked||this.open){
      this.hud.hidden=true
      return
    }
    if(this.resume){this.resume=false;this.show();return}
    const g=pendingOffer(game),s=game.signals.active
    this.hud.hidden=!g&&!s
    if(this.hud.hidden)return
    const view=typeof this.view==='function'?this.view():this.view
    const p=game.player
    let text,caption,progress
    if(g){
      const o=g.watch.offer
      caption=g.id+' · Проход · '+o.time.toFixed(1)+' c'
      text=this.key('offer')+' · '+o.credits+' CR или кабель ×'+o.count+'    /    '+this.key('decline')+' · Отказать'
      progress=o.time/6
    }else{
      const d=dossiers[s.id]
      const dist=distance(s,p)
      if(!s.phase){
        caption='Маяк · '+d.name+' · '+rounded(dist)
        text=canSummon(game)?this.key('offer')+' · Открыть канал':'Сблизьтесь с маяком · '+this.key('signals')+' Досье'
        this.point(view,s,'Маяк')
        progress=1
      }else{
        caption=d.name+' · '+s.phase+'/3 · '+Math.ceil(s.hp)+' / '+d.hp+(s.practice?' · Учения':'')
        progress=s.hp/d.hp
        text=signalObjective(s,p)
        let q=s,name=d.name
        if(!s.entry&&!s.window){
          if(s.id===0&&s.phase===1||s.id===2&&s.phase===2){
            const i=s.id===0?activeGate(s):s.sequence[s.step]
            q=polar(s,sectorAngle(s,i),s.radius)
            name=sectorGlyphs[i]
          }else if(!s.id&&s.phase>1){
            q=polar(s,gapAngle(s),s.radius*.71)
            name='Разрыв'
          }else if((s.id===1&&s.phase===1||s.id===2&&s.phase===3)&&arm(s)){
            q={x:s.x+arm(s)*4,z:s.z}
            name=s.id===1?'Секция':'Борт'
          }else if(s.id===1&&s.phase===2){
            q=stonePositions(s).reduce((a,b)=>distance(a,p)<distance(b,p)?a:b)
            name='Глыба'
          }
        }
        if(q!==s||dist>16)this.point(view,q,name)
      }
    }
    if(!this.hud.childElementCount)this.hud.innerHTML='<small></small><b></b><i></i>'
    this.hud.firstElementChild.textContent=caption
    this.hud.children[1].textContent=text
    this.hud.lastElementChild.style.transform='scaleX('+clamp(progress,0,1)+')'
  }
}
