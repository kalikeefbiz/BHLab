# Landmark wrap: after the face-shape fit, move head vertices directly so the profile and front landmarks match,
# keeping the surface smooth (Laplacian). Linear least squares, sparse.
import numpy as np,json,sys
import scipy.sparse as sp
from scipy.sparse.linalg import lsqr
cfg=json.load(open(sys.argv[1]));IN=sys.argv[2];OUT=sys.argv[3]
d=np.load('/tmp/qn/base.npz');F=d['F'];body=d['body'];eye=np.load('/tmp/qn/eye.npy')
V=np.load(IN+'.npy');fit=json.load(open(IN+'.json'))
head=np.where((body|eye)&(V[:,2]>1.44))[0];idx=-np.ones(len(V),int);idx[head]=np.arange(len(head));n=len(head)
# adjacency
E=set()
for q in F:
  for a,b in zip(q,np.roll(q,-1)):
    if a!=b and idx[a]>=0 and idx[b]>=0:E.add((min(a,b),max(a,b)))
E=np.array(list(E));I=idx[E[:,0]];J=idx[E[:,1]]
A=sp.coo_matrix((np.ones(len(E)*2),(np.r_[I,J],np.r_[J,I])),shape=(n,n)).tocsr();deg=np.array(A.sum(1)).ravel()
L=sp.diags(deg)-A
# fade: vertices near the neck stay put (low z)
zlow=V[head,2];fix=np.where(zlow<1.50)[0]
rows=[];cols=[];vals=[];rhs=[];r=0
def add(coefs,val,wt):
  global r
  for c,v in coefs:rows.append(r);cols.append(c);vals.append(v*wt)
  rhs.append(val*wt);r+=1
WS=cfg.get('wrap_side',30.0);WF=cfg.get('wrap_front',20.0);WFX=cfg.get('wrap_fix',10.0)
# side: profile verts move in the (y,z) plane toward the reference curve (normal direction)
s_=fit['side'];s,th,t=s_['s'],s_['th'],np.array(s_['t']);prof=np.array(s_['prof'])
REF=np.array(cfg['side_profile'],float)
R=np.array([[np.cos(th),-np.sin(th)],[np.sin(th),np.cos(th)]])
Q=s*np.c_[REF[:,0],-REF[:,1]]@R.T+t   # (forward,up)
# side: every outer midline vertex moves (in its normal direction) onto the reference outline:
# face profile + under-jaw + neck front
Q=np.r_[Q,s*np.c_[np.array(cfg.get('side_lower',[]),float)[:,0],-np.array(cfg.get('side_lower',[]),float)[:,1]]@R.T+t] if cfg.get('side_lower') else Q
mid=np.where((body)&(np.abs(V[:,0])<1e-4)&(V[:,2]>1.40))[0]
c0=np.array([-0.0,1.58]);pm=np.c_[-V[mid,1],V[mid,2]];rel=pm-c0;ang=np.degrees(np.arctan2(rel[:,1],rel[:,0]));rad=np.linalg.norm(rel,axis=1)
outer=[]
AB=cfg.get('side_bin',1.0)
for b_ in np.unique(np.round(ang/AB)):
  ii=np.where(np.round(ang/AB)==b_)[0];outer.append(mid[ii[np.argmax(rad[ii])]])
outer=np.array(outer);np.save('/tmp/qn/outer.npy',outer)
segs=[(Q[k],Q[k+1]) for k in range(len(Q)-1) if np.linalg.norm(Q[k+1]-Q[k])<0.02]
nside=0
for vi in outer:
  if idx[vi]<0:continue
  p=np.array([-V[vi,1],V[vi,2]]);best=None;bd=1e9;bn=None
  for qa,qb in segs:
    ab=qb-qa;u=np.clip((p-qa)@ab/(ab@ab),0,1);cpt=qa+u*ab;dd=np.linalg.norm(cpt-p)
    if dd<bd:bd=dd;best=cpt;bn=np.array([-ab[1],ab[0]])/np.linalg.norm(ab)
  if bd>cfg.get('side_reach',0.012):continue
  dv=(best-p)@bn;i=idx[vi]
  add([(3*i+1,-bn[0]),(3*i+2,bn[1])],dv,WS);add([(3*i,1.0)],0.0,WS);nside+=1
print('side constraints',nside)
# under the chin: a band either side of the midline follows the flat jaw line height
if cfg.get('side_lower'):
  JL=np.array(cfg['side_lower'][:10],float);JQ=s*np.c_[JL[:,0],-JL[:,1]]@R.T+t;o_=np.argsort(JQ[:,0])
  band=np.where(body&(np.abs(V[:,0])<cfg.get('jaw_band',0.03))&(V[:,2]>1.40)&(V[:,2]<1.56)&(V[:,1]<-0.02))[0]
  nb=0
  for vi in band:
    f=-V[vi,1]
    if f<JQ[:,0].min() or f>JQ[:,0].max() or idx[vi]<0:continue
    zt=np.interp(f,JQ[o_,0],JQ[o_,1]);z=V[vi,2]
    if abs(z-zt)>0.03:continue   # only the surface just above/at the line: underside of the jaw
    # is it the underside? lowest vertex at this (x,f) column
    near=band[(np.abs(V[band,0]-V[vi,0])<0.004)&(np.abs(-V[band,1]-f)<0.004)]
    if V[vi,2]>V[near,2].min()+0.001:continue
    i=idx[vi];add([(3*i+2,1.0)],zt-z,WS*cfg.get('jaw_w',1.0));nb+=1
  print('jaw underside constraints',nb)
# front: landmark points' projection matches observed
corr=json.load(open('/tmp/qn/corr.json'));FL=np.array(json.load(open(cfg['front_lm']))[cfg['front_img']]['lm'])
A2=np.array(fit['front']['A']);tf=np.array(fit['front']['t']);sf=np.linalg.norm(A2[0])
for c in corr:
  tri=np.array(c['tri']);bc=np.array(c['bc'])
  if (idx[tri]<0).any():continue
  P=(V[tri]*bc[:,None]).sum(0);pred=A2@P+tf;obs=FL[c['lm'],:2];res=(obs-pred)/sf
  for ax in cfg.get('front_axes',[0,1]):
    co=[]
    for vi,b in zip(tri,bc):
      for k in range(3):co.append((3*idx[vi]+k,b*A2[ax,k]/sf))
    add(co,res[ax],WF/np.sqrt(len(corr)/60))
OVAL_LOW=[234,93,132,58,172,136,454,323,361,288,397,365]
fv=np.where(body&(V[:,1]<-0.02)&(V[:,2]>1.48)&(np.abs(V[:,0])<0.066))[0];pu=V[fv]@A2[0]+tf[0];pv=V[fv]@A2[1]+tf[1];cu=FL[1,0]
no=0
for li in OVAL_LOW:
  u,v_=FL[li,:2];side_=np.sign(u-cu)
  m_=(np.abs(pv-v_)<3*sf*0.001/0.001*0.0+4)&(np.sign(pu-cu)==side_)
  if m_.sum()<3:continue
  k=np.where(m_)[0];j=k[np.argmax((pu[k]-cu)*side_)];vi=fv[j]
  if idx[vi]<0:continue
  print('   oval',li,'mm %.1f'%((u-pu[j])/sf*1000),'z %.3f x %.3f'%(V[vi,2],V[vi,0]));i=idx[vi];add([(3*i+kk,A2[0,kk]/sf) for kk in range(3)],(u-pu[j])/sf,WF*cfg.get('oval_w',1.0));no+=1
print('front outline constraints',no)
# depth from the triangulated 3D landmarks (front + 3/4 photos): off-midline points only (the side outline owns the midline),
# below the brows (the bandana hides the forehead in every photo)
if cfg.get('depth3d'):
  D3=json.load(open(cfg['depth3d']));AL=np.array(D3['Xm_aligned']);LM=D3['lm'];nd=0;WD=cfg.get('wrap_depth',20.0)
  ztop=cfg.get('depth_ztop',99)
  # landmarks whose depth the photos can't tell reliably: eyelids and irises, the inner lip line, the face outline, the chin
  SKIPD=set([249,263,362,373,374,380,381,382,384,385,386,387,388,390,398,466,7,33,133,144,145,153,154,155,157,158,159,160,161,163,173,246]
    +list(range(468,478))+[78,80,81,82,13,312,311,310,415,308,324,318,402,317,14,87,178,88,95,191]
    +[10,21,54,58,67,93,103,109,127,132,136,148,149,150,152,162,172,176,234,251,284,288,297,323,332,338,356,361,365,377,378,379,389,397,400,454]
    +[175,199,200,18,171,396,428,208,32,262]
    +[0,13,14,17,37,39,40,61,78,80,81,82,84,87,88,91,95,146,178,181,185,191,267,269,270,291,308,310,311,312,314,317,318,321,324,375,402,405,409,415]
    +[70,63,105,66,107,55,65,52,53,46,300,293,334,296,336,285,295,282,283,276])
  EC=[V[eye&(np.sign(V[:,0])==sd)].mean(0) for sd in (1,-1)]
  for c,tgt in zip(corr,AL):
    tri=np.array(c['tri']);bc=np.array(c['bc'])
    if (idx[tri]<0).any():continue
    P=(V[tri]*bc[:,None]).sum(0)
    if min(np.linalg.norm(P-e_) for e_ in EC)<cfg.get('depth_eyer',0.017):continue
    if c['lm'] in SKIPD or abs(P[0])<cfg.get('depth_midx',0.008) or P[2]>ztop:continue
    dy=tgt[1]-P[1]
    if abs(dy)>cfg.get('depth_max',0.015):continue
    add([(3*idx[vi]+1,b) for vi,b in zip(tri,bc)],dy,WD);nd+=1
  print('depth constraints',nd)
for i in fix:
  for k in range(3):add([(3*i+k,1.0)],0.0,WFX)
C=sp.coo_matrix((vals,(rows,cols)),shape=(r,3*n)).tocsr();bvec=np.array(rhs)
L3=sp.kron(L,sp.eye(3)).tocsr()
L3=(L3@L3*cfg.get('bilap',0.0)+L3*(1-cfg.get('bilap',0.0))) if cfg.get('bilap') else L3
M=sp.vstack([C,L3*cfg.get('wrap_smooth',1.0),sp.eye(3*n)*cfg.get('wrap_stay',0.3)]);bb=np.r_[bvec,np.zeros(6*n)]
x=lsqr(M,bb,atol=1e-10,btol=1e-10,iter_lim=20000)[0]
D=x.reshape(n,3);V2=V.copy();V2[head]+=D
# eyeballs ride with their lids: shift each eyeball by the mean move of the skin ringing it
for sd in (1,-1):
  ev=np.where(eye&(np.sign(V[:,0])==sd))[0]
  if not len(ev):continue
  c0=V[ev].mean(0);rr=np.linalg.norm(V[ev]-c0,axis=1).max()
  rim=np.where(body&(np.linalg.norm(V-c0,axis=1)<rr+0.004)&(V[:,1]<c0[1]))[0];rim=rim[idx[rim]>=0]
  if len(rim):
    sh=(V2[rim]-V[rim]).mean(0);V2[ev]=V[ev]+sh;print('eyeball',sd,'shift mm',np.round(sh*1000,1))
print('wrap: max move mm %.1f, mean %.2f'%(np.abs(D).max()*1000,np.linalg.norm(D,axis=1).mean()*1000))
np.save(OUT+'.npy',V2)
