"""
A warned storm's path: too late, left out?  python count_path.py <folder> <A|B|AB>      The rules: RULES-PATH.md.
"""
import json
import sys

import numpy as np
import pandas as pd

from count import Drawn

STRONG = (45, 50)
TOLD = [(0, 5), (6, 15), (16, 30), (31, 60)]
AGE = [(-9, 5), (6, 15), (16, 999)]
STEPS = {"5 min": lambda n: n * 0 + 5, "10 min": lambda n: n * 0 + 10, "15 min": lambda n: n * 0 + 15, "20 min": lambda n: n * 0 + 20, "a quarter": lambda n: n / 4, "a third": lambda n: n / 3, "half": lambda n: n / 2}


def load(w, sets):
    d, m = json.load(open(f"{w}/path.json")), json.load(open(f"{w}/motion.json"))
    s5 = np.load(f"{w}/hit.npz")["s5"].astype(int)
    q = pd.DataFrame(d["rows"])
    of = lambda k: q.w.map(lambda i: m[i][k])
    q["day"], q["set"], q["event"], q["t"] = of("day"), of("set"), of("event"), of("t")
    q["age"], q["left"] = (q.t - of("at")) / 60, (of("ends") - q.t) / 60
    q["minutes"], q["kt"] = q.w.map(lambda i: d["warnings"][i]["minutes"]), q.w.map(lambda i: d["warnings"][i]["kt"])
    late = -(q.t % 120) / 60  # the scan of the moment is up to two minutes before it
    for v in STRONG:
        on = s5 >= v
        q[f"at{v}"] = np.where(on.any(0), np.maximum(on.argmax(0) * 2 + late, 0), np.nan)
    seen = (s5 == -128).mean(0) <= 0.1
    return q[seen & q.set.isin(list(sets))].reset_index(drop=True), d["cones"]


def late_table(q, D, v, told, groups):
    out = ["| | Towns | Warnings | Never there | Of those reached: there already | 5 min or more too late | 10 or more | 15 or more | 9 of 10 at most so many min before the time | Middle |", "|---" * 10 + "|"]
    for g, x in groups:
        if not len(x):
            continue
        came = x[f"at{v}"] <= x[told] + 30
        y = x[came]
        off = y[told] - y[f"at{v}"]
        n = f"{off.quantile(0.9):.0f} | {off.median():+.0f}" if len(y) >= 20 else "too few | "
        out.append(f"| {g} | {len(x)} | {x.w.nunique()} | {D.share(x.day, ~came)} | {D.share(y.day, y[f'at{v}'] <= 0)} | " + " | ".join(D.share(y.day, off >= k) for k in (5, 10, 15)) + f" | {n} |")
    return "\n".join(out)


def groups(q, told):
    n = q[told].round()
    yield "all", q
    for a, b in TOLD:
        yield f"told {a} to {b} min", q[n.between(a, b)]
    for a, b in AGE:
        yield f"motion line {'up to 5' if a < 0 else 'over 15' if b > 99 else '6 to 15'} min old", q[q.age.round().between(a, b)]
    for e, x in q.groupby("event"):
        yield e, x


def steps(q, D, v, told):
    """How early does "from about" have to begin, so that 9 of 10 towns that were reached weren't reached before?"""
    y = q[(q[f"at{v}"] <= q[told] + 30) & (q[told] >= 1)]
    n = y[told].round()
    out = ["| Begin earlier by | " + " | ".join(f"told {a} to {b}" for a, b in [(1, 60), (1, 5), *TOLD[1:]]) + " |", "|---" * 6 + "|"]
    for name, f in STEPS.items():
        ok = (y[f"at{v}"] >= (y[told] - f(y[told]))) | (y[told] - f(y[told]) <= 0)
        out.append(f"| {name} | " + " | ".join(D.share(y.day[n.between(a, b)], ok[n.between(a, b)]) for a, b in [(1, 60), (1, 5), *TOLD[1:]]) + " |")
    return "\n".join(out)


def left_out(q, D, cones, v):
    q = q[q.inside]
    end = np.minimum(q.left, 60)
    hit = q[f"at{v}"] <= end
    h = q[hit]
    un = h[h.named.isna()]
    v_km = un.kt * 1.852 / 60
    why = np.where(un.along < 0, "behind the storm's point", np.where(un.cross > 1.5 + 0.2 * un.along, "beside the cone", np.where(un.along / v_km > un.minutes, "later than the path goes", "no path drawn")))
    out = [f"{len(q)} towns inside an outline, reached before its end: {len(h)}", f"- not named, of those reached: {D.share(h.day, h.named.isna())}; without the ones where it was there already: {D.share(h.day[h[f'at{v}'] > 0], h.named.isna()[h[f'at{v}'] > 0])}",
           "- why: " + ", ".join(f"{k} {n}" for k, n in pd.Series(why).value_counts().items()), f"- named and not named, how many of 100 are reached: {D.share(q.day[q.named.notna()], hit[q.named.notna()])} and {D.share(q.day[q.named.isna()], hit[q.named.isna()])}",
           "", "| Cone: at the storm, of the way | Names, of those reached | without those there already | Of the named inside, never reached | Towns named inside |", "|---" * 5 + "|"]
    c = np.array([[np.nan if x is None else x for x in r] for r in q.cone], float)
    later = h[f"at{v}"] > 0
    for k, (a, b) in enumerate(cones):
        n = pd.Series(np.isfinite(c[:, k]), q.index)
        out.append(f"| {a:g} km, {b:g} | {D.share(h.day, n[hit])} | {D.share(h.day[later], n[hit][later])} | {D.share(q.day[n], ~hit[n])} | {int(n.sum())} |")
    return "\n".join(out)


def main(w, sets):
    q, cones = load(w, sets)
    D = Drawn(q.day.unique())
    print(f"Set {sets}: {q.w.nunique()} warnings at {q.day.nunique()} moments; {int(q.named.notna().sum())} towns named, {int(q.inside.sum())} inside an outline")
    for v in STRONG:
        x = q[q.named.notna()]
        print(f"\n## Towns on the path, {v} dBZ within 5 km\n\n" + late_table(x, D, v, "named", groups(x, "named")))
        x = q[q.line.notna() & q.inside]
        print(f"\n## A place's own line, for the towns inside the outline, {v} dBZ\n\n" + late_table(x, D, v, "line", groups(x, "line")))
        print(f"\n## \"From about\", {v} dBZ\n\n" + steps(q[q.named.notna()], D, v, "named"))
        print(f"\n## Left out, {v} dBZ\n\n" + left_out(q, D, cones, v))


if __name__ == "__main__":
    main(*sys.argv[1:])
