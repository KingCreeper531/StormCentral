"""The frozen model itself, on open days of the sample it didn't learn from.  python frozen.py <tools new> <tables>"""
import sys; sys.argv=[sys.argv[0],sys.argv[1],sys.argv[2]]
exec(open(__file__.replace("frozen.py","prove.py")).read().split('if __name__')[0])
F=T+"/storm-lightning/final"; b=lgb.Booster(model_file=F+"/model.txt"); nm=b.feature_name(); L=[dt.date.fromisoformat(x).toordinal() for x in open(F+"/learned-from.txt").read().split()]
near=np.array([min(abs(x-l) for l in L) for x in o]); print(b.num_feature(),"inputs; not among the author's prefixes:",[x for x in nm if x[:2] not in("a_","b_","c_","m_")])
alld=days
for gap in (1,3):
    days=[d for d,g in zip(alld,near) if g>=gap]; W=C.draws(days); w=np.ones(len(days)); P={}
    for d in days: P[d]=b.predict(np.stack([D[d][c].to_numpy(np.float32) if c in D[d] else np.full(len(D[d]),np.nan,np.float32) for c in nm],1))
    print(len(days),"days at least",gap,"days from any learning day"); judge("frozen model",P); judge("frozen model, matched for each moment",P,how="moment")
    s=np.concatenate([P[d] for d in days]); y=np.concatenate([D[d]._y30.to_numpy() for d in days]); z=np.digitize(s,np.arange(0,1.01,.1)); print("said to came:",", ".join(f"{100*s[z==k].mean():.0f}>{100*y[z==k].mean():.0f}" for k in range(2,11)))
