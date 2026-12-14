// Flat inks for the 460 × 300 upgrade diagrams. Local +X is the ship's course.
const inks={
  common:['#75efb4','#389979','#225647'],
  rare:['#78cbff','#397dda','#284875'],
  epic:['#b686ff','#7c49d8','#624498'],
  legendary:['#ffcd68','#dc782d','#80432b']
}
export const paper='#f7f3e8',black='#0e101a',red='#ed7586'
export const sides=[-1,1]

export function silhouettes(ctx,tier){
  const [accent,mid,dim]=inks[tier]

  function local(x,y,degrees,draw,scale=1){
    ctx.save()
    ctx.translate(x,y)
    ctx.rotate(degrees*Math.PI/180)
    ctx.scale(scale,scale)
    draw()
    ctx.restore()
  }
  function mirror(draw){
    for(const side of sides){
      ctx.save()
      ctx.scale(1,side)
      draw()
      ctx.restore()
    }
  }
  function shape(color,...pts){
    ctx.beginPath()
    ctx.moveTo(pts[0],pts[1])
    for(let i=2;i<pts.length;i+=2)ctx.lineTo(pts[i],pts[i+1])
    ctx.closePath()
    ctx.fillStyle=color
    ctx.fill()
  }
  function block(color,x,y,w,h){
    ctx.fillStyle=color
    ctx.fillRect(x,y,w,h)
  }

  // Negative space between the four pods, wing panels and centre spine.
  function ship(thrust=1){
    const shadow='#858aa0'
    mirror(()=>{
      shape(paper,-75,2,-75,16,-60,16,-55,20,-32,20,-26,25,-7,25,8,18,27,18,40,12,65,12,73,6,73,0,-52,0)
      shape(paper,-68,21,-66,33,-51,34,-45,39,-26,39,5,29,15,19,-18,27,-33,22)
      shape(shadow,-60,30,-45,30,-36,33,-15,33,-27,37,-46,37,-52,32,-60,32)
      shape(black,-55,21,-34,21,-24,26,0,25,-22,30,-42,27)
      shape(black,-61,8,-42,8,-30,13,-3,13,3,16,-31,16,-42,11,-61,11)
      shape(black,11,10,30,9,38,6,67,6,63,9,39,9,30,14,11,14)
      shape('#444961',-19,2,12,2,1,10,-19,10)
      shape(black,-16,0,9,0,-1,7,-13,7)
      shape(accent,-6,1,7,1,1,5,-6,5)
      shape(black,18,0,21,3,43,3,47,0)
      for(const y of [7,27]){
        const x=y===7?-77:-69
        block(black,x+5,y-5,5,10)
        block(shadow,x+11,y-5,2,10)
        block(accent,x,y-4,3,8)
        shape(dim,x-4,y-3,x-4,y+3,x-4-76*thrust,y+1)
        shape(paper,x-4,y-2,x-4,y+2,x-4-30*thrust,y)
      }
      for(let j=0;j<3;j++)block(black,-41+j*4,1,2,6)
    })
  }

  function scout(x,y,angle,scale=1){
    local(x,y,angle,()=>mirror(()=>{
      shape('#a44460',-35,5,-21,22,4,27,29,20,8,17,-8,1)
      shape(red,-27,0,-28,9,-16,15,8,9,21,4,24,0)
      shape(red,-29,13,-23,23,9,30,36,19,9,22,-3,15)
      shape(black,-18,2,-13,7,10,4,15,1)
      shape('#ffbba4',-1,1,11,1,7,4,1,4)
      block(red,-33,2,3,7)
      block(black,-10,18,5,4)
    }),scale)
  }

  function rock(x,y,scale=1){
    local(x,y,0,()=>{
      shape('#4e5369',-58,-12,-43,-45,-14,-56,17,-51,41,-37,55,-5,43,29,13,53,-25,47,-52,24)
      shape('#999db0',-58,-12,-43,-45,-14,-56,17,-51,-8,-46,-34,-31,-49,2,-52,24)
      shape('#73788d',-49,2,-27,-23,-6,-16,-9,7,-38,11,-25,42)
      shape('#34394d',-20,46,5,25,26,-1,36,-29,46,-4,33,17,43,16,13,53)
      shape('#73788d',-15,-35,9,-43,27,-35,14,-22)
    },scale)
  }

  // The main pulse is ivory. An added or modified pulse uses the tier ink.
  function bolt(x,y,angle,range,p,width=1,color=accent,guide=true,trail=range){
    local(x,y,angle,()=>{
      const main=color===paper
      const head=23+(range-23)*p
      if(guide){
        for(let u=10;u<=range;u+=10)if(u>head+10)block(main?'#5b606f':dim,u,-1,2,2)
      }
      if(p<0||p>1)return
      ctx.scale(1,width)
      const tail=Math.max(1,head-trail)
      shape(main?'#888da1':mid,tail,0,head-12,-5,head,0,head-12,5)
      shape(color,Math.max(tail,head-69),0,head-16,-6,head,0,head-16,6)
      shape(color,head-19,-5.7,head+1,-5.7,head+6,0,head+1,5.7,head-19,5.7,head-14,0)
      shape(paper,head-16,0,head-5,-2.5,head+3,0,head-5,2.5)
      if(head>70){
        shape(color,head-55,9,head-18,8,head-26,10)
        shape(color,head-45,-9,head-29,-10,head-22,-8)
      }
    })
  }

  function burst(x,y,size,color=accent){
    local(x,y,0,()=>{
      for(let i=0;i<11;i++){
        local(0,0,i*137.5,()=>{
          const r=18+(i%4)*7
          shape(i%3?color:paper,0,-4,r,0,6,3)
        })
      }
      shape(paper,-14,1,-4,-4,0,-16,3,-2,14,1,3,3,-1,13,-4,3)
    },size)
  }

  return {accent,mid,dim,local,mirror,shape,block,ship,scout,rock,bolt,burst}
}
