from halo import *
h=np.load("data/halo.npz"); near,HS,BA,code=h["near"],h["HS"],h["BA"],h["code"]
import halo; halo.near,halo.code=near,code
some=s1>-9.99; f12=g("f15_12"); f4=g("f5_4"); f30=g("f15_30"); ice=g("ice12"); m4=g("m4"); top=g("topx12"); m12=g("m12")
print("hsr",sc(HS)); base=lambda p0,ok,p1=.8:np.where((P>=p0)&some&(raw>=5),raw,np.where((P>=p1)&some&ok,np.maximum(raw,6),-99))
weak=st&(P>=.8)&some&(raw<5); print("weak cells: wet share %.2f"%((W*Y)[weak].sum()/W[weak].sum()))
for nm,m in (("no 15+ within 12 km",f12<.02),("some",(f12>=.02)&(f12<.2)),("much",f12>=.2),("mostly ice classes",ice>.5),("tops over 25",top>25),("raw below -20",raw<-20),("raw 0 to 5",raw>=0)): q=weak&m; print("  %-22s n %d wet %.2f (rain %.2f of all wet)"%(nm,q.sum(),(W*Y)[q].sum()/W[q].sum(),(Y&q).sum()/(Y&st).sum()))
for a in(.02,.05,.1,.2,.4): print("lift where 15+ share within 12 km under",a,sc(base(.8,f12<a)))
for a in(15,20,25,30): print("lift where tops within 12 km under",a,sc(base(.8,~(top>=a))))
for a in(.02,.05,.1): print("  or P .92",a,sc(base(.8,(f12<a)|(P>=.92))))
print("ice only",sc(base(.8,ice>.3)))
for p0 in(.8,.83,.86): 
    for a in(.05,.1): print("p0",p0,a,sc(base(p0,(f12<a)|(P>=.92),p0)))
