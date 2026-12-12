import {renderTransients} from './timbre.js'
renderTransients((name,pcm,rate)=>self.postMessage({name,pcm,rate},[pcm.buffer]))
self.postMessage(null)
