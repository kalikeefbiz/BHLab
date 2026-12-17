# bandana-only copies of the photos: non-bandana pixels are filled with a tiled swatch of his bandana
import cv2,numpy as np
side=cv2.imread('/tmp/qn/ref2_side.png')
sw=side[60:200,420:620].copy()   # flat stretch of the bandana in the side photo
# make it tile: mirror-pad
tile=np.concatenate([sw,sw[:,::-1]],1);tile=np.concatenate([tile,tile[::-1]],0)
for src,dst in [('/tmp/qn/ref2_front.png','/tmp/qn/front_band.png'),('/tmp/qn/ref2_side.png','/tmp/qn/side_band.png')]:
  im=cv2.imread(src);hsv=cv2.cvtColor(im,cv2.COLOR_BGR2HSV).astype(float);H,S,V=hsv[...,0]*2,hsv[...,1]/255,hsv[...,2]/255
  blue=(H>200)&(H<260)&(S>0.3);white=(S<0.25)&(V>0.6)
  near=cv2.dilate(blue.astype(np.uint8),np.ones((9,9),np.uint8))>0;band=blue|(white&near)
  band=cv2.morphologyEx(band.astype(np.uint8),cv2.MORPH_CLOSE,np.ones((5,5),np.uint8))>0
  band=cv2.erode(band.astype(np.uint8),np.ones((5,5),np.uint8))>0
  h,w=im.shape[:2];T=np.tile(tile,(h//tile.shape[0]+1,w//tile.shape[1]+1,1))[:h,:w]
  a=cv2.GaussianBlur(band.astype(np.float32),(15,15),0)[...,None]
  out=(im*a+T*(1-a)).astype(np.uint8);cv2.imwrite(dst,out)
