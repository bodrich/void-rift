// A fixed-step pilot for the live game, loaded only by render.mjs.
import {shots,cuts,fps} from './edit.mjs'
import {wordmark} from './titles.js'
import {setFlightView,validView} from '../../src/flight-camera.js'
import {turn,clamp,heading,distance} from '../../src/flight.js'
import {BY_ID} from '../../src/sector.js'
import {travelSnapshot} from '../../src/star-routes.js'
import {getLoadout,issueModule,transact} from '../../src/inventory.js'
import {shipSpec} from '../../src/fleet.js'
import {stepLife} from '../../src/sector-life.js'
import * as signal from '../../src/signals.js'

const {PI,sin,cos}=Math
const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x)}
const dt=1/fps
const substeps=120/fps

export function stage({view:v,fx,cursor,drawHud,signals,radio,instruments,lighting,start}){
  const logo=wordmark()
  let campaign,g,p,name,at,duration,frame,cues,aim,rock,ore,focus
  const target=id=>g.target=g.points.find(o=>o.id===id)
  function launch(site,x,z,angle,speed=0){
    Object.assign(p,{x:site.x+x,z:site.z+z,angle,vx:speed*sin(angle),vz:speed*cos(angle)})
    for(const t of p.turrets)t.angle=angle+t.yaw
    g.populate()
    g.restrict({})
  }
  function rig(ship,gun,engine='quad'){
    const c=g.campaign
    c.ship=ship
    const spec=shipSpec(c)
    const fit=(slot,kind)=>c.installed[slot]=issueModule(c,kind,2,'B2').id
    fit('gun',gun)
    fit('engine',engine)
    if(spec.guns.length>1)fit('gun2',gun)
    for(const [i,slot] of spec.slots.filter(s=>s.type==='turret').entries()){
      fit(slot.key,['laser','missile','bullet'][i%3])
    }
    g.refit(getLoadout(c))
    v.equip(g.player.loadout)
    p=g.player
  }
  function viewAt(bearing,inclination,range){
    const camera={bearing,inclination,range}
    if(!validView(camera))throw Error('Camera outside pilot limits')
    if(frame<0)setFlightView(v,{camera})
    else{
      // Deltas correspond to middle-button drag and wheel input. Leave
      // damping, ship scale, speed lead, FOV and recoil to View.fight.
      v.rotate(-turn(v.bearing,bearing)/.006,(inclination-v.inclination)/.2)
      v.scale(Math.log(range/v.targetRange)/.0012)
    }
  }
  // Track the moving drill guide with the same screen-space motion as the
  // reticle in MiningView. Only its real mesh pick determines the yield.
  function guide(){
    const q=v.project(rock.x,rock.z),r=rock.r*q.px
    return {x:q.x+r*.48*cos(g.time*1.55),y:q.y+r*.39*sin(g.time*2.04+.5)}
  }
  function begin(index){
    ;[name,at]=shots[index]
    duration=cuts[index+1]-at
    frame=-1;cues=[];rock=ore=focus=aim=null
    window.seed=4129+index*839
    const remote=name==='solveig'||name==='cinnabar'
    const late=remote||name==='gate'
    g=start(late?campaign:null)
    if(remote){
      const gate=BY_ID.G1
      Object.assign(g.player,{x:gate.x-18,z:gate.z})
      g.snapshot()
      g=start(travelSnapshot(g,name))
    }
    p=g.player
    g.time=late?400:20
    g.lastTraffic=g.time
    g.target=null
    lighting.warmth.value=+['ore','wreck','spinner','shield','platform','breach','cinnabar'].includes(name)
    const emit=g.emit
    g.emit=(event,o,...rest)=>{
      if(['impact','explosion','blast','gun','muzzle','hostile','extract','capture','pickup','boost','inspect','charge','drill','scan'].includes(event)){
        const source=event==='impact'?o.target:o
        const pan=source.x==null?0:clamp(v.project(source.x,source.z).x/v.w*2-1,-1,1)
        cues.push({event,at:at+Math.max(0,frame)*dt,pan,kind:o.kind,shield:!!o.absorbed,broken:o.broken})
      }
      emit(event,o,...rest)
    }
    if(name==='atlas'||name==='port'){
      const q=target('B2')
      if(name==='atlas')launch(q,-61,3,PI/2,6)
      else launch(q,-21,7,PI/2,7)
      Object.assign(g.civilians[3],{x:q.x-14,z:q.z+1.2,angle:PI/2,load:4,wait:0,status:'В пути'})
    }
    if(name==='belt'){
      const q=target('Y5')
      launch(q,-q.ux*22,-q.uz*22,Math.atan2(q.ux,q.uz),8)
    }
    if(name==='ore'){
      const c=g.campaign
      c.docked=true;c.port='B2'
      if(!transact(c,{action:'buy',kind:'drill'})||!transact(c,{action:'equip',id:c.items.at(-1).id,slot:'port'}))throw Error('Drill')
      c.docked=false
      g.refit(getLoadout(c));p=g.player;v.equip(p.loadout)
      rock=g.mining.rocks.get('Y5-1')
      launch(rock,9,0,-PI/2)
      target('Y5')
    }
    if(name==='wreck')launch(target('P3'),-9,12,PI-.5,4.6)
    if(name==='gravity')launch(g.anomalies[0],-19,3,PI/2,9)
    if(name==='rift')launch(target('P6'),-13,13,PI/2+.22,7.2)
    if(name==='flagship'){
      rig('dreadnought','pulse','octa')
      launch(target('G1'),-68,43,PI/2,7)
    }
    if(name==='gate')launch(target('G1'),0,29,PI,9)
    if(name==='solveig'){
      rig('scout','pulse','twin')
      launch(target('SB1'),-23,25,PI-.65,9.5)
    }
    if(name==='cinnabar'){
      rig('cruiser','beam','octa')
      launch(BY_ID.G1,0,-33,PI+.65,7)
    }
    setupCombat()
    v.trails.clear();v.fire.clear();v.optics.reset();v.lead.set(0,0,0)
    camera(0)
    // Resolve the dial layout and surface picking before frame zero.
    v.fight(g,{x:0,z:0},dt)
    if(rock){
      g.mining.inspect(rock)
      for(let k=0;k<240;k++){
        g.time+=1/120
        aim=v.miningView.pick(g,guide())
        if(aim.rockId!==rock.id)throw Error('No vein in view')
        g.mining.step(1/120,{...aim,fire:true})
      }
    }
    drawHud()
    logo(-1)
  }
  function camera(u){
    const k=smooth(u)
    switch(name){
      case 'atlas':return viewAt(-2.28+.76*k,19+11*k,13+13*k)
      case 'port':return viewAt(-1.17+.98*k,32+13*k,25+7*sin(u*PI))
      case 'belt':return viewAt(-.71+.78*k,46-26*k,31-13*k)
      case 'ore':return viewAt(2.12+.92*k,45-21*k,23-6*k)
      case 'wreck':return viewAt(-1.08+1.35*k,48+13*k,32-9*k)
      case 'gravity':return viewAt(-1.48+.84*k,69-42*k,46-20*k)
      case 'rift':return viewAt(-1.02+.94*k,25+23*k,23+15*k)
      case 'spinner':return viewAt(-.48+.84*k,38+16*k,40+6*sin(u*PI))
      case 'flagship':return viewAt(-.67-1.21*k,36-16*k,13+8*k)
      case 'ambush':return viewAt(-.46+.77*k,46-16*k,33-9*k)
      case 'shield':return viewAt(.86-.64*k,27+14*k,13.6+4*k)
      case 'broadside':return viewAt(1.08+1.03*k,58-26*k,25-6*k)
      case 'platform':return viewAt(-.65+.85*k,48-22*k,36-10*k)
      case 'breach':return viewAt(.47-.82*k,24+19*k,17-3*k)
      case 'gate':return viewAt(.36-.41*k,22-7*k,50-33*k)
      case 'solveig':return viewAt(-1.07+.79*k,26+12*k,18+10*k)
      case 'cinnabar':return viewAt(.22+.26*k,27-7*k,21.6-1.1*k)
    }
  }
  function pilot(t){
    switch(name){
      case 'atlas':return {throttle:1,boost:t>.45&&t<3.2}
      case 'port':return {throttle:1,steer:t<1.5?-.26:0}
      case 'belt':return {throttle:1,boost:t<2.35}
      case 'ore':{
        ore??=g.campaign.loot.find(d=>d.veinId===rock.id)
        if(t<3.3){
          const hit=v.miningView.pick(g,guide())
          if(hit.rockId===rock.id)aim=hit
          return {...aim,fire:t<3.05}
        }
        return {capture:!!ore,lootId:ore?.id,throttle:t>5.05?1:0,steer:t>5.1?.54:0}
      }
      case 'wreck':return {brake:t>1.9,interact:t>1.65&&t<1.74}
      case 'gravity':return {throttle:1,boost:t>.25}
      case 'rift':return {throttle:1,steer:.24}
      case 'flagship':{
        focus=g.enemies.find(e=>e.hp>0)
        const lock=focus?{ax:focus.x-p.x,az:focus.z-p.z,fire:t>1.2}:{}
        return {...lock,throttle:1,boost:t>.6&&t<3.7}
      }
      case 'gate':return {throttle:1,boost:true}
      case 'solveig':return {boost:t<1.68,throttle:1,steer:t>1.42?.38:0}
      case 'cinnabar':return {throttle:1,steer:t<1.4?-.16:0}
      default:return combat(t)
    }
  }
  function setupCombat(){
    if(name==='spinner'||name==='platform'){
      const split=name==='platform'
      rig(split?'cruiser':'frigate',split?'rail':'pulse')
      g.campaign.signalAccess=true
      if(split)g.signals.won.push(signal.dossiers[0].reward)
      if(!signal.selectSignal(g,Number(split)))throw Error('No beacon')
      const s=g.signals.active
      launch(s,.01,9,PI)
      if(!signal.summon(g))throw Error('No signal')
      // Pick up each encounter at the start of a mechanic, after arrival.
      g.time+=26
      g.lastTraffic=g.time
      Object.assign(s,{entry:0,elapsed:26,phase:split?3:2,clock:split?0:14.3,
        cooldown:.34,hp:split?186:440,angle:-.3,guard:0})
      launch(s,split?0:-9,split?19:12,split?PI:PI-.63,split?2.35:1)
      signal.tickSignal(g,1/120)
      focus=s
      return
    }
    if(!['ambush','shield','broadside','breach'].includes(name))return
    const close=name==='shield',final=name==='breach',side=name==='broadside'
    rig(close?'frigate':'cruiser',({ambush:'beam',shield:'gatling',broadside:'salvo',breach:'rail'})[name])
    const patrol=target(final?'R8':side?'R7':'R10')
    if(side)launch(patrol,13,0,-PI/2,4)
    else launch(patrol,0,14,PI,close?5:final?2.4:3.8)
    g.engage(patrol)
    patrol.reaction=.02
    // Arrange a crossfire with the actual watch, then hand it to the AI.
    // Start the last take with the cruiser already damaged by the first pass.
    const ranks=final?[[-13,8],[9,12],[-7,22],[0,12]]:
      side?[[-14,0],[-9,9],[-21,-10],[-4,-11]]:
      [[0,17],[-9,11],[12,16],[7,6],[-12,24]]
    for(const [i,e] of patrol.members.entries()){
      const [x,d]=ranks[i]
      Object.assign(e,{x:p.x+x,z:p.z-d,vx:0,vz:1.1,gun:.1+.07*i})
      e.angle=heading(e,p)
      for(const t of e.turrets)t.angle=e.angle+t.yaw
      if(final&&e.kind==='heavy')Object.assign(e,{hp:126,shield:0})
      if(side&&i<2)Object.assign(e,{hp:55,shield:0})
    }
    focus=patrol.members[final?3:0]
  }
  function combat(t){
    if(!focus?.hp)focus=g.enemies.filter(e=>e.hp>0).sort((a,b)=>distance(p,a)-distance(p,b))[0]
    if(!focus)return {throttle:.7}
    const ax=focus.x-p.x,az=focus.z-p.z
    const steer=clamp(2.1*turn(p.angle,heading(p,focus))-.47*p.omega,-1,1)
    const input={ax,az,steer,fire:true,primary:true}
    switch(name){
      case 'spinner':return {...input,strafe:1,primary:t>1.9,fire:t>1.6}
      case 'ambush':return {...input,strafe:-.48,primary:t>.36}
      case 'shield':return {...input,strafe:1,steer:-.53,fire:t>1.15,primary:t>1.5}
      case 'broadside':return {...input,strafe:.87,primary:t>.4}
      case 'platform':return {...input,fire:false,primary:t>2.04}
      case 'breach':return {...input,fire:t>1.4,primary:t>.49,throttle:t>1.3?1:0}
    }
  }
  function advance(next){
    while(frame<next){
      frame++
      const t=frame*dt
      camera(t/duration)
      let input
      for(let i=0;i<substeps;i++){
        input=pilot(t+i/120)
        g.step(1/120,input)
        stepLife(g,1/120,input)
        g.mining.step(1/120,input)
        fx.update(1/120)
      }
      if(g.end)throw Error(name+' '+g.end+' at '+t)
      // Maintain particle tails during sparse storyboard renders.
      if(frame!==next&&frame%6)continue
      instruments.predict(g,input)
      v.fight(g,fx.shake(true),dt)
      const point=rock?(ore&&!g.mining.received?ore:rock):focus
      const rest={x:v.w*(name==='cinnabar'?.72:.62),y:v.h*.345}
      const pos=rock&&!ore?guide():point?v.project(point.x,point.z,point===ore?.23:0):rest
      cursor.x=clamp(pos.x,20,v.w-20);cursor.y=clamp(pos.y,20,v.h-20)
      v.aim(cursor,p,g.enemies)
      if(rock)v.miningView.pick(g,cursor)
      drawHud()
      signals.update(true)
      radio.update(true)
      logo(name==='cinnabar'?t:-1)
      if(!document.querySelector('#instruments').checkVisibility({opacityProperty:true,visibilityProperty:true})||
        !document.querySelector('#dial').checkVisibility()||fx.hideUI||v.camera.fov!==44||v.camera.view?.enabled||!validView(v))
        throw Error('Invalid cockpit at '+(at+t))
    }
  }
  return {
    async prepare(data){
      campaign=data
      await document.fonts.ready
      await document.fonts.load('600 22px Unbounded','ДЕВЯТЫЙ ГОЛОС')
    },
    begin,advance,
    report(){
      return {name,cues,summary:{hp:p.hp,shield:Math.ceil(p.shield),kills:g.kills,cargo:g.campaign.cargo.length,
        impact:cues.filter(c=>c.event==='impact').length,events:cues.length}}
    }
  }
}
