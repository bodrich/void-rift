// Offset below the fixed coupling beam. The descending section clears
// the swept bow of every dreadnought; lamps and local buoys use it too.
export const railDrop=along=>Math.max(0,Math.min(2.72,(along-8)*.54))

// XZ tangent also drives the stereo pass-by. Routes clear the longest
// radiator, gallery or solar panel at *every* phase of the rotating hubs.
export function harbourRoute(id,t){
  const radius=id==='B2'?19.5:id==='B4'?17.2:14.35
  const a=t*(id==='B3'?.167:.196)
  return {a,x:Math.sin(a)*radius,z:Math.cos(a)*radius,yaw:a+Math.PI/2}
}
