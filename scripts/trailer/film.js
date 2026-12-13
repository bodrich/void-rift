// A fixed-step pilot for the live game, loaded only by render.mjs.
import {shots,fps,titleAt} from './edit.mjs'
import {wordmark} from './titles.js'
import {DEFAULT_VIEW,setFlightView} from '../../src/flight-camera.js'
import {turn,clamp,heading,distance} from '../../src/flight.js'
import {BY_ID} from '../../src/sector.js'
import {travelSnapshot} from '../../src/star-routes.js'
import {getLoadout,issueModule,transact} from '../../src/inventory.js'
import {shipSpec} from '../../src/fleet.js'
import {stepLife} from '../../src/sector-life.js'
import * as signal from '../../src/signals.js'

const {PI,sin,cos}=Math
const dt=1/fps
const substeps=120/fps

export function stage({view:v,fx,cursor,drawHud,signals,radio,instruments,lighting,start}){
  const logo=wordmark()
  let campaign,g,p,name,at,frame,cues,aim,rock,ore,focus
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
  // The game owns camera position, including speed lead, recoil and the
  // normal hull-size correction. Reject even a single drag or wheel delta.
  function checkView(){
    const {bearing,inclination,range}=DEFAULT_VIEW
    if(v.bearing!==bearing||v.inclination!==inclination||v.range!==range||
      v.targetRange!==range||v.shiftX||v.shiftY||v.returning||
      v.camera.fov!==44||v.camera.view?.enabled)throw Error('Non-default camera at '+(at+frame*dt))
  }
  // Track the moving drill guide with the same screen-space motion as the
  // reticle in MiningView. Only its real mesh pick determines the yield.
  function guide(){
    const q=v.project(rock.x,rock.z),r=rock.r*q.px
    return {x:q.x+r*.48*cos(g.time*1.55),y:q.y+r*.39*sin(g.time*2.04+.5)}
  }
  function begin(index){
    ;[name,at]=shots[index]
    frame=-1;cues=[];rock=ore=focus=aim=null
    window.seed=4129+index*839
    const remote=name==='solveig'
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
    lighting.warmth.value=+['ore','platform'].includes(name)
    const emit=g.emit
    g.emit=(event,o,...rest)=>{
      if(['impact','explosion','blast','gun','muzzle','hostile','extract','capture','pickup','boost','inspect','charge','drill','scan'].includes(event)){
        const source=event==='impact'?o.target:o
        const pan=source.x==null?0:clamp(v.project(source.x,source.z).x/v.w*2-1,-1,1)
        cues.push({event,at:at+Math.max(0,frame)*dt,pan,kind:o.kind,shield:!!o.absorbed,broken:o.broken})
      }
      emit(event,o,...rest)
    }
    if(name==='atlas'){
      const q=target('B2')
      launch(q,-23,15,1.82,5)
      Object.assign(g.civilians[3],{x:q.x-14,z:q.z+1.2,angle:PI/2,load:4,wait:0,status:'В пути'})
    }
    if(name==='ore'){
      const c=g.campaign
      c.docked=true;c.port='B2'
      if(!transact(c,{action:'buy',kind:'drill'})||!transact(c,{action:'equip',id:c.items.at(-1).id,slot:'port'}))throw Error('Drill')
      c.docked=false
      g.refit(getLoadout(c));p=g.player;v.equip(p.loadout)
      rock=g.mining.rocks.get('Y5-1')
      launch(rock,10.4,5,-2,1.4)
      target('Y5')
    }
    if(name==='rift')launch(target('P6'),-39,12,PI/2+.10,6.5)
    if(name==='solveig'){
      rig('cruiser','beam','octa')
      launch(target('SB1'),-22,15,PI/2+.32,7)
    }
    if(name==='platform')setupPlatform()
    if(name==='ambush'||name==='gate')setupPatrol()
    setFlightView(v)
    v.trails.clear();v.fire.clear();v.optics.reset();v.lead.set(0,0,0)
    v.fight(g,{x:0,z:0},dt)
    if(rock)g.mining.inspect(rock)
    drawHud()
    logo(-1)
  }
  function setupPlatform(){
    rig('cruiser','rail')
    g.campaign.signalAccess=true
    g.signals.won.push(signal.dossiers[0].reward)
    if(!signal.selectSignal(g,1))throw Error('No beacon')
    const s=g.signals.active
    launch(s,.01,9,PI)
    if(!signal.summon(g))throw Error('No signal')
    // Resume just as the two sections begin to separate.
    g.time+=26
    g.lastTraffic=g.time
    Object.assign(s,{entry:0,elapsed:26,phase:3,clock:0,cooldown:.34,hp:186,angle:-.3,guard:0})
    launch(s,0,26,PI,4.5)
    signal.tickSignal(g,1/120)
    focus=s
  }
  function setupPatrol(){
    const gate=name==='gate'
    rig('cruiser',gate?'salvo':'beam')
    const patrol=g.groupsById[gate?'R8':'R10']
    target(gate?'G1':'R10')
    if(gate)launch(BY_ID.G1,0,91,PI,7)
    else launch(patrol,0,14,PI,3.8)
    g.engage(patrol)
    patrol.reaction=gate?.52:.24
    // The patrol crosses the pilot's course. Its AI flies the entire take.
    const ranks=gate?[[-13,8],[9,15],[0,20],[-8,25],[12,29]]:
      [[0,17],[-9,11],[12,16],[7,6],[-12,24]]
    for(const [i,e] of patrol.members.entries()){
      const [x,d]=ranks[i]
      Object.assign(e,{x:p.x+x,z:p.z-d,vx:0,vz:1.1,gun:.1+.07*i})
      e.angle=heading(e,p)
      for(const t of e.turrets)t.angle=e.angle+t.yaw
      if(gate&&e.kind==='heavy')Object.assign(e,{hp:175,shield:0})
    }
    focus=gate?patrol.members.find(e=>e.kind==='heavy'):patrol.members[0]
  }
  function pilot(t){
    switch(name){
      case 'atlas':return {throttle:.86,steer:t>3.9&&t<6.4?.37:0}
      case 'ore':{
        ore??=g.campaign.loot.find(d=>d.veinId===rock.id)
        if(t<5.4){
          const hit=v.miningView.pick(g,guide())
          if(hit.rockId===rock.id)aim=hit
          const steer=clamp(turn(p.angle,heading(p,rock))*2-p.omega*.4,-.3,.3)
          return {...aim,fire:t>.2&&!ore,strafe:t<4.6?.22:0,steer}
        }
        return {capture:!!ore,lootId:ore?.id,throttle:t>7?1:0,steer:t>7?.54:0}
      }
      case 'rift':return {throttle:t<4.6?.94:.42,steer:t>5.5&&t<7.3?.68:0,interact:t>4.94&&t<5.1}
      case 'platform':return {ax:0,az:focus.z-p.z,primary:t>5.5&&t<6.1,
        throttle:t<3?.4:t>6.25?1:0,steer:t>6.4?-.62:0}
      case 'solveig':return {throttle:.91,steer:t>1.8&&t<5.2?.35:0}
      case 'ambush':case 'gate':return combat(t)
    }
  }
  function combat(t){
    if(name==='gate'&&t>=4){
      focus=null
      return {throttle:1,boost:t>5&&t<8.4}
    }
    if(!focus?.hp)focus=g.enemies.filter(e=>e.hp>0).sort((a,b)=>distance(p,a)-distance(p,b))[0]
    const aim=focus?{ax:focus.x-p.x,az:focus.z-p.z}:{}
    if(name==='gate'){
      return {...aim,fire:t>.5,primary:t>.7&&t<1.3,throttle:1}
    }
    if(!focus)return {throttle:.7}
    const steer=clamp(2.1*turn(p.angle,heading(p,focus))-.47*p.omega,-1,1)
    return {...aim,steer,strafe:t<4.8?-.48:.54,fire:true,primary:t>.36&&(t<3.4||t>5.1)}
  }
  function advance(next){
    while(frame<next){
      frame++
      const t=frame*dt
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
      const rest={x:v.w*(name==='solveig'?.72:.62),y:v.h*.345}
      const pos=rock&&!ore?guide():point?v.project(point.x,point.z,point===ore?.23:0):rest
      cursor.x=clamp(pos.x,20,v.w-20);cursor.y=clamp(pos.y,20,v.h-20)
      v.aim(cursor,p,g.enemies)
      if(rock)v.miningView.pick(g,cursor)
      drawHud()
      signals.update(true)
      radio.update(true)
      logo(at+t-titleAt)
      checkView()
      if(!document.querySelector('#instruments').checkVisibility({opacityProperty:true,visibilityProperty:true})||
        !document.querySelector('#dial').checkVisibility()||fx.hideUI)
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
      return {name,cues,view:{bearing:v.bearing,inclination:v.inclination,range:v.range},summary:{hp:p.hp,shield:Math.ceil(p.shield),kills:g.kills,cargo:g.campaign.cargo.length,
        impact:cues.filter(c=>c.event==='impact').length,events:cues.length}}
    }
  }
}
