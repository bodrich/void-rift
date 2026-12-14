// Supply an earlier checkout as argv[2] to compare its complete roster
// with the new catalogue. stdout is suitable for attaching to a QA report.
import {createHash} from 'node:crypto'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
const root=pathToFileURL(resolve(process.argv[2]??'.','src')).href
const {generation,patrolRules}=await import(root+'/patrol.js')
const {BY_ID,Obstacles,createRocks}=await import(root+'/sector.js')
const terrain=new Obstacles(createRocks()),hash=createHash('sha256')
const max={},total={},projects={},sites={}
for(const id of Object.keys(patrolRules))for(let seed=1;seed<=100;seed++){
  const {route,roster,projects:ids}=generation(BY_ID[id],seed,1,terrain)
  hash.update(JSON.stringify([route,roster]))
  const counts={}
  for(const [i,{classId:k,role}] of roster.entries()){
    total[k]=(total[k]??0)+1
    counts[k]=(counts[k]??0)+1
    max[k]=Math.max(max[k]??0,counts[k])
    if(ids)projects[ids[i]]=(projects[ids[i]]??0)+1
    ;(sites[k]??={})[role]??=id
  }
}
console.log(JSON.stringify({total,max,projects,sites,digest:hash.digest('hex')},null,2))
