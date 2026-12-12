// Journal projections operate entirely on the recorded evidence. All
// quantities and options are also printed on the controls for screen readers.
const span=(n,draw)=>Array.from({length:n},(_,i)=>draw(i)).join('')
const mark=(x,y,t,hot=false)=>'<text x="'+x+'" y="'+y+'" text-anchor="middle" fill="'+(hot?'#ffd18b':'#bbf4ff')+'">'+t+'</text>'
const box=(x,y,w,h,tint,r=0)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+tint+'" rx="'+r+'"/>'
const path=(d,color='#65dff4',fill='none',width=1.4)=>'<path d="'+d+'" stroke="'+color+'" fill="'+fill+'" stroke-width="'+width+'"/>'
const dot=(x,y,r,color='#ffc066')=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+color+'"/>'
const hole=(x,y)=>'<circle cx="'+x+'" cy="'+y+'" r="5" fill="#021729" stroke="#c1eaff" stroke-width="1.3"/>'

function mugs(value,ending,cup){
  const pick=[5,8,7][value]
  return span(9,i=>{
    const x=36+66*i,hot=i===pick||ending==='open'||ending==='quiet'&&i===8
    const color=hot?'#ffd18b':'#72cae2'
    return '<g transform="translate('+x+' 0)">'+path('M-19 14H19M0 14V22',color)+
      (i===8&&cup==='ada'?'':path('M14 30H23V45H14',color,'none',2)+
        path('M-16 23H16L14 53H-14Z',color,hot?'#ab673a99':'#12375b')+
        path('M-14 28H14M-12 49H12',color)+
        path('M-10 32V45M-7 32V45',color,'none',.6))+
      (i===8?mark(0,72,'IX',true):mark(0,72,'А-'+(i+1),hot))+'</g>'
  })+box(10,78,580,1,'#55eaff44')
}

function alignment(c,value){
  const {q,step}=c
  const shift=value??0,correct=shift===step.answer
  if(q.n===2){
    // Keep the two fiducials on the same scale through the full slider travel.
    const pitch=550/(step.max+6),x=25+shift*pitch
    const a=25+5*pitch,b=25+8*pitch
    return box(25,10,550,26,'#235475')+box(x,47,6*pitch,26,'#5f3556')+
      path('M'+a+' 10V76M'+b+' 10V76',correct?'#fff8d9':'#70cbe7')+
      hole(a,23)+hole(b,23)+hole(x+2*pitch,60)+hole(x+5*pitch,60)+
      mark(105,28,'ОРИГИНАЛ')+mark(x+35,65,'КОПИЯ',true)+
      (correct?mark((a+b)/2,65,'314',true):'')
  }
  // Optical rails. Their difference is derived from the answer in the
  // operator's units, so a drag really changes the gap between the traces.
  const a=120+step.answer*47,b=120+shift*47
  const wave=(y,peak,color)=>{
    const dots=span(131,i=>{
      const x=40+i*4
      const wave=Math.sin((x-peak*.3)*.12)*2+Math.exp(-((x-peak)**2)/140)*18
      return (i?'L':'M')+x+' '+(y-wave).toFixed(1)
    })
    return path(dots,color,'none',2)+dot(peak,y-18,3.5,color)
  }
  return wave(31,a,'#55f5ff')+wave(68,b,'#ffd18b')+path('M'+a+' 9V73M'+b+' 10V73','#d1f4ff66')+
    span(9,i=>box(119+i*47,38,1,5,'#8cd8ff'))+mark(21,31,'A')+mark(21,69,'Б',true)
}

function tracks(n,value){
  const tones=n===5?[0,3,5,6]:[1,3,5,7]
  const selected=[...(value??'')].map(i=>(n===5?[6,3,5,0]:[3,1,5,7])[i])
  return span(8,i=>{
    const x=45+i*73,on=tones.includes(i),hot=selected.includes(i)
    return span(14,k=>{
      const h=on?8+Math.abs(Math.sin((k+1)*.72))*Math.max(0,20-Math.abs(k-6)*2.5):1
      return box(x-27+k*4,32-h,2,h*2,hot?'#ffd18b':on?'#6cdeef':'#7790ab')
    })+mark(x,75,i,hot)
  })
}

function orbit(value){
  const left=value==='left'
  const shift=left?1:-1
  const hull=span(5,i=>'<ellipse cx="300" cy="42" rx="'+(109+i*8)+'" ry="'+(20+i*4)+'" stroke="#52e1ff6e" fill="none"/>')
  if(!value)return hull+path('M40 42H560','#7193ae')+dot(300,42,4,'#bbf4ff')
  const color=left?'#ffd18b':'#48eaff'
  return hull+path('M40 42L'+(300-shift*85)+' 61L300 42L'+(300+shift*85)+' 22L560 42',color)+
    dot(300-shift*85,61,4,color)+dot(300,42,4,color)+dot(300+shift*85,22,4,color)
}
export function projection(c,value){
  const {q,step,row}=c
  const n=q.n
  let svg=''
  if(n===1&&step.type==='test'||n===24)svg=mugs(value,row.choices.ending??value,row.choices.cup??value)
  else if(step.type==='align')svg=alignment(c,value)
  else if(step.type==='order'&&(n===5||n===21))svg=tracks(n,value)
  else if(n===22&&step.type==='choice')svg=orbit(value)
  if(!svg)return ''
  return '<svg viewBox="0 0 600 84" aria-hidden="true" class="q-foil">'+svg+'</svg>'
}
