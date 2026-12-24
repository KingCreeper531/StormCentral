"""Canada's own airport stations (nobody's map was tuned on them): NOAA's maps have Canadian radars, ours has none.
python3 canada3.py get <frame ...> : reports -> ../data/canada/<frame>.json ; python3 canada3.py score : every moment with a map in ../maps/safe"""
import sys,os,json,glob,csv,io,time,datetime as dt,collections,numpy as np; H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H+"/../../stick/code"); D=H+"/../data/canada/"; os.makedirs(D,exist_ok=True)
import stick as K; FR={f["id"]:(r,f) for r in("stick-reach","stick") for f in json.load(open(H+f"/../../{r}/frames.json"))["frames"]}
if sys.argv[1]=="get":
    from scan_days import pull; from stations import present
    for i in sys.argv[2:]:
        if os.path.exists(D+i+".json"): continue
        T=dt.datetime.fromisoformat(FR[i][1]["time"][:-1]); S=collections.defaultdict(list); P={}
        for r in csv.DictReader(io.StringIO(pull(T-dt.timedelta(minutes=10),T+dt.timedelta(minutes=30),("skyc1","skyl1","metar"),(1,3,4)))):
            s=r["station"]
            if len(s)!=4 or s[0]!="C": continue
            try: P[s]=(float(r["lat"]),float(r["lon"]))
            except ValueError: continue
            m=(dt.datetime.strptime(r["valid"],"%Y-%m-%d %H:%M")-T).total_seconds()/60
            if 0<=m<=25: k,_,_=present(r["metar"]); S[s].append((round(m,1),sorted(k-{"IC"}),r["metar"]))
        out=[[s,*P[s],int(bool(v[0][1])),v[0][0],v[0][1]] for s,v in S.items() if len({bool(x[1]) for x in v})==1]
        json.dump(out,open(D+i+".json","w")); print(i,T.minute,"stations",len(out),"wet",sum(x[3] for x in out),flush=True); time.sleep(4)
else:
    R=json.load(open(H+"/../../stick/radars.json")); rows=[]
    for p in sorted(glob.glob(D+"*.json")):
        i=os.path.basename(p)[:-5]; q=H+f"/../maps/safe/{i}.npz"
        if not os.path.exists(q): continue
        A=json.load(open(p)); r,f=FR[i]; K.R=os.path.normpath(H+"/../../"+r)
        if len(A)<200: continue   # only moments with everyone's hourly report: the others are mostly extra reports sent because it rained
        la,lo=np.array([a[1] for a in A]),np.array([a[2] for a in A]); km=np.min([K.km(x[2],x[3],la,lo) for x in R],0); V=[np.nan_to_num(K.dbz(K.load(n,f).at(la,lo)),nan=-99) for n in("noaa:base","noaa:hsr",q,q.replace("/safe/","/safe+est/"))]
        for j,a in enumerate(A): rows.append((i,a[3],km[j],*[v[j] for v in V]))
    w=np.array([x[1] for x in rows],bool); km=np.array([x[2] for x in rows]); V=np.array([x[3:] for x in rows],float); fr=np.array([x[0] for x in rows]); print("moments",len(set(fr)),"reports",len(rows),"wet",int(w.sum()))
    for a,b in((0,150),(150,250),(250,460),(460,9999)):
        m=(km>=a)&(km<b); print(f"{a:4d} to {b} km from the nearest US radar: wet {int((m&w).sum())}, dry {int((m&~w).sum())} | rain seen / dry empty: "+"  ".join(n+" %.0f/%.1f"%(100*(V[m&w,j]>=5).mean() if (m&w).any() else np.nan,100*(V[m&~w,j]<5).mean() if (m&~w).any() else np.nan) for j,n in enumerate(("base","hsr","ours","ours+estimate"))))
