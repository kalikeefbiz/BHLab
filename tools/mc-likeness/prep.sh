#!/bin/bash
# prep.sh <character.json>: runs prep_head.py with the PREP_* keys (prefix dropped)
set -e
HERE=/home/user/bhlab/tools/mc-likeness
eval "$(python3 -c "import json,sys,shlex
d=json.load(open(sys.argv[1]))
for k,v in d.items():
  if k.startswith('PREP_'): print(f'export {k[5:]}={shlex.quote(str(v))}')
print('export BASE='+shlex.quote(d['BASE'])); print('export OUT_BLEND='+shlex.quote(d['HEAD_BLEND'])); print('export OUT_OBJECT='+shlex.quote(d['HEAD_OBJECT']))" "$1")"
mkdir -p "$(dirname "$OUT_BLEND")"
python3 -I "$HERE/prep_head.py" 2>&1 | grep -E "kept|normals|nape|boundary|holes|neck|spikes|saved|rror|Trace"
