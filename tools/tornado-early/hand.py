# the hand-over of days scored without truth:  hand.py <days.txt> <chances> <out folder in tornado-tables> 
import sys,os,pandas as pd,datetime as dt
listed,folder,out=sys.argv[1:4];days=open(listed).read().split();os.makedirs(out,exist_ok=True);P=[]
for d in days:
    q=pd.read_parquet(f"{folder}/{d}.parquet");b=dt.datetime.fromisoformat(d+"T12:00+00:00").timestamp()
    assert not {"y","right","lead"}&set(q) and ((q.t>=b)&(q.t<b+86400)).all() and (q.blend>=.01).all(),d
    P.append(q.assign(day=d))
q=pd.concat(P,ignore_index=True)
f=lambda c,n:q[c].astype(float).round(n).astype("float32")
t=pd.DataFrame(dict(day=q.day,t=q.t.round().astype("int64"),lat=f("lat",3),lon=f("lon",3),east=f("east",1),north=f("north",1),id=q.id.astype("int32"),blend=f("blend",5))).sort_values(["day","t"],kind="stable")
t.to_parquet(f"{out}/places.parquet",index=False,compression="zstd",compression_level=15);open(f"{out}/days.txt","w").write("\n".join(sorted(days))+"\n")
print(len(days),"days",t.day.nunique(),"with a place",len(t),"rows",t.isna().sum().sum(),"empty",t.duplicated().sum(),"twice",round(os.path.getsize(f"{out}/places.parquet")/1e6,1),"MB");print(t.blend.describe().round(3).to_dict())
