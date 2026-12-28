"""One row per crest: the hours from the heaviest rain to it. python3 lags.py open (or closed) -> $RC/lags-<half>.parquet"""
import json, os, sys
import numpy as np
import pandas as pd
import rain
from crest import lead, numbers

RC = os.environ["RC"]


def main(half):
    ev = json.load(open(f"{RC}/events-{half}.json"))
    land = np.load(f"{RC}/land.npz")
    st = json.load(open(f"{RC}/stages.json"))
    base = {"open": 333120, "closed": 368184}[half] - 200
    cache = {}

    def sums(name):
        if name not in cache:
            if len(cache) > 3000:
                cache.clear()
            with np.load(f"{RC}/sums-{half}/{name}.npz") as z:
                cache[name] = {k: z[k] for k in z.files}
        return cache[name]

    rows = []
    for s, es in ev.items():
        km2 = st[s]["km2"]
        level = np.load(f"{RC}/{half}/{s}.npy")
        for kind in ("", "o"):
            c = land[kind + s]
            blocks = {(int(y) // rain.Y, int(x) // rain.X) for y, x in c[:, :2]}
            whole = c[:, 2].sum()
            for shift in (0, 240) if half == "open" and not kind else (0,):
                for n, (i, b, crest, flood, low) in enumerate(es):
                    a = b - lead(km2) + 1 - shift
                    hours = np.arange(a, i + 1 - shift)
                    r = np.zeros(len(hours))
                    at = [rain.where_in_time(h) for h in hours]
                    for yr, t in {q[:2] for q in at}:
                        pick = np.array([q[:2] == (yr, t) for q in at])
                        place = np.array([q[2] for q in at])[pick]
                        got = [sums(f"{yr}.{t}.{y}.{x}")[kind + s] for y, x in blocks]
                        assert abs(sum(float(g[-1]) for g in got) - whole) < 1e-2 * whole
                        r[pick] = sum(g[place] for g in got) / whole
                    row = {"gauge": s, "n": n, "crest": i, "begin": b, "ft": crest, "flood": flood, "low": low, "kind": {"": "outline", "o": "circle"}[kind] if not shift else "ten days before", "known": not np.isnan(r).any()}
                    # `numbers` counts within its own array: hand it the window with the lead in front of the rise.
                    got = numbers(r, i - b + lead(km2) - 1, lead(km2) - 1, km2) if row["known"] else None
                    row["rain"] = float(r.sum())
                    if got:
                        row.update(got)
                        # From the middle of the heaviest three hours to the first hour at flood stage in this rise. Below 0: over the bank before the heaviest rain.
                        if flood:
                            first = int(np.flatnonzero(level[b - base : i - base + 1] >= st[s]["minor"])[0])
                            if first > 0:
                                row["to_flood"] = got["lag"] - (i - b - first)
                    rows.append(row)
    d = pd.DataFrame(rows)
    d["km2"] = d.gauge.map(lambda s: st[s]["km2"])
    d["size"] = np.searchsorted([50, 100, 250, 500, 1000, 2000], d.km2)
    d.to_parquet(f"{RC}/lags-{half}.parquet")
    print(d.groupby("kind").agg(crests=("n", "size"), rain_known=("known", "mean"), with_10_mm=("lag", lambda v: v.notna().mean())).round(3))


if __name__ == "__main__":
    main(sys.argv[1])
