"""Step 6: the real comparison, with the fake controls. python3 real.py open | closed"""
import glob
from analyze import *


def aodmap(s):
    z = [np.load(f) for f in sorted(glob.glob(WORK + "/aod_*.npz"))]
    k = {d: (a, i) for a, y in enumerate(z) for i, d in enumerate(y["days"])}
    A = [y["aod"] for y in z]
    v = np.full(len(s), np.nan)
    for d, w in s.groupby("day").indices.items():
        a, i = k[d]
        o = near(A[a][i][None], s.bi.values[w], s.bj.values[w], 3)[0]
        v[w] = o
    return v


if __name__ == "__main__":
    part = sys.argv[1]
    s = load(part)
    c = s.col.values
    sm, cl = c >= SMOKY, c <= CLEAN
    print(f"{part}: {len(s)} storms on {s.day.nunique()} days; in smoke {sm.sum()}, clean {cl.sum()}")
    tom = mapcol(s, 1)
    fk = {"FAKE smoke of tomorrow": [(cl & (tom >= SMOKY), cl & (tom <= CLEAN))]}
    own = s.day.str[:4].astype(int).values
    fk["FAKE smoke of other years"] = []
    for y in YEARS:
        v = np.where(own == y, np.nan, mapcol(s, year=y))
        fk["FAKE smoke of other years"].append((cl & (v >= SMOKY), cl & (v <= CLEAN)))
    has = os.path.exists(WORK + "/aod_0.npz")
    if has:
        a = aodmap(s)
        base = np.nanmedian(a[cl])
        print("measured haze (median): in smoke", np.nanmedian(a[sm]).round(2), "clean", base.round(2), "; measured at all", np.isfinite(a).mean().round(2))
    P0 = pairs(s, sm, cl)
    print("\nsurroundings, in smoke minus clean on the same day (in standard deviations):",
          ", ".join(f"{x} {np.average(daily(P0, s[x].fillna(s[x].median()).values), weights=[p[4] for p in P0]) / s[x].std():+.2f}" for x in AIR if x not in ("hour", "doy")))
    main = {}
    for n, (y, X) in IDEAS.items():
        print("\n== " + n)
        r = leftover(s, cl, y, X)
        z = main[n] = summary(P0, daily(P0, r))
        print(line("MAIN", z))
        print(line("whole spells as the unit", summary(P0, daily(P0, r), by="spell")))
        for f, L in fk.items():
            P = [p for a_, b_ in L for p in pairs(s, a_, b_)]
            print(line(f, summary(P, daily(P, r))))
        P = pairs(s, sm, cl, chance(s, sm, cl, X))
        print(line("  weighted by overlap", summary(P, daily(P, r))))
        ex = {"some smoke (30-60)": (sm & (c < 60), cl), "much smoke (60+)": (c >= 60, cl),
              "smoke near the ground (10+ against <=2)": (s.sfc.values >= 10, s.sfc.values <= 2)}
        if has:
            ex["satellite saw haze too (0.4+ against <0.25)"] = (sm & (a >= .4), cl & (a < .25))
        for f, (a_, b_) in ex.items():
            P = pairs(s, a_, b_)
            if len(P) > 4:
                print(line("  " + f, summary(P, daily(P, r))))
        print(f"  plain difference of all storms, nothing matched: {pct(s[y][sm].mean() - s[y][cl].mean())}")
    o = sorted(main, key=lambda n: main[n]["p"])
    q = 0
    print("\nHolm:", "; ".join(f"{n.split()[0]} p={(q := max(q, min(1, main[n]['p'] * (4 - k)))):.3f}" for k, n in enumerate(o)))
