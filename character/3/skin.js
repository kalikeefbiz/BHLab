import { heavy } from './profile.js'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { names } from './rig.js'

// Antipodal correction uses the highest-weight joint, sorted first at export.
// Display and shadow passes use the identical blended rigid transform.
const skinPars = `
attribute vec4 correct0;
attribute vec4 correct1;
attribute vec4 correct2;
attribute vec4 correct3;
uniform vec4 weights[4];
attribute vec4 skinWeight;
attribute vec4 skinIndex;
uniform highp sampler2D palette;
vec4 bone(int k){return texelFetch(palette,ivec2(k,0),0);}
varying vec3 restPoint;
vec3 rotateQ(vec4 r,vec3 v){return v+2.*cross(r.xyz,cross(r.xyz,v)+r.w*v);}
`
const skinBase = `
restPoint=position;
ivec4 idx=ivec4(skinIndex)*2;
vec4 a=bone(idx.x),b=bone(idx.y),c=bone(idx.z),d=bone(idx.w);
vec4 w=skinWeight*vec4(1.,dot(a,b)<0.?-1.:1.,dot(a,c)<0.?-1.:1.,dot(a,d)<0.?-1.:1.);
vec4 qr=a*w.x+b*w.y+c*w.z+d*w.w;
vec4 qd=bone(idx.x+1)*w.x+bone(idx.y+1)*w.y+bone(idx.z+1)*w.z+bone(idx.w+1)*w.w;
float normQ=inversesqrt(max(.000001,dot(qr,qr)));
qr*=normQ;qd*=normQ;
`
const skinVertex = `
transformed=rotateQ(qr,transformed)+2.*(qr.w*qd.xyz-qd.w*qr.xyz+cross(qr.xyz,qd.xyz));
`
// Millimetre-scale graphics fixed in bind space, independent of mesh density.
const detail = `
float lineAt(float d,float width){
 float pixel=max(.38,fwidth(d)*.52);
 return 1.-smoothstep(width-pixel,width+pixel,abs(d));
}
float zone(float d){float p=max(.28,fwidth(d)*.5);return smoothstep(-p,p,d);}
float slash(vec2 p){
 p.x-=.51*p.y;
 return zone(min(2.25-abs(p.x),8.-abs(p.y)));
}
vec3 finish(vec3 P){
 float x=abs(P.x),y=P.y,z=P.z;
 float t=(x-${heavy ? "233." : "201."})*.5-(y-1440.)*.866025;
 float r=(x-${heavy ? "233." : "201."})*.866025+(y-1440.)*.5;
 float arm=step(${heavy ? "260." : "192."},x)*step(737.,y);
 float leg=1.-arm;
 vec3 ceramic=vec3(.68,.709,.72);
 vec3 graphite=vec3(.031,.041,.052);
 vec3 carbon=vec3(.013,.018,.024);
 vec3 gold=vec3(.97,.425,.062);
 vec3 base=ceramic;
 float seam=0.;
 // The compression layer wraps over the hip creases.
 float belt=y-1027.-.0007*x*x;
 float hem=y-749.-.19*x;
 float suit=leg*zone(-belt)*zone(hem);
 base=mix(base,graphite,suit);
 base=mix(base,carbon,suit*max(zone(belt+37.),zone(17.-hem)));
 base=mix(base,vec3(.078,.09,.105),suit*lineAt(belt+31.,.9));
 float hip=x-143.-.32*(1010.-y)+.0015*(950.-y)*(950.-y);
 base=mix(base,vec3(.123,.14,.15),suit*lineAt(hip,.9));
 base=mix(base,gold,suit*lineAt(hem-12.,2.6)*zone(x-155.)*zone(P.x));
 // Soft panel breaks at the collar, side-body and major hinges.
 float shoulder=x-155.-.00082*(y-1360.)*(y-1360.)+.0006*z*z;
 seam=max(seam,lineAt(shoulder,1.05)*zone(y-1322.)*zone(1515.-y));
 seam=max(seam,lineAt(y-1515.-.095*z,1.3)*leg);
 seam=max(seam,lineAt(y-1574.+.2*z,.74)*leg);
 seam=max(seam,lineAt(z+17.-.25*(y-1160.),.91)*zone(x-119.)*zone(y-1030.)*zone(1337.-y)*leg);
 seam=max(seam,lineAt(y-495.+.002*z*z,1.12)*leg);
 seam=max(seam,lineAt(x-112.+.00033*(y-448.)*(y-448.),.7)*zone(-z)*zone(755.-y)*leg);
 seam=max(seam,arm*max(lineAt(t-309.+.12*z,1.1),lineAt(t-569.,1.28)));
 seam=max(seam,arm*lineAt(r-5.,.82)*zone(t-154.)*zone(566.-t)*zone(-z));
 base=mix(base,graphite,.74*seam);
 // Calibration band and three-slash studio insignia.
 float band=t-137.+.11*z;
 float right=arm*zone(-P.x);
 base=mix(base,carbon,right*lineAt(band,19.));
 base=mix(base,gold,right*lineAt(band+5.,12.));
 base=mix(base,gold,right*lineAt(band-14.,1.3));
 base=mix(base,graphite,arm*lineAt(t-553.,7.));
 base=mix(base,gold,arm*lineAt(t-550.,1.5));
 vec2 m=vec2(P.x-91.,y-1388.);
 float logo=max(slash(m),max(slash(m+vec2(8.,0.)),slash(m-vec2(8.,0.))));
 base=mix(base,carbon,logo*zone(z-60.));
 float collar=abs(y-1528.-.095*z);
 base=mix(base,graphite,leg*lineAt(collar,10.));
 // Integrated support shoes.
 float boot=y-103.+.27*z;
 base=mix(base,graphite,zone(-boot));
 base=mix(base,carbon,zone(24.-y));
 base=mix(base,graphite,lineAt(boot-5.,1.3));
 base=mix(base,gold,lineAt(boot+12.,2.5)*zone(-z));
 base=mix(base,vec3(.31,.33,.36),lineAt(y-22.,1.1));
 return base;
}
`
export async function loadBody(level, rig) {
  const gltf = await new GLTFLoader().loadAsync(import.meta.env.BASE_URL + 'astra/' + (heavy ? 'H01/' : '') + level + '.glb')
  return createBody(gltf, rig)
}
export function createBody(gltf, rig) {
  let skin
  gltf.scene.traverse((m) => {
    if (m.isSkinnedMesh) skin = m
  })
  if (!skin || skin.skeleton.bones.some((b, i) => b.name !== names[i].replace('.', '')))
    throw Error('Unexpected joint order')
  // All exported targets displace along the rest normal. Convert up to 16 RGB
  // texture layers to four packed scalar attributes on mobile and desktop.
  const geo = skin.geometry,
    normal = geo.attributes.normal
  for (let group = 0; group < 4; group++) {
    const values = new Int16Array(normal.count * 4)
    for (let j = 0; j < 4; j++) {
      const delta = geo.morphAttributes.position[group * 4 + j]
      if (!delta) break
      for (let i = 0; i < normal.count; i++) {
        const displacement =
          normal.getX(i) * delta.getX(i) + normal.getY(i) * delta.getY(i) + normal.getZ(i) * delta.getZ(i)
        // Signed micrometres. No loss of range for the supplied A01 keys.
        const microns = Math.round(displacement * 1e6)
        if (Math.abs(microns) > 32767) throw Error('Corrective exceeds the signed micrometre range')
        values[i * 4 + j] = microns
      }
    }
    geo.setAttribute('correct' + group, new T.BufferAttribute(values, 4))
  }
  geo.morphAttributes = {}
  const material = new T.MeshStandardMaterial({ roughness: 0.53, metalness: 0.12 })
  const mesh = new T.Mesh(skin.geometry, material)
  mesh.customDepthMaterial = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.frustumCulled = false
  const palette = new T.DataTexture(rig.palette, 2 * names.length, 1, T.RGBAFormat, T.FloatType)
  mesh.userData.palette = { value: palette }
  mesh.userData.weights = { value: new Float32Array(16) }
  mesh.userData.plain = { value: false }
  for (const mat of [material, mesh.customDepthMaterial]) {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.palette = mesh.userData.palette
      shader.uniforms.weights = mesh.userData.weights
      shader.vertexShader = shader.vertexShader
        .replace('#include <skinning_pars_vertex>', skinPars)
        .replace('#include <skinbase_vertex>', skinBase)
        .replace('#include <skinnormal_vertex>', 'objectNormal=rotateQ(qr,objectNormal);')
        .replace(
          '#include <morphtarget_vertex>',
          'transformed+=normal*0.000001*(dot(correct0,weights[0])+dot(correct1,weights[1])+dot(correct2,weights[2])+dot(correct3,weights[3]));',
        )
        .replace('#include <skinning_vertex>', skinVertex)
      if (mat === material) {
        shader.uniforms.plain = mesh.userData.plain
        shader.fragmentShader =
          'varying vec3 restPoint; uniform bool plain;\n' +
          detail +
          shader.fragmentShader.replace(
            '#include <color_fragment>',
            'diffuseColor.rgb=plain?vec3(.58):finish(restPoint*1000.);',
          )
      }
    }
  }
  return mesh
}
