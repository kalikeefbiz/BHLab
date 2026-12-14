"""Astra A01. Half-space signed-distance sculpt. Coordinates in millimetres.
Y is height, positive Z anterior. The medial plane is x=0.
Each horizontal station is (height, lateral centre, anterior centre, semi-width,
semi-depth). Negative space and muscle envelopes are local to their landmarks.
"""
import numpy as np
from scipy.interpolate import PchipInterpolator
from skimage.measure import marching_cubes
import fast_simplification as fs

pitch=2.0
axes=[np.arange(a,b,pitch,dtype='f') for a,b in [(-4,700),(-10,1860),(-200,240)]]
field=np.full(tuple(map(len,axes)),100,'f')

def union(dist,new,k):
    return np.minimum(dist,new)-np.maximum(k-abs(dist-new),0)**2/(4*k)

def blob(x,y,z,a,b,c,u,v,w,tilt=0,lean=0):
    h=y-b
    return (((x-a-tilt*h)/u)**2+(h/v)**2+((z-c-lean*h)/w)**2)**.5*min(u,v,w)-min(u,v,w)

def g(a,w):return np.exp(-(a/w)**2)
def loft(x,y,z,rows,p=2):
    table=np.array(rows)
    f=PchipInterpolator(table[:,0],table[:,1:])
    Y=y.clip(rows[0][0],rows[-1][0])
    a,c,u,w=f(Y).astype('f').transpose(3,0,1,2)
    d=((abs((x-a)/u)**p+abs((z-c)/w)**p)**(1/p)-1)*np.minimum(u,w)
    return np.maximum(d,np.maximum(rows[0][0]-y,y-rows[-1][0]))

def region(bounds,k):
    def add(func):
        s=tuple(slice(*np.searchsorted(axis,lim)) for axis,lim in zip(axes,bounds))
        x,y,z=np.ix_(*[a[i] for a,i in zip(axes,s)])
        field[s]=union(field[s],func(x,y,z),k)
    return add

@region([(-5,240),(780,1680),(-180,180)],36)
def core(x,y,z):
    d=loft(x,y,z,[
    (816,0,-4,12,24),(835,0,-8,90,72),(871,0,-10,142,106),
    (918,0,-1,165,113),(971,0,3,163,107),(1020,0,5,154,100),
    (1070,0,5,142,96),(1135,0,1,136,96),(1195,0,-3,148,102),
    (1270,0,-9,170,110),(1345,0,-8,182,119),(1390,0,-6,187,120),
    (1445,0,-8,193,104),(1470,0,-10,175,85),(1495,0,-10,126,76),
    (1530,0,-8,77,67),(1570,0,0,63,62),(1640,0,15,56,56)],2.24)
    # Paired pectoral planes, sternum, costal arch and rectus segments
    front=np.clip(z/60,0,1)
    pec=g(x-82,87)**2*g(y-1371,66)
    d-=front*(17*pec+9*np.exp(-((y-1366+.0008*(x-88)**2)/49)**4-((x-85)/88)**4))
    d+=front*(4*g(x,9)*g(y-1320,175)+3*g(y-1316-.0009*(x-88)**2,9)*g(x-86,78))
    for h in [1276,1214,1153,1086]:
        d-=front*6.5*g(x-41,39)*g(y-h,31)
    d-=front*(5*g(x-102-.25*(y-1130),23)*g(y-1150,100)+5*g(y-1450-.115*x,9)*g(x-93,77))
    d+=front*(4*g(x,10)*g(y-1085,11)+3*g(x-78,9)*g(y-1200,89))
    # spinal furrow, erectors, shoulder blades and gluteal mass
    back=np.clip(-z/55,0,1)
    d+=back*(8*g(x,17)*g(y-1270,235)-6*g(x-37,34)*g(y-1180,196)-10*g(x-105,54)*g(y-1380,82))
    d=union(d,blob(x,y,z,78,917,-68,87,96,69,-.13,.16),27)
    d-=front*4*g(x-28-.15*(y-1480),12)*g(y-1543,53)
    return d

@region([(-5,124),(1500,1850),(-130,175)],16)
def head(x,y,z):
    d=loft(x,y,z,[
    (1564,0,81,13,22),(1575,0,67,39,48),(1595,0,45,57,71),
    (1625,0,26,68,89),(1658,0,19,76,97),(1687,0,16,77,99),
    (1717,0,13,79,107),(1748,0,10,81,102),(1781,0,9,75,91),
    (1812,0,8,57,68),(1829,0,8,32,39),(1835,0,8,4,6)],2.16)
    # Blank study mask with a supraorbital plane and a soft bridge
    face=np.clip((z-55)/42,0,1)
    d+=face*(6*g(x-34,22)*g(y-1681,13)-3*g(x-38,27)*g(y-1654,17)
       -10*g(x,14)*g(y-1661,31)-3*g(x-34,25)*g(y-1700,9)+3*g(y-1604,6)*g(x,31))
    return union(d,blob(x,y,z,76,1654,7,13,34,20,.06,-.22),6)

@region([(-5,230),(-6,1030),(-150,224)],24)
def leg(x,y,z):
    d=loft(x,y,z,[
    (34,113,-11,29,32),(86,113,-7,34,39),(124,113,-5,32,38),
    (174,112,-8,33,40),(241,111,-16,46,54),(316,110,-24,58,68),
    (354,109,-21,59,67),(409,107,-5,51,57),(459,106,11,48,54),
    (500,105,20,53,57),(548,104,19,58,66),(594,103,15,65,74),
    (698,100,7,81,91),(783,97,0,88,99),(854,94,-6,86,102),
    (911,94,-5,81,97),(966,94,-5,61,71),(1001,94,-4,25,29)],2.08)
    f=np.clip((z-12)/36,0,1)
    d-=f*(7*g(x-98+.14*(y-710),37)*g(y-725,122)+6*g(x-66,23)*g(y-570,53)
          +4*g(x-126,27)*g(y-680,111)+4*g(x-110,11)*g(y-328,120))
    d-=np.clip(-z/38,0,1)*(5*g(x-87,27)*g(y-332,79)+4*g(x-138,22)*g(y-366,69))
    d=union(d,blob(x,y,z,105,492,63,33,44,23),13)
    d=union(d,blob(x,y,z,144,77,-10,11,18,14),6)
    d=union(d,blob(x,y,z,84,92,-4,11,18,16),6)
    # foot stations run heel to toe
    shoe=loft(x,z,y,[(-74,113,38,10,13),(-66,113,41,28,32),(-38,113,43,38,42),
        (4,114,51,39,50),(49,115,40,40,37),(107,115,29,53,29),
        (140,111,25,52,26),(177,102,22,41,22),(196,93,23,23,16),(202,90,23,4,4)],2.55)
    return np.maximum(-y,union(d,shoe,16))

# Arm coordinates (t along the arm, r outward, z anterior)
from landmarks import C,local,digits,thumb
@region([(89,666),(670,1550),(-125,119)],25)
def arm(x,y,z):
    t,r,z=local(x,y,z)
    d=loft(r,t,z,[(-66,-8,-4,11,10),(-49,-4,-4,47,43),(-18,1,-3,66,63),
      (36,7,0,70,76),(82,5,-1,62,70),(126,0,-6,54,60),
      (180,0,-3,52,64),(225,-1,-2,49,61),(278,0,-5,41,47),
      (309,0,-6,40,43),(334,0,-4,42,45),(388,4,5,47,56),
      (440,4,7,44,50),(495,1,5,34,41),(553,0,2,25,33),
      (578,0,0,23,32),(599,0,0,21,32),(626,-1,-2,17,21)],2.05)
    d-=np.clip(z/33,0,1)*(6*g(t-191,58)*g(r,33)+4*g(r-21,17)*g(t-396,52))
    d-=np.clip(-z/37,0,1)*5*g(t-142,66)*g(r-20,27)
    return d

@region([(415,662),(710,996),(-89,107)],8)
def hand(x,y,z):
    t,r,z=local(x,y,z)
    t-=578
    d=loft(r,t,z,[(-9,0,0,21,30),(22,-1,0,20,36),(50,-2,1,18,43),(71,-1,1,15,43),
        (82,0,6,13,34),(92,0,12,7,16)],2.3)
    d=union(d,blob(r,t,z,-14,39,24,14,38,19,-.26,.24),6)
    for name,start,h,length,spread in digits:
        l=(t-h)/length
        rad=9.2 if name!='little' else 8.25
        a=(r+2*l.clip(0,1)**2)**2+(z-start-spread*l)**2
        cap=(l-l.clip(-.14,.92))*length
        f=(a+cap**2)**.5-rad*(1-.21*l.clip(0,1)+.06*g(l-.48,.09))
        d=union(d,f,3.8)
    for a,b in zip(thumb,thumb[1:]):
        t0,r0,z0,R=a
        u,v,w,B=np.subtract(b,a)
        q=np.clip(((t-t0)*u+(r-r0)*v+(z-z0)*w)/(u*u+v*v+w*w),0,1)
        d=union(d,((t-t0-q*u)**2+(r-r0-q*v)**2+(z-z0-q*w)**2)**.5-(R+q*B),4)
    return d

if __name__=='__main__':
    from scipy.ndimage import gaussian_filter
    # Mirror before extraction to weld midline. Diffuse only within narrow band.
    surface=gaussian_filter(field,1.22)
    surface=np.concatenate((surface[:2:-1],surface[2:]),axis=0)
    pts,tri,_,_=marching_cubes(surface,0,spacing=(pitch,)*3,allow_degenerate=False)
    pts+=np.array([-axes[0][-1],axes[1][0],axes[2][0]])
    def volume(v,f):
        a,b,c=v[f.T]
        return np.sum(np.cross(a,b)*c)/6
    if volume(pts,tri)<0:tri=tri[:,::-1].copy()
    print(pts.shape,tri.shape,volume(pts,tri)/1e6,'L',flush=True)
    for level,count in [('study',60000),('field',24000)]:
        v,f=fs.simplify(pts,tri,target_count=count,agg=5)
        print(level,v.shape,f.shape,v.min(0),v.max(0),flush=True)
        np.savez('/tmp/'+level,v=v,f=f)
