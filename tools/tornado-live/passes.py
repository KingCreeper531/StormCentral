"""
Whether a version's replays pass, by LIVE-PROOF.md part 2 as the keeper fixed it on 2026-12-28 (branch tornado-look-test, d20338fa4).

  python passes.py 1 <frozen rows.csv> - <day>=<rows.parquet> ...                        version 1: path 1's own chance, all rows clean
  python passes.py 2 <frozen rows.csv> <late.csv from late_grids.py> <day>=<rows.parquet> ...

A row counts with a chance (version 2: the joined one) of 0.02 or more on either side. Its partner has the same path and the same scan or step and lies within 1 km.
Path 2's step is told by the row's moment: a step's rows come 75 s to 315 s after it. Path 1's row stands apart if the newest step by then does.
"""
import datetime as dt
import json
import os
import sys

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "tornado-proof"))
import judge as J  # noqa: E402

LOW, NEAR_KM, EQUAL = 0.02, 1, 0.001
far = lambda a, b: np.hypot((a.lat.to_numpy()[:, None] - b.lat.to_numpy()) * 111.195, (a.lon.to_numpy()[:, None] - b.lon.to_numpy()) * 111.195 * np.cos(np.radians(a.lat.to_numpy()))[:, None])


def partners(a, b):
    """For each row of a: b's row of the same path and moment, each used once, the nearest first; -1 without one."""
    out, there = np.full(len(a), -1), {k: g for k, g in b.groupby(["who", "when"])}
    for k, g in a.groupby(["who", "when"]):
        if k in there:
            h = there[k]
            d = far(g, h)
            for x in np.argsort(d, axis=None):
                i, j = np.unravel_index(x, d.shape)
                if d[i, j] == np.inf:
                    continue  # one of the two has its partner already
                if not d[i, j] <= NEAR_KM:
                    break
                out[g.index[i]] = h.index[j]
                d[i], d[:, j] = np.inf, np.inf
    return out


def main():
    version, frozen, late, *days = sys.argv[1:]
    f = pd.read_csv(frozen, dtype={"day": str, "id": str})
    clean = pd.read_csv(late).set_index("step").clean if version == "2" else pd.Series(dtype=float)
    with open(f"{HERE}/../tornado-together/version-2/" + ("levels.json" if version == "2" else "path-1/tornado-ai/both-places/levels.json")) as i:
        level = json.load(i)["strong"]
    print(f"version {version}, strong level {level}")
    lines, marks = [], []
    for x in days:
        day, file = x.split("=")
        b = dt.datetime.fromisoformat(day + "T12:00+00:00").timestamp()
        two = []
        live = pd.read_parquet(file)
        if version == "1":  # path 1 by itself, its ids as version 1 writes them
            live = live[live.id.str.startswith("one")]
            live = live.assign(score=live.alone, id=live.id.str[4:])
        for q in (live, f):
            q = q[(q.day == day) & (q.t >= b) & (q.t < b + 86400)].sort_values(["t", "score", "id"], ascending=[True, False, True], kind="stable").reset_index(drop=True)
            q["who"] = q.id.str[:3] if version == "2" else "one"
            back = np.where(q.who == "two", 75, 0)
            q["step"] = (b + (q.t - back - b) // 240 * 240).astype(int)
            q["when"] = np.where(q.who == "two", q.step, q.t.round())
            two.append(q)
        a, z = two
        i = partners(a, z)
        got = np.full(len(a), np.nan)
        got[i >= 0] = z.score.to_numpy()[i[i >= 0]]
        alone = z.drop(index=i[i >= 0])
        q = pd.concat([a[["who", "step"]].assign(live=a.score, frozen=got), alone[["who", "step"]].assign(live=np.nan, frozen=alone.score)])
        q = q[q[["live", "frozen"]].max(axis=1) >= LOW]
        q["clean"] = q.step.map(clean).fillna(1).astype(bool)
        q["off"] = abs(q.live - q.frozen)
        lines.append(q.assign(day=day))
        m = [r.iloc[J.marks(J.table(r), level)] for r in two]
        near = (far(*m) <= 10) & (abs(m[0].t.to_numpy()[:, None] - m[1].t.to_numpy()) <= 300)
        marks.append((day, len(m[0]), near.any(1).sum(), len(m[1]), near.any(0).sum()))
    q = pd.concat(lines)
    say = lambda name, g: print(f"{name}: {len(g)} rows, equal {100 * (g.off <= EQUAL).mean():.2f} of 100, on one side only {g.off.isna().sum()}, largest difference {g.off.max():.3f}") if len(g) else None
    for d, g in q.groupby("day"):
        say(f"{d} clean", g[g.clean])
        say(f"{d} late ", g[~g.clean])
    c = q[q.clean]
    say("all clean rows", c)
    for d, n, k, m, l in marks:
        print(f"{d} strong marks: live {n}, with a partner {k}; frozen {m}, with a partner {l}")
    n, k, m, l = np.sum([x[1:] for x in marks], 0)
    good = [100 * (c.off <= EQUAL).mean() >= 99, 100 * k / n >= 95 and 100 * l / m >= 95]
    print(f"marks together: {100 * k / n:.1f} and {100 * l / m:.1f} of 100 have a partner")
    print("PASSES" if all(good) else "DOES NOT PASS", "- rows", good[0], "- marks", good[1])


if __name__ == "__main__":
    main()
