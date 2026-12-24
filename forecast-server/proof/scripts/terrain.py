import eccodes as E,csv,numpy as np,urllib.request
def rng(u,line):
    t=urllib.request.urlopen(u+".idx").read().decode().split("\n"); i=[k for k,l in enumerate(t) if line in l][0]; a=t[i].split(":")[1]; b=int(t[i+1].split(":")[1])-1
    return urllib.request.urlopen(urllib.request.Request(u,headers={"Range":f"bytes={a}-{b}"})).read()
st=list(csv.DictReader(open("stations.csv"))); la=np.array([float(r["lat"]) for r in st]); lo=np.array([float(r["lon"]) for r in st]); el=np.array([float(r["elev_m"]) for r in st])
def lam(R,p,l0,a1,o1,d):
    r=np.pi/180; n=np.sin(p*r); f=np.cos(p*r)*np.tan(np.pi/4+p*r/2)**n/n; rho=lambda a:R*f/np.tan(np.pi/4+a*r/2)**n
    q=lambda a,o:(rho(a)*np.sin(n*(o-l0)*r),-rho(a)*np.cos(n*(o-l0)*r)); x0,y0=q(a1,o1); x,y=q(la,lo); return (x-x0)/d,(y-y0)/d
G={"nbm":lam(6371200.,25,-95,19.229,-126.2766,2539.703),"hrrr":lam(6371229.,38.5,-97.5,21.138123,-122.719528,3000.),"gfs":((lo+360)*4,(90-la)*4)}
raw={"nbm":open("hgt.grib2","rb").read(),"hrrr":rng("https://noaa-hrrr-bdp-pds.s3.amazonaws.com/hrrr.20261220/conus/hrrr.t12z.wrfsfcf01.grib2",":HGT:surface:"),"gfs":rng("https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.20261220/12/atmos/gfs.t12z.pgrb2.0p25.f006",":HGT:surface:")}
out={}
for g,b in raw.items():
    h=E.codes_new_from_message(b); nx=E.codes_get(h,"Nx"); a=E.codes_get_values(h); x,y=G[g]; i,j=np.floor(x).astype(int),np.floor(y).astype(int); fx,fy=x-i,y-j
    out[g+"_z"]=np.stack([a[j*nx+i],a[j*nx+i+1],a[(j+1)*nx+i],a[(j+1)*nx+i+1]],1); out[g+"_w"]=np.stack([(1-fx)*(1-fy),fx*(1-fy),(1-fx)*fy,fx*fy],1)
    z=(out[g+"_z"]*out[g+"_w"]).sum(1); print(g,"height diff m: mean abs",abs(z-el).mean().round(1),"max",abs(z-el).max().round(0))
np.savez("terrain.npz",elev=el,**out)
