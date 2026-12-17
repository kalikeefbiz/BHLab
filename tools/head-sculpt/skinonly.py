# Make skin-only copies of the reference photos: bandana, locs and background are filled with surrounding skin
import cv2,numpy as np,json,sys
from matplotlib.path import Path
def classify(im):
  hsv=cv2.cvtColor(im,cv2.COLOR_BGR2HSV).astype(float);H,S,V=hsv[...,0]*2,hsv[...,1]/255,hsv[...,2]/255
  blue=(H>200)&(H<260)&(S>0.35)
  bg=(np.abs(im.astype(float)-np.array([151,154,162])).sum(2)<45)&(S<0.15)
  dark=V<0.20
  return blue,bg,dark
cfg=json.load(open(sys.argv[1]))
# front: skin = inside face oval (MediaPipe) or below it (neck), minus blue/bg; locs = dark outside the oval
FL=np.array(json.load(open(cfg['front_lm']))[cfg['front_img']]['lm'])
OVAL=[10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109]
im=cv2.imread(cfg['front_img']);h,w=im.shape[:2];blue,bg,dark=classify(im)
yy,xx=np.mgrid[0:h,0:w];inside=Path(FL[OVAL,:2]).contains_points(np.c_[xx.ravel(),yy.ravel()]).reshape(h,w)
# widen the oval a little at the sides (cheeks reach past MediaPipe's line)
inside=cv2.dilate(inside.astype(np.uint8),np.ones((15,15),np.uint8))>0
hole=blue|bg|(dark&~inside)
hole=cv2.dilate(hole.astype(np.uint8),np.ones((7,7),np.uint8))
out=cv2.inpaint(im,hole,15,cv2.INPAINT_TELEA);cv2.imwrite('/tmp/qn/front_skin.png',out);cv2.imwrite('/tmp/qn/front_mask.png',hole*255)
# side: skin region = below the bandana and in front of the ear-ish; locs = dark pixels behind the face
im=cv2.imread(cfg['side_img']);h,w=im.shape[:2];blue,bg,dark=classify(im)
hsv=cv2.cvtColor(im,cv2.COLOR_BGR2HSV).astype(float)
locs=dark.copy();locs[:, int(cfg.get('side_face_x',600)):]=False   # beard/brows in the face stay
hole=blue|bg|locs
hole=cv2.dilate(hole.astype(np.uint8),np.ones((9,9),np.uint8))
out=cv2.inpaint(im,hole,15,cv2.INPAINT_TELEA);cv2.imwrite('/tmp/qn/side_skin.png',out);cv2.imwrite('/tmp/qn/side_mask.png',hole*255)
