import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'

const file=new URL('../test/fixtures/fleet-v35.json.gz',import.meta.url)
export const oldFleet=JSON.parse(gunzipSync(readFileSync(file)))
export const ownerPilot=(named=false)=>structuredClone(named?oldFleet.collector:oldFleet.bare)
