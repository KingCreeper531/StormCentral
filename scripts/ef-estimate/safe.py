src=open('least_judge.py').read().split("if MODE=='freeze':")[0];import sys;sys.argv=['x','none'];exec(src)
tt=json.load(open('least_limits.json'))['table']
FO=[(tr,te,table(full.iloc[tr],K)) for tr,te in GroupKFold(5).split(full,groups=full.comp)]
def run(dg,guard):
    P=np.zeros((len(full),3))
    for tr,te,q in FO:
        P[te]=fast(q,full.iloc[te],dg[te]) if not guard else np.minimum(fast(q,full.iloc[te],dg[te]),fast(q,full.iloc[te],dg[te]-1))
    return P
for guard in(0,1):
    for s,b in((0,0),(.3,0),(.6,0),(.5,1)):
        r=np.random.default_rng(1);dg=misread(full,s,1) if not b else np.clip(full.dod.values+(r.random(len(full))<s),1,full.damage_txt.map(mx).fillna(1).values)
        o,_=stat(run(dg,guard),full.c.values,one(full),tt);print('guard' if guard else 'plain',f'one step off in {s}'+(' always too bad' if b else ''),{k:(round(float(x),3) if 'n ' not in k else x) for k,x in o.items()},flush=True)
