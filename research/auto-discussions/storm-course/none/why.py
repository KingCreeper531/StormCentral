import pandas as pd,glob
from read import rng,C
W=C+"why uk n r40 r60 r80 r120".split()
for g in("US","FL"):
    d=pd.concat([pd.read_csv(f,names=W) for f in glob.glob(f"why/{g}-*.csv")]);by="day" if g=="US" else ["day","hour"]
    u=d[d.says=="unsure"];print("\n",g,len(d),"unsure",round(100*len(u)/len(d),1),"n median",u.n.median(),"90%",u.n.quantile(.9));print((100*u.why.value_counts(normalize=True)).round(1).to_dict())
    for a,b in((0,20),(20,40),(40,60),(60,80),(80,120),(120,161)):
        y=u[(u.uk>=a)&(u.uk<b)];print(f"  nearest unknown {a}-{b}: {100*len(y)/len(u):.0f}% of them; 10 km {rng(y,y.m<=10,by)}")
    for R in(40,60,80,120):
        c=f"r{R}";n=d[d[c]=="none"];m=u[u[c]=="none"];print(f"  only unknown within {R}: unsure {100*(d[c]=='unsure').mean():.1f}%, none {100*len(n)/len(d):.1f}% wrong {rng(n,n.m<=10,by)}; the added ones {rng(m,m.m<=10,by)}, listed strong {rng(m,m.kind==1,by)}")
