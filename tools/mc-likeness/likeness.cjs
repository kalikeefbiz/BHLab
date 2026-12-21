// Likeness gate: one sheet per character with the reference photos beside close-ups of the build.
// Row 1: reference head front, reference head side, build portrait (Tee, paused), build rear view.
// Row 2: reference full body front, build full body (Tee), build hands close-up.
// Usage (dev server running): ID=joker REF=$HOOD_HERO_LAB/art/reference/characters/joker OUT=/tmp/likeness node likeness.cjs
// A merge reviewer opens this sheet at full size before approving any head. See docs/handoff/gemini-head-qa.md.
const {chromium}=require('playwright'),fs=require('fs'),path=require('path')
const id=process.env.ID,ref=process.env.REF,out=process.env.OUT||'/tmp/likeness'
const base=process.env.URL||'http://localhost:5199/'
if(!id||!ref)throw new Error('set ID=<page id> and REF=<reference folder>')
fs.mkdirSync(out,{recursive:true})
const pick=re=>{const f=(fs.existsSync(ref)?fs.readdirSync(ref):[]).find(n=>re.test(n));return f?'data:image/png;base64,'+fs.readFileSync(path.join(ref,f)).toString('base64'):''}
;(async()=>{
  const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader']})
  const p=await b.newPage({viewport:{width:390,height:700}})
  await p.goto(base+id+'/',{timeout:120000});await p.waitForTimeout(+process.env.WAIT||20000)
  const click=t=>p.getByRole('button',{name:t,exact:true}).first().click().catch(()=>console.warn('no button',t))
  const shot=async clip=>'data:image/png;base64,'+(await p.screenshot({clip})).toString('base64')
  await click('Tee');await click('Pause');await click('Portrait');await p.waitForTimeout(3000)
  const face=await shot({x:0,y:80,width:390,height:420})
  await click('Inspect');await click('Rear view');await p.waitForTimeout(3000)
  const back=await shot({x:0,y:80,width:390,height:420})
  await p.reload();await p.waitForTimeout(+process.env.WAIT||20000)
  await click('Tee');await click('Pause');await p.waitForTimeout(1500)
  const full=await shot({x:0,y:80,width:390,height:620})
  const hands=await shot({x:40,y:250,width:310,height:180})
  const img=(s,l)=>`<figure><img src="${s}"><figcaption>${l}</figcaption></figure>`
  const html=`<body style="margin:0;background:#222;color:#eee;font:14px sans-serif">
<style>div{display:flex;gap:6px;padding:6px}img{height:420px}figure{margin:0}</style>
<div>${img(pick(/head-front/),'REF head front')}${img(pick(/head-side/),'REF head side')}${img(face,'BUILD portrait')}${img(back,'BUILD rear')}</div>
<div>${img(pick(/-front\.png$/),'REF body')}${img(full,'BUILD body (Tee)')}${img(hands,'BUILD hands: same tone as face?')}</div></body>`
  const s=await b.newPage({viewport:{width:1800,height:900}});await s.setContent(html);await s.waitForTimeout(500)
  await s.screenshot({path:path.join(out,id+'-likeness.png'),fullPage:true})
  console.log('wrote',path.join(out,id+'-likeness.png'));await b.close()
})()
