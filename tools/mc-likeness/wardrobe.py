"""Recolour MC 03's garment textures for another character.
MC 03's garments use three planar-projected images (front, back, tee): a photo of the outfit seen
from the front / back / in the tee. Image position = body position, so regions can be named by
height and width. Usage: wardrobe.py <settings.json> <front|back|tee> <in.jpg> <out.jpg>
Settings (key "WARDROBE" in the character file), colours in sRGB 0-255:
  skin        target skin colour (hands, arms, neck shown in the textures)
  hoodie      colour of the hoodie sleeves and hood (and hoodie front under a vest)
  vest        colour of a puffer vest over the torso, or null for no vest
  denim       jeans colour
  shoes       null to keep, or [upper, accent] two-tone
"""
import sys,json,numpy as np
from PIL import Image,ImageFilter
cfg=json.load(open(sys.argv[1])).get('WARDROBE',{}); view=sys.argv[2]
a=np.asarray(Image.open(sys.argv[3]).convert('RGB')).astype(np.float32)/255; H,W,_=a.shape
yy,xx=np.mgrid[0:H,0:W]; Y=yy/H; X=xx/W
mx,mn=a.max(2),a.min(2); sat=(mx-mn)/(mx+1e-4); lum=a@np.array([.3,.59,.11],np.float32)
r,g,b=a[...,0],a[...,1],a[...,2]
c=lambda k:np.array(cfg[k],np.float32)/255
skin=(r>g)&(g>b*0.95)&(sat>0.22)&(lum>0.12)&(Y>0.10)
garm=(Y>0.105)&(Y<0.475)
hood=garm&(lum<0.17)&(sat<0.3)&~skin
white=(lum>0.5)&(sat<0.18)
legs=(Y>0.465)&(Y<0.915)&(X>0.27)&(X<0.73)&(lum<0.34)&~skin&~white
shoe=(Y>0.905)&~skin
out=a.copy()
def blur(m,s=2): return np.asarray(Image.fromarray((m*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(s))).astype(np.float32)/255
def put(mask,col,soft=1.5):
  w=blur(mask.astype(np.float32),soft)[...,None]; out[:]=out*(1-w)+col*w
# skin: match the character's tone, keep the shading
if 'skin' in cfg and skin.any():
  m=a[skin].mean(0); put(skin,np.clip(a*(c('skin')/m),0,1),1)
# torso columns between the armpits (the vest), per view
TX={'front':(0.335,0.655),'back':(0.325,0.675),'tee':(0.33,0.67)}[view]
torso=(X>TX[0])&(X<TX[1])&(Y>0.135)&(Y<E if (E:=cfg.get('vest_hem',0.445)) else 0)
if view!='tee' and 'hoodie' in cfg:
  ref=np.median(lum[hood]) if hood.any() else 0.08
  fleece=np.clip(c('hoodie')*(0.75+0.25*lum/ref)[...,None],0,1)
  put(hood,fleece)
  if view=='front' and cfg.get('vest') is not None:
    # a closed hoodie under the open vest: the tee strip becomes hoodie down to the tee hem
    strip=white&(X>0.40)&(X<0.60)&(Y>0.10)&(Y<cfg.get('tee_hem',0.455))
    put(strip,np.clip(c('hoodie')*(0.85+0.15*np.random.default_rng(1).random((H,W,1),np.float32)),0,1))
  if cfg.get('vest') is not None:
    v=hood&torso
    # quilted channels: horizontal baffles, darker seams, lighter bulge between them
    per=cfg.get('quilt',0.036); ph=((Y-0.135)/per)%1.0
    bulge=np.sin(np.pi*ph)**0.6
    shade=(0.70+0.45*bulge)*(0.85+0.3*np.clip(lum/ref,0,2)/2)
    sheen=np.clip((bulge-0.8)*4,0,1)*0.05
    leather=np.clip(c('vest')[None,None]*shade[...,None]+sheen[...,None],0,1)
    put(v,leather,1)
# MC 03's own curls hang over the hood in the photos, so they were printed onto the hood lining and
# collar of every character: paint them over with the hoodie colour (flat fleece shading)
if view!='tee' and 'hoodie' in cfg:
  bg=(sat<0.12)&(lum>0.3)&(lum<0.55)
  if view=='back': reg=(Y>0.085)&(Y<0.185)&(X>0.34)&(X<0.66)
  else: reg=(Y>0.075)&(Y<0.15)&(((X>0.28)&(X<0.40))|((X>0.60)&(X<0.72)))
  curls=reg&~bg&~white&~(skin&(Y<0.09))
  if view=='front': curls&=~skin
  ref=np.median(lum[hood]) if hood.any() else 0.08
  base=np.clip(c('hoodie')*(0.85+0.15*np.clip(blur(lum,6)/ref,0,2)/2)[...,None],0,1)
  put(curls,base,2)
if 'denim' in cfg and legs.any():
  ref=np.median(lum[legs]); d=c('denim')
  # keep the wash pattern: lighter where the source is lighter
  put(legs,np.clip(d*(lum/ref)[...,None]**0.9,0,1),1)
if cfg.get('shoes') and shoe.any():
  up,acc=np.array(cfg['shoes'][0],np.float32)/255,np.array(cfg['shoes'][1],np.float32)/255
  # panda-style: toe box and heel overlays dark, side panel and sole stay light
  sole=Y>0.975
  ov=shoe&~sole&white&((Y<0.945)|(np.abs(((X*W)%(W/2))/(W/2)-0.5)>0.18))
  put(ov,np.clip(up*(lum/0.8)[...,None],0,1),1)
Image.fromarray((np.clip(out,0,1)*255+0.5).astype(np.uint8)).save(sys.argv[4],quality=90)
print(view,'skin px',int(skin.sum()),'hoodie px',int(hood.sum()),'denim px',int(legs.sum()))
