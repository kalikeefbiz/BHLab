// Render check for the female base: each look x outer layer on/off x 6 angles (same matrix as qa.cjs).
// Usage: URL=http://localhost:5199/female/ OUT=dir LOOKS=body,dressed node shots.cjs
// Looks: "body" = bare body (#body), "dressed" = default page model. Set POSE=walk|run|aim to render in motion.
const {chromium}=require('playwright');
(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROME||'/opt/pw-browsers/chromium',args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});
p.on('pageerror',e=>console.log('pageerror',e.message))
const looks=(process.env.LOOKS||'body,dressed').split(',');
const views=(process.env.VIEWS?process.env.VIEWS.split(','):null)
const all=[['front',0,0,0],['q34',-110,30,0],['side',-200,0,0],['back',400,0,0],['top',0,160,0],['low',60,-60,2]].filter(v=>!views||views.includes(v[0]));
const close=process.env.CLOSE!=='0'
for(const look of looks) for(const tee of look==='body'?[false]:[false,true]) for(const [name,dx,dy,zoom] of all){
  await p.goto(process.env.URL+'#'+(look==='body'?'body':'x')); await p.reload();
  await p.waitForSelector('#status',{state:'detached',timeout:90000}); await p.waitForTimeout(1200);
  const pose=process.env.POSE
  if(pose==='walk'||pose==='run') await p.click(`#moves button:nth-child(${pose==='walk'?2:3})`)
  if(pose==='aim') await p.click('#arms button:nth-child(3)')
  if(pose==='aim2') await p.click('#arms button:nth-child(4)')
  await p.waitForTimeout(pose?900:0)
  await p.click('#pause');
  if(tee) await p.click('#layer');
  if(!close) {} else await p.click('#focus');
  await p.mouse.move(195,400); await p.mouse.down(); await p.mouse.move(195+dx,400+dy,{steps:20}); await p.mouse.up();
  for(let i=0;i<zoom;i++){await p.mouse.wheel(0,120);await p.waitForTimeout(40);}
  await p.waitForTimeout(600);
  await p.screenshot({path:`${process.env.OUT}/${look}-${tee?'tee':'hood'}-${name}.png`,clip:{x:0,y:80,width:390,height:620}});
}
await b.close();})();
