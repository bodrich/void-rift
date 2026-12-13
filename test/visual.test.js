import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createPuzzle,play,stateOf} from '../src/puzzles.js'
import {board} from '../src/archive-display.js'
import {projection} from '../src/quest-projection.js'
import {plan} from '../src/quest-steps.js'
import {dialLayout} from '../src/dial.js'
import {box,overlaps,placePin} from '../src/hud-layout.js'
import {chartLabels} from '../src/chart-labels.js'
import {BOUNDS,CHART_SCALE,POINTS,START} from '../src/sector.js'
import {riskRadius,risks} from '../src/course.js'
import {buyCard,offers} from '../src/shop.js'
import {createCampaign} from '../src/inventory.js'
import {FLEET} from '../src/fleet.js'

test('sector labels fit compact charts without covering symbols or each other',()=>{
  for(const [width,height] of [[320,295],[375,245],[350,276],[390,479]]){
    const u=Math.min((width-44)/BOUNDS.x,(height-42)/BOUNDS.z)/2
    const position=({x,z,id})=>({x:width/2+x*u,y:height/2+z*u,r:id==='B2'?15:Math.max(7,u*CHART_SCALE*16),id})
    const points=POINTS.map(position)
    const reserved=[...points,{...position(START),r:10},{x:24,y:height-23,r:22}]
    const label=chartLabels(width,height,10,reserved)
    const avoid=reserved.map(({x,y,r})=>[x-r,y-r,x+r,y+r])
    for(const {x,y,id,r} of points){
      const svg=(id==='B2'&&label(x,y,r+1,'B2 БАЗА','cyan'))||label(x,y,r+1,id,'cyan')
      const m=svg.match(/<text x="([\d.]+)" y="([\d.]+)"[^>]*>([^<]+)/)
      assert.ok(m,width+' × '+height+' / '+id)
      const cx=Number(m[1]),cy=Number(m[2])-3.4,half=m[3].length*3.25
      const box=[cx-half,cy-6,cx+half,cy+6]
      assert.ok(box[0]>=0&&box[2]<=width&&box[1]>=0&&box[3]<=height)
      assert.ok(!avoid.some(([l,t,bottomX,bottomY])=>l<box[2]&&bottomX>box[0]&&t<box[3]&&bottomY>box[1]))
      avoid.push(box)
    }
  }
})

test('a marker next to a plot edge retains a readable name on the other side',()=>{
  const label=chartLabels(320,240,12,[{x:316,y:7,r:13}])
  const svg=label(316,7,14,'R10','white')
  const [,x,y]=svg.match(/<text x="([\d.]+)" y="([\d.]+)"/)
  assert.ok(Number(x)<300&&Number(y)>14)
})

test('patrol rings and actual route risks agree when a group is inactive',()=>{
  const patrol={type:'patrol',x:10,z:0}
  const start={x:0,z:0},end={x:30,z:0}
  assert.equal(riskRadius(patrol),35)
  for(const state of [{state:'pending'},{state:'cleared'},{truceUntil:3},{decoyUntil:3}]){
    const p={...patrol,...state}
    assert.equal(riskRadius(p),0)
    assert.deepEqual(risks(start,end,[p]),[])
  }
})

test('dial caption avoids the quest and bottom toolbar on a short screen',()=>{
  const d=dialLayout({x:284,y:135,px:14},568,320,87,true,78)
  const y=d.y+(d.above?-1:1)*.53*d.size
  assert.ok(y-20>78&&y+20<320-87)
})

test('a quest pin avoids the weapon caption and an existing route marker',()=>{
  const weapon=box(284,240,140,20),route=box(345,230,36,52)
  const dial={x:284,y:160,footer:47,occupied:[weapon,route,box(284,160,100,100)]}
  const pin=placePin(dial,568,320,313,234,48,52)
  assert.ok(!overlaps(pin,weapon)&&!overlaps(pin,route))
  assert.ok(pin.bottom<=320-dial.footer&&pin.top>160)
  assert.deepEqual(placePin(dial,568,320,88,145,36,52),box(88,145,36,52))
})

test('Q002 keeps both copies on the board throughout the slider range',()=>{
  const step=plan(2)[0]
  for(let value=0;value<=step.max;value++){
    const svg=projection({q:{n:2},step,row:{}},value)
    const holes=[...svg.matchAll(/<circle cx="([\d.]+)"/g)].map(m=>Number(m[1]))
    assert.equal(holes.length,4)
    assert.ok(holes.every(x=>x>=5&&x<=595))
    assert.equal(Math.abs(holes[0]-holes[2])<.01&&Math.abs(holes[1]-holes[3])<.01,value===step.answer)
    assert.equal(svg.includes('>314<'),value===step.answer)
  }
})

test('Q022 has a neutral preview and distinct colours for the two sides',()=>{
  const ctx={q:{n:22},step:plan(22).find(s=>s.type==='choice'),row:{}}
  assert.doesNotMatch(projection(ctx),/#48eaff|#ffd18b/)
  assert.match(projection(ctx,'left'),/#ffd18b/)
  assert.match(projection(ctx,'right'),/#48eaff/)
})

test('P8 shows all five selections before the extra one goes to repeat',()=>{
  const p=createPuzzle('P8')
  for(let i=0;i<5;i++)play(p,i)
  const svg=()=>board(p,stateOf(p)).html
  assert.match(svg(),/>Лишнее</)
  for(let i=0;i<6;i++)assert.match(svg(),new RegExp('data-hit="'+i+'"'))
  play(p,5)
  assert.doesNotMatch(svg(),/>Лишнее</)
  assert.match(svg(),/>Д</)
})

test('the shop marks both quantity limits on the correct control',()=>{
  const c=createCampaign(),slot=FLEET.frigate.slots[0],filters={type:'drill',mk:1,sockets:1}
  const [item]=offers(c,slot,null,filters)
  const card=n=>buyCard(c,item,slot,null,n,filters)
  assert.match(card(1),/data-qty="-1" disabled/)
  assert.match(card(99),/data-qty="1" disabled/)
  assert.doesNotMatch(card(2),/data-qty="-?1" disabled/)
})
