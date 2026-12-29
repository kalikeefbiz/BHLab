import {adapt} from './deform.js'
import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import { ReviewMotion as Motion, route, startMode } from './player.js'
import {names,V} from '../character/3/rig.js'
import {Pose} from './pose.js'
import {Closet} from '../wardrobe/wear.js'
import {OUTFITS,ITEMS} from '../wardrobe/items.js'
import {fitTo,ownShape} from '../wardrobe/fit.js'
import {FIGURES,typeOf} from '../bodies/types.js'
// Head and hair versions, chosen by the page's hash:
//   (none)  likeness head with MC 03's curl cards refitted
//   #scan   likeness head with its own scanned curls
//   #mc03   MC 03 as delivered, for comparison
// Other characters' pages reuse this file and name their model in <meta name="model">.
const cast=document.querySelector('meta[name=model]')?.content
const files={scan:new URL('./MC-scan.glb',import.meta.url),mc03:new URL('./MC-03-original.glb',import.meta.url),cards:new URL('./MC.glb',import.meta.url),
 flacco:new URL('../flacco/Flacco.glb',import.meta.url),quanny:new URL('../quanny/Quanny.glb',import.meta.url),
 mookie:new URL('../mookie/Mookie.glb',import.meta.url),lildeuce:new URL('../lil-deuce/LilDeuce.glb',import.meta.url),justice:new URL('../justice/Justice.glb',import.meta.url),mega:new URL('../mega/Mega.glb',import.meta.url),
 dizzy:new URL('../dizzy/Dizzy.glb',import.meta.url),joker:new URL('../joker/Joker.glb',import.meta.url),mrlewis:new URL('../mr-lewis/MrLewis.glb',import.meta.url),babycanon:new URL('../baby-canon/BabyCanon.glb',import.meta.url),
 female:new URL('../female/F01.glb',import.meta.url),femalebody:new URL('../female/F01-body.glb',import.meta.url)}
// A cast page may offer extra looks by hash (female/#body loads femalebody).
const tag=location.hash.slice(1),look=cast?(tag&&files[cast+tag]?cast+tag:cast):tag
// Display scale for shorter characters: the skeleton and motion are Astra's (1.834 m), drawn smaller.
const size=+(document.querySelector('meta[name=scale]')?.content||1)
const $=s=>document.querySelector(s),url=(files[look]||files.cards).href
$('a').href=url
const scene=new T.Scene(),camera=new T.PerspectiveCamera(23,1,.01,40),renderer=new T.WebGLRenderer({alpha:true,antialias:true})
renderer.setPixelRatio(Math.min(2,devicePixelRatio))
const orbit=new OrbitControls(camera,renderer.domElement)
orbit.minDistance=.4;orbit.maxDistance=10;orbit.maxPolarAngle=2.1
let close=false,paused=false,mode=0,m=new Motion(),strideView=false,armsView=false
const pose=new Pose()
function frame(){
 camera.aspect=innerWidth/innerHeight
 renderer.setSize(innerWidth,innerHeight)
 if (armsView) {
   const both=pose.kind==='two'
   const range=(both ? .54 : 1.18)/.407*Math.max(1,(both ? .79 : 1.15)/camera.aspect)
   const angle=both?1.14:1.36
   orbit.target.set(.04,both?1.39:1.17,both?.55:.2).multiplyScalar(size)
   camera.position.copy(orbit.target).add(V(Math.sin(angle),both?-.23:.15,Math.cos(angle)).multiplyScalar(range*size))
   camera.updateProjectionMatrix();orbit.update()
   return
 }
 const detail=close&&mode===4
 orbit.target.set((detail?-.25:0)*size,(detail?1.11:close?1.665:.85)*size,(detail?.48:0)*size)
 const side=strideView&&!close&&mode!==4
 const d=(detail?.73:close?.63:2.59)/.407*Math.max(1,(side?.61:.48)/camera.aspect)
 camera.position.set(orbit.target.x-(side?d:0),orbit.target.y+.06,orbit.target.z+(side?0:d))
 camera.updateProjectionMatrix();orbit.update()
}
window.onresize=frame;frame()
document.body.append(renderer.domElement) // only once sized: its default 600 px would widen a phone's page, and innerWidth with it
const key=new T.DirectionalLight(0xfff4e9,1.6);key.position.set(-3,5,4)
const rim=new T.DirectionalLight(0xddeaff,2);rim.position.set(2,3,-4)
scene.add(key,rim,new T.HemisphereLight(0xffffff,0xe7dbd5,2.1))
const stand=new T.Mesh(new T.BoxGeometry(.79,.946,.208),new T.MeshStandardMaterial({color:0x474649}))
stand.position.set(-.07,.473,.54)
const prop=new T.Mesh(new T.CylinderGeometry(.019,.019,.27,24),new T.MeshStandardMaterial({color:0xff5821}))
scene.add(prop,stand)
const c=document.createElement('canvas');c.width=c.height=128
const ctx=c.getContext('2d'),grad=ctx.createRadialGradient(64,64,0,64,64,64)
grad.addColorStop(0,'#16131a77');grad.addColorStop(1,'#16131a00');ctx.fillStyle=grad;ctx.fillRect(0,0,128,128)
const shadow=new T.Mesh(new T.PlaneGeometry(1.42,.77),new T.MeshBasicMaterial({map:new T.CanvasTexture(c),transparent:true,depthWrite:false}))
shadow.rotation.x=-Math.PI/2;scene.add(shadow)
const model=(await new GLTFLoader().loadAsync(url)).scene
const stage=new T.Group();stage.scale.setScalar(size);stage.add(model)
if(size!==1){scene.remove(prop,stand);stage.add(prop,stand)}
scene.add(stage)
model.add(pose.gun) // the gun follows the model's recentring while walking
const follow=new T.Vector2(), velocity=new T.Vector2(), previous=V()
const shared=new T.DataTexture(m.rig.palette,2*names.length,1,T.RGBAFormat,T.FloatType)
let slow=false
function secondary(){
 const b=m.rig.b.head
 const tie=V(0,.095,-.114).applyQuaternion(b.q).add(b.p).sub(m.pos)
 if(m.time<.025) { previous.copy(tie);follow.set(0,0);velocity.set(0,0) }
 const drift=previous.clone().sub(tie).multiplyScalar(60).applyQuaternion(b.q.clone().invert())
 previous.copy(tie)
 const desired=new T.Vector2(drift.x*.38,-drift.z*.24+drift.y*.12).clampLength(0,.19)
 velocity.addScaledVector(desired.sub(follow),180/60).multiplyScalar(.743)
 follow.addScaledVector(velocity,1/60)
}
const skins=[]
model.traverse(node=>{if(node.isSkinnedMesh)skins.push(node)})
// The body this character is drawn on (bodies/types.js): their own figure, the page's <meta name="body">, or the athletic man.
const figure=FIGURES[cast]?cast:document.querySelector('meta[name=body]')?.content||'A01'
pose.build=typeOf(cast==='female'?'F01':figure)
if(cast!=='female'&&look!=='mc03')skins.forEach(ownShape(figure))
const surfaces=skins.map(skin=>{
 const mesh=adapt(skin,m.rig,shared,follow)
 mesh.name=skin.name
 skin.parent.add(mesh)
 skin.removeFromParent()
 return mesh
})
// The character's own clothes (wardrobe/items.js) go on over the base ones. ?base shows the base clothes.
const closet=new Closet(model,skin=>adapt(skin,m.rig,shared,follow),{fit:fitTo(figure)})
if(!new URLSearchParams(location.search).has('base'))await closet.outfit(OUTFITS[cast]).catch(e=>console.error('outfit',e))
$('#status').remove()
$('#focus').onclick=e=>{armsView=false;close=!close;e.target.textContent=close?'Full body':mode===4?'Hand':'Portrait';frame()}
$('#pause').onclick=e=>{paused=!paused;e.target.textContent=paused?'Play':'Pause'}
$('#turn').onclick=e=>{orbit.autoRotate=!orbit.autoRotate;e.target.textContent=orbit.autoRotate?'Stop':'Rotate'}
document.querySelectorAll('#moves button').forEach((b,i)=>b.onclick=()=>{
 $('#moves .active').classList.remove('active');b.classList.add('active')
 pose.saved=null
 if(paused)$('#pause').click()
 if(i===4&&armsView){armsView=close=false}
 if(i===4&&mode===4){m.do('grasp');return}
 if(i>2||mode>2)m=new Motion(i===4?4:0)
 const changeSet=(mode===4)!==(i===4)
 mode=i
 if($('#compare'))$('#compare').href='../stride/?motion='+(i===2?'run':'walk')
 if(changeSet)frame()
 $('#size').hidden=i!==4
 $('#focus').textContent=close?'Full body':i===4?'Hand':'Portrait'
 $('#size').textContent='Wide grip'
 if(close)frame()
 if(i===3)m.do('guard')
 if(i===4)m.do('grasp')
})
const contacts=['.L','.R'].map(side=>{
 const patch=shadow.clone()
 patch.material=shadow.material.clone()
 scene.add(patch)
 return {side,patch}
})
let last=performance.now()
renderer.setAnimationLoop(now=>{
 const dt=Math.max(0,Math.min(.08,(now-last)/1000));last=now
 const elapsed=paused?0:dt*(slow?.25:1)
 const {rig,at,time,object}=m.present(mode,elapsed,secondary)
 pose.apply(rig,elapsed,time,(mode===0&&m.speed<.18)||mode===3)
 pose.saved=null
 const palette=rig.skin()
 model.position.copy(at).negate()
 if (armsView) {
   const both=pose.kind==='two'
   const aim=both?pose.gun.position:rig.b.chest.p
   const offset=aim.clone().sub(at).add(both?V(.012,-.097,.022):V(.032,-.24,.33)).multiplyScalar(size)
   camera.position.add(offset.clone().sub(orbit.target))
   orbit.target.copy(offset)
 }
 if(!paused)closet.tick(elapsed,rig)
 for(const {side,patch} of contacts){
   const ankle=rig.b['foot'+side].p,toe=rig.b['toe'+side].p
   const h=Math.max(0,Math.min(ankle.y-.084,toe.y-.028))
   patch.position.lerpVectors(ankle,toe,.51).sub(at).multiplyScalar(size);patch.position.y=.0001
   patch.scale.set(.205+Math.min(.13,h),.59+Math.min(.2,h),1).multiplyScalar(size)
   patch.material.opacity=.82*Math.exp(-h*12)
 }
 shared.image.data=palette; shared.needsUpdate=true
 for(const mesh of [...surfaces,...closet.meshes]){
  const u=mesh.userData
  u.weights.value.set(rig.morph)
 }
 prop.visible=stand.visible=mode===4
 prop.scale.set(...(m.prop===1?[32/19,17/27,32/19]:[1,1,1]))
 prop.position.copy(object.p);prop.quaternion.copy(object.q)
 orbit.update(dt);renderer.render(scene,camera)
})
// The first button takes the outer layer off: the outfit's own, or the base hoodie.
const outer=closet.inSlot('outer'),jacket=model.getObjectByName('Hoodie')
const layers=ITEMS[outer]?.toggle||['Hoodie','Tee']
$('#layer').textContent=layers[1]
if(!outer&&(!jacket||closet.inSlot('top')))$('#layer').hidden=true
let jacketOn=true
$('#layer').onclick=e=>{jacketOn=!jacketOn
 if(outer)closet.show(outer,jacketOn);else jacket.visible=jacketOn
 e.target.textContent=layers[jacketOn?1:0]}

// The chain comes off and goes back on by itself.
const neck=closet.inSlot('neck')
if(neck&&ITEMS[neck].make){
 const b=document.createElement('button');b.id='chain';b.textContent='Chain off';$('#layer').after(b)
 $('#tools').style.whiteSpace='nowrap';if(innerWidth<430)for(const e of document.querySelectorAll('#tools button'))e.style.padding='0 9px'
 b.onclick=async()=>{const on=closet.inSlot('neck');b.textContent=on?'Chain on':'Chain off';await(on?closet.remove(neck):closet.wear(neck))}
}

$('#size').onclick=e=>{
 const wide=m.prop===0
 m=new Motion(4)
 if(wide)m.do('next')
 m.do('grasp')
 e.target.textContent=wide?'Narrow grip':'Wide grip'
 if(paused)$('#pause').click()
}

const panel=$('#panel'), ref=$('#reference')
function menu(open){
 panel.hidden=!open
 $('#inspect').setAttribute('aria-expanded',String(open))
}
$('#inspect').onclick=()=>{ref.hidden=true;menu(panel.hidden)}
renderer.domElement.addEventListener('pointerdown',()=>menu(false))
document.addEventListener('keydown',e=>{if(e.key==='Escape'){menu(false);ref.hidden=true}})
ref.onclick=()=>ref.hidden=true
$('#photo').onclick=()=>{
 ref.src=new URL('./profile.jpg',import.meta.url).href
 ref.hidden=false;menu(false)
}
function turnTo(angle){
 armsView=false
 close=true
 orbit.autoRotate=false
 $('#turn').textContent='Rotate'
 $('#focus').textContent='Full body'
 const d=Math.max(1.42,.95/camera.aspect)
 orbit.target.set(0,1.64*size,-.018)
 camera.position.set(d*Math.sin(angle),1.64*size,d*Math.cos(angle)-.018)
 orbit.update()
 menu(false)
}
$('#profile').onclick=()=>turnTo(Math.PI/2)
$('#back').onclick=()=>turnTo(Math.PI)
function toggle(id,apply){
 const el=$(id)
 el.onclick=()=>{
  const state=el.getAttribute('aria-pressed')!=='true'
  el.setAttribute('aria-pressed',String(state))
  apply(state);menu(false)
 }
}
toggle('#wire',v=>[...surfaces,...closet.meshes].forEach(mesh=>mesh.material.wireframe=v))
toggle('#quarter',v=>slow=v)
toggle('#daylight',v=>{
 key.position.set(...(v?[4,8,2]:[-3,5,4]))
 key.intensity=v?2.6:1.6
 rim.intensity=v?1.1:2
 scene.children.find(c=>c.isHemisphereLight).color.set(v?0xc9e4ff:0xffffff)
 document.body.style.background=v?'linear-gradient(#c2d4e0,#ebe7df)':''
})
$('#home').onclick=()=>{
 strideView=false;armsView=false
 panel.querySelectorAll('[aria-pressed=true]').forEach(el=>el.click())
 if(orbit.autoRotate)$('#turn').click()
 close=false;$('#focus').textContent=mode===4?'Hand':'Portrait';frame();menu(false)
}

const looks=[['cards','Likeness head, curl cards'],['scan','Likeness head, scanned curls'],['mc03','MC 03 as delivered']]
const at=Math.max(0,looks.findIndex(l=>l[0]===look))
$('#hair').textContent=`${looks[at][1]} (next)`
$('#hair').onclick=()=>{location.hash=looks[(at+1)%3][0];location.reload()}
if(cast)$('#hair').hidden=$('#photo').hidden=true
// a cast page with a bare-body look (female/#body) offers it in the Inspect menu
if(cast&&files[cast+'body']){
 const bare=look===cast+'body'
 $('#hair').hidden=false;$('#hair').textContent=bare?'Dressed':'Bare body'
 $('#hair').onclick=()=>{location.hash=bare?'':'body';location.reload()}
}

// pistol stance, layered over whichever movement is playing
const stances=['off','low','one','two']
document.querySelectorAll('#arms button').forEach((b,i)=>b.onclick=()=>{
 $('#arms .active').classList.remove('active');b.classList.add('active')
 pose.set(stances[i])
 if(armsView){
   if(i<2){armsView=close=false;$('#focus').textContent='Portrait'}
   frame()
 }
 if(paused)$('#pause').click()
})
const start=stances.indexOf(new URLSearchParams(location.search).get('gun'))
if(start>0)document.querySelectorAll('#arms button')[start].click()


// Keep the head profile inspection intact. The full-body view gives
// the trailing foot and the forward reach room on a portrait screen.
const side=document.createElement('button')
side.textContent='Full-body side view'
$('#profile').before(side)
side.onclick=()=>{
 armsView=false;close=false;strideView=true;orbit.autoRotate=false
 $('#turn').textContent='Rotate';$('#focus').textContent='Portrait'
 frame();menu(false)
}
const inspectArms=document.createElement('button')
inspectArms.textContent='Inspect arm contact'
$('#profile').before(inspectArms)
inspectArms.onclick=()=>{
 if(!['one','two'].includes(pose.kind))document.querySelectorAll('#arms button')[2].click()
 close=armsView=true;orbit.autoRotate=false;strideView=false
 $('#turn').textContent='Rotate';$('#focus').textContent='Full body'
 frame();menu(false)
}
if(startMode>0)document.querySelectorAll('#moves button')[startMode].click()
if(route.get('view')==='side')side.click()
if(route.get('view')==='arms')inspectArms.click()
if(route.has('slow'))$('#quarter').click()
