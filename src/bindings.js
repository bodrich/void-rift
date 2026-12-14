const keys={
  KeyW:'forward',ArrowUp:'forward',KeyS:'reverse',ArrowDown:'reverse',
  KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right',
  KeyQ:'port',KeyE:'starboard',ShiftLeft:'boost',ShiftRight:'boost',KeyX:'brake',
  Mouse0:'fire',Space:'primary'
}

// Latch a short click through the first simulation step, then read the held
// state. Pausing, switching rooms and losing focus all release the trigger.
export class Controls{
  down=new Set()
  taps=new Set()
  start(code){
    if(!keys[code])return false
    this.down.add(code)
    this.taps.add(keys[code])
    return true
  }
  release(code){this.down.delete(code)}
  clear(){this.down.clear();this.taps.clear()}
  sample(){
    const held=new Set(this.taps)
    this.taps.clear()
    for(const code of this.down)held.add(keys[code])
    const axis=(plus,minus)=>Number(held.has(plus))-Number(held.has(minus))
    return {throttle:axis('forward','reverse'),steer:axis('left','right'),strafe:axis('starboard','port'),
      brake:held.has('brake'),boost:held.has('boost'),fire:held.has('fire'),primary:held.has('primary')}
  }
}
