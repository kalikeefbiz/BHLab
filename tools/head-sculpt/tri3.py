# Triangulate MediaPipe landmarks from two photos (front + 3/4) with weak-perspective cameras.
# Gauge: front camera = identity, so x,y come from the front photo; depth z is solved from the 3/4 view.
import json,numpy as np,sys
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation as Rot
d=json.load(open(sys.argv[1]));fk,qk=sys.argv[2],sys.argv[3];OUT=sys.argv[4]
F=np.array(d[fk]['lm']);Q=np.array(d[qk]['lm']);MF=np.array(d[fk]['M'])[:3,:3];MQ=np.array(d[qk]['M'])[:3,:3]
n=len(F)
# MediaPipe matrices: face->camera (y up, z toward viewer). Image frame here: y down, z = MediaPipe z (neg = near).
flip=np.diag([1,-1,-1]);Rrel=flip@(MQ@MF.T)@flip
r0=Rot.from_matrix(Rrel).as_rotvec()
z0=F[:,2].copy()
def unpack(p):
  return p[:n],p[n:n+3],p[n+3],p[n+4:n+6]
def res(p):
  z,rv,s,t=unpack(p);X=np.c_[F[:,0],F[:,1],z];R=Rot.from_rotvec(rv).as_matrix()
  P=s*(X@R.T)[:,:2]+t
  return np.r_[(P-Q[:,:2]).ravel(),float(sys.argv[5]) if len(sys.argv)>5 else 0.0*(z-z0)]
lam=float(sys.argv[5]) if len(sys.argv)>5 else 0.05
def res(p):
  z,rv,s,t=unpack(p);X=np.c_[F[:,0],F[:,1],z];R=Rot.from_rotvec(rv).as_matrix()
  P=s*(X@R.T)[:,:2]+t
  return np.r_[(P-Q[:,:2]).ravel(),lam*(z-z0-np.mean(z-z0))]
X0=np.c_[F[:,0],F[:,1],z0];R0=Rot.from_rotvec(r0).as_matrix();P0=(X0@R0.T)[:,:2]
s0=np.std(Q[:,:2])/np.std(P0);t0=(Q[:,:2]-s0*P0).mean(0)
p0=np.r_[z0,r0,s0,t0]
sol=least_squares(res,p0,loss='soft_l1',f_scale=3.0)
z,rv,s,t=unpack(sol.x);R=Rot.from_rotvec(rv).as_matrix()
P=s*(np.c_[F[:,0],F[:,1],z]@R.T)[:,:2]+t;e=np.linalg.norm(P-Q[:,:2],axis=1)
print('rot deg',np.round(np.degrees(rv),1),'scale %.3f'%s,'reproj px median %.2f p90 %.2f'%(np.median(e),np.percentile(e,90)))
print('depth change vs mediapipe, px: median %.1f p90 %.1f'%(np.median(np.abs(z-z0-np.mean(z-z0))),np.percentile(np.abs(z-z0-np.mean(z-z0)),90)))
for nm,i in [('nose tip',1),('nose bridge',6),('subnasale',2),('upper lip',0),('lower lip',17),('chin',152),('cheek L',50),('cheek R',280),('mouth corner L',61),('jaw L',172)]:
  print('%-14s z %.1f (mp %.1f)'%(nm,z[i]-z[1],z0[i]-z0[1]))
json.dump({'X':np.c_[F[:,0],F[:,1],z].tolist(),'X_mp':np.c_[F[:,0],F[:,1],z0].tolist(),'err':e.tolist()},open(OUT,'w'))
