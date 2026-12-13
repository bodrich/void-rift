import {scanRadius} from './prospecting.js'
import {droneStages} from './collector.js'
import * as T from 'three'
import {distance,clamp} from './flight.js'
import {reach,receiver} from './salvage.js'
import {stackable,MINERALS} from './cargo.js'
import {resale} from './inventory.js'
import {Manifest,cargoName,sockets} from './manifest.js'
import {placePin,pinLeader} from './hud-layout.js'
import {veinOverlay,salvageKit,CuttingBeam,TractorBeam} from './mining-fx.js'

const tau=Math.PI*2
const cyan='#78f8ff',warm='#ffdc8d',error='#ff906f'
const oreTint=item=>MINERALS[item.kind]?.color??cyan
const zHeight=drop=>drop.y??.23
const metres=d=>Math.round(d*20)+' м'
const visible=(v,p,r=0)=>!p.behind&&p.x+r>0&&p.y+r>0&&p.x-r<v.w&&p.y-r<v.h

function sweetSpot(p,r,time){
  const size=clamp(r*.23,6,18)
  return {x:p.x+r*.48*Math.cos(time*1.55),y:p.y+r*.39*Math.sin(time*2.04+.5),size}
}

function bracket(ctx,p,r,color,selected){
  ctx.save()
  ctx.translate(p.x,p.y)
  ctx.strokeStyle=color
  ctx.lineWidth=selected?2:1.2
  ctx.beginPath()
  for(let i=0;i<4;i++){
    ctx.moveTo(r*.48,-r);ctx.lineTo(r,-r);ctx.lineTo(r,-r*.48)
    ctx.rotate(Math.PI/2)
  }
  ctx.stroke()
  ctx.restore()
}

function arc(ctx,p,r,k,color,width=2){
  ctx.beginPath()
  ctx.arc(p.x,p.y,r,-Math.PI/2,-Math.PI/2+tau*k)
  ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke()
}

function label(ctx,view,p,lines,tint,bars=[]){
  ctx.font='500 12px "IBM Plex Mono",monospace'
  const longest=Math.max(...lines.map(l=>ctx.measureText(l).width))
  const w=Math.min(view.w-16,Math.ceil(longest)+22),h=lines.length*17+14+bars.length*6
  // Keep the contact, laser path and central instruments visible.
  const left=p.x<view.w/2
  const room=left?p.x:view.w-p.x
  const x=clamp(left?p.x-w-39:p.x+39,8,view.w-w-8)
  const above=p.y>h+Math.max(115,view.h*.2)
  const shift=room<w+68?Math.min(119,view.h*.145):0
  const y=clamp(shift?(above?p.y-h-shift:p.y+shift):p.y-h/2,
    44,Math.max(44,view.h-h-Math.min(128,.15*view.h)))
  ctx.shadowBlur=0
  ctx.fillStyle='rgba(2,8,23,.89)'
  ctx.fillRect(x,y,w,h)
  ctx.fillStyle=tint
  ctx.fillRect(x,y,2,h)
  ctx.textAlign='left'
  for(let i=0;i<lines.length;i++){
    ctx.fillStyle=i?'#edf7ff':tint
    ctx.fillText(lines[i],x+11,y+18+17*i,w-21)
  }
  bars.forEach(([fraction,color],i)=>{
    const top=y+h-(bars.length-i)*6-4
    ctx.fillStyle='#354360'
    ctx.fillRect(x+10,top,w-20,2)
    ctx.fillStyle=color
    ctx.fillRect(x+10,top,(w-20)*clamp(fraction,0,1),2)
  })
}

function collectorModel(){
  const group=new T.Group()
  const shell=new T.MeshStandardMaterial({color:0xb1bdda,metalness:.72,roughness:.36})
  const hull=new T.MeshStandardMaterial({color:0x35466e,metalness:.53,roughness:.31})
  const strip=new T.MeshBasicMaterial({color:new T.Color(.19,2.6,3.8)})
  const box=(mat,x,y,z,w,h,d)=>{
    const part=new T.Mesh(new T.BoxGeometry(w,h,d),mat)
    part.position.set(x,y,z)
    group.add(part)
  }
  box(hull,0,0,0,.48,.22,.68)
  box(shell,0,.12,0,.42,.09,.5)
  box(strip,0,.05,.35,.33,.06,.04)
  for(const s of [-1,1]){
    box(shell,s*.33,0,0,.18,.14,.51)
    box(strip,s*.33,.04,-.26,.13,.097,.07)
    box(hull,s*.32,-.21,.05,.075,.3,.09)
    box(shell,s*.27,-.35,.05,.16,.047,.1)
  }
  return group
}

export class MiningView {
  pickRay=new T.Raycaster()
  kit=salvageKit()
  sheet=new Manifest(this.kit.geometries)
  debris=[]
  surfaces=new Map()
  root=new T.Group()
  hover={}
  constructor(view){
    this.view=view
    view.miningView=this
    this.beam=new CuttingBeam(view.glow)
    this.tractor=new TractorBeam(view.glow)
    this.drone=collectorModel()
    this.root.add(this.beam,this.tractor,this.drone)
    view.scene.add(this.root)
  }
  prepare(batch){
    const first=this.overlay('Y1-1','scheelite')
    first.geometry=this.view.atlas.stones.get('Y1-1').geometry
    const sample=new T.Mesh(this.kit.geometries.container,this.kit.material)
    sample.frustumCulled=false
    batch.add(first,sample)
  }
  get open(){return this.sheet.open}
  toggle(game){this.sheet.toggle(game)}
  clear(){
    this.hover={}
    this.beam.last=undefined
    this.root.visible=this.beam.visible=this.tractor.visible=false
    for(const s of this.surfaces.values())s.userData.lastCut=undefined
    for(const shell of this.surfaces.values())shell.removeFromParent()
    if(this.open)this.sheet.dialog.close()
  }
  pick(game,cursor){
    const g=game.mining,v=this.view
    const hit=this.hover={}
    if(!g)return hit
    let nearest=Infinity
    for(const drop of g.drops()){
      if(drop.expires<=game.time||reach(game.player,drop)>31)continue
      const p=v.project(drop.x,drop.z,.23)
      const d=Math.hypot(p.x-cursor.x,p.y-cursor.y)
      if(visible(v,p)&&d<nearest&&d<clamp(p.px*.66,25,56)){
        hit.lootId=drop.id
        nearest=d
      }
    }
    if(!game.player.loadout.drill||v.pick?.target)return hit
    this.pickRay.setFromCamera({x:cursor.x/v.w*2-1,y:1-cursor.y/v.h*2},v.camera)
    // Only solid meshes in the radar footprint participate in picking.
    // Sparks, mineral overlays and translucent sprites cannot catch clicks.
    let depth=Infinity
    for(const rock of game.obstacles(game.player,game.player,scanRadius(game))){
      if(!rock.field||distance(rock,game.player)>scanRadius(game))continue
      const mesh=v.atlas?.stones.get(rock.id)
      if(!mesh?.visible)continue
      const p=v.project(rock.x,rock.z)
      const r=p.px*rock.r
      if(p.behind||Math.hypot(cursor.x-p.x,cursor.y-p.y)>r*1.65)continue
      const first=this.pickRay.intersectObject(mesh,false)[0]
      if(!first||first.distance>=depth)continue
      depth=first.distance
      hit.rockId=rock.id
      hit.hit=first.point
      const q=sweetSpot(p,r,game.time)
      hit.precise=Math.hypot(cursor.x-q.x,cursor.y-q.y)<=q.size
    }
    return hit
  }
  overlay(id,kind){
    if(!this.surfaces.has(id))this.surfaces.set(id,veinOverlay(kind))
    return this.surfaces.get(id)
  }
  update(game,photoCenter=null){
    const v=this.view,g=game.mining,t=game.time
    this.root.visible=!!g
    if(!g)return
    const {contact}=g,lock=g.lock??game.questHold?.lock
    this.tractor.visible=false
    this.drone.visible=!!lock?.drone
    if(lock?.drone){
      const p=lock.position,b=lock.stage===0?lock.drop:game.player
      this.drone.position.set(p.x,p.y,p.z)
      this.drone.rotation.y=Math.atan2(b.x-p.x,b.z-p.z)
    }
    if(lock&&!lock.drone)this.tractor.aim(receiver(game.player,lock),new T.Vector3(lock.drop.x,zHeight(lock.drop),lock.drop.z),
      t,lock.progress,v.reducedMotion,v.hullScale)
    else if(g.received&&t-g.received.time<.29)
      this.tractor.receive(receiver(game.player,g.received),t-g.received.time,v.hullScale)
    const target=contact?.hit??this.hover.hit
    const mount=v.hero.userData.drill
    this.beam.cool(t)
    if(mount){
      if(target){
        const local=v.hero.worldToLocal(new T.Vector3(target.x,target.y??0,target.z)).sub(mount.position)
        mount.rotation.set(Math.atan2(local.y,Math.hypot(local.x,local.z)),
          Math.atan2(-local.x,-local.z),0,'YXZ')
      }else mount.rotation.set(0,0,0)
      if(contact&&v.hero.visible){
        const start=mount.localToWorld(new T.Vector3(0,0,-1.68))
        const end=new T.Vector3(target.x,target.y??0,target.z)
        this.beam.aim(start,end,t,g.vein(contact.rock.id)?.progress??0,v.reducedMotion)
      }
    }
    // A photo can frame another part of the sector. Do not let the lens
    // affect the renewal rules checked against the pilot's actual view.
    const focus=photoCenter??game.player
    if(!photoCenter)g.visible.clear()
    if(this.rareShell)this.rareShell.visible=false
    for(const vein of g.veins){
      const r=g.rocks.get(vein.id),stone=v.atlas?.stones.get(r.id)
      if(!photoCenter&&stone?.visible){
        const p=v.project(r.x,r.z)
        if(visible(v,p,r.r*p.px*1.35))g.visible.add(r.id)
      }
      const fade=clamp((52-distance(r,focus))/14,0,1)
      const active=fade>0&&stone?.visible&&vein.sections>0
      if(!active){
        const shell=this.surfaces.get(vein.id)
        if(shell)shell.visible=false
        continue
      }
      const shell=this.overlay(vein.id,vein.kind)
      shell.visible=true
      shell.geometry=stone.geometry
      if(shell.parent!==stone)stone.add(shell)
      const u=shell.material.uniforms
      if(vein.temporary)this.rareShell=shell
      u.rare.value=vein.temporary?(vein.scanned?2:1):0
      u.strength.value=fade*(.66+.34*vein.sections/vein.total)
      u.progress.value=vein.progress
      if(contact?.rock.id===r.id){
        u.impact.value.set(target.x,target.y??0,target.z,1)
        shell.userData.lastCut=t
      }else u.impact.value.w=clamp(1-(t-(shell.userData.lastCut??-1))/.39,0,1)
    }
    let n=0
    for(const drop of g.drops()){
      const d=distance(drop,focus)
      if(d>60+game.player.extent)continue
      const key=stackable(drop.item)?drop.item.kind:'container'
      const geometry=this.kit.geometries[key]
      if(!this.debris[n]){
        const obj=new T.Mesh(geometry,this.kit.material)
        this.root.add(obj)
        this.debris.push(obj)
      }
      const obj=this.debris[n++]
      obj.visible=true
      obj.geometry=geometry
      obj.scale.setScalar(clamp((60+game.player.extent-d)/16,0,1))
      obj.position.set(drop.x,zHeight(drop,lock),drop.z)
      const release=g.returning
      if(drop===release?.drop){
        const k=clamp((t-release.start)/.29,0,1)
        if(k>=1)g.returning=null
        else{
          obj.position.lerp(release.pos,1-k*k*(3-2*k))
          obj.position.y=release.pos.y+(.23-release.pos.y)*clamp((k-.66)*3,0,1)
        }
      }
      const spin=lock?.drop===drop?t-lock.progress**2*lock.seconds*.5:t
      obj.rotation.set(.34+spin*.21,spin*.53+(drop.expires??drop.slot),.57*Math.sin(.72*spin))
    }
    while(n<this.debris.length)this.debris[n++].visible=false
  }
  hud(game,cursor,ctx,dial){
    const v=this.view,g=game.mining,p=game.player
    const {lock,contact}=g
    ctx.save()
    ctx.shadowColor='#000619'
    ctx.shadowBlur=3
    let active
    for(const drop of g.drops()){
      const d=reach(p,drop)
      if(d>31||drop===g.returning?.drop)continue
      if(drop===lock?.drop&&!lock.drone&&lock.progress>.5){
        arc(ctx,{x:v.w*.5,y:v.h*.72},16,lock.progress,cyan,2.8)
        continue
      }
      const pos=v.project(drop.x,drop.z,zHeight(drop,lock))
      if(!visible(v,pos))continue
      const selected=lock?lock.drop===drop:drop.id===this.hover.lootId
      const remaining=(drop.expires??Infinity)-game.time
      const color=remaining<60?error:oreTint(drop.item)
      const r=clamp(pos.px*.52,8,46)
      if(!selected){
        const tag=placePin(dial,v.w,v.h,pos.x,pos.y-8,Math.max(28,2*r),2*r+16)
        const anchor={x:tag.x,y:tag.y+8}
        pinLeader(ctx,dial,v.w,v.h,pos.x,pos.y,anchor.x,anchor.y,color)
        bracket(ctx,anchor,r,color,false)
        ctx.font='500 11px "IBM Plex Mono",monospace'
        ctx.fillStyle=color;ctx.textAlign='center'
        ctx.fillText(remaining<60?Math.ceil(remaining)+' с':'V',anchor.x,anchor.y-r-6)
      }else{
        bracket(ctx,pos,r,color,true)
        active=drop
        if(lock)arc(ctx,pos,r+5,lock.progress,cyan,2.8)
      }
    }
    for(const vein of g.veins){
      if(!vein.scanned&&!vein.temporary||!vein.sections||!g.visible.has(vein.id))continue
      const r=g.rocks.get(vein.id)
      if(distance(r,p)>(vein.temporary&&game.campaign.industry.survey.enabled?52:scanRadius(game)))continue
      const pos=v.project(r.x,r.z)
      ctx.fillStyle=MINERALS[vein.kind].color
      ctx.font='500 11px "IBM Plex Mono",monospace'
      ctx.textAlign='center'
      ctx.fillText((vein.temporary?'Ⅱ Скол · ':'◇ ')+vein.id,pos.x,pos.y-pos.px*r.r-7)
    }
    const feedback=g.until>game.time?g.message:''
    if(lock?.drone){
      const d=lock.drop,point=v.project(lock.position.x,lock.position.z,lock.position.y)
      if(visible(v,point))label(ctx,v,point,['Сборщик · '+droneStages[lock.stage],
        d.item.name+' · '+metres(reach(p,d))+' · '+d.item.volume+' мест'],cyan,[[lock.progress,cyan]])
      active=null
    }
    if(active&&!contact){
      const item=active.item
      const d=reach(p,active)
      const reason=lock?'Держите '+game.key('capture')+' · '+Math.floor(lock.progress*100)+'%':d>14?'Подойдите на 280 м':
        game.blocked(p,active)?'Путь перекрыт':g.free<item.volume?'Не хватает места':'Удерживайте '+game.key('capture')
      const ore=stackable(item)
      const time=Math.max(0,Math.ceil((active.expires??Infinity)-game.time))
      const lines=[cargoName(item)+(ore?' ×'+item.quantity:'')+' · '+metres(d),
        (ore?'':sockets(item)+' · ')+'Объём '+item.volume+' · '+resale(item)+' CR',
        reason+(active.slot!=null?' · Утиль':' · '+Math.floor(time/60)+':'+String(time%60).padStart(2,'0'))]
      if(feedback)lines.push(feedback)
      label(ctx,v,cursor,lines,time<=60?error:oreTint(item))
    }else if(p.loadout.drill&&this.hover.rockId){
      const r=g.rocks.get(this.hover.rockId)
      const vein=g.vein(r.id)
      const pos=v.project(r.x,r.z)
      const size=r.r*pos.px
      const status=g.obstruction(r,this.hover.hit)
      const color=status?error:MINERALS[vein.kind].color
      const range=metres(distance(p,this.hover.hit))
      bracket(ctx,pos,size*1.1,color,true)
      const lines=[],bars=[]
      if(vein){
        const ore=MINERALS[vein.kind]
        lines.push((vein.temporary&&!vein.scanned?'Скол':ore.name)+' · '+range)
        if(vein.scanned&&p.ship==='prototype-imprint'&&!game.blocked(p,r,r.id)){
          lines.push('До зоны бурения · '+metres(Math.max(0,reach(p,this.hover.hit)-p.loadout.drill.range)))
        }
        if(vein.renewAt&&game.campaign.personnel?.skills.includes('survey3'))lines.push('Обновление через '+Math.max(0,Math.ceil(vein.renewAt-game.time))+' с')
        if(vein.scanned)lines.push('Секций '+vein.sections+' · '+ore.price+' CR/ед. · Свободно '+g.free)
        else lines.push(game.key('alt')+' · Осмотреть')
        if(!status){
          const q=sweetSpot(pos,size,game.time)
          const accurate=this.hover.precise
          ctx.fillStyle=accurate?'#99fff781':'#fffeb533'
          ctx.beginPath();ctx.arc(q.x,q.y,q.size,0,tau);ctx.fill()
          arc(ctx,q,q.size,1,accurate?cyan:warm,1.25)
          const bonus=vein.progress?vein.precise>=vein.progress*.7:accurate
          lines.push((contact?'Бурение '+Math.floor(vein.progress*100)+'%':game.key('fire')+' · Бурить')+
            ' · Выход '+(bonus?'2 + 1':'2'))
          if(g.free<(bonus?3:2))lines.push('Мало места · груз останется снаружи')
          if(contact||vein.progress){
            lines.push('Нагрев '+Math.round(g.heat*100)+'% · Точность '+Math.round(100*vein.precise/(vein.progress||1))+'%')
            bars.push([vein.progress,cyan],[g.heat,g.heat>.8?error:warm])
          }
        }else lines.push(status)
      }else lines.push((game.campaign.scanned[r.id]?'Ценной жилы нет':'Камень · '+game.key('alt')+' для осмотра')+' · '+range)
      if(feedback&&!lines.some(s=>s.includes(feedback)))lines.push(feedback)
      label(ctx,v,cursor,lines,color,bars)
    }else if(feedback)label(ctx,v,cursor,[feedback],cyan)
    ctx.restore()
  }
}
