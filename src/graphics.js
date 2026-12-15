import {labels,t} from './i18n.js'

// A preset only changes the lens, leaving tracing, shake and audio alone.
export const effects=labels(()=>t.settings.effects)
const off=Object.fromEntries(Object.keys(effects).map(key=>[key,0]))
export const presets={
  standard:{get name(){return t.settings.presets.standard},values:{...off,motionBlur:50,bloom:50}},
  cinema:{get name(){return t.settings.presets.cinema},values:{grain:34,blur:24,motionBlur:72,bloom:70,vignette:54,aberration:18,scanlines:9}},
  retro:{get name(){return t.settings.presets.retro},values:{...off,grain:18,bloom:80,vignette:68,aberration:62,scanlines:72}},
  off:{get name(){return t.settings.presets.off},values:off}
}
export const defaultEffects=presets.cinema.values

export function matchingPreset(options){
  return Object.keys(presets).find(id=>Object.entries(presets[id].values).every(([key,value])=>options[key]===value))
}
