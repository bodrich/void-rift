import {ConsolePanel,btn,esc} from './console.js'
import {GOODS} from './goods.js'
import {freeSpace,materials,marketPrice} from './trade.js'
import {ports,localQuote,localTrade,initFrontier,frontierTarget,startMission,finishMission,routeLabel} from './frontier.js'
import {distance} from './flight.js'
import {BY_ID} from './sector.js'
import {lengthText} from './course.js'

export class FrontierUI extends ConsolePanel{
  constructor(hooks){
    super('Дальний причал','Межзвёздная линия')
    this.hooks=hooks
    this.root.classList.add('frontier')
    this.root.onchange=e=>{
      if(e.target.matches('[data-lot-size]')){
        this.quantity=Math.max(1,Math.min(80,Math.floor(e.target.valueAsNumber||1)))
        this.refresh()
      }
    }
  }
  show(game,id){
    this.g=game
    this.port=id?.id??id??game.campaign.port
    if(!ports[this.port])this.port=game.campaign.system==='solveig'?'SB1':'KB1'
    initFrontier(game.campaign)
    this.quantity=1;this.tab='expedition'
    super.show();this.refresh()
  }
  refresh(message=''){
    const g=this.g,c=g.campaign,id=this.port,station=ports[id],s=station.system,r=c.frontier[s],m=r.mission,
      ice=s==='solveig',home=ice?'SB1':'KB1',dest=ice?'SB2':'KB2',docked=c.docked&&c.port===id
    this.$('h2').textContent=id+' · '+station.name
    this.$('header small').textContent=(ice?'Сольвейг · Фар / Лин':'Киноварь · Роса / разлом')+'  /  '+c.credits+' CR  /  '+freeSpace(c)+' мест'
    this.root.style.setProperty('--front',ice?'#7deaff':'#ff9768')
    const icons={expedition:'services',market:'market',local:'routes'}
    const tabs=Object.entries({expedition:'Экспедиция',market:'Рынок',local:'Маршруты'})
      .map(([key,label])=>btn('tab:'+key,label,this.tab===key?'selected':'',false,c.docked?icons[key]:'')).join('')
    const marker=frontierTarget(g),gate=g.points.find(p=>p.type==='gate')
    const body=ice?'Лига ледовых картографов. Сверьте три отражения на гранях Фара. Проведите исследователей по выбранному краю тени к «Спектру». Плата 120 CR и прогноз дрейфа.':
      'Артель лунных печей. Проведите груз до «Порога». В затишье проходите короткую дугу на первой половине 16-секундного цикла. Внешний путь ведёт через ферму охлаждения. Плата 140 CR и четыре дополнительных контейнера запчастей в ближайшую смену.'
    let page=''
    if(this.tab==='expedition'){
      page='<article><small>'+(ice?'Лига · '+r.pilots:'Союз лоцманов · '+r.pilots+' / Артель · '+r.guild)+'</small><h3>'+
        (ice?'Белая сторона кольца':'Жар под обшивкой')+'</h3><p>'+body+'</p></article>'
      if(!m)page+='<p>Старт на '+home+' · у каждой метки удерживайте скорость до 40 м/с две секунды.</p>'+
        [0,1].map(n=>btn('start:'+n,routeLabel(s,n),'main',!docked||id!==home)).join('')
      else if(m.closed)page+='<h3>Рейс принят · № '+r.receipts[0]+'</h3><p>'+
        (ice?'Прогноз Лиги · потеря связи на 3 с в начале каждого цикла 12 с. Доступен прямой обратный курс.':
          'Дополнительный выпуск на «Горне» · '+r.extraParts+' до следующей смены.')+'</p>'+btn('gate','Прямой курс к вратам')
      else page+='<h3>'+esc(routeLabel(s,m.side))+'</h3><p>Принято этапов · '+m.index+' / '+(ice?4:m.side?2:1)+
        '. У метки удерживайте скорость ниже 40 м/с две секунды. Дождитесь ведомого.</p>'+
        (marker?.id===dest&&docked&&id===dest?btn('finish','Сдать рейс','main'):btn('target','Курс · '+(marker?.name??dest),'main'))
    }else if(this.tab==='market'){
      this.quotes=[]
      page='<label>Контейнеры <input data-lot-size type="number" min="1" max="80" step="1" value="'+this.quantity+'"></label>'+
        Object.keys(station.stock).map(kind=>{
          const rows=['buy','sell'].map(side=>{
            const q=localQuote(c,id,kind,this.quantity,side)
            return btn('trade:'+(this.quotes.push(q)-1),(side==='buy'?'Купить':'Сдать')+' · '+q.value+' CR','',!q.allowed)
          }).join('')
          return '<div class="line"><div><h3>'+GOODS[kind].name+'</h3><small>Запас '+r.stock[id][kind]+' / 80 · у вас '+materials(c,kind)+'</small></div><div class="actions">'+rows+'</div></div>'
        }).join('')+'<p>Изменение цены после каждых восьми единиц. До пересчёта '+Math.ceil(300-c.industry.time%300)+' с.</p>'
    }else{
      page=g.points.map(p=>'<div class="line"><div>'+esc(p.id+' · '+p.name)+'<br><small>До врат · '+lengthText(distance(p,gate))+'</small></div>'+btn('go:'+p.id,'Взять курс')+'</div>').join('')+
        '<p>«Атлас» · G1 → B1, '+lengthText(distance(BY_ID.G1,BY_ID.B1.approach))+'. Приём стекла сейчас '+marketPrice(c,'B1','glass').sell+' CR. Цена может измениться в пути.</p>'
    }
    const tools=(c.docked?btn('launch','Вылет','main')+btn('hold','Трюм'):'')+btn('chart','Карта')+btn('profiles','Профили')+btn('home','Меню')
    this.render(page,tabs,tools,message||(docked?'Стоянка · '+id+' / '+c.credits+' CR':'Связь · сделки только в доке'))
  }
  act(cmd){
    const [op,arg]=cmd.split(':'),g=this.g,c=g.campaign,h=this.hooks
    if(op==='tab'){this.tab=arg;this.refresh();return}
    if(op==='back'){if(c.docked){this.tab='expedition';this.refresh('Выберите вылет или карту.')}else this.close();return}
    if(['home','chart','profiles','launch','hold'].includes(op)){
      if(op==='home'||op==='launch'||!c.docked)this.close()
      h[op]?.()
      return
    }
    if(['go','target','gate'].includes(op)){
      const point=op==='target'?frontierTarget(g):g.points.find(p=>op==='gate'?p.type==='gate':p.id===arg)
      if(point){
        h.route(point)
        if(c.docked)this.note('Курс задан · '+point.name)
        else this.close()
      }
      return
    }
    if(h.current?.()===false)return this.refresh('Профиль изменён в другом окне. Откройте свежую запись.')
    const ok=op==='trade'?localTrade(c,this.quotes[Number(arg)]):op==='start'?startMission(g,Number(arg)):op==='finish'&&finishMission(g)
    if(ok&&h.save()===false)return this.refresh('Запись не подтверждена. Выгрузите копию в профилях.')
    this.refresh(ok?'Подтверждено · '+c.credits+' CR':'Условия изменились. Проверьте причал и трюм.')
  }
}
