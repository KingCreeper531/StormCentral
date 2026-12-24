"""Does the server's code (ts/map.ts) say the same as the test's (python)? python3 parity.py <frame> <m.bin>"""
from final import *
i,b=sys.argv[2],sys.argv[3]; P=json.load(open(b+".pts")) if (json:=__import__("json")) else 0; f=[k for k,x in enumerate(L.FR) if x.id==i][0]; x=L.FR[f]; M=pickle.load(open(H+"/../data/final.pkl","rb"))["ours"]
o=L.fi==f; X=L.M[o][:,[c.index(k) for k in M["cols"]]][:x.ns]; p=M["model"].predict_proba(X)[:,1]; t=K.truth(x.f); s=x.noaa
q=np.array([P.get(k,[255,0,"",np.nan]) for k in t["id"]],object); lv=K.dbz(q[:,0].astype(int)); pt=q[:,3].astype(float); vp=val[o][:x.ns]
v=fin2(np.load(H+"/../data/F_ours.npy"))[1][o][:x.ns]; ok=np.isfinite(pt)&(pt>0)&np.isfinite(p)
print("stations",len(p),"likelihood python (all-storm model) vs server: correlation %.3f, middle difference %.4f, 90%% within %.3f; same side of the limit %.1f%%"%(np.corrcoef(p[ok],pt[ok])[0,1],np.median(np.abs(p[ok]-pt[ok])),np.percentile(np.abs(p[ok]-pt[ok]),90),100*np.mean((p[ok]>=M["p0"])==(pt[ok]>=M["p0"]))))
w=t["wet"]
for n,z in(("server map",lv),("python",v),("hsr",s["hsr"][:x.ns]),("base",s["base"][:x.ns])): z=np.nan_to_num(z,nan=-99.); print(f"{n:12s} rain seen {100*np.mean(z[w]>=5):.1f} dry empty {100*np.mean(z[~w]<5):.1f}")
d=(lv>=5)!=(v>=5); print("shown differs at",int(d.sum()),"wet",int((d&w).sum()))
