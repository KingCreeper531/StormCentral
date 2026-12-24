import numpy as np,pickle,collections as C,json
z=np.load("all.npz");D=z["D"];ok=z["ok"];N=z["N"];G=z["G"];S=z["state"];rf,ss,names=pickle.load(open("all.pkl","rb"))
off=np.concatenate([[0],np.cumsum(N.astype(np.int64))])
i=np.nonzero(ok)[0];D=D[i];S=S[i];rf=rf[i];ss=ss[i]
km=D["l"]/1000;dens=np.zeros(len(D))
# junctions per km, smoothed along ~pieces of the same spot: grid cell of 0.02 deg
mid=G[(off[i]+off[i+1])//2];cell=(np.floor((mid[:,1]-20)/.02)*4000+np.floor((mid[:,0]+130)/.02)).astype(np.int64)
u,inv=np.unique(cell,return_inverse=True);dens=(np.bincount(inv,D["j"])/np.maximum(np.bincount(inv,km),.3))[inv]
b=np.digitize(dens,[3,6,10,15]);v=np.maximum(D["vf"],D["vb"]);v=np.where(v>0,v,0);has=(v>15)&(v<140)
def wm(x,w): o=np.argsort(x);c=np.cumsum(w[o]);return float(x[o][np.searchsorted(c,c[-1]/2)])
T={}
for c in range(4):
  for l in (0,1):
    for k in range(5):
      m=has&(D["cl"]==c)&(D["link"]==l)&(b==k)
      if m.sum()>50: T[c,l,k]=wm(v[m],km[m])
      if l==0 and m.sum()>50: print("class",c,"density",k,"median mph",round(T[c,l,k]/1.609),"km known",round(km[m].sum()),"km unknown",round(km[~has&(D["cl"]==c)&(D["link"]==l)&(b==k)].sum()))
fill=np.zeros(len(D),"f4")
for key in {(int(c),int(l),int(k)) for c,l,k in zip(D["cl"][::50],D["link"][::50],b[::50])}|set(T):
  c,l,k=key;m=(D["cl"]==c)&(D["link"]==l)&(b==k);d=T.get(key,T.get((c,0,k),60)*(.6 if l else 1));fill[m]=d
  if not l:
    for s in range(len(names)):
      q=m&(S==s);h=q&has
      if km[h].sum()>60: fill[q]=wm(v[h],km[h])
fill[fill==0]=50
vf=np.where(D["vf"]<0,0,np.where((D["vf"]>15)&(D["vf"]<140),D["vf"],np.where(D["vb"]>15,np.minimum(D["vb"],140),fill)));vb=np.where(D["vb"]<0,0,np.where((D["vb"]>15)&(D["vb"]<140),D["vb"],np.where(D["vf"]>15,np.minimum(D["vf"],140),fill)))
u,ab=np.unique(np.concatenate([D["a"],D["b"]]),return_inverse=True);a,bb=ab[:len(D)],ab[len(D):]
lst,ri=np.unique(rf.astype(str),return_inverse=True)
def shut(s):
  import re
  m=re.match(r"^([A-Z][a-z]{2})(?: \d+)?\s*-\s*([A-Z][a-z]{2})(?: \d+)?$",s);M="Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
  return 1 if m and m[1] in M and m[2] in M else 0
sh=np.array([shut(s) if s else 0 for s in ss],"u1")
P=[off[i],N[i]];oo=np.concatenate([[0],np.cumsum(N[i].astype(np.int64))]);idx=np.repeat(off[i]-oo[:-1],N[i])+np.arange(oo[-1])
def w(n,x,t): np.asarray(x,t).tofile("flat/"+n)
import os;os.makedirs("flat",exist_ok=True)
w("a",a,"i4");w("b",bb,"i4");w("l",D["l"],"f4");w("cl",D["cl"],"u1");w("link",D["link"],"u1");w("vf",vf,"f4");w("vb",vb,"f4");w("j",D["j"],"u2");w("ref",ri,"i4");w("rk",D["rk"],"u1");w("shut",sh,"u1");w("st",S,"u1");w("den",np.minimum(dens,255),"u1");w("goff",oo,"i4");w("g",G[idx],"f4");w("known",has,"u1")
json.dump({"refs":lst.tolist(),"n":len(u),"m":len(D),"states":names},open("flat/meta.json","w"));print(len(u),len(D),"seasonal pieces",sh.sum(),round(km[sh==1].sum()),"km",C.Counter(rf[sh==1]).most_common(12))
