# The newest NDFD (National Weather Service forecast) before each issue time at the airports' nearest point.
import csv,datetime as D,os,re,sys,urllib.request,numpy as np,eccodes as E,concurrent.futures as F,time,pickle
sets=sys.argv[1].split(","); U="https://noaa-ndfd-pds.s3.amazonaws.com/"; os.makedirs("ndfd",exist_ok=True)
st=[(float(r["lat"]),float(r["lon"])) for r in csv.DictReader(open("stations.csv"))]
EL={"maxt":"YG","mint":"YH","temp":"YE","wspd":"YC","wgust":"YW","pop12":"YD","qpf":"YI","sky":"YA","snow":"YS"}
def lst(e,d):
    t=urllib.request.urlopen(f"{U}?list-type=2&prefix=wmo/{e}/{d:%Y/%m/%d}/",timeout=60).read().decode(); return re.findall(r"<Key>([^<]*)</Key>",t)
pts=None
def points(h):
    global pts
    if pts is None:
        nx,ny=E.codes_get(h,"Nx"),E.codes_get(h,"Ny"); R=6371200.; r=np.pi/180; la1=E.codes_get(h,"latitudeOfFirstGridPointInDegrees"); lo1=E.codes_get(h,"longitudeOfFirstGridPointInDegrees"); lov=E.codes_get(h,"LoVInDegrees"); p=E.codes_get(h,"Latin1InDegrees"); d=E.codes_get(h,"DxInMetres")
        n=np.sin(p*r); f=np.cos(p*r)*np.tan(np.pi/4+p*r/2)**n/n; rho=lambda a:R*f/np.tan(np.pi/4+a*r/2)**n
        def xy(a,o): t=n*((o-lov+540)%360-180)*r; return rho(a)*np.sin(t),-rho(a)*np.cos(t)
        x0,y0=xy(la1,lo1); g=[((xy(a,o)[0]-x0)/d,(xy(a,o)[1]-y0)/d) for a,o in st]
        pts=(nx,ny,np.array([round(y)*nx+round(x) for x,y in g]))
    return pts
def one(iss):
    out=f"ndfd/{iss:%Y%m%d%H%M}.pkl"
    if os.path.exists(out): return f"{iss} have"
    res={}
    for e,c in EL.items():
        ks=[k for d in(iss-D.timedelta(days=1),iss) for k in lst(e,d) if re.search(c+r"UZ9[78]_",k)]
        for part in("UZ98","UZ97"):
            c2=[(D.datetime.strptime(k[-12:],"%Y%m%d%H%M"),k) for k in ks if part in k]; c2=[x for x in c2 if x[0]<=iss-D.timedelta(minutes=5)]
            if not c2: continue
            b=urllib.request.urlopen(U+max(c2)[1],timeout=300).read(); at=0
            while True:
                i=b.find(b"GRIB",at)
                if i<0: break
                n=int.from_bytes(b[i+8:i+16],"big"); h=E.codes_new_from_message(b[i:i+n]); at=i+n
                nx,ny,p=points(h)
                if E.codes_get(h,"Nx")!=nx: E.codes_release(h); continue
                v=D.datetime.strptime(f'{E.codes_get(h,"validityDate")}{E.codes_get(h,"validityTime"):04d}',"%Y%m%d%H%M"); E.codes_set(h,"missingValue",9999.)
                a=E.codes_get_values(h).reshape(ny,nx)
                if E.codes_get(h,"alternativeRowScanning"): a[1::2]=a[1::2,::-1]
                a=a.ravel()[p]; res.setdefault((e,v),np.where(a==9999,np.nan,a).astype("f4")); E.codes_release(h)
    pickle.dump(res,open(out+".t","wb")); os.rename(out+".t",out); return f"{iss} {len(res)} {time.time()-T:.0f}s"
T=time.time()
if __name__=="__main__":
    I=[D.datetime.strptime(r["issue_utc"],"%Y-%m-%dT%H:%MZ") for r in csv.DictReader(open("days.csv")) if r["used_for"] in sets]
    if len(sys.argv)>2: I=I[:int(sys.argv[2])]
    with F.ProcessPoolExecutor(2) as x:
        for r in x.map(one,I): print(r,flush=True)
