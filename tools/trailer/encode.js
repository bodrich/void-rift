import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'

const [directory,...shots]=process.argv.slice(2)
const ffmpeg=(...args)=>execFileSync(process.env.FFMPEG||'ffmpeg',
  ['-nostdin','-v','error','-y',...args],{cwd:directory,stdio:'inherit'})
const all=Array.from({length:12},(_,i)=>i)
const take=i=>JSON.parse(readFileSync(resolve(directory,i+'.json')))

function encode(i){
  const {frames,start}=take(i)
  if(start<0||start+300>frames.length)throw Error('Record a longer take for shot '+i)
  console.log('Shot',i,'frames',start,'to',start+299)
  // Two-pass H.264 keeps the full 1080p reel within the Git hosting limit.
  const args=['-i',i+'.mp4','-an','-vf','trim=start_frame='+start+':end_frame='+(start+300)+',setpts=PTS-STARTPTS',
    '-c:v','libx264','-preset','fast','-threads','5','-profile:v','high','-pix_fmt','yuv420p',
    '-g','300','-b:v','6250k','-passlogfile','pass-'+i]
  ffmpeg(...args,'-pass','1','-f','null','-')
  ffmpeg(...args,'-pass','2','clip-'+i+'.mp4')
}

function finish(){
  let metadata=';FFMETADATA1\ntitle=VOID RIFT · Синяя орбита\n'
  for(const i of all){
    const {title:[map,wave,boss]}=take(i)
    metadata+='[CHAPTER]\nTIMEBASE=1/30\nSTART='+i*300+'\nEND='+(i+1)*300+
      '\ntitle='+map+' · '+(boss||'Волна '+wave)+'\n'
  }
  writeFileSync(resolve(directory,'trailer.txt'),metadata)
  writeFileSync(resolve(directory,'playlist.txt'),all.map(i=>'file clip-'+i+'.mp4\n').join(''))
  ffmpeg('-f','concat','-i','playlist.txt','-i','game.wav','-i','trailer.txt',
    '-map','0:v','-map','1:a','-map_metadata','2','-map_chapters','2','-c:v','copy',
    '-af','loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,afade=in:d=0.04,afade=out:st=119.69:d=0.31',
    '-ar','48000','-c:a','aac','-b:a','192k','-movflags','+faststart',resolve('docs/trailer.mp4'))
}

if(shots[0]!=='finish'){
  for(const i of shots.length?shots.map(Number):all)encode(i)
}
if(!shots.length||shots[0]==='finish')finish()
