import sys,os
from PIL import Image
d,out=sys.argv[1],sys.argv[2]
fs=sorted(f for f in os.listdir(d) if f.endswith('.png'))
rows={}
for f in fs:
  k='-'.join(f.split('-')[:2]); rows.setdefault(k,[]).append(f)
order=['front','q34','side','back']
W,H=195,350
o=Image.new('RGB',(W*4,H*len(rows)),'white')
for r,(k,v) in enumerate(sorted(rows.items())):
  for c,vw in enumerate(order):
    fn=f'{k}-{vw}.png'
    if fn in v: o.paste(Image.open(os.path.join(d,fn)).resize((W,H)),(c*W,r*H))
o.save(out); print(list(sorted(rows)))
