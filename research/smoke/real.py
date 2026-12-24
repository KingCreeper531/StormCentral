"""Step 6: the real comparison, with the fake controls. python3 real.py open | closed"""
import glob
from analyze import *


LEFT_FIXED = .41        # share of an effect that survives the smoke map's errors; from the OPEN days: haze over 0.4 at 78% of smoky, 37% of clean storms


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
    u = np.isin(np.arange(len(s)), list(used))
    print("storms in smoke, kept | left out:")
    for nm, v in (("number", None), ("smoke, mg/m2", s.col), ("largest hail, mm", s.mesh), ("flashes in 6 minutes", s.flashes), ("size, km2", s.area), ("energy, J/kg", s.mlcape), ("latitude", s.lat)):
        k, d = sm & u, sm & ~u
        print(f"  {nm}: {k.sum()} | {d.sum()}" if v is None else f"  {nm}: median {v[k].median():.1f} | {v[d].median():.1f}, mean {v[k].mean():.1f} | {v[d].mean():.1f}")
    main, rest, hold = {}, {}, {}
    s["site"], s["dist"] = radar(s)
    s["siteyear"] = s.site + s.day.str[:4]
    wt = [p[4] for p in P0]
    print(f"distance to the nearest radar, same day, smoky minus clean: {np.average(daily(P0, s.dist.values), weights=wt):+.1f} km (clean storms: {s.dist[cl].mean():.0f} km on average)")
    if has:
        f = np.isfinite(a)
        hit, miss = (a[sm & f] >= .4).mean(), (a[cl & f] >= .4).mean()
        print(f"satellite haze over 0.4 at {100 * hit:.0f}% of smoky and {100 * miss:.0f}% of clean storms")
    for n, (y, X) in list(IDEAS.items()) if len(sys.argv) < 3 else [list(IDEAS.items())[int(sys.argv[2])]]:
        print("\n== " + n)
        r = leftover(s, cl, y, X)
        z = main[n] = summary(P0, daily(P0, r))
        print(line("MAIN", z))
        print(f"  range for four ideas (98.75%): {pct(z['lo4'])} to {pct(z['hi4'])}")
        rest[n] = [summary(P0, daily(P0, r), by="spell")]
        print(line("whole spells as the unit", rest[n][0]))
        for sp in ("S04", "S29"):                          # the two spells with more than half of all smoke, one after the other
            P = [p for p in P0 if META[p[0]]["spell"] != sp]
            hold.setdefault(n, []).append(summary(P, daily(P, r)))
            print(line(f"without spell {sp}", hold[n][-1]))
        # radars: distance added to what the model knows, then each radar's own habit of that year taken out (from clean storms)
        q = leftover(s, cl, y, X + ["dist"])
        g = pd.Series(np.where(cl, q, 0)).groupby(s.siteyear.values)
        habit = (g.sum() / (pd.Series(cl).groupby(s.siteyear.values).sum() + 20)).reindex(s.siteyear.values).values
        hold[n].append(summary(P0, daily(P0, q - habit)))
        print(line("radar distance and calibration out", hold[n][-1]))
        one = {}
        for x in np.unique(s.site[sm]):
            P = pairs(s, sm & (s.site != x).values, cl & (s.site != x).values)
            z1 = summary(P, daily(P, r), 200)
            one[x] = z1["m"]
        lo1, hi1 = min(one, key=one.get), max(one, key=one.get)
        hold[n + "one"] = one
        print(f"without any one radar: between {pct(one[lo1])} (without {lo1}) and {pct(one[hi1])} (without {hi1})")
        for f, L in fk.items():
            P = [p for a_, b_ in L for p in pairs(s, a_, b_)]
            rest[n].append(summary(P, daily(P, r)))
            print(line(f, rest[n][-1]))
            if "tomorrow" in f:
                minus = against(P0, daily(P0, r), P, daily(P, r))
                print(f"real minus tomorrow's smoke: {pct(minus['m'])} ({pct(minus['lo'])} to {pct(minus['hi'])})")
        m1 = [(cl & (tom >= 60), cl & (tom <= CLEAN))]
        m2 = [(cl & (mapcol(s, year=k) >= 60) & (own != k), cl & (mapcol(s, year=k) <= CLEAN) & (own != k)) for k in YEARS]
        rest[n].append(minus)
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
            z, (sp, f1, f2, mi) = main[n], rest[n]
            q = max(q, min(1, z["p"] * (4 - k)))
            off = lambda x: x["lo"] > 0 or x["hi"] < 0
            lim = np.log(1.10 if z is main[n] and "hail" in n else 1.15)
            quiet = not off(f1) and not off(f2)
            H, one = hold[n], hold[n + "one"].values()
            same = lambda x: x["m"] * z["m"] > 0
            yes = (q < .05 and off(sp) and same(sp) and all(off(x) and same(x) for x in H)
                   and all(x * z["m"] > 0 for x in one) and z["nobig"] * z["m"] > 0 and quiet
                   and off(mi) and same(mi) and abs(f2["m"]) <= abs(z["m"]) / 2)
            inside = lambda k: z["lo4"] / k > -lim and z["hi4"] / k < lim and quiet
            print(f"  range allowing for the smoke map's errors (only {LEFT_FIXED:.0%} of an effect left): {pct(z['lo4'] / LEFT_FIXED)} to {pct(z['hi4'] / LEFT_FIXED)}")
            if n[0] == "3":
                print("  (3 only says that for the same echo the radar's hail number is or isn't the same; never told without 1)")
            print(f"VERDICT {n}: corrected p={q:.3f} ->", ("YES, " + ("more" if z["m"] > 0 else "less")) if yes
                  else "no difference that matters" if inside(LEFT_FIXED) else "no difference we could have seen" if inside(1) else "undecided")
