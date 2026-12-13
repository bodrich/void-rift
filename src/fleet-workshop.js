import {HULLS} from './fleet.js'
import {getLoadout} from './inventory.js'
import {pilotHull} from './battle.js'
import {colors,lights,emblems,palette,samples,paired,enamel} from './fleet-paint.js'

export class Workshop{
  constructor(panel){
    this.panel=panel
    const {c,key}=panel
    this.initial=this.draft=c.yard.paints[key]??null
    this.history=[]
    this.angle=0;this.zoom=1.25
    this.render()
  }
  get view(){
    const el=this.panel.box.querySelector('.paint-inspect')
    if(!el)return
    const {x,y,width,height}=el.getBoundingClientRect()
    return {x,y,width,height,rotation:this.angle,zoom:this.zoom,loadout:this.fit,pilot:this.pilot,
      camera:{bearing:0,inclination:this.top?87:42}}
  }
  paint(p){
    this.history.push(this.draft)
    this.draft=p
    this.render()
  }
  cancel(){
    if(JSON.stringify(this.initial)!==JSON.stringify(this.draft)&&!this.confirm){
      this.confirm=true;this.render();return
    }
    this.panel.workshop=null
    this.panel.render()
  }
  act(d){
    const {c,key}=this.panel
    if('return' in d)this.cancel()
    else if('stay' in d){this.confirm=false;this.render()}
    else if('undo' in d&&this.history.length){this.draft=this.history.pop();this.render()}
    else if('before' in d)this.paint(this.initial)
    else if('factory' in d)this.paint(null)
    else if('sample' in d)this.paint(palette(samples[d.sample]))
    else if('top' in d){this.top=!this.top;this.render()}
    else if('template' in d){c.yard.templates[d.template]=structuredClone(this.draft);this.panel.commit();this.render()}
    else if('restorePaint' in d)this.paint(structuredClone(c.yard.templates[d.restorePaint]))
    else if('finish' in d){
      if(this.draft)c.yard.paints[key]=structuredClone(this.draft)
      else delete c.yard.paints[key]
      this.initial=this.draft
      this.panel.commit();this.cancel()
    }
    return true
  }
  render(){
    const {box,c,key}=this.panel
    const existing=box.querySelector('.paint-layers')?.scrollTop??0
    const spec=HULLS[key],data={...c,...c.parked?.[key],ship:key}
    this.fit={...getLoadout(data),paint:this.draft}
    // Overlay the preview on the real berth, without changing game.player.
    const pos=c.world?.player??{x:0,z:0,angle:0}
    this.pilot=pilotHull(this.fit,pos.x,pos.z,pos.angle)
    this.pilot.scale=HULLS[c.ship??'frigate'].scale*.505
    const current=this.draft??palette(samples['Синяя орбита'])
    const light=(c.life?.reputation?.B2??0)>=20||current.light===8?lights:lights.slice(0,-1)
    const pair=paired(spec,this.fit.drill)
    const fields={primary:['Панели',colors],accent:['Акцент',colors],light:['Подсветка',light],
      intensity:['Яркость',['Выкл.','I','II','III']],stripes:['Полосы',['Нет','По центру','Парные','На корме']],
      wide:['Ширина',['Узкие','Широкие']],emblem:['Эмблема',emblems],ink:['Цвет знака',colors],
      side:['Позиция',pair?['Борта · нос занят','По бортам']:['На носу','По бортам']]}
    const controls=Object.entries(fields).map(([key,[label,options]])=>'<label><span>'+label+'</span>'+
      (options===colors?'<i style="background:#'+enamel[current[key]]+'"></i>':'')+
      '<select data-paint="'+key+'">'+options.map((s,i)=>'<option value="'+i+'" '+(i===current[key]?'selected':'')+'>'+(i+1)+' · '+s+'</option>').join('')+'</select></label>').join('')
    const presets=Object.keys(samples).map(name=>'<button data-sample="'+name+'">'+name+'</button>').join('')
    const templates=[0,1,2].map(i=>'<button data-template="'+i+'" '+(!this.draft?'disabled':'')+'>Сохранить '+(i+1)+'</button><button data-restore-paint="'+i+'" '+(c.yard.templates[i]?'':'disabled')+'>Примерить</button>').join('')
    box.innerHTML='<header><h3>Окраска · '+spec.name+'</h3><button data-return>К моделям · Esc</button></header>'+
      '<section class="paint-inspect" tabindex="0"><button data-top>'+(this.top?'Полётный вид':'Вид сверху')+'</button><small>Вращение мышью · масштаб колесом</small></section>'+
      '<section class="paint-layers"><h4>'+(this.draft?'Своя схема':'Заводская схема')+'</h4><div class="paint-presets">'+presets+'</div>'+controls+
      '<h4>Память мастерской</h4><div class="paint-presets">'+templates+'</div></section>'+
      '<footer>'+(this.confirm?'Отбросить изменения?<button data-stay>Продолжить</button><button data-return class="wide">Отбросить</button>':
        '<button data-undo '+(!this.history.length?'disabled':'')+'>Шаг назад</button><button data-before>Как было</button><button data-factory>Заводская</button><button class="wide" data-finish>Применить</button>')+'</footer>'
    const layers=box.querySelector('.paint-layers')
    layers.scrollTop=existing
    layers.onchange=e=>{
      const key=e.target.dataset.paint
      if(!key)return
      this.paint({...current,[key]:Number(e.target.value)})
      box.querySelector('[data-paint="'+key+'"]').focus()
    }
    const el=box.querySelector('.paint-inspect')
    el.onpointerdown=e=>{if(!e.target.closest('button'))el.setPointerCapture(e.pointerId)}
    el.onpointermove=e=>{if(el.hasPointerCapture(e.pointerId))this.angle+=e.movementX*.01}
    el.onwheel=e=>{e.preventDefault();this.zoom=Math.max(.7,Math.min(1.8,this.zoom*Math.exp(-e.deltaY*.001)))}
  }
}
