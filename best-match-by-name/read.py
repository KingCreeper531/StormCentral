import json,time
J=json.load(open("named.json")); now=time.time(); N=["Denver","Minneapolis","Toronto","Anchorage","Honolulu","San Juan"]
MM=["ncep_hrrr_conus","ncep_rrfs_conus","gfs_global"]
for n,j in zip(N,J):
    print("==",n)
    for blk in ("hourly","minutely_15","daily"):
        h=j.get(blk,{}); vs=sorted({k[:-11] for k in h if k.endswith("_best_match")},key=lambda v:list(h).index(v+"_best_match"))
        T=[t if isinstance(t,(int,float)) else 0 for t in h.get("time",[])]
        for v in vs:
            b=h[v+"_best_match"]; r=[]
            fut=[i for i,t in enumerate(T) if t>=now-3600]
            for i in fut:
                eq=[m for m in MM if h.get(f"{v}_{m}") and h[f"{v}_{m}"][i] is not None and b[i] is not None and abs(h[f"{v}_{m}"][i]-b[i])<1e-6]
                lab="none" if b[i] is None else "H" if MM[0] in eq else "G" if MM[2] in eq else "R" if MM[1] in eq else "?"
                if r and r[-1][0]==lab: r[-1][1]+=1
                else: r.append([lab,1])
            have={m[5:9]:sum(h[f"{v}_{m}"][i] is not None for i in fut) if h.get(f"{v}_{m}") else 0 for m in MM}
            print(f"  {blk[:4]} {v:30s} best: {' '.join(f'{a}{c}' for a,c in r[:9])}{' …' if len(r)>9 else ''} | hours there {have}")
