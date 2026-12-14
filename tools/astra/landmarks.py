"""A01 skeleton, digit proportions and reference-space transformations."""
import numpy as np
C=np.sqrt(.75)
def local(x,y,z):
    return .5*(x-201)-C*(y-1440),C*(x-201)+.5*(y-1440),z
def arm(t,r=0,z=0):return [201+.5*t+C*r,1440-C*t+.5*r,z]
digits=[('index',31,84,83,6),('middle',10,88,91,1),('ring',-11,85,84,-4),('little',-31,77,69,-10)]
thumb=[(17,-11,24,14),(46,-28,45,12),(68,-36,59,10),(86,-39,70,9)]

bones={}
def add(name,parent,p):
    bones[name]=(parent,p)
add('root',None,[0,0,0])
add('pelvis','root',[0,937,0])
add('lumbar','pelvis',[0,1050,-20])
add('spine','lumbar',[0,1182,-28])
add('chest','spine',[0,1310,-31])
add('neck','chest',[0,1495,-10])
add('head','neck',[0,1595,4])
add('jaw','head',[0,1630,12])
for s,side in [(1,'.L'),(-1,'.R')]:
    def limb(name,parent,p):
        add(name+side,parent if parent in ('chest','pelvis') else parent+side,[s*p[0],*p[1:]])
    limb('clavicle','chest',[32,1440,44])
    limb('upperArm','clavicle',arm(0))
    limb('forearm','upperArm',arm(309))
    limb('twist','forearm',arm(445))
    limb('hand','twist',arm(578))
    for name,start,h,length,spread in digits:
        for i,q in enumerate([0,.47,.77,1]):
            limb(name+str(i+1),name+str(i) if i else 'hand',arm(578+h+q*length,-2*q*q,start+spread*q))
    for i,(t,r,z,_) in enumerate(thumb):
        limb('thumb'+str(i+1),'thumb'+str(i) if i else 'hand',arm(578+t,r,z))
    limb('thigh','pelvis',[94,937,0])
    limb('shin','thigh',[105,493,20])
    limb('foot','shin',[113,84,-6])
    limb('toe','foot',[114,28,125])
    limb('tip','toe',[100,20,198])
