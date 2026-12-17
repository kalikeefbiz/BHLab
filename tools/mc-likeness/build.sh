#!/bin/bash
# build.sh <cards|scan> <out.glb>  (env passes through to graft2.py)
set -e
cd /tmp/work && HAIR=$1 python3 -I graft2.py 2>&1 | grep -E "fragments|loops|extension|scalp|rror|Trace" || true
cd /tmp/tools
node transplant.mjs /tmp/work/tex.glb /tmp/work/newhead.glb $2 >/dev/null 2>&1
node tint.mjs $2 1 1 1 >/dev/null 2>&1
SKIPHEAD=1 node girth.mjs $2 1.10 2>&1 | grep -v sparse
node collar.mjs $2 0.004 2>&1 | grep -v sparse
