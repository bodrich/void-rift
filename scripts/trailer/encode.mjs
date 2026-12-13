import {spawnSync} from 'node:child_process'
import {statSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fps,duration} from './edit.mjs'
const work=resolve(process.argv[2]),dest=resolve(process.argv[3])
// The image demuxer silently stops at the first gap. Catch interrupted
// renders before opening an existing trailer for replacement.
for(let n=0;n<fps*duration;n++){
  const file=join(work,'frames',String(n).padStart(4,'0')+'.jpg')
  if(!statSync(file).size)throw Error('Empty frame '+n)
}
const pcm=join(work,'flight.f32')
if(statSync(pcm).size!==duration*48000*2*4)throw Error('Incomplete stereo mix')
const run=spawnSync(process.env.FFMPEG||'ffmpeg',[
  '-hide_banner','-nostats','-y','-xerror','-framerate',String(fps),'-i',join(work,'frames','%04d.jpg'),
  '-f','f32le','-ar','48000','-ac','2','-i',pcm,
  '-map','0:v','-map','1:a','-t',String(duration),
  '-vf','scale=in_range=full:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709,format=yuv420p',
  '-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
  '-c:v','libx264','-profile:v','high','-level:v','4.1','-preset','slow','-crf','16',
  '-maxrate','12000k','-bufsize','18000k','-g',String(2*fps),'-keyint_min','15',
  '-c:a','aac','-b:a','256k','-ar','48000','-ac','2','-movflags','+faststart',
  '-metadata','title=VOID RIFT — Девятый голос · Геймплейный трейлер','-metadata','artist=VOID RIFT',
  dest],{stdio:'inherit'})
if(run.status!==0)throw run.error||Error('FFmpeg failed')
