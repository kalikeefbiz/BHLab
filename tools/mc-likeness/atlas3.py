import numpy as np, sys
from PIL import Image, ImageDraw, ImageFilter
rng=np.random.default_rng(11)
S=2048; W=S//4
body=Image.new('RGBA',(S,S),(0,0,0,0)); bd=ImageDraw.Draw(body)
img=Image.new('RGBA',(S,S),(0,0,0,0)); d=ImageDraw.Draw(img)
def env(t): return np.clip(np.sin(np.pi*np.clip(t,0,1))**0.45,0.1,1)
segs=[]
for c in range(4):
    cx=W*c+W/2
    for k in range(4):
        off=(k-1.5)*0.2*W+rng.normal(0,.04)*W
        R=rng.uniform(0.11,0.15)*W
        pitch0=rng.uniform(0.075,0.095)*S
        ph=rng.uniform(0,2*np.pi); hand=rng.choice([-1,1])
        y0=rng.uniform(0,0.05)*S; y1=S*rng.uniform(0.86,0.98)
        ys=np.linspace(y0,y1,400); t=ys/S; e=env(t)
        wob=np.sin(t*5+k*2)*0.05*W
        core=[(cx+e[i]*(off+wob[i]),ys[i]) for i in range(len(ys))]
        for i in range(len(core)-1):
            bd.line([core[i],core[i+1]],fill=(16,11,9,210),width=int(1.5*R*e[i])+1)
        for s in range(rng.integers(26,38)):
            dr=rng.normal(0,0.15)*R; dp=rng.normal(0,0.3)
            sy0=y0+rng.uniform(0,0.04)*S; sy1=y1-rng.uniform(0,0.1)*S
            n=int((sy1-sy0)/3); ys2=np.linspace(sy0,sy1,n); t2=ys2/S
            pitch=pitch0*(1+0.3*t2)*(1+0.12*np.sin(t2*23+s))
            a=hand*np.cumsum(2*np.pi*3/pitch)+ph+dp
            e2=env(t2); w2=np.sin(t2*5+k*2)*0.05*W
            xs=cx+e2*(off+w2+(R+dr)*np.sin(a)); zs=np.cos(a)
            tone=rng.uniform(0.8,1.25)
            for i in range(n-1):
                segs.append((zs[i],xs[i],ys2[i],xs[i+1],ys2[i+1],tone,a[i],e2[i]))
segs.sort(key=lambda q:q[0])
for z,x0,y0,x1,y1,tone,a,e in segs:
    zf=max(z,0); lit=0.3+0.6*zf
    spec=(zf**12)*rng.uniform(0.2,0.7)
    base=np.array([38,25,18])*tone*lit+np.array([78,58,44])*spec
    alpha=int(255*(0.6+0.4*zf)*min(1,e*1.8))
    d.line([(x0,y0),(x1,y1)],fill=tuple(int(v) for v in np.clip(base,0,255))+(alpha,),width=4)
body=body.filter(ImageFilter.GaussianBlur(6))
out=Image.alpha_composite(body,img).resize((1024,1024),Image.LANCZOS)
out.save('/tmp/work/Ringlets_v3.png')
