// Reserve the symbols before placing any names. A label can move to a
// neighbouring octant, but should never cover a symbol or leave the plot.
export function chartLabels(width,height,font,obstacles){
  const boxes=obstacles.map(({x,y,r})=>[x-r,y-r,x+r,y+r])
  const offsets=[[1,0],[-1,0],[0,-1],[0,1],[1,-1],[-1,-1],[1,1],[-1,1]]
  for(const sign of [-1,1])for(const k of [-.55,.55])offsets.push([sign,k],[k,sign])
  const candidates=[0,12,24,38].flatMap(gap=>offsets.map(([dx,dy])=>({dx,dy,gap})))
  return (x,y,r,text,color)=>{
    if(x<0||x>width||y<0||y>height)return ''
    const w=text.length*font*.66+4,h=font*1.25+2
    for(const {dx,dy,gap} of candidates){
      const cx=x+dx*(r+w/2+gap),cy=y+dy*(r+h/2+gap)
      const l=cx-w/2,t=cy-h/2,b=cy+h/2,right=cx+w/2
      if(l<1||right>width-1||t<1||b>height-1)continue
      if(boxes.some(([x1,y1,x2,y2])=>x1<right&&x2>l&&y1<b&&y2>t))continue
      boxes.push([l,t,right,b])
      const leader=gap?`<path d="M${x+dx*r} ${y+dy*r}L${cx-dx*w/2} ${cy-dy*h/2}" stroke="${color}" opacity=".6" pointer-events="none"/>`:''
      return leader+'<text x="'+cx+'" y="'+(cy+font*.34)+'" text-anchor="middle" fill="'+color+'">'+text+'</text>'
    }
    return ''
  }
}

 // Move only the symbol. The leader line and the object reference keep
 // docking, distance, targeting and hit testing tied to the correct berth.
export function separateTraffic(locations,w,h){
  const fixed=locations.filter(v=>v.o.type!=='civilian')
  for(const v of locations){
    if(v.o.type!=='civilian')continue
    const {x,y}=v
    if(x<0||x>w||y<0||y>h)continue
    const open=(x,y)=>x>9&&x<w-9&&y>9&&y<h-9&&
      !fixed.some(f=>Math.hypot(f.x-x,f.y-y)<Math.min(19,f.r+9))
    if(!open(x,y)){
      search:for(const radius of [20,25,31,38]){
        for(let n=0;n<12;n++){
          const angle=n*Math.PI/6,tx=x+Math.cos(angle)*radius,ty=y+Math.sin(angle)*radius
          if(!open(tx,ty))continue
          Object.assign(v,{origin:{x,y},x:tx,y:ty})
          break search
        }
      }
    }
    fixed.push(v)
  }
  return locations
}
