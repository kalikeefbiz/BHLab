import {adapt} from './deform.js'
import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {Motion} from '../character/3/motion.js'
import {names,V} from '../character/3/rig.js'
const $=s=>document.querySelector(s),url=new URL('./MC.glb',import.meta.url).href
$('a').href=url
const scene=new T.Scene(),camera=new T.PerspectiveCamera(23,1,.01,40),renderer=new T.WebGLRenderer({alpha:true,antialias:true})
document.body.append(renderer.domElement)
renderer.setPixelRatio(Math.min(2,devicePixelRatio))
const orbit=new OrbitControls(camera,renderer.domElement)
orbit.minDistance=.4;orbit.maxDistance=10;orbit.maxPolarAngle=2.1
let close=false,paused=false,mode=0,m=new Motion(),time=0
function frame(){
 camera.aspect=innerWidth/innerHeight
 renderer.setSize(innerWidth,innerHeight)
 const detail=close&&mode===4
 orbit.target.set(detail?-.25:0,detail?1.11:close?1.665:.85,detail?.48:0)
 camera.position.set(orbit.target.x,orbit.target.y+.06,orbit.target.z+(detail?.73:close?.63:2.59)/.407*Math.max(1,.48/camera.aspect))
 camera.updateProjectionMatrix();orbit.update()
}
window.onresize=frame;frame()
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
scene.add(model)
const skins=[]
model.traverse(node=>{if(node.isSkinnedMesh)skins.push(node)})
const surfaces=skins.map(skin=>{
 const mesh=adapt(skin,m.rig)
 mesh.name=skin.name
 skin.parent.add(mesh)
 skin.removeFromParent()
 return mesh
})
$('#status').remove()
$('#focus').onclick=e=>{close=!close;e.target.textContent=close?'Full body':mode===4?'Hand':'Portrait';frame()}
$('#pause').onclick=e=>{paused=!paused;e.target.textContent=paused?'Play':'Pause'}
$('#turn').onclick=e=>{orbit.autoRotate=!orbit.autoRotate;e.target.textContent=orbit.autoRotate?'Stop':'Rotate'}
document.querySelectorAll('nav button').forEach((b,i)=>b.onclick=()=>{
 $('nav .active').classList.remove('active');b.classList.add('active')
 if(paused)$('#pause').click()
 if(i===4&&mode===4){m.do('grasp');return}
 mode=i;m=new Motion(i===4?4:0);time=0
 $('#size').hidden=i!==4
 $('#focus').textContent=close?'Full body':i===4?'Hand':'Portrait'
 $('#size').textContent='Wide grip'
 if(close)frame()
 if(i===3)m.do('guard')
 if(i===4)m.do('grasp')
})
let last=performance.now(),debt=0
renderer.setAnimationLoop(now=>{
 const dt=Math.max(0,Math.min(.08,(now-last)/1000));last=now
 if(!paused)debt+=dt
 while(debt>=1/90){
  time+=1/90;debt-=1/90
  const move=mode===1||mode===2
  if(move)m.world.radius=m.bound=1e6
  m.tick(1/90,{move:V(0,0,+move),speed:mode===2?4.25:1.36,look:mode===0?.15*Math.sin(time*.9):0})
 }
 const palette=m.rig.skin()
 model.position.copy(m.pos).negate()
 for(const mesh of surfaces){
  const u=mesh.userData
  u.palette.value.image.data=palette
  u.palette.value.needsUpdate=true
  u.weights.value.set(m.rig.morph)
 }
 prop.visible=stand.visible=mode===4
 prop.scale.set(...(m.prop===1?[32/19,17/27,32/19]:[1,1,1]))
 prop.position.copy(m.object.p);prop.quaternion.copy(m.object.q)
 orbit.update(dt);renderer.render(scene,camera)
})
const jacket=model.getObjectByName('Hoodie')
$('#layer').onclick=e=>{jacket.visible=!jacket.visible;e.target.textContent=jacket.visible?'Tee':'Hoodie'}

$('#size').onclick=e=>{
 const wide=m.prop===0
 m=new Motion(4)
 if(wide)m.do('next')
 m.do('grasp')
 e.target.textContent=wide?'Narrow grip':'Wide grip'
 if(paused)$('#pause').click()
}
