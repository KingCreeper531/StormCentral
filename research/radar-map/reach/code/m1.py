from feat import *; import time; from sklearn.ensemble import HistGradientBoostingClassifier as HG
t0=time.time(); FR=load(("practice","reach")); print(len(FR),"moments",time.time()-t0,flush=True)
for x in FR: x.X=points(x)
S=Score(FR); print("ready",time.time()-t0,flush=True)
raw=[x.X["val"] for x in FR]; import json
v1=[]
for x in FR:
    p=ROOT+f"/maps/v1/{x.id}.npz"; 
    if os.path.exists(p): g=K.load("v1",x.f); v1.append(K.dbz(g.at(x.la,x.lo)).astype(np.float32))
    else: v1.append(np.full(x.n,np.nan,np.float32))
S.add("v1",v1); S.add("raw",raw)
cols=[k for k in FR[0].X if k[:3]!="row"]; M=table(FR,cols); y=np.concatenate([x.wet for x in FR]); fi=np.repeat(np.arange(len(FR)),[x.n for x in FR]); st=np.concatenate([np.arange(x.n)<x.ns for x in FR]); case=np.array([x.f["case"] for x in FR])[fi]
w=np.zeros(len(y))
for i in range(len(FR)):
    m=fi==i; a=(m&y).sum(); d=m&st&~y; c=m&~st; w[m&y]=1; w[d]=max(a,40)/max(1,d.sum()); w[c]=max(a,40)*.3/max(1,c.sum())
def cv(cols_,**k):
    ix=[cols.index(c) for c in cols_]; P=np.zeros(len(y),np.float32)
    for c in dict.fromkeys(case):
        te=case==c; g=HG(max_iter=150,learning_rate=.08,max_leaf_nodes=15,min_samples_leaf=60,l2_regularization=5.,random_state=0,**k).fit(M[~te][:,ix],y[~te],sample_weight=w[~te]); P[te]=g.predict_proba(M[te][:,ix])[:,1]
    return P
sp=lambda P:np.split(P,np.cumsum([x.n for x in FR])[:-1])
sat=[c for c in cols if c[:2]=="s_"]; rad=[c for c in cols if c[:2]!="s_"]
for nm,cc in(("radar",rad),("radar+sat",cols)):
    P=cv(cc); print(nm,time.time()-t0,flush=True); S.add("P "+nm,[60*p for p in sp(P)]); np.save(H+f"/../data/P_{nm}.npy",P)
    for p0 in(.15,.3,.45): S.add(f"{nm} dBZ if P>{p0}",[np.where(p>=p0,r,-99) for p,r in zip(sp(P),raw)])
S.show(groups=False); S.show([n for n in S.C if n[:2]=="P "],head=False)
