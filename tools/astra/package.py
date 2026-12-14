"""Export only A01, its editable generators, a standalone showroom and example.

Run from the checkout with the pinned JS dependencies already installed.
"""
from pathlib import Path
import json,hashlib,shutil,tempfile,subprocess,zipfile,os
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'public/astra/Astra.zip'
here=Path(__file__).resolve().parent
def put(path,text):
    path.parent.mkdir(exist_ok=True,parents=True)
    path.write_text(text,encoding='utf8')
def copy(src,dest):
    dest.parent.mkdir(exist_ok=True,parents=True)
    shutil.copy2(src,dest)
with tempfile.TemporaryDirectory(prefix='astra-export-') as folder:
    pack=Path(folder)/'Astra'
    for rel in ['character/3','src/platform/icons.ts','src/platform/mode.ts','src/platform/tokens.css','public/favicon.svg']:
        src=ROOT/rel
        if src.is_dir():shutil.copytree(src,pack/rel)
        else:copy(src,pack/rel)
    for src in here.glob('*'):
        if src.name in ['package.py','__pycache__']:continue
        if src.name=='example':shutil.copytree(src,pack/'example')
        elif src.is_file():copy(src,pack/'tools/astra'/src.name)
    for rel in ['Astra.glb','Astra.blend','field.glb','study.glb','REPORT.md']:
        copy(ROOT/'public/astra'/rel,pack/'public/astra'/rel)
    online='https://kalikeefbiz.github.io/BHLab/astra/'
    for rel in ['guide.html','report.html']:
        text=(ROOT/'public/astra'/rel).read_text()
        text=text.replace('href="index.html"',f'href="{online}"')
        text=text.replace('href="Astra.zip">Source kit','href="../example/">Clip player')
        text=text.replace('src="evidence/',f'src="{online}evidence/')
        text=text.replace('href="evidence/',f'href="{online}evidence/')
        put(pack/'public/astra'/rel,text)
    copy(ROOT/'docs/MOTION-III.md',pack/'README.md')
    for rel in ['three','@fontsource-variable/inter','@fontsource/ibm-plex-mono']:
        copy(ROOT/'node_modules'/rel/'LICENSE',pack/'licenses'/(rel.split('/')[-1]+'.txt'))
    put(pack/'requirements.txt','numpy==2.3.5\nscipy==1.17.0\nscikit-image==0.26.0\nfast-simplification==0.2.0\n')
    put(pack/'package.json',json.dumps({
        'name':'black-house-astra','private':True,'version':'1.0.0','type':'module',
        'scripts':{'dev':'vite --port 4345','build':'vite build','test':'node --test tools/astra/contracts.mjs',
                   'measure':'node tools/astra/measure.mjs','clips':'node tools/astra/bake.mjs',
                   'start':'python3 -m http.server 7070 --bind 127.0.0.1 --directory public'},
        'engines':{'node':'>=22.12.0'},
        'dependencies':{'three':'0.170.0','@fontsource-variable/inter':'5.3.1','@fontsource/ibm-plex-mono':'5.3.2'},
        'devDependencies':{'vite':'7.3.7','@playwright/test':'1.64.1','gltf-validator':'2.0.0-dev.3.10'}
    },indent=2)+'\n')
    put(pack/'vite.config.js',"""export default {
  publicDir: false,
  build: {
    target: 'es2022',
    outDir: 'public',
    emptyOutDir: false,
    rollupOptions: {input: ['character/3/index.html', 'example/index.html']}
  }
}
""")
    put(pack/'public/index.html','<!doctype html><html lang="en"><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=character/3/"><title>Motion Lab III</title><a href="character/3/">Open showroom</a></html>\n')
    # The local copy already IS the ZIP. Make the corresponding control
    # launch the example, and keep navigation scoped to this kit.
    js=pack/'character/3/main.js'
    script=js.read_text()
    import re
    script=re.sub('astra/Astra[.]zip','example/',script).replace('Source, clips and documentation · ZIP','Clip integration example')
    script=script.replace('Black House Lab home','Return to the showroom')
    # Use an ordinary link for the example.
    script=re.sub(r'(<a )download (href=[^<]{0,175}example/)',r'\1\2',script)
    script=script.replace('astra/index.html','astra/archive.html')
    put(pack/'public/astra/archive.html', '<!doctype html><html lang="en"><meta charset="utf-8"><title>Motion Lab III releases</title><a href="'+online+'">Visit the online milestone archive</a></html>')
    put(js,script)
    # Vite resolves the current checkout for compilation only.
    (pack/'node_modules').symlink_to(ROOT/'node_modules',target_is_directory=True)
    try:subprocess.run([str(ROOT/'node_modules/.bin/vite'),'build'],cwd=pack,check=True)
    finally:(pack/'node_modules').unlink()
    files=lambda:sorted(p for p in pack.rglob('*') if p.is_file())
    put(pack/'SHA256SUMS',''.join(hashlib.sha256(p.read_bytes()).hexdigest()+'  '+str(p.relative_to(pack))+'\n' for p in files()))
    with zipfile.ZipFile(OUT,'w',zipfile.ZIP_DEFLATED,compresslevel=7) as z:
        for p in files():
            info=zipfile.ZipInfo(str(p.relative_to(pack.parent)),(2026,12,14,0,0,0))
            info.external_attr=0o100644<<16
            z.writestr(info,p.read_bytes(),zipfile.ZIP_DEFLATED,compresslevel=7)
    with zipfile.ZipFile(OUT) as z:assert z.testzip() is None
    print(OUT,OUT.stat().st_size,'bytes',len(files()),'files',hashlib.sha256(OUT.read_bytes()).hexdigest())
