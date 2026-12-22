// Pose check: each pistol stance x movement x 4 angles (full body), plus a gun-hand close-up.
// Usage: URL=... OUT=dir [GUNS=low,one,two] [MOVES=0,1] node posqa.cjs
const {chromium}=require('playwright');
(async()=>{
const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:+(process.env.VW||390),height:844},deviceScaleFactor:+(process.env.DPR||1)});
p.on('pageerror',e=>console.log('PAGEERROR',e.message));
const guns=(process.env.GUNS||'low,one,two').split(','), moves=(process.env.MOVES||'0,1').split(',').map(Number);
const views=[['front',0,0],['q34',-110,0],['side',-200,0],['back',400,0]];
const mn=['idle','walk','run'];
for(const g of guns) for(const mv of moves){
  await p.goto(process.env.URL+(process.env.URL.includes('?')?'&':'?')+'gun='+g+(process.env.LOOK?'#'+process.env.LOOK:''));
  await p.waitForSelector('#status',{state:'detached',timeout:90000});
  if(process.env.TEE) && await p.isVisible('#layer')) await p.click('#layer');
  if(mv) await p.click(`#moves button:nth-child(${mv+1})`);
  await p.waitForTimeout(2500); await p.click('#pause'); await p.waitForTimeout(300);
  for(const [name,dx,dy] of views){
    await p.mouse.move(+(process.env.VW||390)/2,420); await p.mouse.down(); await p.mouse.move((process.env.VW||390)/2+dx,420+dy,{steps:20}); await p.mouse.up();
    await p.waitForTimeout(500);
    await p.screenshot({path:`${process.env.OUT}/${g}-${mn[mv]}-${name}.png`,clip:{x:0,y:60,width:+(process.env.VW||390),height:700}});
    await p.mouse.move(+(process.env.VW||390)/2,420); await p.mouse.down(); await p.mouse.move((process.env.VW||390)/2-dx,420-dy,{steps:20}); await p.mouse.up();
  }
}
await b.close();})();
