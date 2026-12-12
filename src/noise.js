import * as T from 'three'

// Periodic volume shared by the exhaust and blast shaders.
let map
export function noiseVolume(){
  if(map)return map
  map=new T.Data3DTexture(Uint8Array.from({length:32768},()=>Math.random()*256),32,32,32)
  map.format=T.RedFormat
  map.wrapS=map.wrapT=map.wrapR=T.RepeatWrapping
  map.minFilter=map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}
