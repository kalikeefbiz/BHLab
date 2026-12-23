"""tee-backdrop.py <in.jpg> <out.jpg>: fill the grey backdrop round the man in MC 03's tee photo with the
colour of the nearest shirt or skin, so a wider body never shows it. Writes nothing if already done."""
import sys,numpy as np
from PIL import Image,ImageFilter
from scipy.ndimage import binary_dilation,binary_erosion,binary_opening,distance_transform_edt,label
im=Image.open(sys.argv[1]).convert('RGB'); a=np.asarray(im).astype(np.float32)/255; H,W,_=a.shape
Y=np.mgrid[0:H,0:W][0]/H; mx,mn=a.max(2),a.min(2); lum=a@np.array([.3,.59,.11],np.float32); sat=(mx-mn)/(mx+1e-4)
grey=binary_opening((sat<0.14)&(lum>0.28)&(lum<0.52),iterations=2)      # the backdrop's flat mid grey
lab,_=label(grey); edge=np.unique(np.r_[lab[:,0],lab[:,-1]]); back=np.isin(lab,edge[edge>0])
back|=np.isin(lab,[i for i in np.unique(lab[(Y>0.15)&(Y<0.5)]) if i and (lab==i).sum()>H*W*0.002])   # gaps between arm and body
band=(Y>0.13)&(Y<0.475)
if (back&band).sum()<H*W*0.02: print('backdrop already filled'); raise SystemExit
sure=binary_erosion(~back,iterations=max(3,W//200))                       # clear of the photo's soft outline
sure&=(((lum>0.62)&(sat<0.2))|((sat>0.25)&(a[...,0]>a[...,2])))&band       # shirt or skin
near=distance_transform_edt(~sure,return_distances=False,return_indices=True)
fill=np.asarray(Image.fromarray((a[near[0],near[1]]*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(W/250))).astype(np.float32)/255
todo=band&binary_dilation(back,iterations=max(3,W//200))
w=np.asarray(Image.fromarray((todo*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1))).astype(np.float32)[...,None]/255
w=np.where(todo[...,None],1,w); out=a*(1-w)+fill*w
Image.fromarray((np.clip(out,0,1)*255+.5).astype(np.uint8)).save(sys.argv[2],quality=92)
print('backdrop filled, px',int(todo.sum()))
