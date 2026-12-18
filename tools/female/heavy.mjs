// H01 uses the shared Astra warp and glTF toolchain.
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {writeFileSync} from 'node:fs'
import {warpDoc} from './warp.mjs'
import {shift} from '../../character/3/profile.js'
import samples from '../../character/3/support.json' with {type:'json'}
import landmarks from '../../character/3/rig.json' with {type:'json'}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const path = p => new URL('../../'+p,import.meta.url).pathname
const bell = (x,c,r) => Math.exp(-(((x-c)/r)**2))
function ramp(a,b,x){
  const t=Math.min(1,Math.max(0,(x-a)/(b-a)))
  return t*t*(3-2*t)
}
function shape([x,y,z]){
  const s=Math.sign(x), u=Math.abs(x)
  // Coordinates along and across the A-pose humerus and forearm.
  const t=(u-.201)*.5+(1.44-y)*.866
  const r=(u-.201)*.866+(y-1.44)*.5
  const arm=ramp(.15,.226,u)*ramp(-.136,-.075,r)*ramp(1.59,1.46,y)
  const bulk=.46*bell(t,.142,.152)+.25*bell(t,.397,.113)
  const ax=.032+.866*r*bulk, ay=.5*r*bulk, az=z*bulk
  const leg=ramp(1.005,.83,y)
  const thigh=.38*bell(y,.768,.192)+.20*bell(y,.342,.13)
  const dx=u-(.113-.019*ramp(.08,.94,y))
  const lx=.016*ramp(0,.06,u)+dx*thigh*ramp(0,.075,u)
  const belly=bell(y,1.079,.163), chest=bell(y,1.338,.152)
  const neck=bell(y,1.535,.087)*ramp(.15,.065,u)
  const front=ramp(-.039,.1,z)
  const flank=.55*belly+.24*chest+.23*bell(y,.89,.119)+.48*neck
  const depth=(.39*belly+.19*chest+.29*bell(y,.904,.132)+.36*neck)*z
  const apron=front*belly*ramp(.185,.025,u)
  const bx=leg*lx+(1-leg)*u*flank
  const bz=leg*(z-.009)*thigh+(1-leg)*(depth+.118*apron+.023*front*chest)
  return [x+s*(arm*ax+(1-arm)*bx),y+arm*ay-(1-arm)*.024*apron,z+arm*az+(1-arm)*bz]
}

function reweight(inf,y,z) {
  const core=ramp(.88,.992,y)*ramp(1.24,1.076,y)*ramp(.01,.11,z)
  const v=inf.map(([name,w])=>[name,w*(name==='lumbar'?1+.46*core:name.startsWith('thigh')?1-.48*core:1)])
  const sum=v.reduce((a,b)=>a+b[1],0)
  return v.sort((a,b)=>b[1]-a[1]).map(([n,w])=>[n,w/sum])
}
const names=Object.keys(landmarks)
const cloud=samples.map(([x,y,z,...a])=>{
  const p=[x/1000,y/1000,z/1000]
  const inf=reweight(a.slice(0,4).map((j,i)=>[names[j],a[i+4]]),p[1],p[2])
  const w=inf.map(v=>Math.round(v[1]*255))
  w[0]+=255-w.reduce((a,b)=>a+b)
  return [...shape(p).map(x=>Math.round(x*1000)),...inf.map(v=>names.indexOf(v[0])),...w]
})
writeFileSync(path('character/3/heavy-support.json'),JSON.stringify(cloud)+'\n')
for(const level of ['field','study']){
  const doc=await io.read(path('public/astra/'+level+'.glb'))
  const root=doc.getRoot(), mesh=root.listMeshes()[0], prim=mesh.listPrimitives()[0]
  const skin=root.listSkins()[0], ib=skin.getInverseBindMatrices()
  skin.listJoints().forEach((j,i)=>{
    if(j.getName()!==names[i]) throw Error(j.getName())
    const offset=shift(names[i])
    const mat=ib.getElement(i,[])
    mat[12]-=offset
    ib.setElement(i,mat)
    const tr=j.getTranslation().slice()
    tr[0]+=offset-shift(landmarks[names[i]][0]??'')
    j.setTranslation(tr)
  })
  const P=prim.getAttribute('POSITION'), N=prim.getAttribute('NORMAL')
  const J=prim.getAttribute('JOINTS_0'), W=prim.getAttribute('WEIGHTS_0')
  for(let i=0;i<P.getCount();i++){
    const [,y,z]=P.getElement(i,[]), w=W.getElement(i,[])
    const inf=reweight(J.getElement(i,[]).map((k,m)=>[names[k],w[m]]),y,z)
    J.setElement(i,inf.map(v=>names.indexOf(v[0])))
    W.setElement(i,inf.map(v=>v[1]))
  }
  await warpDoc(doc,{smooth:true,shape})
  const extra=mesh.getExtras()
  console.log(level,mesh.getName(),P.getCount(),extra.targetNames,mesh.getWeights().length)
  for(const side of [1,-1,0]){
    const data=new Float32Array(P.getCount()*3)
    for(let i=0;i<P.getCount();i++){
      const [x,y,z]=P.getElement(i,[])
      const mask=ramp(.25,.155,Math.abs(x))*ramp(-.03,.115,z)
      const d=mask*(side ? ramp(-.08,.08,x*side)*(
        -.026*bell(y,.993,.079)+.015*bell(y,1.117,.086)+.009*bell(y,1.055,.11)*ramp(.08,.17,Math.abs(x))
      ) : .005*bell(y,1.13,.148))
      data.set(N.getElement(i,[]).map(n=>n*d),3*i)
    }
    const delta=doc.createAccessor().setType('VEC3').setArray(data).setBuffer(P.getBuffer()).setSparse(true)
    prim.addTarget(doc.createPrimitiveTarget().setAttribute('POSITION',delta))
  }
  mesh.setName('H01').setExtras({...extra,targetNames:[...extra.targetNames,'Compress.L','Compress.R','AbdominalBreath']})
  mesh.setWeights([...mesh.getWeights(),0,0,0])
  await io.write(path('public/astra/H01/'+level+'.glb'),doc)
}
