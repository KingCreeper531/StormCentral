import pandas as pd,numpy as np,fit; from fit import one,cold,warm
d=pd.read_pickle("fit-days.pkl"); c=pd.read_pickle("choice-days.pkl")
# server's own inputs: the Blend, plus the HRRR where it covers the day (k=1; today too)
GR=[(0,0),(1,1),(2,2),(3,3),(4,5),(6,7),(8,9)]
H=lambda x,y:x.where(x.notna(),y)
C={"ohi":{"nH/raw":None,"nH+nhi":lambda d:[one(d),d.nH,d.nhi],"nH+nhi+cold":lambda d:[one(d),d.nH,d.nhi,cold(d.nH,25)],"+hrrr":lambda d:[one(d),d.nH,d.nhi,H(d.hhi,d.nhi)],"+hrrr+cold":lambda d:[one(d),d.nH,d.nhi,H(d.hhi,d.nhi),cold(d.nH,25)],"+best match":lambda d:[one(d),d.nH,d.nhi,d.bhi]},
"olo":{"raw":None,"nlo":lambda d:[one(d),d.nlo],"nlo+nL":lambda d:[one(d),d.nL,d.nlo],"nlo+cold":lambda d:[one(d),d.nlo,cold(d.nlo,15)],"nlo+cold+hot":lambda d:[one(d),d.nlo,cold(d.nlo,15),warm(d.nlo,65)],"+hrrr":lambda d:[one(d),d.nlo,H(d.hlo,d.nlo)],"+hrrr+cold":lambda d:[one(d),d.nlo,H(d.hlo,d.nlo),cold(d.nlo,15)],"+best match":lambda d:[one(d),d.nlo,d.blo]},
"owx":{"raw":None,"w":lambda d:[one(d),d.nwx],"w+g":lambda d:[one(d),d.nwx,d.ngx],"w+hrrr inst":lambda d:[one(d),d.nwx,H(d.hwx,d.nwx)],"w+hrrr max":lambda d:[one(d),d.nwx,H(d.hmx,d.nwx)],"w+g+hrrr max,gust":lambda d:[one(d),d.nwx,d.ngx,H(d.hmx,d.nwx),H(d.hgx,d.ngx)],"+best match":lambda d:[one(d),d.nwx,d.bwx]},
"ogx":{"raw":None,"g":lambda d:[one(d),d.ngx],"g+w":lambda d:[one(d),d.ngx,d.nwx],"g+hrrr":lambda d:[one(d),d.ngx,H(d.hgx,d.ngx)],"g+w+hrrr max,gust":lambda d:[one(d),d.ngx,d.nwx,H(d.hgx,d.ngx),H(d.hmx,d.nwx)],"+best match":lambda d:[one(d),d.ngx,d.bgx]}}
def ok0(x): # today: lows/highs of the Blend's own fields don't apply
    x=x.copy(); x["nH"]=x.nH.where(x.k>0,x.nhi); x["nL"]=x.nL.where(x.k>0,x.nlo); 
    for a,b in(("hhi","nhi"),("hlo","nlo"),("hgx","ngx"),("hwx","nwx"),("hmx","nwx")): x[a]=x[a].where(x.k<=1)
    return x
d,c=ok0(d),ok0(c); BASE={"ohi":"nhi","olo":"nlo","owx":"nwx","ogx":"ngx"}; BM={"ohi":"bhi","olo":"blo","owx":"bwx","ogx":"bgx"}
STEP={"ohi":[(.776,.223,1.706),(.844,.156,1.715),(.871,.125,2.103),(.863,.129,2.365),(.918,.072,2.677)],"olo":[(1.02,0,-2.567),(1.021,0,-2.694),(1.02,0,-2.729),(1.03,0,-3.441),(1.033,0,-3.721)],"owx":[(.657,.37,2.647),(.708,.299,3.153),(.748,.246,3.681),(.778,.228,3.68),(.82,.149,4.368)],"ogx":[(.802,.462,-2.506),(1.013,.28,-2.141),(1.071,.224,-1.267),(1.104,.22,-1.399),(1.149,.167,-.319)]}
def usmix(x,o):
    i=np.select([x.k<=1,x.k==2,x.k==3,x.k<=5],[0,1,2,3],4); S=np.array(STEP[o])[i]; a,b=x[BASE[o]],x[BM[o]]; p=S[:,0]*a+S[:,1]*b+S[:,2]
    if o=="ohi": p=np.maximum(p,a)
    if o=="olo": p=np.minimum(p,a)
    return p
def run(tr,te,o,f):
    if f is None: return te["nH" if o=="ohi" else BASE[o]],{}
    p=pd.Series(np.nan,te.index); co={}
    for a,b in GR:
        t=tr[(tr.k>=a)&(tr.k<=b)&tr[o].notna()&tr.full]; e=te[(te.k>=a)&(te.k<=b)]; q=fit.lad(np.column_stack(f(t)),t[o].values); co[(a,b)]=q.round(3); p[e.index]=np.column_stack(f(e))@q
    return p,co
if __name__=="__main__":
    for x in(d,c): x["full"]=x[["nhi","nlo","nwx","ngx","bhi","blo","bwx","bgx","nH"]].notna().all(axis=1)&(x.nL.notna())&((x.k>0)|x.am)
    for o in C:
        T={}; B={}; m=c.full&c[o].notna()
        for n,f in C[o].items():
            p,co=run(d,c,o,f); T[n]=(p-c[o]).abs()[m].groupby(c.k).mean(); B[n]=(p-c[o])[m].groupby(c.k).mean()
        p=usmix(c,o); T["us-mix"]=(p-c[o]).abs()[m].groupby(c.k).mean(); T["BEST MATCH (app until now)"]=(c[BM[o]]-c[o]).abs()[m].groupby(c.k).mean()
        fo={"ohi":"fH","olo":"fL","owx":"fwx","ogx":"fgx"}[o]; mm=m&c[fo].notna(); T["NWS (own days)"]=(c[fo]-c[o]).abs()[mm].groupby(c.k).mean()
        print(o); print(pd.DataFrame(T).T.round(2).to_string())
