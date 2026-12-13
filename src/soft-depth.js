// Layer 0 (including MSAA depth) is resolved before drawing this layer.
// The particle pass writes only to a separate colour target.
export const PARTICLE_LAYER=2
export const particleDepth=`
  uniform sampler2D sceneDepth;
  uniform vec2 invFrame,nearFar;
  float viewDepth(float z){
    return nearFar.x*nearFar.y/(nearFar.y-z*(nearFar.y-nearFar.x));
  }
  float surfaceGap(){
    float z=texture2D(sceneDepth,gl_FragCoord.xy*invFrame).x;
    return viewDepth(z)-viewDepth(gl_FragCoord.z);
  }`
