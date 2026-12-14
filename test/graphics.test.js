import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Scene} from 'three'
import {effects,presets,matchingPreset} from '../src/graphics.js'
import {stateFrom,serializeState} from '../src/profile.js'
import {panelContent} from '../src/ui.js'
import {Optics} from '../src/optics.js'

test('first launch selects Cinema with camera shake and ray tracing enabled',()=>{
  const {options}=stateFrom()
  assert.deepEqual(presets.cinema.values,{grain:34,blur:24,motionBlur:72,bloom:70,vignette:54,aberration:18,scanlines:9})
  assert.equal(matchingPreset(options),'cinema')
  assert.equal(options.shake,true)
  assert.equal(options.tracing,true)
  const {optics}=rendererSpy()
  for(const key of Object.keys(effects))assert.equal(optics.mix.uniforms[key].value,options[key]/100)
})

test('missing and invalid effect percentages fall back to Cinema',()=>{
  const old={enabled:false,shake:true,tracing:false,music:0,sfx:88,ambient:30}
  const expected={...old,...presets.cinema.values}
  assert.deepEqual(stateFrom({options:old}).options,expected)
  const invalid={grain:-1,blur:101,motionBlur:false,bloom:'17',vignette:18.6,aberration:null,scanlines:Infinity}
  assert.deepEqual(stateFrom({options:{...old,...invalid}}).options,expected)
})

test('presets change only post-processing and custom values survive a reload',()=>{
  const state=stateFrom({options:{enabled:false,shake:false,tracing:false,music:23}})
  const before=structuredClone(state)
  for(const [id,{values}] of Object.entries(presets)){
    assert.deepEqual(Object.keys(values),Object.keys(effects))
    Object.assign(state.options,values)
    assert.equal(matchingPreset(state.options),id)
    const copy=stateFrom(JSON.parse(serializeState(state)))
    assert.deepEqual(copy,{...before,options:{...before.options,...values}})
    const html=panelContent('settings',copy)
    assert.match(html,new RegExp('data-action="preset:'+id+'"[^>]*aria-pressed="true"'))
  }
  assert.ok(Object.values(presets.off.values).every(value=>value===0))
  Object.assign(state.options,{grain:7,blur:100,aberration:56})
  const restored=stateFrom(JSON.parse(serializeState(state)))
  assert.deepEqual(restored,state)
  assert.equal(matchingPreset(restored.options),undefined)
  const panel=panelContent('settings',restored)
  assert.doesNotMatch(panel,/data-action="preset:[^>]*aria-pressed="true"/)
  const graphics=panel.match(/<section id="graphics"[^>]*>([\s\S]+?)<\/section>/)[1]
  for(const [key,name] of Object.entries(effects)){
    const row=graphics.split('</label>').find(label=>label.includes(`data-option="${key}"`))
    assert.ok(row.includes(name))
    assert.match(row,/type="range" min="0" max="100"/)
    assert.ok(row.includes(`aria-valuetext="${state.options[key]}%"`))
  }
})

function rendererSpy(){
  const draws=[]
  const optics=new Optics({
    extensions:{has:()=>false},getContext:()=>({getInternalformatParameter:()=>[]}),
    setRenderTarget(){},
    render:quad=>draws.push(quad.material)
  })
  return {optics,draws}
}

test('the last pass updates in place and system motion preferences never overwrite the sliders',()=>{
  const {optics,draws}=rendererSpy()
  const options={...presets.cinema.values,scanlines:35}
  const uniforms=optics.mix.uniforms
  optics.setEffects(options,true)
  optics.present()
  optics.present(false)
  assert.equal(uniforms.grainFrame.value,0)
  assert.equal(uniforms.grain.value,options.grain/100)
  assert.equal(uniforms.motionBlur.value,0)
  assert.equal(draws.length,1)
  assert.equal(draws[0],optics.mix)
  optics.setEffects(options,false)
  optics.reset()
  assert.equal(options.motionBlur,72)
  for(const key of Object.keys(effects))assert.equal(uniforms[key].value,options[key]/100)
  optics.setEffects(presets.off.values)
  for(const key of Object.keys(effects))assert.equal(uniforms[key].value,0)
})

test('zero bloom keeps exposure metering and restores the glow once from a paused frame',()=>{
  const {optics,draws}=rendererSpy()
  const {metering,spread,layers}=optics.diffusion
  optics.step=1/60
  optics.setEffects(presets.off.values)
  optics.render(new Scene(),new PerspectiveCamera())
  assert.ok(draws.includes(metering))
  assert.ok(!draws.includes(spread))
  draws.length=0
  optics.setEffects(presets.standard.values)
  optics.present(false)
  assert.equal(draws.filter(m=>m===spread).length,layers.length-1)
  assert.equal(draws.at(-1),optics.mix)
  draws.length=0
  optics.setEffects({...presets.standard.values,bloom:83})
  optics.present(false)
  assert.equal(draws.length,1)
  assert.equal(draws[0],optics.mix)
})
