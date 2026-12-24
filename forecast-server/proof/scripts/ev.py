import csv,datetime as D,glob,os,numpy as np,pandas as pd,warnings; warnings.filterwarnings("ignore")
import sys; sys.path.insert(0,"."); import prep as P
S=P.S; TR=dict(np.load(f"{S}/truth.npz")); T0=float(TR["T0"]); N=P.N; D0=D.date(2024,12,2)
F=lambda c:c*1.8+32; MPH=2.23694
def names(sets): return [i.replace(":","") for i,r in P.ROWS.items() if r["used_for"] in sets and os.path.exists(f"{S}/p/{i.replace(':','')}.npz")]
def day_obs(z,key):
    out=np.full((N,P.ND),np.nan); a=TR[key]; now=D.datetime.fromtimestamp(float(z["now"]),D.timezone.utc)
    for s in range(N):
        k=(now.astimezone(P.TZ[s]).date()-D0).days; j=np.arange(P.ND); ok=k+j<753; out[s,ok]=a[s,k+j[ok]]
    return out
def hour_obs(z,key):
    h=((z["H"]-T0)/3600).round().astype(int); out=np.full((N,len(h)),np.nan); ok=(h>=0)&(h<753*24); out[:,ok]=TR[key][:,h[ok]]; return out
def rest_of_day(z,key,fn):
    """From now on, by the same hours the forecasts have."""
    return P.byday(hour_obs(z,key),z["H"],z["mid"],fn,need=.8)
def chances(z):
    """The Blend's hourly chances as the app gets them: hourly at first, then the 6-hourly one repeated."""
    H=z["H"]; o=np.full((N,len(H)),np.nan)
    for i,e in enumerate(z["Epop6"]): 
        m=(H>e-21600)&(H<=e); o[:,m]=z["Vpop6"][:,i:i+1]
    for i,e in enumerate(z["Epop1"]):
        o[:,H==e]=z["Vpop1"][:,i:i+1]
    return o
def days(sets,verbose=False):
    rows=[]
    for n in names(sets):
        z=dict(np.load(f"{S}/p/{n}.npz")); H,mid=z["H"],z["mid"]; mx=lambda k:P.byday(z[k],H,mid,np.nanmax) if k in z else np.full((N,P.ND),np.nan); mi=lambda k:P.byday(z[k],H,mid,np.nanmin) if k in z else np.full((N,P.ND),np.nan)
        c={"s":np.repeat(np.arange(N)[:,None],P.ND,1),"k":np.repeat(np.arange(P.ND)[None],N,0)}
        for p in"nbf": c|={p+"hi":F(mx(p+"t")),p+"lo":F(mi(p+"t")),p+"wx":mx(p+"w")*MPH,p+"gx":mx(p+"g")*MPH}
        for p in"hg": c|={p+"hi":F(mx(p+"t")),p+"lo":F(mi(p+"t")),p+"gx":mx(p+"g")*MPH,p+"wx":mx(p+"w")*MPH}
        c|={"hmx":mx("hm")*MPH,"hmd":np.where(np.isfinite(mx("hg")),1,0)}
        c|={"nH":F(z["nhigh"]),"nL":F(z["nlow"]),"nrain":z["nrain"],"brain":z.get("brain",np.full((N,P.ND),np.nan)),"frain":z.get("frain",np.full((N,P.ND),np.nan))}
        for q,e in(("fH","fmaxt"),("fL","fmint")): c[q]=F(z[e]) if e in z else np.full((N,P.ND),np.nan)
        ohi,olo=F(day_obs(z,"hi")),F(day_obs(z,"lo")); th,tl=F(P.byday(day_h:=hour_obs(z,"t"),H,mid,np.nanmax)),F(P.byday(day_h,H,mid,np.nanmin))
        for a,b in((ohi,th),(olo,tl)): a[:,1:][~(abs(a-b)[:,1:]<=5)]=np.nan      # daily figure and hourly reports must agree
        ohi[:,0]=F(rest_of_day(z,"mx",np.nanmax))[:,0]; olo[:,0]=F(rest_of_day(z,"mn",np.nanmin))[:,0]
        wx,gx=day_obs(z,"wx")*MPH,day_obs(z,"gx")*MPH; gx=np.where(np.isfinite(gx),np.maximum(gx,wx),wx); c|={"ohi":ohi,"olo":olo,"owx":wx,"ogx":gx,"orain":day_obs(z,"rain"),"osnow":day_obs(z,"snow")}
        d=pd.DataFrame({k:v.ravel() for k,v in c.items()}); d["issue"]=n; now=D.datetime.fromtimestamp(float(z["now"]),D.timezone.utc); d["am"]=now.hour>12; d["doy"]=now.timetuple().tm_yday; d["date"]=now.date().isoformat(); rows.append(d)
    return pd.concat(rows,ignore_index=True)
def boot(df,cols,fn,n=1000,seed=1):
    """90 % range by issue day. fn(sub)->per-row error columns summed; here simple means of columns."""
    g=df.groupby("issue")[cols].agg(["sum","count"]); rng=np.random.default_rng(seed); k=len(g); W=np.stack([np.bincount(rng.integers(0,k,k),minlength=k) for _ in range(n)]); out={}
    for c in cols: out[c]=(W@g[c]["sum"].values)/(W@g[c]["count"].values)
    return pd.DataFrame(out)
