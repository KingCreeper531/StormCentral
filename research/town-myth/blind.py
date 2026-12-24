"""Only fakes: one random direction per shape plays the 'real' one, 12 times. Is the answer 0, how far does it wander,
how wide is the range, and is a made-up loss found? 'loss' = that share of the storms still rotating is wiped out."""
from analyze import *
any_, fake = load("open", "any"), load("open", "fake"); expect(any_, [fake]); fake.to_parquet(f"{PREP}/fake-e.parquet")
rng = np.random.default_rng(3); out = []
for kind, ks in KINDS.items():
    f = fake[fake.kind.isin(ks)]; ids = [i for i in f.fid.unique() if FAKES[i] >= 2]; f = f[f.fid.isin(ids)]
    import pickle; store = pickle.load(open(f"{PREP}/shapes.pkl", "rb"))[0]; ok = {i: [] for i in ids}
    for (w, i, k) in store:
        if k and i in ok: ok[i].append(k)          # any valid direction, also one that no storm crossed
    for rep in range(12):
        pick = {i: rng.choice(ok[i]) for i in ids}; me = f.k == f.fid.map(pick); a, b = f[me], f[~me].copy(); b.attrs["minus"] = 1
        for loss in (0, 5, 10, 15, 20, 30):
            c = a.copy(); c.loc[rng.random(len(c)) < loss/100, ["rot", "alive"]] = 0.
            e, lo, hi, q = compare(c, b, n=300); out.append((kind, rep, len(a), loss, e, lo, hi))
o = pd.DataFrame(out, columns="kind rep n loss est lo hi".split()); o.round(1).to_csv(f"{HERE}/blind.csv", index=False)
o["found"] = o.hi < 0; o["covers"] = (o.lo <= -o.loss) & (o.hi >= -o.loss); o["half"] = (o.hi-o.lo)/2
print(o.groupby(["kind", "loss"]).agg(n=("n", "mean"), est=("est", "mean"), sd=("est", "std"), half=("half", "mean"), found=("found", "mean"), covers=("covers", "mean")).round(2).to_string())
