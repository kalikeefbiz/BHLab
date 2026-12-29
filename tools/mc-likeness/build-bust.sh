#!/bin/bash
# build-bust.sh <character.json> <out.glb>
# A scanned bust (head, neck and shoulders) onto the dressed body, joined below the collar line (bust.py).
set -eo pipefail
export HERE; HERE=$(cd "$(dirname "$0")" && pwd)
eval "$(python3 -I "$HERE/settings.py" "$1" all)"
export WORK=${WORK:-/tmp/work/bust}; mkdir -p "$WORK"
if [ -n "${SKIRT:-}" ]; then python3 -I "$HERE/skirt.py" "$WORK/skirt.glb" 2>&1 | grep -E "^(lowest|rings|turn|free|skirt)|rror|Trace|line"; export SRC="$WORK/skirt.glb"; fi
python3 -I "$HERE/bust.py" 2>&1 | grep -E "^(kept|hair|skin|saved)|rror|Trace|line" 
node "$HERE/transplant.mjs" "$BASE" "$WORK/newhead.glb" "$WORK/body.glb" >/dev/null
node "$HERE/collar.mjs" "$WORK/body.glb" "$COLLAR_GAP" 2>&1 | grep -v sparse
node "$HERE/wardrobe.mjs" "$1" "$WORK/body.glb" "$2" | tail -1
node "$HERE/lighten.mjs" "$1" "$2"
