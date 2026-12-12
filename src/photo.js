import * as T from 'three'

const select=id=>document.getElementById(id)
const panel=select('photo')
const aperture=select('aperture')
const exposure=select('brightness')
const rad=Math.PI/180

// The simulation stops entirely. Use a separate orbit around a snapshot of a
// world point, and leave the player's steering + follow-camera settings intact.
export class Photo {
  index=0
  dirty=true
  constructor(view,game){
    this.view=view
    this.game=game
    this.points=[{name:'VX-07 «Вектор»',position:view.hero.position.clone()}]
    for(const [v,ship] of view.enemies){
      this.points.push({name:v.kind==='heavy'?'Эсминец':'Фрегат',position:ship.position.clone()})
    }
    for(const burst of view.fire.blasts.children){
      if(burst.visible&&burst.userData.scale>2)
        this.points.push({name:'Взрыв',position:burst.position.clone()})
    }
    this.points.push({name:'Станция «Атлас»',position:view.orbit.station.position.clone()})
    this.points.push({name:'Верфь «Кеплер»',position:view.orbit.yard.position.clone(),yard:true})
    this.bearing=view.bearing
    this.inclination=view.inclination
    this.range=view.range
    this.refresh()
    panel.hidden=false
    document.body.classList.add('photograph')
    aperture.oninput=exposure.oninput=()=>{this.dirty=true}
  }
  refresh(){
    const point=this.points[this.index]
    select('subject').textContent=point.name
    this.center=point.position
    this.station=this.index>=this.points.length-2
    this.dirty=true
  }
  next(){
    this.index=(this.index+1)%this.points.length
    this.refresh()
    this.range=this.points[this.index].yard?57:this.station?36:this.index===0?12:8.7
  }
  turn(x,y){
    this.bearing-=x*.006
    this.inclination=T.MathUtils.clamp(this.inclination+y*.23,-84,86)
    this.dirty=true
  }
  zoom(amount){
    this.range=T.MathUtils.clamp(this.range*Math.exp(amount*.0012),this.station?12:5.7,68)
    this.dirty=true
  }
  render(){
    if(!this.dirty)return
    const {view:v,game:g}=this
    const {camera:c,optics:o}=v
    const radius=this.range*Math.max(1,1.21/c.aspect)
    const elevation=this.inclination*rad,arm=radius*Math.cos(elevation)
    c.position.set(arm*Math.sin(this.bearing),radius*Math.sin(elevation),arm*Math.cos(this.bearing)).add(this.center)
    c.lookAt(this.center)
    c.updateMatrixWorld()
    v.orbit.animate(g.time,c)
    o.update(v,g.player,g.time)
    o.angle.value=Math.max(.13,Math.abs(Math.sin(elevation)))
    o.focus.value=radius
    o.aperture.value=Number(aperture.value)*.01
    o.ev.value=2**Number(exposure.value)
    o.render(v.scene,c)
    this.dirty=false
  }
  save(){
    const {renderer:r,w,h,optics}=this.view
    const dpi=r.getPixelRatio()
    const ratio=Math.min(Math.max(2,dpi),3072/w,2048/h)
    const size=k=>{r.setDrawingBufferSize(w,h,k);optics.resize();this.dirty=true;this.render()}
    size(ratio)
    r.domElement.toBlob(blob=>{
      if(!blob){select('subject').textContent='Не удалось сохранить кадр';return}
      const link=document.createElement('a')
      link.download='VOID-RIFT-'+Date.now()+'.png'
      link.href=URL.createObjectURL(blob)
      link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href),10000)
    },'image/png')
    size(dpi)
  }
  close(){
    panel.hidden=true
    document.body.classList.remove('photograph')
    aperture.oninput=exposure.oninput=null
    this.view.optics.aperture.value=0
    this.view.optics.ev.value=1
    this.view.fight(this.game,{x:0,z:0})
  }
}
