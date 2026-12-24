"""Ours against NOAA's maps by how high the beam is over the 0 degree level. Learning moments. python3 code/band.py <ids> <maps>"""
import sys,json,os; sys.path.insert(0,"code"); import numpy as np,noaa,eccodes; from concurrent.futures import ProcessPoolExecutor; from scipy import ndimage as nd
LA=54.995-np.arange(3500)/100; LO=-129.995+np.arange(7000)/100; RAD=json.load(open("data/radars.json")); KA=4/3*6371.
def geo():
    f="data/beamh.npy"
    if os.path.exists(f): return np.load(f),np.load("data/cell.npy"),np.load("data/dist.npy")
    H=np.full((3500,7000),99.,np.float32); K=np.full((3500,7000),999.,np.float32); e=np.radians(.5)
    for r in RAD:
        if not os.path.exists(f"tab/{r[0][1:]}.bin"): continue
        y0,y1=max(0,int((54.995-r[2]-2.2)*100)),min(3500,int((54.995-r[2]+2.2)*100)); d=2.2/np.cos(np.radians(abs(r[2])+2)); x0,x1=max(0,int((r[3]-d+129.995)*100)),min(7000,int((r[3]+d+129.995)*100)); a=np.radians(LA[y0:y1])[:,None]; b=np.radians(LO[x0:x1])[None]; p,l=np.radians(r[2]),np.radians(r[3])
        k=2*6371*np.arcsin(np.sqrt(np.sin((a-p)/2)**2+np.cos(p)*np.cos(a)*np.sin((b-l)/2)**2)); h=r[4]/1000+KA*np.cos(e)/np.cos(e+k/KA)-KA; w=(k<230)&(h<H[y0:y1,x0:x1]); H[y0:y1,x0:x1][w]=h[w]; K[y0:y1,x0:x1][w]=k[w]
    n=np.sin(np.radians(38.5)); R=6371229.; q=np.cos(np.radians(38.5))*np.tan(np.pi/4+np.radians(38.5)/2)**n/n; rho=lambda la:R*q/np.tan(np.pi/4+np.radians(la)/2)**n; xy=lambda la,lo:(rho(la)*np.sin(n*np.radians(lo+97.5)),rho(38.5)-rho(la)*np.cos(n*np.radians(lo+97.5))); X0,Y0=xy(21.138123,237.280472-360); x,y=xy(LA[:,None],LO[None]); i=np.rint((x-X0)/3000).astype(int); j=np.rint((y-Y0)/3000).astype(int); c=np.where((i<0)|(j<0)|(i>=1799)|(j>=1059),-1,j*1799+i).astype(np.int32)
    np.save(f,H); np.save("data/cell.npy",c); np.save("data/dist.npy",K); return H,c,K
def zero(i):
    g=eccodes.codes_new_from_message(open(f"raw/{i}/hrrr_zero","rb").read()); v=eccodes.codes_get_values(g).astype(np.float32)/1000; m=eccodes.codes_get(g,"missingValue")/1000; v[v>20]=np.nan; eccodes.codes_release(g); return v
B=np.arange(-3,3.01,.25)
def one(a):
    i,d=a; H,c,K=geo(); o=noaa.lev(np.fromfile(f"{d}/{i}.v2.grid",np.uint8).reshape(3500,7000)); b,h=(noaa.read(f"raw/{i}/{k}.gz") for k in("base","hsr")); z=np.where(c>=0,zero(i)[c],np.nan); rel=H-z; m=(o>=20)&(b>=10)&(h>=10)&np.isfinite(rel); q=np.digitize(rel[m],B); out={}
    s=lambda n,v:[out.__setitem__((n,k),(int((w:=q==k).sum()),float(v[w].sum()) )) for k in range(1,len(B))]
    s("ours-base",(o-b)[m]); s("ours-lowest",(o-h)[m]); s("lowest-base",(h-b)[m]); g=np.maximum(nd.maximum_filter(b,(19,23)),nd.maximum_filter(h,(19,23))); big=(np.nan_to_num(o,nan=-99)>=45); st=big&(g<40); qq=np.digitize(rel[big&np.isfinite(rel)],B); r2=np.digitize(rel[st&np.isfinite(rel)],B); 
    return i,out,np.bincount(qq,minlength=len(B)+1),np.bincount(r2,minlength=len(B)+1),int(st.sum())
if __name__=="__main__":
    geo(); ids=[i for i in open(sys.argv[1]).read().split() if os.path.exists(f"{sys.argv[2]}/{i}.v2.grid")]
    with ProcessPoolExecutor(3) as ex: R=list(ex.map(one,[(i,sys.argv[2]) for i in ids]))
    print(len(R),"moments; cells of 45+ with no 40 near:",sum(r[4] for r in R),"most:",sorted((r[4],r[0]) for r in R)[-6:]); print("beam minus 0 degrees, km | cells | ours-base | ours-lowest | lowest-base | cells of 45+ | of them too strong")
    for k in range(1,len(B)): t=lambda n:(sum(r[1][n,k][0] for r in R),sum(r[1][n,k][1] for r in R)); n=t("ours-base")[0]; print("%+5.2f %8d %s | %7d %6d"%(B[k-1],n," ".join("%+5.1f"%(t(x)[1]/max(n,1)) for x in("ours-base","ours-lowest","lowest-base")),sum(r[2][k] for r in R),sum(r[3][k] for r in R)))
