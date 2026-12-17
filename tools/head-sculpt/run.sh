#!/bin/bash
# run.sh <tag>: fit, wrap, bake, render front / 3-4 / side and a comparison strip
set -e;cd /tmp/qn;T=$1
python3 fit2.py quanny2.json /tmp/qn/$T > $T.log 2>&1; sed -n 2,3p $T.log
python3 wrap.py quanny2.json $T ${T}w | grep wrap
python3 -I tex.py -- /tmp/qn/${T}w.npy /tmp/qn/$T.json /tmp/qn/quanny2.json /tmp/qn/${T}_tex.png 2>&1 | grep -E "rror" || true
for v in front tq side; do TEX=/tmp/qn/${T}_tex.png python3 -I rend.py -- /tmp/qn/${T}w.npy /tmp/qn/${T}_$v.png $v >/dev/null 2>&1; done
python3 -c "
from PIL import Image
ims=[Image.open('/tmp/qn/ref2_front.png').crop((150,100,750,800)),Image.open('/tmp/qn/${T}_front.png').crop((100,60,700,760)),Image.open('/tmp/qn/${T}_tq.png').crop((100,60,700,760)),Image.open('/tmp/qn/${T}_side.png').crop((0,60,600,760)),Image.open('/tmp/qn/ref2_side.png').crop((250,100,850,800))]
ims=[i.convert('RGB').resize((400,466)) for i in ims]
o=Image.new('RGB',(2000,466))
for k,i in enumerate(ims):o.paste(i,(k*400,0))
o.save('/tmp/qn/${T}_cmp.png')"
