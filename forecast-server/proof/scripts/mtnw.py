import csv,json,numpy as np
st=list(csv.DictReader(open("ghcn/pick.csv"))); la=np.array([float(r["lat"]) for r in st]); lo=np.array([float(r["lon"]) for r in st])
def lam(R,p,l0,a1,o1,d):
    r=np.pi/180; n=np.sin(p*r); f=np.cos(p*r)*np.tan(np.pi/4+p*r/2)**n/n; rho=lambda a:R*f/np.tan(np.pi/4+a*r/2)**n
    q=lambda a,o:(rho(a)*np.sin(n*(o-l0)*r),-rho(a)*np.cos(n*(o-l0)*r)); x0,y0=q(a1,o1); x,y=q(la,lo); return (x-x0)/d,(y-y0)/d
G={"nbm":lam(6371200.,25,-95,19.229,-126.2766,2539.703),"hrrr":lam(6371229.,38.5,-97.5,21.138123,-122.719528,3000.),"gfs":((lo+360)*4,(90-la)*4)}
W={}
for g,(x,y) in G.items(): fx,fy=x-np.floor(x),y-np.floor(y); W[g]=np.stack([(1-fx)*(1-fy),fx*(1-fy),(1-fx)*fy,fx*fy],1).round(6).tolist()
json.dump(W,open("ghcn/w.json","w"))
