"""Freeze the actual /BHLab/ distribution under a portable versioned URL.

Run after a Pages build and a successful public smoke check. Assets in the
snapshot resolve relative to its root. The ZIP is preserved byte for byte.
This command never replaces an earlier snapshot.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import tempfile
import zipfile

root = Path(__file__).resolve().parents[1]
args = argparse.ArgumentParser(description=__doc__)
args.add_argument('milestone', help='two-digit sequential number')
args.add_argument('--commit', required=True, help='full commit from dist/build-info.json')
opts = args.parse_args()
if not re.fullmatch(r'[0-9]{2}', opts.milestone):
    raise SystemExit('Supply a two-digit milestone')
dist = root / 'dist'
build = json.loads((dist/'build-info.json').read_text())
if build['commit'] != opts.commit:
    raise SystemExit('Distribution commit differs from --commit')
target = root / 'public/astra/releases' / opts.milestone
if target.exists():
    raise SystemExit('Refusing to overwrite ' + str(target))
base = '/BHLab/'
entry = (dist/'character/3/index.html').read_text()
if base + 'assets/' not in entry:
    raise SystemExit('A VITE_BASE_PATH=/BHLab/ production build is required')
target.parent.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory(dir=target.parent) as scratch:
    out = Path(scratch) / opts.milestone
    (out/'assets').mkdir(parents=True)
    (out/'astra').mkdir()
    # Relative CSS paths are resolved against their file. Body loads and
    # navigation are resolved against the displayed document.
    (out/'index.html').write_text(entry.replace(base, './'))
    shutil.copyfile(dist/'favicon.svg', out/'favicon.svg')
    files = set(re.findall(r'/BHLab/(assets/[-_a-zA-Z0-9.]+)', entry))
    seen = set()
    while files:
        item = files.pop()
        if item in seen:
            continue
        seen.add(item)
        if item.endswith(('.css', '.js')):
            raw = (dist/item).read_text()
            files.update(re.findall(r'/BHLab/(assets/[-_a-zA-Z0-9.]+)', raw))
            files.update('assets/' + p for p in re.findall(r"""(?:from|import|import\()\s*['"]\./([-_a-zA-Z0-9.]+\.js)['"]""", raw))
            (out/item).write_text(raw.replace(base, '../' if item.endswith('.css') else './'))
        else:
            shutil.copyfile(dist/item, out/item)
    for src in (dist/'astra').iterdir():
        if src.is_file() and src.suffix in ('.zip','.glb','.blend','.html','.md','.css','.json'):
            if src.name=='index.html':
                (out/'astra'/src.name).write_text('<!doctype html><html lang="en"><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=../../../"><title>Motion Lab III</title><a href="../../../">Milestones</a></html>\n')
            elif src.suffix=='.html':
                text=src.read_text().replace('href="../character/3/"','href="../"')
                text=text.replace('href="evidence/','href="../../../evidence/').replace('src="evidence/','src="../../../evidence/')
                (out/'astra'/src.name).write_text(text)
            else:
                shutil.copyfile(src, out/'astra'/src.name)
    with zipfile.ZipFile(out/'astra/Astra.zip') as z:
        for name in ('field.glb', 'study.glb', 'Astra.glb', 'Astra.blend', 'REPORT.md'):
            if z.read('Astra/public/astra/'+name) != (out/'astra'/name).read_bytes():
                raise SystemExit('Stale distribution or source kit at '+name)
    digest = {str(f.relative_to(out)):hashlib.sha256(f.read_bytes()).hexdigest()
              for f in sorted(out.rglob('*')) if f.is_file()}
    (out/'manifest.json').write_text(json.dumps({
        'milestone':opts.milestone, 'commit':opts.commit, 'sha256':digest
    }, indent=2)+'\n')
    out.rename(target)
print(target, len(digest), 'files including kit', digest['astra/Astra.zip'])
