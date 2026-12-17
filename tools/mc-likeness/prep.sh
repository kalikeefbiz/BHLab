#!/bin/bash
# prep.sh <character.json>: runs prep_head.py with the PREP_* keys (prefix dropped)
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
eval "$(python3 -I "$HERE/settings.py" "$1" prep)"
mkdir -p "$(dirname "$OUT_BLEND")"
python3 -I "$HERE/prep_head.py" 2>&1 | grep -E "kept|normals|nape|boundary|holes|neck|spikes|saved|rror|Trace"
