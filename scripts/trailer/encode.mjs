import {spawnSync} from 'node:child_process'
import {resolve,join} from 'node:path'
import {fps,duration} from './edit.mjs'
const work=resolve(process.argv[2]),dest=resolve(process.argv[3])
const run=spawnSync(process.env.FFMPEG||'ffmpeg',[
  '-hide_banner','-nostats','-y','-framerate',String(fps),'-i',join(work,'frames','%04d.jpg'),
  '-f','f32le','-ar','48000','-ac','2','-i',join(work,'battle.f32'),
  '-map','0:v','-map','1:a','-t',String(duration),
  '-vf','scale=in_range=full:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709,format=yuv420p',
  '-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
  '-c:v','libx264','-profile:v','high','-level:v','4.1','-preset','medium','-crf','16',
  '-maxrate','11800k','-bufsize','16500k','-g','60','-keyint_min','15',
  '-c:a','aac','-b:a','256k','-ar','48000','-ac','2','-movflags','+faststart',
  '-metadata','title=VOID RIFT — Девятый голос · Битва у врат','-metadata','artist=VOID RIFT',
  dest],{stdio:'inherit'})
if(run.status!==0)throw run.error||Error('FFmpeg failed')
