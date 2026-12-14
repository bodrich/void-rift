import {scanRadius} from './prospecting.js'
import {droneStages} from './collector.js'
import * as T from 'three'
import {distance,clamp} from './flight.js'
import {reach,receiver,tractorLock} from './salvage.js'
import {stackable,MINERALS} from './cargo.js'
import {resale} from './inventory.js'
import {Manifest,cargoName,sockets} from './manifest.js'
import {box,overlaps,placePin,pinLeader} from './hud-layout.js'
import {MiningHUD,bracket,progressRing,sweetSpot,metres,cyan,warning} from './mining-hud.js'
import {veinOverlay,salvageKit,CuttingBeam,TractorBeam} from './mining-fx.js'

const oreTint=item=>MINERALS[item.kind]?.color??cyan
const zHeight=drop=>drop.y??.23
const visible=(v,p,r=0)=>!p.behind&&p.x+r>0&&p.y+r>0&&p.x-r<v.w&&p.y-r<v.h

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
    this.claw=new T.Sprite(new T.SpriteMaterial({map:view.glow,color:0x75f6ff,transparent:true,
      depthWrite:false,blending:T.AdditiveBlending}))
    this.claw.visible=false
    this.root.add(this.beam,this.tractor,this.drone,this.claw)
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
    this.beam.last=this.tractor.last=this.cut=this.blockedAt=undefined
    this.claw.visible=false
    this.root.visible=this.beam.visible=this.tractor.visible=false
    for(const s of this.surfaces.values())s.userData.lastCut=undefined
    for(const shell of this.surfaces.values())shell.removeFromParent()
    if(this.open)this.sheet.dialog.close()
  }
  event(name,drop,time){
    if(name==='extract')this.cut={drop,time}
    if(name==='denied'||name==='release'||name==='capture')this.blockedAt=time
    if(name==='release'&&this.tractor.visible&&this.tractor.beam.visible)this.tractor.last=time
    if(name==='pickup')this.blockedAt=this.tractor.last=undefined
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
    const lights=this.kit.material.uniforms
    lights.claw.value.w=lights.transfer.value.w=0
    this.claw.visible=false
    if(this.cut&&t-this.cut.time>=.46)this.cut=null
    this.drone.visible=!!lock?.drone
    if(lock?.drone){
      const p=lock.position,b=lock.stage===0?lock.drop:game.player
      this.drone.position.set(p.x,p.y,p.z)
      this.drone.rotation.y=Math.atan2(b.x-p.x,b.z-p.z)
      if(lock.stage<2&&!lock.drop.taken){
        const d=lock.drop
        const gain=1-T.MathUtils.smoothstep(distance(p,d),.12,2.64)
        this.claw.visible=gain>0
        this.claw.material.opacity=gain
        this.claw.scale.setScalar(.77)
        this.claw.position.set(d.x,zHeight(d)+.27,d.z)
        lights.claw.value.set(d.x,zHeight(d)+.27,d.z,gain)
      }
    }
    if(lock&&!lock.drone)this.tractor.aim(receiver(game.player,lock),new T.Vector3(lock.drop.x,zHeight(lock.drop),lock.drop.z),
      t,lock.progress,v.reducedMotion,v.hullScale,v.hero.quaternion)
    else if(g.received&&g.received.time>(this.blockedAt??-1)&&t-g.received.time<.29)
      this.tractor.receive(receiver(game.player,g.received),t-g.received.time,v.hullScale)
    else this.tractor.interrupt(t)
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
      if(r.id===this.cut?.drop.veinId){
        const age=t-this.cut.time
        const next=contact?.rock===r?T.MathUtils.smoothstep(age,.08,.27):0
        u.impact.value.w*=1-T.MathUtils.smoothstep(age,0,.08)+next
      }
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
      if(drop===this.cut?.drop){
        const age=t-this.cut.time
        const gain=(1-T.MathUtils.smoothstep(age,.11,.46))*T.MathUtils.smoothstep(age,-.043,.055)
        lights.transfer.value.set(drop.x,zHeight(drop),drop.z,gain)
      }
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
  hud(game,ctx,dial){
    const v=this.view,g=game.mining,p=game.player
    const {lock,contact}=g
    ctx.save()
    const hud=new MiningHUD(ctx,v,dial)
    let feedback=g.until>game.time?g.message:''
    const fragment=feedback?g.fragment:null
    const capture=game.key('capture')
    const rock=p.loadout.drill&&this.hover.rockId
    const fresh=fragment&&(!rock||!fragment.veinId||fragment.veinId===rock)
    const selected=lock?.drop.id??this.hover.lootId??(fresh?fragment.id:null)
    const showRock=rock&&(contact||!selected||lock?.drone||game.campaign.overheated)
    if(showRock)hud.vein(game,this.hover)
    for(const drop of g.drops()){
      const d=reach(p,drop)
      if(d>31||drop===g.returning?.drop)continue
      if(drop===lock?.drop){
        if(lock.drone)continue
        if(lock.progress>.5){
          progressRing(ctx,{x:v.w*.5,y:v.h*.72},16,lock.progress)
          continue
        }
      }
      const pos=v.project(drop.x,drop.z,zHeight(drop,lock))
      if(!visible(v,pos))continue
      const remaining=Math.ceil((drop.expires??Infinity)-game.time)
      const color=remaining<=60?warning:oreTint(drop.item)
      const r=clamp(pos.px*.52,8,46)
      if(drop.id!==selected||contact){
        // Projected fragments can sit on top of the vein. Never give an
        // empty patch of space a pickup frame while the player is drilling.
        if(hud.frame&&overlaps(hud.frame,box(pos.x,pos.y,2*r,2*r))){
          if(!contact)hud.text('◇',pos.x,pos.y,color)
          continue
        }
        const label=remaining<=60?remaining+' с':drop===fragment?'×'+drop.item.quantity:capture
        const tag=placePin(dial,v.w,v.h,pos.x,pos.y-8,Math.max(hud.width(label)+6,2*r),2*r+20)
        const anchor={x:tag.x,y:tag.y+8}
        pinLeader(ctx,dial,v.w,v.h,pos.x,pos.y,anchor.x,anchor.y,color)
        bracket(ctx,anchor,r,color,false)
        hud.text(label,anchor.x,anchor.y-r-11,color)
        continue
      }
      bracket(ctx,pos,r,color,true)
      if(lock){
        progressRing(ctx,pos,r+5,lock.progress)
        hud.cue(pos,r+5,'Удерживайте',capture)
        continue
      }
      const item=drop.item,ore=item.type==='mineral'
      const name=cargoName(item)+(stackable(item)?' ×'+item.quantity:'')
      const time=remaining<=60?remaining+' с':''
      const space=item.volume+(item.volume===1?' место':item.volume<5?' места':' мест')
      const detail=ore?'':(stackable(item)?'':sockets(item)+'    ')+space+'    '+resale(item)+' CR'
      const issue=g.captureIssue(tractorLock(p,drop))
      if(issue?.message===feedback)feedback=''
      const action=issue?hud.action(issue.hint??issue.message,'',warning):hud.action('Подобрать',capture)
      hud.title(pos,r,name,color,time||(!ore||d>14?metres(d):''),detail,action)
    }
    for(const vein of g.veins){
      if(rock===vein.id)continue
      if(!vein.scanned&&!vein.temporary||!vein.sections||!g.visible.has(vein.id))continue
      const r=g.rocks.get(vein.id)
      if(distance(r,p)>(vein.temporary&&game.campaign.industry.survey.enabled?52:scanRadius(game)))continue
      const pos=v.project(r.x,r.z)
      const text=(vein.temporary?'Ⅱ Скол  ':'◇ ')+vein.id
      const font='500 11px "IBM Plex Mono",monospace'
      const tag=box(pos.x,pos.y-pos.px*r.r-10,hud.width(text,font)+8,16)
      if(dial.occupied.some(b=>overlaps(b,tag)))continue
      hud.text(text,tag.x,tag.y,MINERALS[vein.kind].color,font)
      dial.occupied.push(tag)
    }
    if(lock?.drone){
      const d=lock.drop,point=v.project(lock.position.x,lock.position.z,lock.position.y)
      if(visible(v,point)){
        progressRing(ctx,point,13,lock.progress)
        hud.title(point,13,'Сборщик',cyan,metres(reach(p,d)),droneStages[lock.stage]+'   '+d.item.name)
      }
    }
    if(feedback&&(!fragment||contact)&&!(showRock&&feedback==='Ценной жилы нет')){
      hud.text(feedback,v.w/2,v.h-dial.footer-18,cyan)
    }
    ctx.restore()
  }
}
