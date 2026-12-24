"""The chosen cleaner, trained on every tuning storm, as plain lists for the server; and the same trained model for the sealed check. python3 final.py B"""
from m9 import *; from export import flat; import pickle
rain=[k for k in c if k[:4] in("h_pr","h_rc","h_rd")]; A=S7["..+1.3 deg+classes"]; td_=[k for k in c if k[:2]=="t_"]
FIN={"ours":A+rain,"ours without forecast":A,"ours+airport":A+rain+td_}
if __name__=="__main__":
    M={}
    for nm,cc in FIN.items():
        f=H+f"/../data/F_{nm.replace(' ','_')}.npy"; P=np.load(f) if os.path.exists(f) else L.cv(cc); np.save(f,P); p0,v=fin2(P); g=np.linspace(0,1,2001); 
        near=(km>20)&(km<90)&L.st; a=np.sort(val[near&(val>=5)&(P>=p0)]); b=np.sort(P[near&(P>=p0)]); D=np.maximum(5,np.interp(np.interp(g,b,np.linspace(0,1,len(b))),np.linspace(0,1,len(a)),a)); D=np.minimum(D,10)
        q=L.sub(); m=HG(max_iter=100,learning_rate=.1,max_leaf_nodes=15,min_samples_leaf=40,l2_regularization=5.,random_state=0,early_stopping=False).fit(L.M[:,[c.index(k) for k in cc]][q],L.y[q],sample_weight=L.w[q]); M[nm]=dict(cols=cc,model=m,p0=p0,D=D); F=flat(m,cc); F["p0"]=p0; F["lift"]=[round(float(x),2) for x in D]; json.dump(F,open(H+f"/../data/F_{nm.replace(' ','_')}.json","w")); print(nm,len(cc),"cols p0 %.4f"%p0,"lift at p0 and 1:",D[int(p0*2000)+1],D[-1],"kB",os.path.getsize(H+f"/../data/F_{nm.replace(' ','_')}.json")/1e3,flush=True); S.add(nm,L.sp(v))
    pickle.dump(M,open(H+"/../data/final.pkl","wb")); S.show(list(FIN))
