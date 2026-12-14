// The existing bloom and camera shutter sit halfway along their sliders.
// A preset only changes the lens, leaving tracing, shake and audio alone.
export const effects={
  grain:'Зернистость',
  blur:'Размытие фона',
  motionBlur:'Размытие в движении',
  bloom:'Свечение',
  vignette:'Виньетка',
  aberration:'Хроматическая аберрация',
  scanlines:'Строки ЭЛТ'
}
const off=Object.fromEntries(Object.keys(effects).map(key=>[key,0]))
export const presets={
  standard:{name:'Стандарт',values:{...off,motionBlur:50,bloom:50}},
  cinema:{name:'Кино',values:{...off,grain:28,blur:46,motionBlur:72,bloom:70,vignette:54,aberration:18}},
  retro:{name:'Ретро',values:{...off,grain:18,bloom:80,vignette:68,aberration:62,scanlines:72}},
  off:{name:'Без эффектов',values:off}
}

export function matchingPreset(options){
  return Object.keys(presets).find(id=>Object.entries(presets[id].values).every(([key,value])=>options[key]===value))
}
