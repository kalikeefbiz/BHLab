// Pictures of the body types page at exact moments. The page's clock is held, so only these frames draw.
// Usage: URL=http://localhost:5199/bodies/ OUT=dir node types-shots.cjs men:idle:0 women:walk:0 male-lean:aim:90 ...
// Each shot is view:move:angle[:hoodie]; moves are idle walk run guard low aim aim2.
const {chromium}=require('playwright');
(async()=>{
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader']})
const p=await b.newPage({viewport:{width:+process.env.W||390,height:+process.env.H||844},deviceScaleFactor:+process.env.DPR||1})
p.on('pageerror',e=>console.log('pageerror',e.message)); p.on('console',m=>{if(m.type()==='error')console.log('console',m.text())})
await p.addInitScript(()=>{let v;Object.defineProperty(window,'bodies',{get:()=>v,set:o=>{o.hold=true;v=o}})})
let first=true
for(const shot of process.argv.slice(2)){
  const [view,move,angle,hood]=shot.split(':')
  if(first)await p.goto(process.env.URL+'#'+view); else await p.evaluate(h=>{document.body.dataset.ready='';location.hash=h;if(location.hash==='#'+h)dispatchEvent(new HashChangeEvent('hashchange'))},view)
  first=false
  await p.waitForFunction(v=>document.body.dataset.ready===v,view,{timeout:90000})
  const click=(nav,i)=>p.evaluate(([nav,i])=>document.querySelector(nav).children[i].click(),[nav,i])
  await click('#moves',{walk:1,run:2,guard:3}[move]||0)
  await click('#arms',{low:1,aim:2,aim2:3}[move]||0)
  const on=await p.evaluate(()=>document.querySelector('#layer').textContent==='Tee')
  if(on!==(hood==='hoodie'))await p.evaluate(()=>document.querySelector('#layer').click())
  await p.evaluate(a=>{bodies.turn(a*Math.PI/180);bodies.at(1.15)},+angle)
  await p.screenshot({path:`${process.env.OUT}/${shot.replaceAll(':','-')}.png`})
}
await b.close()})()
