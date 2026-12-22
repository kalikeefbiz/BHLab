// Fixed QA matrix: every look x hoodie on/off x 6 angles. Usage: URL=... OUT=dir node qa.cjs
const {chromium}=require('playwright');
(async()=>{
const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});
const looks=(process.env.LOOKS||'cards,scan').split(',');
const views=[['front',0,0,0],['q34',-110,30,0],['side',-200,0,0],['back',400,0,0],['top',0,160,0],['low',60,-60,2]];
for(const look of looks) for(const tee of [false,true]) for(const [name,dx,dy,zoom] of views){
  await p.goto(process.env.URL+'#'+look); await p.reload();
  await p.waitForSelector('#status',{state:'detached',timeout:90000}); await p.waitForTimeout(1200); await p.click('#pause');
  if(tee&&await p.isVisible('#layer')) await p.click('#layer');
  await p.click('#focus');
  await p.mouse.move(195,400); await p.mouse.down(); await p.mouse.move(195+dx,400+dy,{steps:20}); await p.mouse.up();
  for(let i=0;i<zoom;i++){await p.mouse.wheel(0,120);await p.waitForTimeout(40);}
  await p.waitForTimeout(600);
  await p.screenshot({path:`${process.env.OUT}/${look}-${tee?'tee':'hood'}-${name}.png`,clip:{x:0,y:80,width:390,height:620}});
}
await b.close();})();
