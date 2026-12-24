import numpy as np
from scipy.optimize import least_squares
from cal import ray
C=np.load('camC.npy'); c0=np.load('cam0.npy'); tr=np.load('track.npy')[::-1]  # south to north
s=np.r_[0,np.cumsum(np.hypot(*np.diff(tr,axis=0).T))]
OBS=[(40,745),(70,735),(90,721),(110,716),(125,703),(140,698),(155,683),(165,668),(175,649),(185,626),(195,613),(205,581),(215,544),(222,524),(229,519),(236,540),(245,541),(248,515),(250,485),(251.6,451),(252.8,424),(254,408)]
t=np.array([o[0] for o in OBS],float); px=np.array([[o[1]*2.4,440] for o in OBS],float)
YS=1.5
rng=np.random.default_rng(1)
def solve(cam,trk,p,fixv=None):
    az=ray(cam,p)[0]
    def pos(q,tt):
        S=q[0]-q[1]*(q[2]-tt); return np.stack([np.interp(S,s,trk[:,i]) for i in (0,1)],-1)
    def res(q):
        d=pos(q,t)-cam[:2]; a=np.degrees(np.arctan2(d[:,0],d[:,1]))%360
        return np.r_[(a-az-q[3])/2.0,(q[3])/YS,(q[2]-262)/4]
    k=np.hypot(*(trk-cam[:2]).T).argmin(); best=None
    for v in (12,20,30,40):
        def r2(z): return res(np.r_[s[k],z])
        z=least_squares(r2,[v,262,0],x_scale=[5,3,1]); 
        if best is None or z.cost<best.cost: best=z
    q=np.r_[s[k],best.x]; return q,best.cost,pos,res(q)
q,c,pos,r=solve(c0,tr,px); print('speed per clip second %.1f pass %.1f yaw off %.1f cost %.1f'%(q[1],q[2],q[3],c)); print('misses deg',(r[:len(t)]*2.0).round(1))
for v in (13,15.5,18,22,26,30,35,40):
    def rv(z):
        S=q[0]-v*(z[0]-t); P=np.stack([np.interp(S,s,tr[:,i]) for i in(0,1)],-1)-c0[:2]; a=np.degrees(np.arctan2(P[:,0],P[:,1]))%360
        return np.r_[(a-ray(c0,px)[0]-z[1])/2.0,z[1]/YS,(z[0]-262)/4]
    z=least_squares(rv,[262,0]); print(v,'m/s: cost %.1f, yaw off %.1f, misses'%(z.cost,z.x[1]),(z.fun[:len(t)]*2.0).round(1))
Q=[];D=[]
for k in range(100):
    e=np.interp(s,np.linspace(0,s[-1],14),rng.normal(0,50,14)); e2=np.interp(s,np.linspace(0,s[-1],14),rng.normal(0,50,14))
    a=solve(C[k],tr+np.stack([e,e2],1),px+np.stack([rng.normal(0,8,len(t)),0*t],1)); Q.append(a[0])
    D.append(np.hypot(*(a[2](a[0],np.array([90,125,140,165,175,205]))-C[k][:2]).T))
Q=np.array(Q);D=np.array(D); print('speed',np.quantile(Q[:,1],[.05,.5,.95]).round(1),'yaw',np.quantile(Q[:,3],[.05,.5,.95]).round(1)); print('distance km at 90 125 140 165 175 205:\n',(np.quantile(D,[.05,.5,.95],0)/1000).round(2)); np.savez('along.npz',Q=Q,D=D,q=q)
P175=[]
for a,k in zip(Q,range(len(Q))): P175.append(pos(a,175.0))
np.save('foot175.npy',np.array(P175)); print('foot at 175 (m E,N of origin)',np.median(P175,0).round(),'along-track spread',np.std(P175,0).round())
