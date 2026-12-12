// Leave the DOM, reticle and photo export at their own resolutions. Lower
// the 3D pixel budget only on sustained pressure. A wider recovery window
// prevents zooming and isolated shader compiles from thrashing the targets.
export class Resolution {
  scale=1
  frames=0
  elapsed=0
  cool=0
  sample(dt){
    if(dt<=0||dt>.3||this.cool>0){
      this.cool=Math.max(0,this.cool-dt)
      return false
    }
    this.frames++
    this.elapsed+=dt
    if(this.elapsed<1.12)return false
    const average=this.elapsed/this.frames
    const before=this.scale
    if(average>.08){
      this.scale=Math.max(.58,this.scale*(average>.14?.8:.9))
    }else if(average<.052&&this.elapsed>=4.5){
      this.scale=Math.min(1,this.scale+.09)
    }else if(average<.052)return false
    this.frames=this.elapsed=0
    if(this.scale===before)return false
    this.cool=1.15
    return true
  }
}
