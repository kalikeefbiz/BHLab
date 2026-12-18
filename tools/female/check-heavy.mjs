import assert from 'node:assert/strict'
import {NodeIO} from '@gltf-transform/core'
globalThis.location = {search:'?body=H01'}
const {Trial}=await import('../../character/3/trial.js')
const {surface}=await import('../astra/surface.mjs')
const {tissue}=await import('../../character/3/profile.js')
const {bind,names,V,Q}=await import('../../character/3/rig.js')
const {centreOfMass}=await import('../../character/3/balance.js')
let body
for(const level of ['study','field']){
  const root=(await new NodeIO().read('public/astra/H01/'+level+'.glb')).getRoot()
  const skin=root.listSkins()[0]
  skin.listJoints().forEach((j,i)=>{
    assert.equal(j.getName(),names[i])
    const p=V().fromArray(j.getWorldMatrix(),12)
    assert(p.distanceTo(bind[names[i]])<1e-5)
    assert(p.add(V().fromArray(skin.getInverseBindMatrices().getElement(i,[]),12)).length()<1e-5)
  })
  const prim=root.listMeshes()[0].listPrimitives()[0]
  const a=name=>prim.getAttribute(name).getArray()
  const w=a('WEIGHTS_0')
  for(let i=0;i<w.length;i+=4){
    assert(Math.abs(w[i]+w[i+1]+w[i+2]+w[i+3]-1)<.0001)
    assert(w[i]>=w[i+1] && w[i+1]>=w[i+2] && w[i+2]>=w[i+3])
  }
  const deltas=prim.listTargets().map(t=>t.getAttribute('POSITION').getArray())
  assert.equal(deltas.length,16)
  body=surface(a('POSITION'),w,a('JOINTS_0'),prim.getIndices().getArray(),deltas)
  console.log(level,body.indices.length/3,'triangles')
}
const arms=body.filter((p,n)=>/^(forearm|twist|hand)/.test(n))
const belly=body.filter(p=>p.y>.94&&p.y<1.15&&p.z>.15)
const trial=new Trial(), states=new Set(), weights=new Float32Array(16)
let stairs=0, compression=0, min=Infinity
const p=V(),inv=Q()
while(trial.tick<trial.total){
  trial.advance()
  const m=trial.actor, r=m.rig
  states.add(m.status)
  if(trial.id===1)stairs=Math.max(stairs,m.floor)
  assert(r.skin().every(Number.isFinite)&&Number.isFinite(centreOfMass(r).length()))
  weights.set(r.morph)
  tissue(weights)
  const pose={palette:r.palette,morph:weights}
  const lumbar=r.b.lumbar
  inv.copy(lumbar.q).invert()
  {
    for(const i of arms){
      body.vertex(i,pose,p).sub(lumbar.p).applyQuaternion(inv)
      // Conservative interior ellipsoid, in lumbar space.
      min=Math.min(min,Math.hypot(p.x/.18,p.y/.176,(p.z-.068)/.155))
    }
    if(m.squat>.8) for(const i of belly){
      body.vertex(i,pose,p)
      compression=Math.max(compression,p.distanceTo(body.vertex(i,r)))
    }
  }
}
console.log([...states],{stairs,compression,min})
assert(stairs>.85 && compression>.01 && min>=1)
for(const s of ['Walk','Run','climb','Squat','fall','recover','punch','kick']) assert(states.has(s),s)
