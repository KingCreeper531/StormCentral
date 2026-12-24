"""What the gauge correction costs for a whole-country grid (0.05 degree, the factor is smooth, then stretched to 0.01), with a real day's gauges."""
import sys,time,resource; sys.path.insert(0,"."); from rain_score import *
from scipy.spatial import cKDTree
day=json.load(open(G+"days.json"))[0][0]; d=load(day); print(day,sorted(d.keys()),len(d["g"]))

P=d["P"]; o=d["ours"]; g=d["g"]; ok=np.isfinite(o)&np.isfinite(g); P,o,g=P[ok],o[ok],g[ok]; z=np.log((g+.25)/(o+.25)); T=cKDTree(P); YY,XX=np.meshgrid(np.arange(24.5,49.5,.05),np.arange(-125,-66.5,.05),indexing="ij"); Q=np.c_[YY.ravel()*111.2,XX.ravel()*111.2*np.cos(np.radians(YY.ravel()))]
c=time.process_time(); out=np.empty(len(Q))
for a in range(0,len(Q),20000):
    r,j=T.query(Q[a:a+20000],k=16); q=P[j]; D=np.sqrt(((q[:,:,None]-q[:,None])**2).sum(-1)); K=np.exp(-D/40)+.6*np.eye(16); w=np.linalg.solve(K,np.exp(-r/40)[:,:,None])[:,:,0]; out[a:a+20000]=(w*z[j]).sum(1)
print(len(P),"gauges,",len(Q),"grid places, processor s",round(time.process_time()-c,1),"most memory MB",resource.getrusage(resource.RUSAGE_SELF).ru_maxrss//1024)
