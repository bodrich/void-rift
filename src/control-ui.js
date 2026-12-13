import {ConsolePanel,btn,esc} from './console.js'
import {contexts,commands,defaults,display,reassign,resolve} from './bindings.js'
export class ControlPanel extends ConsolePanel{
  constructor(input,train,apply){
    super('Управление','ПИЛОТАЖ   /   02')
    Object.assign(this,{input,train,apply})
    this.root.classList.add('controls-ui')
  }
  edit(){
    this.map=structuredClone(this.input.map);this.calibration=structuredClone(this.input.calibration)
    this.section='flight';this.history=[];this.test=false;this.capture=null;this.draw();this.show()
  }
  draw(message=''){
    const tab=this.section
    const controls=Object.values(commands).filter(c=>c.section===tab).map(c=>{
      const codes=this.map[c.id]
      return `<div class="line" data-control="${c.id}"><div>${esc(c.label)} <small>${c.hold?'Удерживать':'Нажать'}</small></div><div class="actions">${codes.map((k,i)=>
        btn('key:'+c.id+':'+i,k?display(k):i===2?'Пад +':'+',this.capture?.id===c.id&&i===this.capture.index?'selected':'')+
        (k?btn('clear:'+c.id+':'+i,'×'):'')).join('')}</div></div>`
    }).join('')
    const pad=this.input.pad
    const {dz=.15,soft=false,invert=false,swap=false,sensitivity=1}=this.calibration[pad?.id]??{}
    const padPane=`<h3 id="padName">${esc(pad?.id||'Нажмите любую кнопку геймпада')}</h3>
      <p>${navigator.getGamepads?'Первая кнопка подключает устройство. Отпустите стики и кнопки перед полётом. Для привязки выберите «Пад +» на вкладке команды.':'Геймпад недоступен в этом браузере. Используйте мышь и клавиатуру.'}</p>
      <div class="padScreen"><i></i><i></i><progress max="1"></progress><progress max="1"></progress></div>
      <label>Мёртвая зона <input id="dz" value="${dz}" type="range" min=".02" max=".45" step=".01"></label>
      <label>Чувствительность правого стика <input id="sensitivity" value="${sensitivity}" type="range" min=".2" max="3" step=".1"></label>
      ${[['soft','Мягкая кривая',soft],['invert','Инверсия по вертикали',invert],['swap','Поменять стики',swap]].map(([id,t,v])=>`<label><input type="checkbox" id="${id}" ${v?'checked':''}>${t}</label>`).join('')}
      ${btn('train','Проверить в свободном полёте')}`
    const tabs=Object.entries({...contexts,pad:'Геймпад'}).map(([id,t])=>btn('tab:'+id,t,id===tab?'selected':'')).join('')
    this.render(tab==='pad'?padPane:controls,tabs, this.conflict?btn('swap','Обмен')+btn('replace','Снять прежнюю')+btn('cancel','Отмена'):
      btn('test',this.test?'Закончить пробу':'Проверить',this.test?'selected':'')+btn('undo','Отменить','',!this.history.length)+btn('reset','Вкладка')+btn('all','Сбросить всё')+btn('apply','Применить','main'),
      message||(this.test?'Пробный режим · симуляция остановлена':this.capture?'Нажмите кнопку · Esc отменяет привязку':'Основная   /   запасная   /   геймпад'))
    this.root.oninput=e=>{
      const pad=this.input.pad
      if(!pad)return
      const c=this.calibration[pad.id]??={}
      c[e.target.id]=e.target.type==='checkbox'?e.target.checked:Number(e.target.value)
    }
  }
  tick(){
    if(!this.open||this.section!=='pad'||!this.input.pad)return
    const pad=this.input.pad
    const title=this.$('#padName')
    if(title.textContent!==pad.id){this.draw();return}
    this.root.querySelectorAll('.padScreen i').forEach((n,i)=>n.style.setProperty('--point',(50+45*(pad.axes[i*2]||0))+'% '+(50+45*(pad.axes[i*2+1]||0))+'%'))
    this.root.querySelectorAll('.padScreen progress').forEach((n,i)=>n.value=pad.buttons[6+i]?.value||0)
  }
  change(code,method){
    const {id,index}=this.capture
    const copy=structuredClone(this.map)
    const {conflict,conflicts,error}=reassign(copy,id,index,code,method)
    if(error){this.note(error);return}
    if(conflict){
      this.conflict=code;this.draw(conflicts.map(k=>commands[k].label).join(' / ')+' ↔ '+commands[id].label);return
    }
    this.history.push(this.map);this.map=copy;this.conflict=this.capture=null;this.draw()
  }
  inputEvent(code,down){
    if(this.test){
      if(code==='Escape'&&down){this.test=false;this.draw();return true}
      const id=resolve(this.map,code,this.section)
      if(id){
        this.note(commands[id].label+' · '+display(code))
        this.$('[data-control="'+id+'"]')?.classList.toggle('lit',down)
      }
      return true
    }
    if(!this.capture||!down||this.conflict)return false
    if(code==='Escape'){this.act('cancel');return true}
    if((this.capture.index===2)!==code.startsWith('Pad')){this.note('Выберите ячейку для соответствующего устройства');return true}
    this.change(code)
    return true
  }
  act(command){
    const [cmd,id,i]=command.split(':')
    if(cmd==='back'){
      if(this.capture||this.test)return this.act('cancel')
      this.close();return
    }
    if(cmd==='apply'||cmd==='train'){
      this.input.apply(this.map,this.calibration);this.apply();this.close()
      if(cmd==='train')this.train()
      return
    }
    if(['swap','replace'].includes(cmd))return this.change(this.conflict,cmd)
    this.capture=this.conflict=null
    this.test=cmd==='test'&&!this.test
    if(cmd==='tab'){this.section=id;this.page.scrollTop=0}
    if(cmd==='key'||cmd==='clear'){
      this.capture={id,index:+i}
      if(cmd==='clear')return this.change('')
    }
    if(cmd==='undo'&&this.history.length)this.map=this.history.pop()
    if(cmd==='reset'||cmd==='all'){
      this.history.push(this.map);this.map=structuredClone(this.map)
      for(const [id,c] of Object.entries(commands))if(cmd==='all'||c.section===this.section)this.map[id]=defaults()[id]
      if((cmd==='all'||this.section==='pad')&&this.input.pad)delete this.calibration[this.input.pad.id]
    }
    this.draw()
  }
}
