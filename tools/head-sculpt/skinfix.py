# Clean the skin-only photo images before baking: paint out dark loc strands/shadows on the cheeks.
# Usage: python3 skinfix.py  (Quanny boxes; per character, adjust the boxes and the sideburn polygon)
import numpy as np,cv2
from PIL import Image
def fix(fn,boxes,out,th=0.62):
  im=np.asarray(Image.open(fn).convert('RGB')).copy();L=im.mean(2);m=np.zeros(L.shape,np.uint8)
  for x0,y0,x1,y1 in boxes:
    sub=L[y0:y1,x0:x1];med=np.median(sub);k=cv2.medianBlur(im,31).mean(2)[y0:y1,x0:x1]
    m[y0:y1,x0:x1]=((sub<th*k)|(sub<th*med)).astype(np.uint8)
  m=cv2.dilate(m,np.ones((7,7),np.uint8));r=cv2.inpaint(im,m*255,9,cv2.INPAINT_TELEA);Image.fromarray(r).save(out);return out
fix('side_skin.png',[(395,200,600,560)],'side_skin2.png')
fix('front_skin.png',[(225,250,300,600),(610,250,690,600)],'front_skin2.png')
# side photo: the sideburn area in front of the ear is mostly locs; replace it with smooth skin plus a little grain
im=np.asarray(Image.open('side_skin2.png').convert('RGB')).copy();m=np.zeros(im.shape[:2],np.uint8)
cv2.fillPoly(m,[np.array([[445,215],[575,235],[585,420],[560,505],[450,500]],np.int32)],255)
r=cv2.inpaint(im,m,15,cv2.INPAINT_TELEA).astype(np.float32);bl=cv2.GaussianBlur(r,(0,0),9)
mm=cv2.GaussianBlur(m.astype(np.float32)/255,(0,0),6)[...,None]
gr=cv2.GaussianBlur(np.random.default_rng(1).normal(0,6,im.shape[:2]).astype(np.float32),(0,0),1.2)[...,None]
Image.fromarray(np.clip(r*(1-mm)+(bl+gr)*mm,0,255).astype(np.uint8)).save('side_skin2.png')
