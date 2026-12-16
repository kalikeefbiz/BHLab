import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { names } from '../character/3/rig.js'

// Antipodal correction uses the highest-weight joint, sorted first at export.
// Display and shadow passes use the identical blended rigid transform.
const skinPars = `
attribute vec4 correct0;
attribute vec4 correct1;
attribute vec4 correct2;
attribute vec4 correct3;
uniform vec4 weights[4];
uniform vec2 follow;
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
// Rotate the end of the ponytail around the tie in head space.
float falloff=smoothstep(.0,.13,1.69-position.y)*smoothstep(.085,.119,-position.z);
vec3 strand=transformed-vec3(0.,1.69,-.11);
transformed+=falloff*cross(vec3(follow.y,0.,follow.x),strand);
transformed=rotateQ(qr,transformed)+2.*(qr.w*qd.xyz-qd.w*qr.xyz+cross(qr.xyz,qd.xyz));
`
export function adapt(skin, rig, shared, follow) {
  // All exported targets displace along the rest normal. Convert 13 RGB
  // texture layers to four packed scalar attributes on mobile and desktop.
  const geo = skin.geometry,
    normal = geo.attributes.normal
  for (let group = 0; group < 4; group++) {
    const values = new Int16Array(normal.count * 4)
    for (let j = 0; j < 4; j++) {
      const delta = geo.morphAttributes.position?.[group * 4 + j]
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
  const material=skin.material.clone()
  const mesh = new T.Mesh(skin.geometry, material)
  mesh.customDepthMaterial = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.frustumCulled = false
  const palette = shared
  mesh.userData.palette = { value: palette }
  mesh.userData.weights = { value: new Float32Array(16) }
  mesh.userData.plain = { value: false }
  for (const mat of [material, mesh.customDepthMaterial]) {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.palette = mesh.userData.palette
      shader.uniforms.follow = {value: ['Ringlets','Profile','MC_HeadHair'].includes(skin.material.name) ? follow : new T.Vector2()}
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
    }
  }
  return mesh
}
