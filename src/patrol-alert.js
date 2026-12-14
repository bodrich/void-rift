import * as T from 'three'
import {patrolProfile} from './patrol-profiles.js'

// The left/right label follows the camera, even on a north-up scanner.
export function patrolWarning(game,g,bearing){
  const e=g.members.find(o=>o.warning)
  if(!e||!e.hp||e.disabled||game.inView&&!game.inView(e)||game.blocked(e,game.player))return ''
  const p=game.player
  return (e.x-p.x)*Math.cos(bearing)-(e.z-p.z)*Math.sin(bearing)<0?'↶ Обход слева':'↷ Обход справа'
}

// Attach one signal per visible leader, including distant silhouettes.
// Geometry is shared per hull and side. Depth testing remains on.
const ribbons=new WeakMap()
function ribbon(body){
  const points=patrolProfile(body).seams[body.warning.side>0?1:0]
  if(!ribbons.has(points)){
    const path=new T.CurvePath()
    for(let i=1;i<points.length;i++)path.add(new T.LineCurve3(
      new T.Vector3(...points[i-1]),new T.Vector3(...points[i])))
    ribbons.set(points,new T.TubeGeometry(path,24,.093,5))
  }
  return ribbons.get(points)
}
export function signalLeaders(view,game,ships){
  const pool=view.signalSeams??=[]
  let n=0
  for(const [e,{pose}] of ships){
    if(!e.warning||!e.hp||e.disabled||game.blocked(e,game.player))continue
    const geometry=ribbon(e)
    if(!pool[n]){
      const material=new T.ShaderMaterial({
        transparent:true,depthWrite:false,blending:T.AdditiveBlending,
        uniforms:{phase:{value:0}},
        vertexShader:'varying float u;void main(){u=uv.x;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:`varying float u;uniform float phase;
          void main(){
            float head=1.-smoothstep(.0,.24,abs(u-phase));
            gl_FragColor=vec4(vec3(1.5,.51,.68)+head*vec3(1.4,2.,2.),1.);
          }`
      })
      const light=new T.Mesh(geometry,material)
      pool.push(light)
      view.scene.add(light)
    }
    const mesh=pool[n++]
    mesh.geometry=geometry
    mesh.visible=true
    mesh.material.uniforms.phase.value=view.reducedMotion?-1:(game.time-e.warning.start)/.68
    mesh.scale.setScalar(e.scale)
    mesh.position.set(pose.x,0,pose.z)
    mesh.rotation.set(e.pitch,pose.angle+Math.PI,e.bank,'YXZ')
  }
  for(;n<pool.length;n++)pool[n].visible=false
}
