# joins the pieces, keeps the lower 48, contracts, writes flat files for the router
import numpy as np,glob,pickle,time,shapefile,shapely,json,sys,collections as C
from shapely.geometry import shape
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
t0=time.time()
D=[];N=[];G=[];rf=[];ss=[]
for f in sorted(glob.glob("ext/*.npy")):
    if f.count(".")>1: continue
    b=f[:-4];D.append(np.load(f));N.append(np.load(b+".n.npy"));G.append(np.load(b+".g.npy"));r,s=pickle.load(open(b+".pkl","rb"));rf+=r;ss+=s
D=np.concatenate(D);N=np.concatenate(N);G=np.concatenate(G);rf=np.array(rf,object);ss=np.array(ss,object);off=np.concatenate([[0],np.cumsum(N.astype(np.int64))])
print("pieces",len(D),round(time.time()-t0))
S=shapefile.Reader("nat/cb_2025_us_state_5m");st=[(r["STUSPS"],shape(s.__geo_interface__)) for r,s in zip(S.records(),S.shapes()) if r["STUSPS"] not in("AK","HI","PR","VI","GU","MP","AS")]
print(len(st),"states with DC")
us=shapely.union_all([g for _,g in st]).buffer(.03);shapely.prepare(us)
mid=G[(off[:-1]+off[1:])//2];ok=shapely.contains_xy(us,mid[:,0].astype(float),mid[:,1].astype(float))
state=np.full(len(D),255,np.uint8)
for k,(n,g) in enumerate(st): 
    g=g.buffer(.02);shapely.prepare(g);x0,y0,x1,y1=g.bounds;i=np.nonzero(ok&(state==255)&(mid[:,0]>=x0)&(mid[:,0]<=x1)&(mid[:,1]>=y0)&(mid[:,1]<=y1))[0];state[i[shapely.contains_xy(g,mid[i,0].astype(float),mid[i,1].astype(float))]]=k
np.savez("all.npz",D=D,N=N,G=G,ok=ok,state=state);pickle.dump((rf,ss,[n for n,_ in st]),open("all.pkl","wb"))
for c in range(5):
    m=ok&(D["cl"]==c)&(D["link"]==0);tw=(D["vf"]>=0)&(D["vb"]>=0)
    if m.any(): print("class",c,"km of carriageway",round(D["l"][m].sum()/1e3),"two-way share",round((D["l"]*(m&tw)).sum()/D["l"][m].sum(),2),"with speed",round((D["l"]*(m&((D["vf"]>0)|(D["vb"]>0)))).sum()/D["l"][m].sum(),2),"with ref",round((D["l"]*(m&(rf!=""))).sum()/D["l"][m].sum(),2))
print("seasonal",C.Counter(ss[ok&(ss!="")]).most_common(12))
print("inside",ok.sum(),round(time.time()-t0))
