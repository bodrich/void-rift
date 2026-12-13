import {ConsolePanel,btn,esc} from './console.js'
import {pinKinds,atPin,setPin,samePin,removePin,undoPin} from './markers.js'
import {lengthText} from './course.js'
import {distance} from './flight.js'
export class MarkerPanel extends ConsolePanel{
  constructor(chart,save){
    super('Мои метки','КАРТА   /   ЛИЧНЫЙ КАНАЛ')
    this.chart=chart;this.save=save
    this.root.addEventListener('keydown',e=>{
      if(!this.draft||e.target.matches('input,textarea,select'))return
      const step={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.code]
      if(step){e.preventDefault();Object.assign(this.draft,atPin(this.draft,...step));this.draft.source='';this.coord()}
    })
  }
  get g(){return this.chart.game}
  list(){
    this.draft=null
    this.render(`<div class="actions"><input placeholder="Поиск" aria-label="Поиск метки" type="search"><select aria-label="Тип"><option value="">Все типы</option>${this.types()}</select><select aria-label="Сортировка"><option>Закреплённые</option><option>Расстояние</option></select></div><div id="pins"></div>`,
      btn('here','Моё положение')+btn('pick','Новая метка')+btn('undo','Отменить','',!this.g.undoPin),'',this.g.pins.length+' / 100')
    const filter=()=>{
      const [query,kind,sort]=this.root.querySelectorAll('input,select')
      const list=this.g.pins.filter(p=>(!kind.value||p.kind===kind.value)&&(p.name+' '+p.note).toLowerCase().includes(query.value.toLowerCase()))
      const d=p=>distance(p,this.g.player)
      list.sort((a,b)=>(sort.selectedIndex===0&&b.star-a.star)||d(a)-d(b))
      this.$('#pins').innerHTML=list.map(p=>`<div class="line"><div><small>${p.id}  /  ${pinKinds[p.kind]}  /  ${lengthText(d(p))}</small><h3>${p.star?'✦ ':''}${esc(p.name)}</h3><p>${esc(p.note)}</p></div>${btn('show:'+p.id,'На карту')}${btn('edit:'+p.id,'Изменить')}</div>`).join('')||'<p>Здесь пока пусто. Отметьте положение корабля или выберите точку на карте.</p>'
    }
    this.page.oninput=filter;filter();this.show()
  }
  types(){return Object.entries(pinKinds).map(([id,t])=>`<option value="${id}">${t}</option>`).join('')}
  coord(){
    this.$('small#position').textContent='X '+Math.round(this.draft.x*20)+' м   /   Z '+Math.round(this.draft.z*20)+' м   ·   Стрелки ±20 м'
  }
  edit(p){
    this.page.oninput=null
    this.draft={...p}
    this.render(`<small id="position"></small><label>Метка <input id="pin-name" maxlength="32" value="${esc(p.name)}" placeholder="Обход ${this.g.pins.length+1}"></label>
      <label>Тип<select id="kind">${this.types()}</select></label><label>Радиус опасности<select id="radius"><option value="5">100 м</option><option value="12.5">250 м</option><option value="25">500 м</option></select></label>
      <label>Заметка <textarea maxlength="160" rows="3">${esc(p.note)}</textarea></label>
      <label><input type="checkbox" ${p.star?'checked':''}>Закрепить</label>`,
      p.id?btn('move','Переместить')+btn('delete','Удалить','danger'):'',btn('save','Сохранить','main'))
    this.$('#kind').value=p.kind||'via';this.$('#radius').value=String(p.r||5)
    this.coord();this.show()
  }
  reveal(pin){
    const c=this.chart
    this.close();c.filters.add('pin');c.$('[data-layer=pin]').setAttribute('aria-pressed','true')
    c.card(pin);c.render();c.$('#contact-info').scrollIntoView({block:'start'})
  }
  act(command){
    const [cmd,id]=command.split(':')
    const c=this.chart,p=this.g.pins.find(o=>o.id===id)
    if(cmd==='back')return this.close()
    if(cmd==='here')return this.edit(atPin(this.g.player))
    if(cmd==='edit')return this.edit(p)
    if(cmd==='show')return this.reveal(p)
    if(cmd==='undo'){undoPin(this.g);this.save();c.card(this.g.target);c.render();return this.list()}
    if(cmd==='move'&&this.draft.source){this.note('Отвязать от объекта?');this.$('footer div').innerHTML=btn('detach','Отвязать и переместить');return}
    if(['pick','move','detach'].includes(cmd)){
      c.pickPin=cmd==='pick'?{}:{...this.draft,source:''};this.close()
      c.$('#plot').focus();c.$('#target-name').textContent='Выберите точку'
      c.$('#detail-text').textContent='Щелчок по карте или стрелки и Enter. Esc отменяет.';return
    }
    if(cmd==='delete'){removePin(this.g,this.draft.id);this.save();c.card(this.g.target);c.render();this.list();return}
    if(['save','replace','next'].includes(cmd)){
      const data={...this.draft,name:this.$('#pin-name').value,kind:this.$('#kind').value,r:Number(this.$('#radius').value),
        note:this.$('textarea').value,star:this.$('input[type=checkbox]').checked}
      const dupe=samePin(this.g,data)
      if(dupe&&cmd==='save'){
        this.note('Рядом уже есть «'+dupe.name+'»')
        this.$('footer div').innerHTML=btn('replace','Обновить')+btn('next','Создать рядом');return
      }
      const result=setPin(this.g,data,cmd==='replace'?dupe?.id:data.id)
      if(!result)return this.note('Нет места. Доступно 100 меток на систему.')
      this.save();this.reveal(result)
    }
  }
}
