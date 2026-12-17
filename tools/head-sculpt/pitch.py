import numpy as np,json,sys
d=np.load('/tmp/qn/base.npz');V=np.load(sys.argv[1]);REF=np.array(json.loads(sys.argv[2]),float);EAR=np.array(json.loads(sys.argv[3]),float)
m=np.where(d['body']&(np.abs(V[:,0])<1e-4)&(V[:,2]>1.47)&(V[:,2]<1.68)&(V[:,1]<-0.05))[0]
zb=np.round(V[m,2]/0.002);keep=[m[zb==z][np.argmin(V[m[zb==z],1])] for z in np.unique(zb)]
pp=np.c_[-V[keep,1],V[keep,2]]
earv=np.where(d['body']&(V[:,0]>0.06)&(V[:,2]>1.55)&(V[:,2]<1.60)&(V[:,1]>-0.06))[0];trag=earv[np.argmin(V[earv,1])];e=np.array([-V[trag,1],V[trag,2]])
A0=np.c_[REF[:,0],-REF[:,1]]
# init: top of ref to top of model, scale by height
s=(pp[:,1].max()-pp[:,1].min())/(A0[:,1].max()-A0[:,1].min());th=0;t=np.array([pp[:,0].max()-s*A0[:,0].max(),pp[:,1].max()-s*A0[:,1].max()])
for it in range(60):
  R=np.array([[np.cos(th),-np.sin(th)],[np.sin(th),np.cos(th)]]);Q=s*A0@R.T+t
  j=[np.argmin(((pp-q)**2).sum(1)) for q in Q]
  A=np.r_[A0,[[EAR[0],-EAR[1]]]];B=np.r_[pp[j],[e]]
  ma,mb=A.mean(0),B.mean(0);a,b=A-ma,B-mb;U,S,Vt=np.linalg.svd(b.T@a);R=U@Vt;th=np.arctan2(R[1,0],R[0,0]);s=S.sum()/(a**2).sum();t=mb-s*ma@R.T
R=np.array([[np.cos(th),-np.sin(th)],[np.sin(th),np.cos(th)]]);Q=s*A0@R.T+t;j=[np.argmin(((pp-q)**2).sum(1)) for q in Q]
print('rot deg %.1f scale %.5f rms mm %.2f'%(np.degrees(th),s,np.sqrt(((pp[j]-Q)**2).sum(1).mean())*1000))
if len(sys.argv)>4:
  f=json.load(open(sys.argv[4]));f['side'].update({'s':float(s),'th':float(th),'t':[float(t[0]),float(t[1])]});json.dump(f,open(sys.argv[5],'w'));print('wrote',sys.argv[5])
