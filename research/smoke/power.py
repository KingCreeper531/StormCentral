"""Step 4b, BEFORE any real result: does the calculation find an effect that's there, stay quiet when there's none, and what do
errors in the smoke map do to it? Real open-day storms, but only those in really clean air (the smoky ones are thrown out
unseen); the smoke is another year's map on the same date, the effect is put in by hand."""
from analyze import *

if __name__ == "__main__":
    s = load("open")
    print("open storms", len(s), "days", s.day.nunique(), "| really smoky (count only):", (s.col >= SMOKY).sum(),
          "on days", s.day[s.col >= SMOKY].nunique(), "| clean:", (s.col <= CLEAN).sum())
    real = pairs(s, (s.col >= SMOKY).values, (s.col <= CLEAN).values)
    print("usable real smoky days", len(real), "units", len({META[p[0]]["unit"] for p in real}), "weight", round(sum(p[4] for p in real), 1))
    s = s[s.col <= CLEAN].reset_index(drop=True)
    print("mean hail mm", s.mesh.mean().round(1), "sd ln", s.lmesh.std().round(2), "; flashes", s.flashes.mean().round(1), "sd ln", s.lfl.std().round(2))
    allc = np.ones(len(s), bool)
    fakes = {y: mapcol(s, year=y) for y in YEARS}
    own = s.day.str[:4].astype(int).values
    # errors in the smoke map: the "truth" is the fake map, we only see it moved and with a random factor
    rng = np.random.default_rng(3)
    for km, fac in () if len(sys.argv) > 1 else ((0, 1), (100, 1), (100, 2), (200, 2), (200, 3)):
        g = []
        for k in fakes:
            t = np.where(own == k, np.nan, fakes[k])
            a = rng.uniform(0, 2 * np.pi, s.day.nunique())[pd.factorize(s.day)[0]]
            q = s.assign(bi=(s.bi + np.round(km / 24 * np.sin(a))).astype(int), bj=(s.bj + np.round(km / 24 * np.cos(a))).astype(int))
            v = mapcol(q, year=k) * np.exp(np.log(fac) * rng.normal(size=s.day.nunique()))[pd.factorize(s.day)[0]]
            v = np.where(own == k, np.nan, v)
            P = pairs(s, v >= SMOKY, v <= CLEAN)
            if P:
                w = np.array([p[4] for p in P])
                g.append((w @ daily(P, (t >= SMOKY).astype(float)), w.sum()))
        print(f"smoke map wrong by {km} km and a factor of {fac}: {100 * sum(x[0] for x in g) / sum(x[1] for x in g):.0f}% of an effect is left")
    for n, (y, X) in list(IDEAS.items()) if len(sys.argv) < 2 else [list(IDEAS.items())[int(sys.argv[1])]]:
        r = leftover(s, allc, y, X)
        print(f"\n{n}: explained by the air {1 - np.var(r) / np.var(s[y]):.2f}")
        Z = []
        for k, v in fakes.items():
            v = np.where(own == k, np.nan, v)
            P = pairs(s, v >= SMOKY, v <= CLEAN)
            if len(P) < 5:
                continue
            Z.append(summary(P, daily(P, r)) | dict(w=sum(p[4] for p in P), k=k))
            print("  no effect, map of", k, pct(Z[-1]["m"]), pct(Z[-1]["lo"]), pct(Z[-1]["hi"]), "units", Z[-1]["units"], "days", Z[-1]["days"], "weight", round(Z[-1]["w"], 1))
        se1 = np.sqrt(np.mean([z["se"] ** 2 * z["w"] for z in Z]))      # error for one unit of weight
        wo = sum(p[4] for p in real)
        for part, w in (("open", wo), ("closed (twice the smoke)", 2.0 * wo)):
            se = se1 / np.sqrt(w)
            print(f"  {part}: error {100 * se:.1f}%, found 8 times in 10 from {100 * (np.exp(2.8 * se) - 1):.0f}% (one idea), {100 * (np.exp(3.3 * se) - 1):.0f}% (four ideas)")
