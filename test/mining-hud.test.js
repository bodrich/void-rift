import {test} from 'node:test'
import assert from 'node:assert/strict'
import {MiningHUD,cyan,warning} from '../src/mining-hud.js'
import {box,overlaps} from '../src/hud-layout.js'

function fixture(){
  const words=[],arcs=[],fills=[]
  const ctx={
    save(){},restore(){},beginPath(){},stroke(){},fill(){},lineTo(){},moveTo(){},
    rotate(){},translate(){},scale(){},transform(){},rect(){},clip(){},bezierCurveTo(){},
    strokeText(){},measureText:s=>({width:s.length*7}),
    fillText:s=>words.push(s),arc:(...args)=>arcs.push(args),
    fillRect(...args){fills.push([this.fillStyle,...args])}
  }
  const rock={id:'Y5-1',x:0,z:9.5,r:1.5}
  const vein={scanned:true,sections:3,kind:'scheelite',progress:0,precise:0}
  const mining={rocks:new Map([[rock.id,rock]]),vein:()=>vein,obstruction:()=>'',heat:0,free:24}
  const game={mining,player:{x:0,z:0},campaign:{scanned:{}},time:0,key:id=>({fire:'F',alt:'G'})[id]}
  const view={w:640,h:360,project:()=>({x:160,y:145,px:30})}
  const dial={x:320,y:180,size:116,footer:90,occupied:[]}
  const hud=new MiningHUD(ctx,view,dial)
  const draw=()=>hud.vein(game,{rockId:rock.id,hit:rock,precise:true})
  return {words,arcs,fills,vein,mining,draw,hud,dial}
}

test('inspection and idle drilling show the appropriate binding and section count',()=>{
  for(const count of [1,2,3]){
    const {words,vein,draw}=fixture()
    vein.sections=count
    draw()
    assert.deepEqual(words,['ШЕЕЛИТ','190 м',count+(count===1?' секция':' секции')+'    35 CR/ед.','[F]','Бурить'])
  }
  const {words,vein,draw}=fixture()
  Object.assign(vein,{temporary:true,scanned:false})
  draw()
  assert.deepEqual(words,['СКОЛ','190 м','[G]','Осмотреть'])
})

test('cutting shows the section arc, heat gauge and forecast bonus at the 70% threshold',()=>{
  for(const fraction of [.699,.7]){
    const {words,arcs,fills,vein,mining,draw}=fixture()
    Object.assign(vein,{progress:.67,precise:.67*fraction})
    Object.assign(mining,{contact:{hit:{x:0,z:9.5,y:0}},heat:.34})
    draw()
    assert.deepEqual(words,fraction<.7?['ШЕЕЛИТ','190 м']:['ШЕЕЛИТ','190 м','+1'])
    assert.ok(arcs.some(([x,y,,a,b])=>x===160&&y===145&&Math.abs((b-a)/(2*Math.PI)-.67)<1e-8))
    assert.equal(fills.length,1)
    assert.equal(fills[0][3],70*.34)
  }
})

test('resuming a cut, insufficient space and thermal shutdown give distinct cues',()=>{
  for(const state of ['pause','full','hot']){
    const {words,vein,mining,draw,fills}=fixture()
    Object.assign(vein,{progress:.85,precise:.7})
    if(state==='full')mining.free=2
    if(state==='hot')Object.assign(mining,{heat:.55,obstruction:()=>'Перегрев'})
    draw()
    if(state==='pause')assert.deepEqual(words.slice(-2),['[F]','Продолжить'])
    else assert.ok(!words.includes('[F]'))
    if(state==='full')assert.ok(words.includes('Руда не поместится в трюм'))
    if(state==='hot'){
      assert.equal(fills[0][0],warning)
      assert.equal(words.at(-1),'Перегрев')
    }
  }
})

test('the fragment and pickup command stay together above the footer, away from the target',()=>{
  const {words,hud,dial}=fixture()
  const target=box(610,236,38,38)
  hud.title(target,19,'Шеелит ×3',cyan,'','',hud.action('Подобрать','R'))
  assert.deepEqual(words,['ШЕЕЛИТ ×3','[R]','Подобрать'])
  assert.equal(dial.occupied.length,1)
  const tag=dial.occupied[0]
  assert.ok(tag.right<=640&&tag.bottom<=360-dial.footer&&!overlaps(target,tag))
})
