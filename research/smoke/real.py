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
    used = {x for p in P0 for x in p[1]}
    print(f"smoky storms without enough clean partners that day (left out): {sm.sum() - len(used)} of {sm.sum()}")
    main, rest = {}, {}
    for n, (y, X) in list(IDEAS.items()) if len(sys.argv) < 3 else [list(IDEAS.items())[int(sys.argv[2])]]:
        print("\n== " + n)
        r = leftover(s, cl, y, X)
        z = main[n] = summary(P0, daily(P0, r))
        print(line("MAIN", z))
        print(f"  range for four ideas (98.75%): {pct(z['lo4'])} to {pct(z['hi4'])}")
        rest[n] = [summary(P0, daily(P0, r), by="spell")]
        print(line("whole spells as the unit", rest[n][0]))
        for f, L in fk.items():
            P = [p for a_, b_ in L for p in pairs(s, a_, b_)]
            rest[n].append(summary(P, daily(P, r)))
            print(line(f, rest[n][-1]))
        m1 = [(cl & (tom >= 60), cl & (tom <= CLEAN))]
        m2 = [(cl & (mapcol(s, year=k) >= 60) & (own != k), cl & (mapcol(s, year=k) <= CLEAN) & (own != k)) for k in YEARS]
        for f, L in (("  FAKE tomorrow's much smoke (60+)", m1), ("  FAKE other years' much smoke (60+)", m2)):
            P = [p for a_, b_ in L for p in pairs(s, a_, b_)]
            if len(P) > 4:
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
    if len(main) == 4:
        q = 0
        print()
        for k, n in enumerate(sorted(main, key=lambda n: main[n]["p"])):
            z, (sp, f1, f2) = main[n], rest[n]
            q = max(q, min(1, z["p"] * (4 - k)))
            off = lambda x: x["lo"] > 0 or x["hi"] < 0
            lim = np.log(1.10 if z is main[n] and "hail" in n else 1.15)
            quiet = not off(f1) and not off(f2)
            yes = (q < .05 and off(sp) and sp["m"] * z["m"] > 0 and z["nobig"] * z["m"] > 0 and quiet
                   and max(abs(f1["m"]), abs(f2["m"])) <= abs(z["m"]) / 2)
            no = z["lo4"] > -lim and z["hi4"] < lim and quiet
            print(f"VERDICT {n}: corrected p={q:.3f} ->", ("YES, " + ("more" if z["m"] > 0 else "less")) if yes else "no difference that matters" if no else "undecided")
