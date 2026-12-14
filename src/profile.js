import {CHAPTERS,ROOMS,newRun} from './chapters.js'
import {createFit,itemFor,tune,tracks,MODULE_MAX} from './equipment.js'
import {presets} from './graphics.js'

export const SAVE_KEY='void-rift-runs-v1'
export const defaults={enabled:true,shake:true,tracing:true,music:32,sfx:65,ambient:50,...presets.standard.values}
const integer=(n,max=1e9)=>Number.isSafeInteger(n)&&n>=0&&n<=max
const number=(n,max,otherwise=0)=>integer(n,max)?n:otherwise
export const available=(p,i)=>i>=0&&i<CHAPTERS.length&&(i<=p.cleared||p.best[i-1]===ROOMS)

export const MAX_ENERGY=5,CHAPTER_COST=1,ENERGY_INTERVAL=15*60_000

// The full-charge deadline also encodes partial progress towards the next
// point. Spending extends the queue without restarting the current interval.
export function energyStatus(p,now=Date.now()){
  const remaining=Math.max(0,p.energyFullAt-now)
  const missing=Math.ceil(remaining/ENERGY_INTERVAL)
  const next=missing?remaining-(missing-1)*ENERGY_INTERVAL:0
  return {amount:Math.max(0,MAX_ENERGY-missing),seconds:Math.ceil(next/1000)}
}

export function startChapter(p,now=Date.now()){
  if(!available(p,p.chapter))return 'locked'
  if(energyStatus(p,now).amount<CHAPTER_COST)return 'empty'
  p.run=newRun(p.chapter)
  p.energyFullAt=Math.max(now,p.energyFullAt)+CHAPTER_COST*ENERGY_INTERVAL
  return 'started'
}

export function restoreProfile(raw={}){
  const best=CHAPTERS.map((_,i)=>number(raw?.best?.[i],ROOMS))
  // Retain access earned in the old 15-wave campaign without manufacturing
  // a record of 50. Only legacy profiles lack a separate completion count.
  const legacy=raw?.cleared===undefined&&best.every(score=>score<=15)
  const previous=legacy?CHAPTERS.length:number(raw?.cleared,CHAPTERS.length)
  let cleared=0
  while(cleared<best.length&&best[cleared]>=(cleared<previous?15:ROOMS))cleared++
  for(let i=cleared+1;i<best.length;i++)best[i]=0
  return {credits:number(raw?.credits,1e9,300),kills:number(raw?.kills),best,cleared,
    energyFullAt:number(raw?.energyFullAt,Date.now()+MAX_ENERGY*ENERGY_INTERVAL),
    ship:0,chapter:number(raw?.chapter,CHAPTERS.length-1),
    fit:createFit(raw?.fit,!!(raw?.run||raw?.kills||best[0])),run:null,read:number(raw?.read,CHAPTERS.length)}
}

export function stateFrom(raw){
  const options={...defaults}
  for(const [key,initial] of Object.entries(defaults)){
    const v=raw?.options?.[key]
    if(typeof initial==='boolean'?typeof v==='boolean':integer(v,100))options[key]=v
  }
  return {index:number(raw?.index,2),options,profiles:Array.from({length:3},(_,i)=>restoreProfile(raw?.profiles?.[i]))}
}

// A run exists only between launch and exit, even if the player changes
// settings mid-fight or the game banks a reward while a card is pending.
export function serializeState({index,options,profiles}){
  return JSON.stringify({index,options,profiles:profiles.map(({run,...profile})=>profile)})
}

export function quote(profile,slot,track){
  const id=profile.fit.installed[slot]
  if(!id)return
  const gear=itemFor(profile.fit,id)
  if(!gear||!tracks(gear).includes(track)||gear[track]>=MODULE_MAX)return
  return {id,price:gear[track]*150,rank:gear[track]+1}
}
export function upgrade(p,slot,track){
  const q=quote(p,slot,track)
  if(!q||p.credits<q.price||!tune(p.fit,q.id,track,q.rank))return false
  p.credits-=q.price
  return true
}
