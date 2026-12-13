import {ARCHIVES,createPuzzle,stateOf,play,check,guide,finishPuzzle} from './puzzles.js'
import {board} from './archive-display.js'
import './archive.css'

const trialMoves={
  P1:'Поверните угол у генератора.',P2:'Поверните ближнее зеркало.',
  P3:'Отметьте корму и нос первого буксира.',P4:'Отметьте долю нижнего шва.',
  P5:'Выберите выход для первого контейнера.',P6:'Измените шаг внутренней дуги.',
  P7:'Поверните фрагмент вокруг оси.',P8:'Выберите первое сообщение.'
}
const b=(id,label,style='',disabled=false)=>`<button ${disabled?'disabled':''} type="button" data-cmd="${id}" class="${style}">${label}</button>`
export class Archives{
  root=document.createElement('dialog')
  get open(){return this.root.open}
  constructor(save,reset,sound){
    Object.assign(this,{save,reset,sound})
    const d=this.root
    d.className='archive'
    d.setAttribute('aria-labelledby','archive-title')
    d.oncancel=e=>{e.preventDefault();this.close()}
    d.onclick=e=>{
      const cmd=e.target.closest('button')?.dataset.cmd??e.target.dataset.hit
      if(cmd!=null)this.act(cmd)
    }
    d.onkeydown=e=>{
      e.stopPropagation()
      const cmd=this.game.command?.(e.code,'archive')
      if(cmd==='activate'){
        e.preventDefault()
        if(!e.repeat)d.querySelector('button:focus')?.click()
        return
      }
      if(cmd==='archiveNext'||cmd==='archivePrev'){
        e.preventDefault()
        const all=[...d.querySelectorAll('button:enabled')],index=all.indexOf(document.activeElement)
        const step=cmd==='archiveNext'?1:-1
        all[(index+step+all.length)%all.length].focus()
      }
    }
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden&&this.timer){this.stop();this.draw('auto')}
    })
    document.body.append(d)
    new ResizeObserver(()=>{if(this.open)this.revealFocus()}).observe(d)
  }
  close(){
    this.stop()
    this.root.close()
    this.reset()
    this.save()
  }
  stop(){
    clearInterval(this.timer)
    this.timer=null
  }
  show(g,o){
    if(!o||this.open||g.end)return
    const records=g.campaign.puzzles??={}
    this.reset()
    this.game=g
    this.site=o
    this.p=records[o.id]??=createPuzzle(o.id)
    this.note=o.opened?ARCHIVES[o.id].record:trialMoves[o.id]+' Ход можно отменить.'
    this.sound('scan')
    this.draw()
    this.root.showModal()
    this.focus('0')
    this.revealFocus()
    this.save()
  }
  revealFocus(){
    const button=this.root.querySelector('button:focus')
    if(button)button.scrollIntoView({block:'nearest',inline:'nearest'})
  }
  focus(cmd){
    const d=this.root
    const next=d.querySelector('button:enabled[data-cmd="'+cmd+'"]')??d.querySelector('.ar-moves button, .wide')
    next?.focus({preventScroll:true})
  }
  act(cmd){
    const {p,game:g,site:o}=this
    if(cmd==='close'){this.close();return}
    if(cmd==='auto'&&this.timer){this.stop();this.draw(cmd);return}
    if(cmd!=='advance')this.stop()
    if(cmd==='again'||cmd==='reset'){
      const alt=cmd==='again'?!p.alt:p.alt
      this.p=g.campaign.puzzles[o.id]=createPuzzle(o.id,alt)
      this.note=alt?'Другой вариант · без повторной выплаты':'Схема восстановлена.'
      cmd='0'
    }else if(p.solved)return
    else if(cmd==='undo'){
      p.actions.pop()
      this.note='Последний ход отменён.'
    }else if(cmd==='hint'){
      p.hints++
      this.note=p.hints===1?ARCHIVES[o.id].hint:'Следующий ход подсвечен.'
    }else if(cmd==='auto'&&o.id==='P4'){
      let i=0
      const s=stateOf(p)
      this.timer=setInterval(()=>{
        this.root.querySelectorAll('[data-beat]').forEach(cell=>cell.classList.toggle('playing',+cell.dataset.beat===i))
        if(i%3===0)this.sound('sequence',0)
        if(s.mid>>i&1)this.sound('sequence',1)
        if(s.bottom>>i&1)this.sound('sequence',2)
        if(++i===6){this.stop();this.draw(cmd)}
      },410)
      this.draw(cmd)
      return
    }else if(cmd==='auto'&&o.id==='P6'){
      this.timer=setInterval(()=>this.act('advance'),670)
    }else if(cmd==='check'){
      const error=check(p)
      if(error){
        this.note=error
        p.errors++
        this.sound('denied')
      }else{
        const paid=!o.opened
        if(finishPuzzle(g,o,p)){
          this.note=ARCHIVES[o.id].record
          this.sound('sequence',2)
          this.draw('close',paid)
          this.save()
          return
        }
      }
    }else{
      const a=cmd==='assist'?guide(p):cmd==='advance'?4:Number(cmd)
      if(a===null){this.act('check');return}
      const error=play(p,a)
      if(error){p.errors++;this.sound('denied')}
      else if(cmd!=='advance')this.sound('click')
      this.note=error??(check(p)?'Ход принят. Проверьте схему или продолжайте.':'Сигнал устойчив. Подтвердите решение.')
      if(cmd==='advance'){
        cmd='auto'
        if(!check(p)||p.actions.length>=512)this.stop()
      }
    }
    this.draw(cmd)
    this.save()
  }
  draw(cmd,paid=false){
    const {root:d,p,site:o}=this
    const {name,goal,hint}=ARCHIVES[o.id],s=stateOf(p)
    const {html,moves}=board(p,s)
    const next=p.hints>1?guide(p):null
    const reversed=o.id==='P8'&&s.order.includes(2)&&s.order.includes(3)&&s.order.indexOf(3)<s.order.indexOf(2)
    const recommendation=moves.find(m=>m.a===next)
    const clue=p.hints>1?(recommendation?'Подсказка · '+recommendation.label:'Подтвердите решение'):p.hints?hint:''
    const trial=o.id==='P1'?'Подать питание':o.id==='P2'?'Проба':o.id==='P3'?'Начать поиск':o.id==='P7'?'Вставить':'Проверить'
    const scroll=cmd&&!p.solved?d.querySelector('article')?.scrollTop:0
    d.dataset.site=o.id
    d.classList.toggle('solved',p.solved)
    d.innerHTML=`<article>
      <header><small>${o.id}  /  ${o.name}</small>${b('close','Свернуть   Esc')}</header>
      <h2 id="archive-title">${name}</h2>
      <p>${p.solved?'Архив расшифрован · '+(paid?'+'+o.cache.reward+' CR':'Запись в журнале'):goal}</p>
      <div class="ar-window">${html}</div>
      ${p.solved?'':`<div class="ar-moves">${moves.map(({a,label})=>b(a,label,reversed&&(a===2||a===3)?'conflict':a===next||o.id==='P3'&&s.pin===a?'lit':'')).join('')}</div>`}
      <output aria-live="polite">${this.note}</output>
      ${!p.solved&&clue&&clue!==this.note?'<p class="ar-hint">'+clue+'</p>':''}
      <footer>${p.solved?b('again','Повторить без награды')+b('close','К кораблю','wide'):
        b('undo','Отменить ход','',!p.actions.length)+b('reset','Сброс','',!p.actions.length)+
        (['P4','P6'].includes(o.id)?b('auto',this.timer?'Пауза':'Пуск'):'')+
        b('hint','Подсказка')+(p.errors>=2?b('assist','Шаг с помощником','lit'):'')+b('check',trial,'wide')}</footer>
      <small>${this.game.key?.('archivePrev')??'←'} ${this.game.key?.('archiveNext')??'→'}  Выбор   /   ${this.game.key?.('activate')??'Enter'}  Действие   /   Ходов ${p.actions.length}</small>
    </article>`
    if(scroll)d.querySelector('article').scrollTop=scroll
    if(cmd){
      this.focus(cmd)
      if(d.contains(document.activeElement))document.activeElement.scrollIntoView({block:'nearest'})
    }
  }
}
