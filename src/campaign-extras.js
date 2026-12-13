import {validFrontier} from "./frontier.js"
import {validGate} from "./quest-gate.js"
import {validJobs} from "./quest-contracts.js"
import {validCareer} from './fleet-career.js'
import {validYard} from './fleet-paint.js'

export function validCampaignExtras(c){
  try{return validCareer(c)&&validYard(c)&&validGate(c)&&validJobs(c)&&validFrontier(c)}catch{return false}
}
