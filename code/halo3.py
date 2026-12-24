from halo import *
h=np.load("data/halo.npz"); near,HS,BA,code=h["near"],h["HS"],h["BA"],h["code"]
import halo; halo.near,halo.code=near,code
some=s1>-9.99; f12=g("f15_12"); print("base",sc(BA)); print("hsr",sc(HS)); print("hsr",sc(HS,15))
def v(p0,p1,a,p2): return np.where((P>=p0)&some&(raw>=5),raw,np.where(some&(((P>=p1)&(f12<a))|(P>=p2)),np.maximum(raw,6),-99))
for p0,p1,a,p2 in((.86,.86,.05,2),(.87,.87,.05,2),(.88,.88,.05,2),(.9,.88,.05,2),(.9,.86,.05,2),(.9,.84,.05,2),(.9,.8,.02,2),(.88,.86,.05,.95),(.88,.86,.1,.96),(.9,.86,.05,.96),(.9,.84,.05,.96),(.92,.84,.05,2),(.92,.84,.05,.97)): x=v(p0,p1,a,p2); print(p0,p1,a,p2,sc(x),"|15:",sc(x,15)[:40])
