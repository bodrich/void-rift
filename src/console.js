import './console.css'
export const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
export function btn(cmd,label,kind='',disabled=false,icon=''){
  const glyph=icon?`<svg aria-hidden="true"><use href="#ico-${esc(icon)}"/></svg>`:''
  return `<button data-cmd="${esc(cmd)}" class="${kind}" ${disabled?'disabled':''}>${glyph}${esc(label)}</button>`
}
export class ConsolePanel{
  constructor(title,kicker){
    const root=this.root=document.createElement('dialog')
    root.className='console-ui'
    root.setAttribute('aria-label',title)
    root.innerHTML=`<header><div><small>${esc(kicker)}</small><h2>${esc(title)}</h2></div>${btn('back','Назад  ↗')}</header><nav></nav><div class="readout"></div><footer><output aria-live="polite"></output><div></div></footer>`
    document.body.append(root)
    this.$=s=>root.querySelector(s)
    this.page=this.$('.readout')
    root.oncancel=e=>{e.preventDefault();this.act('back')}
    root.onclick=e=>{
      const button=e.target.closest('button[data-cmd]')
      if(button&&!button.disabled){this.act(button.dataset.cmd,e);e.stopPropagation()}
    }
  }
  get open(){return this.root.open}
  show(){
    if(!this.open)this.root.showModal()
    this.page.scrollTop=0
  }
  close(){this.root.close();this.onClose?.()}
  note(text){this.$('output').textContent=text}
  render(html,tabs='',footer='',note=''){
    const pos=this.page.scrollTop
    this.page.innerHTML=html
    this.$('nav').innerHTML=tabs
    this.$('footer div').innerHTML=footer
    this.note(note)
    this.page.scrollTop=pos
  }
}

