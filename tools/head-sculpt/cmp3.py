# Compare model landmark positions with the triangulated 3D landmarks (similarity-aligned), per region, in mm.
import json,numpy as np,sys
V=np.load(sys.argv[1]);T=json.load(open(sys.argv[2]));X=np.array(T['X'])
corr=json.load(open('/tmp/qn/corr.json'))
# symmetrize: trust the side the 3/4 photo sees (viewer's right in the front photo), mirror depth to the other side
F=X.copy();cx=F[1,0]
mir=np.c_[2*cx-F[:,0],F[:,1]];pair=np.array([np.argmin(np.linalg.norm(F[:,:2]-m,axis=1)) for m in mir])
Z=X[:,2].copy()
for i,j in enumerate(pair):
  if F[i,0]<cx-3: Z[i]=X[j,2]  # far side takes the near side's depth
Xs=np.c_[X[:,0],X[:,1],Z]
Xm=np.c_[Xs[:,0],Xs[:,2],-Xs[:,1]]
li=np.array([c['lm'] for c in corr]);P=np.array([(V[c['tri']]*np.array(c['bc'])[:,None]).sum(0) for c in corr])
A=Xm[li]
def proc(A,B):
  ma,mb=A.mean(0),B.mean(0);a,b=A-ma,B-mb;U,S,Wt=np.linalg.svd(b.T@a);D=np.eye(3);D[2,2]=np.sign(np.linalg.det(U@Wt));R=U@D@Wt;s=(S*np.diag(D)).sum()/(a**2).sum();return s,R,mb-s*ma@R.T
s,R,t=proc(A,P);Al=s*A@R.T+t
for it in range(3):  # refit on inliers
  e=np.linalg.norm(Al-P,axis=1);k=e<np.percentile(e,80);s,R,t=proc(A[k],P[k]);Al=s*A@R.T+t
mid=np.abs(P[:,0])<0.006;off=np.median(P[mid,1]-Al[mid,1]);Al[:,1]+=off;print('midline depth offset mm %.1f'%(off*1000))
d=(Al-P)*1000
print('scale mm/px %.3f'%(s*1000),'rms mm %.1f'%np.sqrt((d**2).sum(1).mean()))
reg={'nose bridge':[6,197,195,5,168],'nose tip/wings':[1,4,48,278,64,294,129,358],'subnasale/philtrum':[2,164,0,94,97,326],'upper lip':[0,37,267,39,269,40,270],'lower lip':[17,84,314,181,405,16,15],'mouth corners':[61,291,146,375],'chin':[152,175,199,200,18],'cheekbones':[50,280,123,352,116,345,117,346],'cheeks low':[205,425,187,411,207,427,147,376],'jaw':[172,397,136,365,150,379,149,378],'brow':[70,300,105,334,107,336]}
lis=list(li)
for nm,ids in reg.items():
  k=[lis.index(i) for i in ids if i in lis]
  if k:print('%-20s depth %+5.1f mm (+ = model sits too far back)  width %+5.1f  up %+5.1f'%(nm,-np.mean(d[k,1]),np.mean(np.abs(Al[k,0])-np.abs(P[k,0]))*1000,np.mean(d[k,2])))
json.dump({'Xm_aligned':Al.tolist(),'lm':li.tolist()},open(sys.argv[3],'w'))
