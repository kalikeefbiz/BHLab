#!/bin/bash
# build.sh <character.json> <cards|scan> <out.glb>
# Grafts the character's likeness head onto the dressed body and fits the collars.
# Every per-character number comes from the settings file (characters/mc.json is the worked example).
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
eval "$(python3 -c "import json,sys,shlex
for k,v in json.load(open(sys.argv[1])).items():
  if not k.startswith('_') and k!='name': print(f'export {k}={shlex.quote(str(v))}')" "$1")"
export WORK=${WORK:-/tmp/work}; mkdir -p "$WORK"
HAIR=$2 python3 -I "$HERE/graft2.py" 2>&1 | grep -E "fragments|loops|extension|scalp|patch|smoothed|rror|Trace" || true
node "$HERE/transplant.mjs" "$BASE" "$WORK/newhead.glb" "$3" >/dev/null 2>&1
node "$HERE/tint.mjs" "$3" 1 1 1 >/dev/null 2>&1
SKIPHEAD=1 node "$HERE/girth.mjs" "$3" "$NECK_GIRTH" 2>&1 | grep -v sparse
node "$HERE/collar.mjs" "$3" "$COLLAR_GAP" 2>&1 | grep -v sparse
