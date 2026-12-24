import os; os.environ["OMP_NUM_THREADS"]="1"
from m3 import *; import collections
P=np.load(H+"/../data/Q_own.npy"); p0,v=topmap(P); T=S.T; st=L.st; wet=L.y; sh=v>=5
e1,m1,med,mx,m4,e4=[L.g(k) for k in("e1","m1","med1","max1","m4","e4")]
for nm,q in(("wet",sh&wet),("dry",sh&st&~wet)): print("shown,",nm,int(q.sum()),{k:round(100*float(x[q].mean()),1) for k,x in (("gate 5+",val>=5),("gate 0-5",(val>=0)&(val<5)),("gate weak",(val<0)&(val>-90)),("gate empty",val<=-90),("no echo within 1.2 km",e1==0),("no echo within 4 km",e4==0),("measured under what's shown by 10+ dB",(v-np.maximum(val,-10))>10))})
hid=(val>=5)&~sh; print("5+ at the gate but hidden: wet",int((hid&wet).sum()),"dry",int((hid&st&~wet).sum()),"| 15+:",int((hid&wet&(val>=15)).sum()),int((hid&st&~wet&(val>=15)).sum()),"| 25+:",int((hid&wet&(val>=25)).sum()),int((hid&st&~wet&(val>=25)).sum()))
N=[]
def add(n,x): N.append(n); S.add(n,L.sp(x))
add("as before",v)
add("only with echo within 1.2 km",np.where(e1>0,v,-99))
add("half of 1.2 km has echo",np.where(e1>=.5,v,-99))
add("gate itself has echo",np.where(val>-90,v,-99))
add("gate or middle >= 0",np.where((val>=0)|(med>=0),v,-99))
D=v; base=np.where(val>-90,val,-99)
for cap in(6,10,15): add(f"measured, lifted at most {cap}",np.where(sh&(np.maximum(val,med)>-32),np.where(np.maximum(val,med)+cap>=5,np.clip(D,np.maximum(val,med),np.maximum(val,med)+cap),-99),-99))
add("never lowered",np.where(sh,np.maximum(v,val),-99))
S.show(N,groups=False)
