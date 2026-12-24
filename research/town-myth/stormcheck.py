"""The main numbers again, only for crossings with a real storm beside the rotation at the look before (stormy.py).
Shown beside the main result; it decides nothing. usage: stormcheck.py open|closed|all"""
from analyze import *
from stormy import stormy
which = sys.argv[1]; sets = ["open", "closed"] if which == "all" else [which]
def cat(m):
    o = []
    for s in sets:
        d = load(s, m); f = f"{PREP}/st-{s}-{m}.npy"
        if not os.path.exists(f): np.save(f, stormy(s, d.t, d.LAT, d.LON))
        d["st"] = np.load(f); o.append(d)
    return pd.concat(o)
an, real, fake = cat("any"), cat("real"), cat("fake"); out = []
for nm, pick in (("storm beside it", 1), ("no storm beside it", 0)):
    A, a, b = (d[d.st == bool(pick)].copy() for d in (an, real, fake)); expect(A, [a, b])
    for kind, ks in KINDS.items():
        x, y = a[a.kind.isin(ks)], b[b.kind.isin(ks)]; x = x[x.fid.isin(y.fid)]; e, lo, hi, _ = compare(x, y); out.append((kind, nm, len(x), round(100*x.alive.mean(), 1), round(e, 1), round(lo, 1), round(hi, 1)))
o = pd.DataFrame(out, columns="kind group crossings still_rotating_pct pct lo hi".split()); print(o.to_string()); o.to_csv(f"{HERE}/stormcheck-{which}.csv", index=False)
for k, ks in KINDS.items(): d = real[real.kind.isin(ks)]; print(k, "share with a storm: real %.2f fake %.2f" % (d.st.mean(), fake[fake.kind.isin(ks)].st.mean()))
