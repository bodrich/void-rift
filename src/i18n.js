import ru from './locales/ru.js'
import en from './locales/en.js'

const catalogs={en,ru}
export const languages={en:'English',ru:'Русский'}
export const isLanguage=code=>typeof code==='string'&&Object.hasOwn(catalogs,code)

// This binding changes in place for every importer, including the active
// flight. Keep the choice separate from the untranslated save identifiers.
export let t=ru
export function setLanguage(code){
  if(!isLanguage(code))throw new RangeError('Unsupported language')
  t=catalogs[code]
}

// For keyed exports also consumed by the simulation (e.g. graphics sliders),
// keep the keys stable and look up the labels only when displayed.
export function labels(group){
  const map={}
  for(const key of Object.keys(group())){
    Object.defineProperty(map,key,{enumerable:true,get:()=>group()[key]})
  }
  return map
}

export const points=n=>n.toLocaleString(t.locale)
export const decimal=n=>n.toLocaleString(t.locale,{maximumFractionDigits:4})
export const seconds=n=>n.toFixed(1).replace('.',t.decimalPoint)+' '+t.second

export function localizeDocument(){
  document.documentElement.lang=t.locale.slice(0,2)
  document.title=t.title
  for(const el of document.querySelectorAll('[data-text]'))el.textContent=t[el.dataset.text]
  for(const el of document.querySelectorAll('[data-label]'))el.setAttribute('aria-label',t[el.dataset.label])
}
