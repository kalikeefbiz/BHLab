// Small forward renderer extension for the inspection stage only. The reusable asset does
// not depend on post-processing. One HDR scene target plus two downsampled halation passes.
import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
const vert = `varying vec2 coords;
void main(){coords=uv;gl_Position=vec4(position.xy,0.,1.);}`;
function screen(fragmentShader, uniforms) {
  let m = new T.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: "varying vec2 coords;\n" + fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
  });
  return new FullScreenQuad(m);
}
function gaussian(source, radius, threshold) {
  const u = {
    source: { value: source },
    stepSize: { value: new T.Vector2() },
    radius: { value: radius },
    threshold: { value: threshold },
  };
  return screen(
    `
  uniform sampler2D source;
  uniform vec2 stepSize;
  uniform float radius, threshold;
  vec3 sourceColor(vec2 p){
    vec3 c=texture2D(source,p).rgb;
    float v=max(c.r,max(c.g,c.b));
    return min(vec3(9.),c)*smoothstep(threshold,threshold+.52,v);
  }
  void main(){
    vec3 c=sourceColor(coords)*.2;
    for(int i=0;i<8;i++){
      float a=float(i)*2.3999632;
      c+=sourceColor(coords+vec2(cos(a),sin(a))*stepSize*radius*sqrt((float(i)+.5)/8.))*.1;
    }
    gl_FragColor=vec4(c,1.);
  }`,
    u,
  );
}
// Depth-aware contact shading. Opposed samples cancel the slope of an uninterrupted plane.
const composite = `
uniform sampler2D surface,depthMap,halo,haze;
uniform vec2 pixel;
uniform float near,far,projection;
float linearZ(vec2 p){
  float d=texture2D(depthMap,p).r;
  return near*far/(far-d*(far-near));
}
float obscurance(vec2 p,float z,float span){
  float dz=z-linearZ(p);
  return clamp(dz/span,-1.,1.)*(1.-smoothstep(.32,1.03,abs(dz)));
}
float shade(vec2 at){
  float z=linearZ(at);if(z>120.)return 1.;
  float outAO=0.;
  vec2 dir=vec2(.91354,.40673);
  float px=z/projection;
  for(int j=0;j<8;j++){
    float radius=.045+.355*(float(j)/7.);
    vec2 l=pixel*dir*max(1.4,radius/px);
    float occlusion=obscurance(at+l,z,radius)+obscurance(at-l,z,radius);
    outAO+=clamp(occlusion-.076,0.,1.);
    dir=mat2(-.73737,-.67549,.67549,-.73737)*dir;
  }
  return 1.-min(.8,outAO*.125);
}
void main(){
  vec2 uv=coords;
  vec3 raw=texture2D(surface,uv).rgb;
  vec3 glow=texture2D(halo,uv).rgb*.17+texture2D(haze,uv).rgb*.31;
  float fade=dot(uv-.5,uv-.5);
  float ao=shade(uv);
  vec3 color=raw*(.24+.76*ao*ao);
  color=mix(color,raw,smoothstep(1.0,3.,max(raw.g,raw.r)));
  color+=glow;
  color*=1.-fade*.76;
  gl_FragColor=vec4(color,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export function optics(renderer, camera) {
  if (!renderer.extensions.has("EXT_color_buffer_float")) return null;
  const main = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    samples: renderer.capabilities.maxSamples >= 2 ? 2 : 0,
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
  });
  const targets = [3, 9].map(
    () => new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false }),
  );
  const small = gaussian(main.texture, 5, 0.92);
  const large = gaussian(targets[0].texture, 4, -0.51);
  const data = {
    surface: { value: main.texture },
    halo: { value: targets[0].texture },
    haze: { value: targets[1].texture },
    depthMap: { value: main.depthTexture },
    pixel: { value: new T.Vector2() },
    near: { value: camera.near },
    far: { value: camera.far },
    projection: { value: 1 },
  };
  const final = screen(composite, data);
  function resize() {
    let { x: w, y: h } = renderer.getDrawingBufferSize(new T.Vector2());
    main.setSize(w, h);
    for (let [i, t] of targets.entries()) {
      let k = i ? 9 : 3;
      t.setSize(Math.max(1, Math.floor(w / k)), Math.max(1, Math.floor(h / k)));
    }
    small.material.uniforms.stepSize.value.set(1 / w, 1 / h);
    large.material.uniforms.stepSize.value.set(3 / w, 3 / h);
    data.pixel.value.set(1 / w, 1 / h);
    data.projection.value = h * camera.projectionMatrix.elements[5] * 0.5;
  }
  function draw(scene) {
    renderer.setRenderTarget(main);
    renderer.render(scene, camera);
    renderer.setRenderTarget(targets[0]);
    small.render(renderer);
    renderer.setRenderTarget(targets[1]);
    large.render(renderer);
    renderer.setRenderTarget(null);
    final.render(renderer);
  }
  return { draw, resize };
}
