# Fit MPFB face shapes to Quanny: side-photo profile (digitised) + front-photo landmarks (MediaPipe) under a solved head pose
import numpy as np,gzip,os,json,sys
from scipy.optimize import lsq_linear
T='/home/user/makehumancommunity/mpfb2/src/mpfb/data/targets'
d=np.load('/tmp/qn/base.npz');V0=d['V'];N=len(V0)
cfg=json.load(open(sys.argv[1]));OUT=sys.argv[2]
def load(p):
  D=np.zeros((N,3))
  for line in gzip.open(os.path.join(T,p),'rt'):
    q=line.split()
    if len(q)<4 or q[0].startswith('#'):continue
    i=int(q[0])
    if i<N:D[i]=(float(q[1]),float(q[2]),float(q[3]))
  return np.c_[D[:,0],-D[:,2],D[:,1]]*0.1
SKIP=tuple(cfg.get('skip',[]))
cache='/tmp/qn/targets.npz'
if os.path.exists(cache): z=np.load(cache,allow_pickle=True);names=list(z['names']);D=z['D']
else:
  names=[];D=[]
  for g in ['head','forehead','nose','mouth','chin','neck','ears','cheek','eyes','eyebrows']:
    fs=sorted(os.listdir(os.path.join(T,g)))
    for b in sorted(set(f[2:] if f[:2] in ('l-','r-') else f for f in fs if f.endswith('.target.gz'))):
      names.append(b[:-10]);D.append(sum(load(os.path.join(g,f)) for f in fs if f in (b,'l-'+b,'r-'+b)))
  D=np.array(D,np.float32);np.savez(cache,names=np.array(names),D=D)
use=[i for i,n in enumerate(names) if not any(s in n for s in SKIP)]
names=[names[i] for i in use];D=D[use].astype(float);K=len(D)
# ---- side profile
REF=np.array(cfg['side_profile'],float);EAR=np.array(cfg['side_ear'],float)
m=np.where(d['body']&(np.abs(V0[:,0])<1e-4)&(V0[:,2]>1.47)&(V0[:,2]<1.68)&(V0[:,1]<-0.05))[0]
zb=np.round(V0[m,2]/0.002);keep=[]
for z in np.unique(zb):
  ii=m[zb==z];keep.append(ii[np.argmin(V0[ii,1])])
prof=sorted(keep,key=lambda i:-V0[i,2])
prof=np.array([i for i in prof if V0[i,1]<=min(V0[k,1] for k in prof if abs(V0[k,2]-V0[i,2])<0.006)+0.012])
mid_=np.where(d['body']&(np.abs(V0[:,0])<1e-4)&(V0[:,2]>1.40))[0];rel_=np.c_[-V0[mid_,1],V0[mid_,2]-1.58];an_=np.round(np.degrees(np.arctan2(rel_[:,1],rel_[:,0])));rd_=np.linalg.norm(rel_,axis=1)
out_=np.array([mid_[np.where(an_==b)[0][np.argmax(rd_[an_==b])]] for b in np.unique(an_)])
cand=out_[(V0[out_,1]<-0.09)&(V0[out_,2]<1.54)];ment=cand[np.argmin(V0[cand,2])];print('menton vertex',ment,V0[ment]);MEN=np.array(cfg['side_menton'],float) if 'side_menton' in cfg else None
earv=np.where(d['body']&(V0[:,0]>0.06)&(V0[:,2]>1.55)&(V0[:,2]<1.60)&(V0[:,1]>-0.06))[0];trag=earv[np.argmin(V0[earv,1])]
# ---- front landmarks
corr=json.load(open('/tmp/qn/corr.json'));FL=np.array(json.load(open(cfg['front_lm']))[cfg['front_img']]['lm'])
CT=np.array([c['tri'] for c in corr]);CB=np.array([c['bc'] for c in corr]);OBS=FL[[c['lm'] for c in corr],:2]
def P(w):return V0+np.tensordot(w,D,1)
def lmk(V):return (V[CT]*CB[:,:,None]).sum(1)
def Dl():return (D[:,CT]*CB[None,:,:,None]).sum(2)  # K x n x 3
DL=Dl()
pairs=[]
for a,n in enumerate(names):
  for b,m_ in enumerate(names):
    if b>a and n.rsplit('-',1)[0]==m_.rsplit('-',1)[0]:r=np.zeros(K);r[a]=r[b]=1;pairs.append(r)
PR=np.array(pairs) if pairs else np.zeros((0,K))
LAM=cfg.get('lam',0.001);WF=cfg.get('front_weight',0.5);WS=cfg.get('side_weight',1.0)
w=np.zeros(K);s=float(cfg.get("s0",0.00118));th=0.0;t=np.zeros(2)
def plane(V,idx):return np.c_[-V[idx,1],V[idx,2]]
def to_plane(X,s,th,t):
  q=np.c_[X[:,0],-X[:,1]];R=np.array([[np.cos(th),-np.sin(th)],[np.sin(th),np.cos(th)]]);return s*q@R.T+t
Vc=P(w);pp=plane(Vc,prof);e0=plane(Vc,[trag])[0]
mt=np.argmax(pp[:,0]);low=np.where(pp[:,1]<pp[mt,1]-0.035)[0];mc=low[np.argmax(pp[low,0])]
rt=np.argmax(REF[:,0]);rl=np.where(REF[:,1]>REF[rt,1]+0.6*(REF[:,1].max()-REF[rt,1]))[0];rc=rl[np.argmax(REF[rl,0])]
A=np.array([[REF[rt,0],-REF[rt,1]],[REF[rc,0],-REF[rc,1]],[EAR[0],-EAR[1]]]);B=np.array([pp[mt],pp[mc],e0])
ma,mb=A.mean(0),B.mean(0);a,b=A-ma,B-mb;U,S,Vt=np.linalg.svd(b.T@a);R=U@Vt;th=np.arctan2(R[1,0],R[0,0]);s=S.sum()/(a**2).sum();t=mb-s*ma@R.T
print('init scale %.5f rot %.1f'%(s,np.degrees(th)))
for it in range(int(cfg.get('iters',40))):
  Vc=P(w);pp=plane(Vc,prof);e=plane(Vc,[trag])[0]
  # side similarity
  Q=to_plane(REF,s,th,t);j=[np.argmin(((pp-q)**2).sum(1)) for q in Q]
  A=np.r_[np.c_[REF[:,0],-REF[:,1]],[[EAR[0],-EAR[1]]]];B=np.r_[pp[j],[e]]
  ma,mb=A.mean(0),B.mean(0);a,b=A-ma,B-mb;U,S,Vt=np.linalg.svd(b.T@a);R=U@Vt;th=np.arctan2(R[1,0],R[0,0]);s=S.sum()/(a**2).sum();t=mb-s*ma@R.T
  if 'side_rot' in cfg:
    th=np.radians(cfg['side_rot']);R=np.array([[np.cos(th),-np.sin(th)],[np.sin(th),np.cos(th)]]);ar=a@R.T;s=(ar*b).sum()/(ar*ar).sum();t=mb-s*ma@R.T
  Q=to_plane(REF,s,th,t);E=to_plane(EAR[None],s,th,t)[0]
  # front pose: affine fit then nearest scaled orthographic
  X=lmk(Vc);Xm=X.mean(0);Om=OBS.mean(0)
  M2=np.linalg.lstsq(X-Xm,OBS-Om,rcond=None)[0].T  # 2x3
  U2,S2,Vt2=np.linalg.svd(M2);sf=S2.mean();A2=sf*U2@np.eye(2,3)@Vt2;tf=Om-A2@Xm
  rows=[];rhs=[]
  for q,jj in zip(Q,j):
    a0=pp[max(jj-1,0)];a1=pp[min(jj+1,len(pp)-1)];tg=a1-a0;n=np.array([-tg[1],tg[0]]);n/=np.linalg.norm(n)+1e-12
    vi=prof[jj];G=np.c_[-D[:,vi,1],D[:,vi,2]];rows.append(WS*(G@n));rhs.append(WS*(n@(q-pp[jj])))
  for ax in range(2):
    G=np.c_[-D[:,trag,1],D[:,trag,2]][:,ax];rows.append(0.7*WS*G);rhs.append(0.7*WS*(E-e)[ax])
  if MEN is not None:
    Mq=to_plane(MEN[None],s,th,t)[0];mp_=plane(Vc,[ment])[0]
    for ax in range(2):
      G=np.c_[-D[:,ment,1],D[:,ment,2]][:,ax];rows.append(cfg.get('menton_w',1.5)*WS*G);rhs.append(cfg.get('menton_w',1.5)*WS*(Mq-mp_)[ax])
  pred=X@A2.T+tf;res=OBS-pred
  for k_ in range(len(OBS)):
    J=DL[:,k_,:]@A2.T  # K x 2, px per unit
    for ax in cfg.get('front_axes',[0,1]):rows.append(WF*J[:,ax]/sf/np.sqrt(len(OBS)/20));rhs.append(WF*res[k_,ax]/sf/np.sqrt(len(OBS)/20))
  A_=np.array(rows);b_=np.array(rhs)
  A3=np.r_[A_,LAM*np.eye(K),3*LAM*PR];b3=np.r_[b_,-LAM*w,-3*LAM*(PR@w)]
  if it>=6:
    dw=lsq_linear(A3,b3,bounds=(-w,1-w)).x;w=np.clip(w+0.5*dw,0,1)
sres=np.array(rhs[:len(REF)])/WS;fres=np.linalg.norm(res,axis=1)/sf
print('menton err mm %.1f'%(np.linalg.norm(to_plane(MEN[None],s,th,t)[0]-plane(P(w),[ment])[0])*1000) if MEN is not None else '');print('side rms mm %.2f  front rms mm %.2f  (front px rms %.2f)  ear mm %.1f'%(np.sqrt((sres**2).mean())*1000,np.sqrt((fres**2).mean())*1000,np.sqrt((np.linalg.norm(res,axis=1)**2).mean()),np.linalg.norm(E-e)*1000))
for n,v in sorted(zip(names,w),key=lambda x:-abs(x[1]))[:int(cfg.get('show',20))]:print('  %-34s %.2f'%(n,v))
Vf=P(w);np.save(OUT+'.npy',Vf)
json.dump({'names':names,'w':w.tolist(),'side':{'s':s,'th':th,'t':t.tolist(),'prof':prof.tolist(),'trag':int(trag)},'front':{'A':A2.tolist(),'t':tf.tolist()}},open(OUT+'.json','w'))
# overlays
from PIL import Image,ImageDraw
S=4
im=Image.open(cfg['side_img']).convert('RGB');im=im.resize((im.width*S,im.height*S),Image.LANCZOS);dr=ImageDraw.Draw(im)
R=np.array([[np.cos(th),-np.sin(th)],[np.sin(th),np.cos(th)]])
def back(pq):q=(pq-t)@R/s;return np.c_[q[:,0],-q[:,1]]
pr=back(plane(Vf,prof));dr.line([tuple(p*S) for p in pr],fill=(255,0,0),width=6)
for x,y in REF:dr.ellipse((x*S-3,y*S-3,x*S+3,y*S+3),outline=(255,255,0))
im.save(OUT+'_side.png')
im=Image.open(cfg['front_img']).convert('RGB');im=im.resize((im.width*S,im.height*S),Image.LANCZOS);dr=ImageDraw.Draw(im)
pred=lmk(Vf)@A2.T+tf
for (x,y),(u,v) in zip(OBS,pred):dr.line((x*S,y*S,u*S,v*S),fill=(255,255,0));dr.ellipse((u*S-2,v*S-2,u*S+2,v*S+2),fill=(255,40,40))
im.save(OUT+'_front.png')
