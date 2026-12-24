import sys,numpy as np,pandas as pd
d=pd.read_pickle(sys.argv[1]+".pkl").reset_index(drop=True); d["km60"]=d.kt*1.852
out=d.r>16.1
d=d[out].copy(); ac=d.cross.abs(); e=np.where(d.along>=0,d.along/np.maximum(d.km60,1e-6)*60,-1)
def cls(d):
    c=np.full(len(d),"passes",object)
    c[(d.along<0)]="away"
    c[(d.along>=0)&(ac<=10)&(e<=60)]="toward<60"
    c[(d.along>=0)&(ac<=10)&(e>60)]="toward>60"
    c[(d.along>=0)&(ac>10)&(e>60)]="passes>60"
    c[d.kt.isna()]="nomotion"
    return c
d["c"]=cls(d)
long=d.last>=45
def tab(g,name):
    x=d.groupby(g,observed=True); f=d[long].groupby(g,observed=True)
    print(name); print(pd.DataFrame({"n":x.size(),"came%":(x.came.mean()*100).round(1),"n45":f.size(),"came45%":(f.came.mean()*100).round(1),"any%":(x.anyc.mean()*100).round(1),"last":x["last"].median()}).to_string())
tab("c","class")
d["sp"]=pd.cut(d.kt,[-1,5,10,15,20,30,45,200])
d["rb"]=pd.cut(d.r/1.609,[10,15,20,30,40,60])
a=d[d.c=="away"]
def t2(q,g,name):
    x=q.groupby(g,observed=True); f=q[q["last"]>=45].groupby(g,observed=True)
    print(name); print(pd.DataFrame({"n":x.size(),"came%":(x.came.mean()*100).round(1),"n45":f.size(),"came45%":(f.came.mean()*100).round(1),"any%":(x.anyc.mean()*100).round(1)}).to_string())
t2(a,"sp","away by speed"); t2(a,"rb","away by distance"); t2(a,"day","away by day"); t2(a,pd.cut(a.age,[-1,0,10,20,40,900]),"away by age")
t2(a,pd.cut(np.degrees(np.arctan2(-a.along,a.cross.abs())),[0,5,10,20,30,45,90]),"away by angle behind")
T=d[d.c=="toward<60"]; t2(T,"sp","toward by speed"); t2(T,"day","toward by day"); t2(T,"rb","toward by dist"); t2(T,pd.cut(T.age,[-1,0,10,20,40,900]),"toward by age")
p=d[d.c=="passes"]; t2(p,pd.cut(p.cross.abs()/1.609,[6.2,10,15,20,30,60]),"passes within hour by miss mi")
