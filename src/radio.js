import {ConsolePanel,btn,esc} from './console.js'
import {factions,privileges,answerCall,measure} from './sector-life.js'
import {distance,heading,surface} from './flight.js'
import {lengthText} from './course.js'
import {disengage} from './guidance.js'
import {BY_ID} from './sector.js'
import {playSpeech} from './speech-bank.js'

export const lines=[
 ['Атлас','Буксир отошёл. Держитесь у парных огней.'],
 ['Дозор','За внешним кольцом отмечены помехи. Сверьте курс.'],
 ['Литейная','Смена вышла. Коридор до фермы свободен.'],
 ['Меридиан','Контейнеры приняты. Иглы погрузчика убраны.'],
 ['Автоматика','Впереди граница искажения. Проверьте снос.'],
 ['Диспетчер','Держите створ свободным для спасателей.'],
 ['Тим Соль','Впереди фронт. Обход отметил на карте.'],
 ['Борт','Первый образец на борту. Проверьте свободные места.'],
 ['Борт','Внимание. Боковая тяга ограничена.'],
 ['Борт','Курс принят. Можно отойти от станции.'],
 ['Борт','Кольцевая тень. Дальние отметки могут запаздывать.'],
 ['Борт','Меняется поток. Есть окно до следующей фазы.'],
 ['Петля','Обнаружена капсула. Передайте координаты.'],
 ['Кромка','Стекло задержится на смену. Дайте знать Дозору.'],
 ['Параллакс','Лодка не вернулась. Ищем последнюю засечку.'],
 ['Смена 4','Два буя молчат. Кто проверит край бури?'],
 ['Кромка','У развилки катушка кабеля. Проверьте клеймо.'],
 ['Параллакс','Поймали отражение купола. Повторяем проход.'],
 ['Ян','Найдите четвёртую риску. Теперь проверьте угол луча.'],
 ['Мира','Посмотрите на парные огни. Отсчёт идёт от них.'],
 ['Эхо','Закрытый канал. Список пассажиров останется на борту.'],
 ['Эхо','Слышу девятый голос. Продолжайте передачу.'],
 ['Спектр','Отражение на грани. Три, два, один. Записано.'],
 ['Горн','Створы белые. Смена готова принять груз.']
]
const priority=n=>n<6?0:n>=18?1:n<12?2:n<17?3:4
const sector=o=>Math.round((180-heading(o.from,o.to)*180/Math.PI+360)%360)+'°'
const bars=r=>('▰'.repeat(Math.round((r+100)/20))+'▱'.repeat(10-Math.round((r+100)/20)))
export class Radio extends ConsolePanel{
  constructor(opts,audio,save){
    super('Эфир','СВЯЗЬ   /   СЕКТОР')
    Object.assign(this,{opts,audio,save,subtitle:document.querySelector('#transmission')})
    this.queue=[]
  }
  bind(g){
    this.silence();this.queue=[];this.game=g
    if(!g)return
    g.say=(line,id,o)=>this.send(line,id,o)
    this.cooldown=this.nextCue=this.lastBackground=g.time
  }
  send(line,id,o){
    const g=this.game,log=g.campaign.life.radio
    if(log.some(m=>m.id===id)||line===17&&!this.opts.chatter)return
    const row={line,id,time:g.time,bearing:o?sector({from:g.player,to:o}):'',read:false}
    log.unshift(row);if(log.length>96)log.pop()
    if(this.current&&priority(line)<priority(this.current.line))this.silence()
    this.queue.push(row);this.queue.sort((a,b)=>priority(a.line)-priority(b.line))
  }
  depart(g){
    const {port,finance}=g.campaign
    this.send(({B1:1,B2:0,B3:2,B4:3,SB1:22,SB2:22,KB1:23,KB2:23})[port]??9,'launch-'+finance.flight,BY_ID[port])
  }
  silence(hold=0){
    if(hold)this.cooldown=this.game.time+hold
    this.stopVoice?.()
    this.subtitle.hidden=true;this.current=null
  }
  speak(line){
    this.stopVoice?.()
    if(!this.opts.enabled||!this.opts.voices||!this.audio.ctx)return
    this.stopVoice=playSpeech(this.audio,this.opts,line,duration=>{
      if(this.current?.line===line)this.until=Math.max(this.until,this.game.time+duration+.05)
    },()=>{this.stopVoice=null})
  }
  cues(g){
    const c=g.campaign,l=c.life,f=c.finance.flight,p=g.player,s=c.quests?.cases
    if(!g.remote&&s?.Q007?.status==='active'&&!l.sent007){
      this.send(s.Q004?.choices.voice==='yan'?18:19,'q007')
      l.sent007=true
    }
    if(!g.remote&&s?.Q024?.status==='done'&&!l.sent024){
      this.send(s.Q024.choices.ending==='quiet'?20:21,'q024')
      l.sent024=true
    }
    const rescue=l.flights[3].rescue
    if(rescue&&!g.remote&&distance(p,BY_ID.B2)<65)this.send(5,'rescue-'+l.number,BY_ID.B2)
    if(c.transfer?.action==='pickup'&&c.cargo.some(x=>x.type==='mineral'&&x.id===c.transfer.itemId))this.send(7,'sample-'+f)
    if(p.rcs.some(j=>!j.dz&&j.hp<=0))this.send(8,'jet-'+f)
    if(g.autopilot?.active&&g.target)this.send(9,'course-'+f,g.target)
    if(g.fog||g.blind)this.send(10,'shadow-'+f)
    if(g.weatherId&&g.anomalies.some(z=>z.id===g.weatherId&&z.kind===3))this.send(11,'drift-'+f)
    if(this.opts.chatter&&g.time-this.lastBackground>=45&&!g.remote){
      this.lastBackground=g.time;this.send(17,'background-'+f,l.flights[2])
    }
  }
  // Test the actual game font at the available width. Prefer pauses between
  // sentences, then short groups of words for a narrow side panel.
  caption(row){
    const body=this.subtitle.lastChild,text=lines[row.line][1]
    this.screen=innerWidth+'x'+innerHeight
    if(this.subtitle.hidden)return
    const line=parseFloat(getComputedStyle(this.subtitle).lineHeight)
    const fits=s=>{
      body.textContent=s
      return !line||body.offsetHeight<=2*line+1
    }
    const parts=[]
    let phrase=''
    for(const sentence of text.match(/[^.!?]+[.!?]*/g)){
      const next=(phrase+sentence).trim()
      if(fits(next)){phrase=next;continue}
      if(phrase)parts.push(phrase)
      phrase=''
      for(const word of sentence.trim().split(/\s+/)){
        const candidate=phrase?phrase+' '+word:word
        if(phrase&&!fits(candidate)){parts.push(phrase);phrase=word}
        else phrase=candidate
      }
    }
    if(phrase)parts.push(phrase)
    this.pages=parts
    this.pageIndex=0
    body.textContent=parts[0]
    const seconds=s=>Math.max(2,s.length/14)
    this.changeAt=this.captionStart+seconds(parts[0])
    this.until=Math.max(this.until,this.captionStart+parts.reduce((n,s)=>n+seconds(s),.2))
  }
  stale(row,g){
    if(row.line===5)return !g.campaign.life.flights[3].rescue||g.remote||distance(g.player,BY_ID.B2)>=65
    if(row.line===9)return !g.autopilot?.active
    if(row.line>=12&&row.line<=16)return g.call?.id!==row.id||g.call.status!=='offer'
    if(row.line===17)return !this.opts.chatter
    return false
  }
  update(active){
    const g=this.game
    if(!active||!g||document.hidden){
      if(this.current||this.stopVoice&&(!this.open||document.hidden))this.silence()
      return
    }
    if(this.current&&(g.time>this.until||this.stale(this.current,g)))this.silence()
    if(g.time<this.cooldown)return
    if(g.time>=this.nextCue){
      this.nextCue=g.time+.12
      this.cues(g)
    }
    if(this.current){
      if(!this.subtitle.hidden){
        if(this.screen!==innerWidth+'x'+innerHeight)this.caption(this.current)
        while(g.time>=this.changeAt&&this.pageIndex+1<this.pages.length){
          const text=this.pages[++this.pageIndex]
          this.subtitle.lastChild.textContent=text
          this.changeAt+=Math.max(2,text.length/14)
        }
      }
      return
    }
    const row=this.queue.shift()
    if(!row||this.stale(row,g)||g.time-row.time>30&&priority(row.line)>1)return
    const [name,text]=lines[row.line]
    row.read=true;this.current=row
    this.until=g.time+Math.max(2,text.length/14+.6)
    const head=document.createElement('strong')
    head.textContent='◖ '+name.toUpperCase()+(row.bearing?'   /   '+row.bearing:'')
    this.subtitle.replaceChildren(head,document.createElement('span'))
    this.subtitle.hidden=!this.opts.subtitles&&priority(row.line)>1
    this.subtitle.classList.toggle('large',this.opts.largeText)
    this.captionStart=g.time
    this.caption(row)
    this.speak(row.line)
  }
  display(game,o){
    this.tab=o?.type==='weather'?'zones':o?.type==='civilian'?'traffic':'calls'
    this.draw();this.show()
  }
  draw(message=''){
    const g=this.game,c=g.campaign,l=c.life,e=g.call
    const tabs=Object.entries({calls:'Вызовы',traffic:'Гражданские',zones:'Среда',trust:'Фракции',log:'Записи'}).map(([id,t])=>btn('tab:'+id,t,this.tab===id?'selected':'')).join('')
    const range=o=>lengthText(distance(g.player,o))
    let html=''
    if(this.tab==='calls'){
      if(!e)html='<h3>Свободный эфир</h3><p>Вызовы будут поступать после вылета с B2. Принятые задания остаются в журнале.</p>'
      else{
        const k=e.kind
        let acts=btn('track:'+e.id,'Взять курс')
        if(e.status==='offer')acts+=btn('accept','Ответить','main')
        else if(k===2&&e.stage===2)acts+=btn('L','Левый · '+(e.side==='L'?'−5':'−36')+' с')+btn('R','Правый · '+(e.side==='R'?'−5':'−36')+' с')
        else acts+=btn('submit',['Передать координаты','Вернуть пломбы','Снять время','Проверить буй',e.sealed?'Вернуть владельцу':'Забрать кабель'][k],'main')
        acts+=btn('pass',k===3?'Предупредить караван':'Передать службе')
        html=`<article><small>${e.id}  /  ${range(e)}  /  ${e.status==='working'?'НА МЕСТЕ':Math.ceil(e.deadline-g.time)+' с'}</small><h3>${esc(e.name)}</h3>
          <p>${esc(e.detail)} · ${k===0?e.elapsed.toFixed(1)+' / 3 с':k===1?e.boxes+' / 2':k<4?e.stage+' / 2':e.sealed?'Под пломбой':'Кабель · 24 CR'}</p><div class="actions">${acts}</div></article>`
      }
      html+='<h3>Сводка диспетчера</h3>'+l.reports.slice(0,12).map(t=>'<p>'+esc(t)+'</p>').join('')
    }
    if(this.tab==='traffic')html=g.civilians.map(v=>`<div class="line"><div><small>${esc(v.id)} / ${range(v)}</small><h3>${esc(v.name)}</h3>${esc(v.status)} · ${esc(v.to)} · ${v.load||0} ед.</div>${btn('track:'+v.id,'Запросить курс')}</div>`).join('')||'<p>За границей «Атласа» местные рейсы доступны у причалов.</p>'
    if(this.tab==='zones')html=g.anomalies.map(z=>`<article><small>${z.id} / ${range(z)} / ${z.samples.length} из 2 замеров</small><h3>${esc(z.name)}</h3><p>${esc(z.description)} · Два замера на противоположных краях дадут +6 у B1.</p><div class="actions">${btn('track:'+z.id,'Курс')}${btn('measure:'+z.id,z.sent?'Прогноз отправлен':'Замер','main',z.sent)}</div></article>`).join('')
    if(this.tab==='trust')html=Object.entries(factions).map(([id,name])=>{
      const n=l.reputation[id]
      return `<article><small>${id} / ${n} · ${bars(n)}</small><h3>${name}</h3><p>${esc(l.reasons[id]||'Первый контакт')} · ${n>=20?'Скидка '+l.discounts[id]+' п. п.':'Доверие +20'} · ${privileges[id]}</p>
      ${btn('help:'+id,'Передать аварийный маяк · +5','',n> -20||g.remote||surface(g.player,BY_ID[id]).distance>22||l.beacon?.[id]===c.finance.flight)}
      ${btn('escort:'+id,'Запросить сопровождение','',n<50||g.remote||g.campaign.docked||l.lastEscort===c.finance.flight)}</article>`
    }).join('')
    if(this.tab==='log')html=l.radio.map(({line,time,bearing},i)=>`<div class="line"><div><small>${Math.floor(time/60)} мин   /   ${lines[line][0]}   ${esc(bearing)}</small><p>${lines[line][1]}</p></div>${btn('play:'+i,'Повтор')}</div>`).join('')||'<p>Записей пока нет.</p>'
    this.render(html,tabs,'',message||'Сигналы · '+g.key('radio')+'    /    Точка встречи остаётся на карте')
  }
  act(cmd){
    const [action,id]=cmd.split(':'),g=this.game,c=g.campaign,l=c.life
    if(action==='back'){this.silence();this.close();return}
    if(action==='tab'){this.tab=id;this.draw();this.page.scrollTop=0;return}
    if(action==='play'){this.speak(l.radio[id].line);return}
    const o=[...g.anomalies,...g.civilians,g.call].find(v=>v?.id===id)
    if(action==='track'&&o){
      disengage(g);g.target=o;c.route=null;this.save();this.close();g.redrawChart?.();return
    }
    let message
    if(action==='measure'&&o)message=measure(g,o)
    else if(action==='help'){
      const f=c.finance.flight
      l.beacon??={};l.beacon[id]=f
      g.reputation(id,5,'beacon-'+f,'Маяк возвращён')
    }else if(action==='escort'){
      l.lastEscort=c.finance.flight;l.escort={id,x:g.player.x+6,z:g.player.z,angle:g.player.angle,until:g.time+60}
      message='Сопровождение подтверждено · 60 с'
    }else message=answerCall(g,action)
    this.save();this.draw(message)
  }
}
