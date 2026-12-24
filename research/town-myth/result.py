"""The result. usage: result.py open|closed|all"""
from analyze import *
import towns as TW
which = sys.argv[1]; sets = ["open", "closed"] if which == "all" else [which]
cat = lambda m: pd.concat([load(s, m) for s in sets])
any_, real, fake = cat("any"), cat("real"), cat("fake"); expect(any_, [real, fake]); real.to_parquet(f"{PREP}/real-e-{which}.parquet")
def share(f):
    """point A: how much of 'rotation left' behind the fakes is other storms: the same circle 35 km beside the path / the circle itself,
    every shape weighted as in compare(), only where the moved place is within 130 km"""
    f = f[f.bg.notna()]; w = 1/f.fid.map(FAKES); return (w*f.bg).sum()/(w*f.rot).sum()
SH = f"{HERE}/other-storms.json"
if which == "open": json.dump({k: round(float(share(fake[fake.kind.isin(ks) & fake.fid.isin(real.fid)])), 4) for k, ks in KINDS.items()}, open(SH, "w"))
B = json.load(open(SH))      # fixed on the open days, used for closed and all
rows = []
def line(name, a, b, y="rot"):
    a = a[a.fid.isin(b.fid)]; e, lo, hi, q = compare(a, b, y); wk = a.groupby("week")["e_"+y].sum()
    big = a.groupby("week")[y].sum().idxmax(); w = compare(a[a.week != big], b[b.week != big], y, n=2)[0]
    rows.append((name, y, len(a), a.day.nunique(), a.fid.nunique(), a.place.nunique(), a[y].mean(), e, lo, hi, w))
for kind, ks in KINDS.items():
    a, b = real[real.kind.isin(ks)], fake[fake.kind.isin(ks)]
    line(kind, a, b); line(kind, a, b, "alive"); line(kind+", 50 knots or more", a[a.LL_ROT_VEL >= 50], b[b.LL_ROT_VEL >= 50])
    if kind == "city":
        S = pd.read_csv(f"{HERE}/shapes.csv").set_index("shape"); n = lambda d: d.fid.map(S.area_km2) >= 250
        line("big city", a[n(a)], b[n(b)])
    if kind == "water":
        for k in ks: line(k, a[a.kind == k], b[b.kind == k])
r = pd.DataFrame(rows, columns="what number crossings days shapes places after pct lo hi without_biggest_week".split())
print(r.round(2).to_string())
print('\nrange before and after taking out other storms (lower end / (1 - share)):')
for kind, ks in KINDS.items():
    e, lo, hi, _ = compare(real[real.kind.isin(ks)], fake[fake.kind.isin(ks)]); print(f"{kind:6s} {e:.1f} ({lo:.1f} to {hi:.1f}), other storms {100*B[kind]:.0f}%, lower end for the 'no' sentences {lo/(1-B[kind]):.2f}")
print("\nlater place not behind the shape as seen from the radar (point B, the sign counts):")
for kind, ks in KINDS.items():
    x, y = real[real.kind.isin(ks) & ~real.behind], fake[fake.kind.isin(ks) & ~fake.behind]; x = x[x.fid.isin(y.fid)]; e, lo, hi, _ = compare(x, y); print(f"{kind:6s} n {len(x)} {e:.1f} ({lo:.1f} to {hi:.1f})")
print('\nmain numbers with the range corrected for four ideas (98.75%):')
for kind, ks in KINDS.items():
    e, lo, hi, _ = compare(real[real.kind.isin(ks)], fake[fake.kind.isin(ks)], n=4000, level=98.75); print(f'{kind:6s} {e:.1f} ({lo:.1f} to {hi:.1f})')
for kind, ks in KINDS.items():      # turned away: how much farther from the middle than the straight path would have been, km
    o = []
    for d in (real[real.fid.isin(fake.fid)], fake):
        d = d[d.kind.isin(ks) & d.side.notna() & (d.mid.abs() > 1)]; o.append(-np.sign(d.mid)*d.side)
    print(kind, "turned away from the middle, km: real %.2f (n %d), fake %.2f" % (o[0].mean(), len(o[0]), o[1].mean()))
t = pd.concat([pd.read_parquet(f"{PREP}/towns-{s}.parquet") for s in sets]); e, lo, hi, per = TW.ratio(t, 2000)
print(f"towns: {e:.1f} ({lo:.1f} to {hi:.1f})"); bw = t[t.k == 0].groupby("week").n.sum().idxmax(); print("towns without their biggest week: %.1f" % TW.ratio(t[(t.week != bw)], 2)[0]); print("towns corrected: %.1f (%.1f to %.1f)" % TW.ratio(t, 4000, level=98.75)[:3]); per["pct"] = 100*(per.n/per.q-1); print(per.round(1).to_string())
r.loc[len(r)] = ["town", "count", int(per.n.sum()), t[t.k == 0].week.nunique()*7, len(per), len(per), np.nan, e, lo, hi, np.nan]
r.round(2).to_csv(f"{HERE}/result-{which}.csv", index=False); per.round(1).to_csv(f"{HERE}/towns-{which}.csv")
