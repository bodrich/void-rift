import {exp,min,max,sin,cos,rnd,sat,smooth} from './fx.js'
// Typography stays in the game's own VR Shift and Unbounded faces.
export function titles(ctx,t,w,h){
  const s=t-30
  ctx.save()
  ctx.scale(w/1920,h/816)
  const black=level=>{
    ctx.fillStyle='rgba(1,2,9,'+sat(level)+')'
    ctx.fillRect(0,0,1920,816)
  }
  if(s<0){
    black(1-smooth(t/.57))
    const flash=.38*exp(-Math.abs(t-26.503)*23)+.41*exp(-Math.abs(t-26)*17)
    ctx.fillStyle='rgba(183,226,255,'+flash+')';ctx.fillRect(0,0,1920,816)
    black(smooth((s+.28)*5.5))
    ctx.restore()
    return
  }
  black(1)
  function glow(x,y,width,height,color,k){
    ctx.save()
    ctx.translate(x,y);ctx.scale(width,height)
    const g=ctx.createRadialGradient(0,0,0,0,0,1)
    g.addColorStop(0,color);g.addColorStop(1,color+'00')
    ctx.globalAlpha=sat(k);ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2)
    ctx.restore()
  }
  ctx.globalCompositeOperation='lighter'
  glow(547,344,986,532,'#053c7b',.61)
  glow(1382,374,826,540,'#590b43',.47)
  for(let i=0;i<450;i++){
    const a=rnd(i*4)*6.2832,dist=rnd(i+9)*1290*(1+.051*s)+s*14
    const x=960+cos(a)*dist,y=408+sin(a)*dist*.42
    ctx.fillStyle=i%3?'#6cdcff':'#ff4680'
    ctx.globalAlpha=(.4+.3*sin(i+s*2))*smooth((dist-255)/520)
    ctx.fillRect(x,y,rnd(i)*3+.5,1.7)
  }
  ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over'
  ctx.save()
  ctx.translate(960,414)
  const scale=1+.33*exp(-s*11)+s*.014
  ctx.scale(scale,scale)
  ctx.transform(1,-.042,-.19,1,0,0)
  ctx.textAlign='center';ctx.textBaseline='middle'
  ctx.font='800 204px "VR Shift"';ctx.letterSpacing='8px'
  for(const [word,x,col,edge,halo,side] of [['VOID',-293,'#f1fdff','#0cfaff','#147dff',-1],['RIFT',293,'#ff176e','#ff9ace','#cf004a',1]]){
    ctx.save()
    ctx.translate(x+side*exp(-s*12)*392,-36)
    ctx.scale(534/ctx.measureText(word).width,1)
    ctx.lineWidth=4;ctx.lineJoin='bevel'
    ctx.shadowColor=halo;ctx.shadowBlur=39*w/1920
    ctx.fillStyle=halo;ctx.fillText(word,4,7)
    ctx.shadowBlur=0
    ctx.fillStyle=edge;ctx.fillText(word,3,-4)
    ctx.strokeStyle=col;ctx.strokeText(word,0,0)
    ctx.fillStyle=col;ctx.fillText(word,0,0)
    ctx.restore()
  }
  ctx.rotate(-.074)
  const cut=ctx.createLinearGradient(-805,0,805,0)
  for(const [x,c] of [[0,'#ff107900'],[.35,'#fb1c84'],[.5,'#fff'],[.67,'#0fdfff'],[1,'#00ccff00']])cut.addColorStop(x,c)
  ctx.fillStyle=cut;ctx.fillRect(-806,-29,1612,2.4)
  ctx.globalCompositeOperation='lighter'
  const sweep=2*smooth(s/1.17)-1
  glow(663*sweep,-28,630,6,'#83d7ff',.87)
  glow(663*sweep,-28,92,24,'#eaf6ff',1-smooth(s-1))
  ctx.restore()
  ctx.save()
  ctx.textAlign='center';ctx.fillStyle='#b9edff'
  ctx.globalAlpha=smooth((s-.32)*2.4)
  ctx.font='600 30px Unbounded';ctx.letterSpacing=(17+2.8*s)+'px'
  ctx.fillText('ДЕВЯТЫЙ ГОЛОС',971,565)
  ctx.restore()
  glow(960,388,1380,536,'#b4eeff',exp(-s*13)*.84)
  black(smooth((s-3.29)/.67))
  ctx.restore()
}
