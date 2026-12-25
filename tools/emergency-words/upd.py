import glob,pandas as pd,numpy as np,datetime as dt
a=pd.read_pickle("all.pkl"); a["act"]=a.vtec.str.extract(r"^\w\.(\w+)\.")[0].fillna("")
w=pd.concat([pd.read_csv(f).assign(y=int(f[-8:-4])) for f in glob.glob("ww/*.csv")]); 
w["start"]=pd.to_datetime(w.utc_issue,utc=True,errors="coerce"); w["end"]=pd.to_datetime(w.utc_expire,utc=True,errors="coerce")
g=w.groupby(["wfo","phenomena","eventid","y"]).agg(start=("start","min"),end=("end","max"))
n=a[(a.truth=="now")&a.act.isin(["NEW","CON","EXT","EXA","EXB","COR"])&a.vtec.str.startswith("O.")].copy()
p=n.vtec.str.split(";").str[0].str.split("."); n["wfo"]=p.str[2].str[1:]; n["ph"]=p.str[3]; n["etn"]=p.str[5].astype(int)
out=[]
for (o,ph,e,y),q in n.groupby(["wfo","ph","etn","year"]):
    if (o,ph,e,y) not in g.index: out.append((o,ph,e,y,None,None,None)); continue
    s=g.loc[(o,ph,e,y)].start; best=None
    for i,r in q.iterrows():
        d,h,m=int(r.ddhhmm[:2]),int(r.ddhhmm[2:4]),int(r.ddhhmm[4:])
        c=[t for k in range(-1,4) if (t:=(s.normalize()+pd.Timedelta(days=k))).day==d]
        if not c: continue
        t=c[0]+pd.Timedelta(hours=h,minutes=m); k=(t-s).total_seconds()/60
        if best is None or k<best[0]: best=(k,r.act)
    out.append((o,ph,e,y,*(best or (None,None)),len(q)))
x=pd.DataFrame(out,columns=["wfo","ph","etn","y","min","act","n"]); print(len(x),"warnings with a number; without a start",x["min"].isna().sum())
k=x[x["min"].notna()].copy(); k["upd"]=~((k.act=="NEW")|(k["min"]<=1))
print("odd minutes",(k["min"]<-2).sum(),(k["min"]>1440).sum())
for name,q in (("all",k),("tornado",k[k.ph=="TO"]),("flash flood",k[k.ph=="FF"]),("since 2020",k[k.y>=2020]),("since 2020 tornado",k[(k.y>=2020)&(k.ph=="TO")]),("since 2020 flood",k[(k.y>=2020)&(k.ph=="FF")])):
    u=q[q.upd]; v=np.percentile(u["min"],[10,25,50,75,90]).round(); print(f"{name}: {len(u)} of {len(q)} came as an update ({100*len(u)/len(q):.0f} of 100); minutes after the start, 10/25/50/75/90 of 100: {v.tolist()}; within 5 min {(u['min']<=5).sum()}")
k.to_csv("updates.csv",index=False)
