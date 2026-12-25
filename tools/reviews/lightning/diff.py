import sys
src=open("prove.py").read().split('if __name__')[0]; exec(src)
P=run(); M={}; M2={}
for d in days:
    q=D[d]; f=lambda c:np.nan_to_num(q[c].to_numpy(float)) if c in q else np.zeros(len(q))
    M[d]=np.max([f(f"c_ch{m}_10") for m in(0,10,20,30)],0)+1e-3*f("c_ch10_m10"); M2[d]=np.mean([f(f"c_ch{m}_10") for m in(0,10,20,30)],0)
g=np.arange(1,100,.25)
a,_,al=judge("model",P); b,_,_=judge("moved, highest of 4",M,g=g); c,_,_=judge("moved, mean of 4",M2,g=g)
for n,x in(("highest",b),("mean",c)):
    v=a-x; z=C.between((v@W)/(al@W)); print("model minus moved chance,",n,f"{100*(v@w)/(al@w):.1f} [{100*z[0]:.1f}, {100*z[1]:.1f}]", "days better",int((v>0)[al>50].sum()),"of",int((al>50).sum()))
