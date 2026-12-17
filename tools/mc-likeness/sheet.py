import sys,glob
from PIL import Image
d,look,out=sys.argv[1:4]
rows=[]
for tee in ['hood','tee']:
  ims=[Image.open(f'{d}/{look}-{tee}-{v}.png') for v in ['front','q34','side','back','top','low']]
  rows.append(ims)
o=Image.new('RGB',(390*6,620*2))
for r,ims in enumerate(rows):
  for c,i in enumerate(ims): o.paste(i,(c*390,r*620))
o.resize((390*6*2//3,620*2*2//3)).save(out)
