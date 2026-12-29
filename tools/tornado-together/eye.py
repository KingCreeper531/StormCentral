"""
A second, lower level: counts it by EYE.md. It chooses and learns nothing.

  python eye.py levels <version 1's table> <version 2's table>                                version 2's missing levels, from marks alone -> eye-levels.json
  python eye.py count <work> <version 1's table> <version 2's table> <out folder>              the one count
  python eye.py noskill <work> <version 1's table> <version 2's table> <out folder>            the same marks moved to other days: must show nothing

<work> is prepare.py's folder: events, warn, and said with ProbTor's rows of the days.
"""
import collections
import hashlib
import json
import math
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import rows
import count as C  # sets DRAWS to 10,000
import gain

J = C.J
HERE = rows.HERE
SUMS = {"version 1": "d8104c9673709f9f102a62054c4f1dbb3e2302210aadd43f6b29ca410aa2ba50", "version 2": "9e58a5715bba2254a75e905e5b844e72183f94d3aa4bf8bcab138e6cda71f3b5"}
ONE = {"strong": 0.25, "low 1": 0.189, "low 2": 0.093, "low 3": 0.05}
TWO = {"strong": 0.279, "low 1": 0.214}  # version-2/levels.json; the other two come from `levels`
LOW = ("low 1", "low 2", "low 3")
DECIDES = ("version 2", "low 2")  # part B
HOUR, SOON, JUST = 3600, 1800, 600
KM = J.KM
named = lambda: rows.allowed(open(os.path.join(HERE, "counted/days.txt")).read().split())


def tables(one, two, days, check=True):
    out = {}
    for v, f in (("version 1", one), ("version 2", two)):
        if check:
            assert hashlib.sha256(open(f, "rb").read()).hexdigest() == SUMS[v], f"{v}: another table than the one in EYE.md"
        q = pd.read_parquet(f)
        out[v] = q[q.day.astype(str).isin(days)].reset_index(drop=True)
    return out


def levels(one, two):
    days = named()
    assert len(days) == 232
    t = tables(one, two, days)
    by = {v: dict(tuple(q.groupby("day"))) for v, q in t.items()}
    ready = {v: ([J.table(x[d]) for d in days if d in x], [J.prepare.run.begins(d) for d in days if d in x]) for v, x in by.items()}
    n = lambda v, h: sum(sum(b <= q[0][i] < b + 86400 for i in J.marks(q, h)) for q, b in zip(*ready[v]))
    out = {"version 1": ONE, "version 2": dict(TWO), "marks on the 232 days": {}}
    for k, h in ONE.items():
        want = n("version 1", h)
        if k not in TWO:
            exact = float(gain.level(*ready["version 2"], want))
            out["version 2"][k] = next(round(exact, d) for d in range(3, 12) if n("version 2", round(exact, d)) == n("version 2", exact))
        out["marks on the 232 days"][k] = [int(want), int(n("version 2", out["version 2"][k]))]
        print(k, out["version 2"][k], out["marks on the 232 days"][k], flush=True)
    json.dump(out, open(os.path.join(HERE, "eye-levels.json"), "w"), indent=1)


# --- what is near what

def flat(lat, lon, lat0, lon0):
    return (np.asarray(lon) - lon0) * KM * math.cos(math.radians(lat0)), (np.asarray(lat) - lat0) * KM


def apart(area, lat, lon):
    """Kilometres from a place to an outline, 0 inside."""
    import shapely

    if shapely.contains_xy(area, lon, lat):
        return 0.0
    g = shapely.transform(area, lambda p: np.c_[flat(p[:, 1], p[:, 0], lat, lon)])
    return float(g.distance(shapely.Point(0, 0)))


def moved(q, i, t):
    """Where the mark that began at row i is at a time."""
    d = t - q[0][i]
    return q[1][i] + q[4][i] * d / 1000 / KM, q[2][i] + q[3][i] * d / 1000 / (KM * math.cos(math.radians(q[1][i])))


def inside(area, la, lo):
    import shapely

    return shapely.contains_xy(area, lo, la)


def clean(day, t, days):
    """Not within an hour of the edge to a day that isn't named."""
    b = J.prepare.run.begins(day)
    d = pd.Timestamp(day)
    by = lambda k: str((d + pd.Timedelta(days=k)).date()) in days
    return b <= t < b + 86400 and (t >= b + HOUR or by(-1)) and (t < b + 86400 - HOUR or by(1))


def one_day(a):
    """Everything about one day, as counts and short lists."""
    day, lists, prob, tor, war, days = a
    days, points, begin = set(days), J.path(tor), J.prepare.run.begins(day)
    own = [k for k, x in enumerate(tor) if x["day"] == day and clean(day, x["t0"], days)]
    before = {k: any(w["t0"] < tor[k]["t0"] and w["t1"] + JUST > tor[k]["t0"] and inside(w["area"], tor[k]["lat"], tor[k]["lon"]) for w in war) for k in own}
    since = {k: min((w["t0"] for w in war if w["t0"] < tor[k]["t0"] and w["t1"] + JUST > tor[k]["t0"] and inside(w["area"], tor[k]["lat"], tor[k]["lon"])), default=np.inf) for k in own}
    mine = [w for w in war if J.prepare.proof_draw.day_of(w["t0"]) == day]
    edge = [sum(x["day"] == day for x in tor) - len(own), len(mine)]  # left out at the day's edges: tornadoes, warnings, marks of the lowest levels
    mine = [w for w in mine if clean(day, w["t0"], days)]
    edge[1] -= len(mine)
    out = {"tornadoes": [(tor[k]["ef"] >= 2, before[k]) for k in own], "lists": {}, "probtor": {}, "edge": edge}

    for v, (q, lev) in lists.items():
        q = J.table(q)
        on = {k: J.marks(q, h) for k, h in lev.items()}
        first = {k: {} for k in lev}  # tornado -> first right mark before touchdown; by all marks, and by those without a warning
        for k, ms in on.items():
            m, free = [], {}
            for i in ms:
                t = q[0][i]
                r = J.right(q, i, points)
                early = [x for x in r if tor[x]["t0"] > t]
                for x in early:
                    first[k][x] = min(first[k].get(x, np.inf), t)
                there = any(w["t0"] <= t < w["t1"] and inside(w["area"], q[1][i], q[2][i]) for w in war)
                if not clean(day, t, days):
                    continue
                late = there or any(w["t0"] <= t < w["t1"] + JUST and inside(w["area"], q[1][i], q[2][i]) for w in war)
                close = late or any(w["t0"] <= t < w["t1"] + JUST and apart(w["area"], q[1][i], q[2][i]) <= J.NEAR_KM for w in war)
                comes = min(((w["t0"] - t) / 60 for w in war if t < w["t0"] <= t + SOON and inside(w["area"], *moved(q, i, w["t0"]))), default=np.nan)
                extra = k == "strong" or not any(0 <= t - q[0][j] <= J.HOLDS and np.hypot(*flat(*moved(q, j, t), q[1][i], q[2][i])) <= J.NEAR_KM for j in on["strong"])
                m.append((there, late, close, bool(r), bool(early), any(tor[x]["ef"] >= 2 for x in r), comes, extra))
                if not late:
                    for x in early:
                        free[x] = min(free.get(x, np.inf), t)
            T = [(x in first[k], tor[x]["t0"] - first[k].get(x, np.inf), x in free, x in first["strong"], since[x] - first[k].get(x, np.inf)) for x in own]
            # B: the first minute of each warning with a mark inside
            B = []
            for w in mine:
                minutes = np.arange(w["t0"], w["t1"], 60)
                if not len(minutes):
                    continue
                at = next((int(z) for z, s in enumerate(minutes) if any(0 <= s - q[0][i] <= J.HOLDS and inside(w["area"], *moved(q, i, s)) for i in ms)), -1)
                hit = [x["t0"] for x in tor if w["t0"] - 7200 < x["t0"] <= w["t1"] + SOON and apart(w["area"], x["lat"], x["lon"]) <= J.NEAR_KM]
                y = [any(s < h <= s + SOON for h in hit) for s in minutes]
                ground = any(x["t0"] <= w["t0"] <= x["t1"] and apart(w["area"], x["lat"], x["lon"]) <= J.NEAR_KM for x in tor)
                B.append((at, y, ground))
            out["lists"][v, k] = {"marks": m, "tornadoes": T, "warnings": B, "edge": sum(begin <= q[0][i] < begin + 86400 for i in ms) - len(m)}

    for s, q in prob.items():
        q = J.table(J.at_tornado(q) if s in J.LISTED else q)
        n, seen = np.zeros((2, len(J.PROBTOR))), {}
        for z, h in enumerate(J.PROBTOR):
            for i in J.marks(q, h):
                if i not in seen:
                    t = q[0][i]
                    use = clean(day, t, days) and not any(w["t0"] <= t < w["t1"] + JUST and inside(w["area"], q[1][i], q[2][i]) for w in war)
                    seen[i] = use, use and bool(J.right(q, i, points))
                n[:, z] += seen[i]
        out["probtor"][s] = n
    return out


# --- sums over days

def pct(x, a=5):
    x = np.asarray(x, float)
    x = x[np.isfinite(x)]
    return tuple(np.percentile(x, [a, 100 - a])) if len(x) else (np.nan, np.nan)


class Sums:
    """Sums over days, in the first column as they are and in the others by the draws."""

    def __init__(self, days, res, w, without=()):
        self.days, self.res = days, res
        keep = np.array([d not in without for d in days], float) * np.array([w[d] for d in days])
        self.W = np.c_[np.ones(len(days)), J.draws(days)] * keep[:, None]
        self.W = self.W[:, self.W.sum(0) > 0]
        self.keep = keep > 0

    def per(self, f):
        """f(result of a day) -> a number, or several; summed: what x draw."""
        return np.array([np.atleast_1d(np.asarray(f(r), float)) for r in self.res]).T @ self.W

    def plain(self, f):
        return int(sum(f(r) for r, k in zip(self.res, self.keep) if k))


def ratio(a, b, by=100):
    with np.errstate(all="ignore"):
        return by * np.where(np.asarray(b) > 0, np.asarray(a) / np.asarray(b), np.nan)


def say(x, digits=0, a=5):
    x = np.ravel(x)
    lo, hi = pct(x[1:], a)
    return f"{x[0]:.{digits}f} [{lo:.{digits}f} to {hi:.{digits}f}]"


GROUPS = {"all": lambda m: True, "under a warning": lambda m: m[1], "no warning, then or in the 10 min before": lambda m: not m[1], "none within 10 km either": lambda m: not m[2], "none in force as the mark begins": lambda m: not m[0]}
FROM = {"low 2": "0.093 comes from results on these days: the middle of the highest chances of the tornadoes version 1 scored too low. It looks a little too good", "low 3": "0.05 comes from results on these days: the middle chance 22 min before touchdown of the tornadoes version 1 found too late. It looks a little too good"}
STAR = lambda k: k + " *" * (k in FROM)


def part_a(S, key):
    n = S.W.sum(0)
    out = []
    for g, ok in GROUPS.items():
        f = lambda r: [m for m in r["lists"][key]["marks"] if ok(m)]
        a = S.per(lambda r: (len(f(r)), sum(m[3] for m in f(r)), sum(m[4] for m in f(r)), sum(m[5] for m in f(r)), sum(m[6] == m[6] for m in f(r)), sum(m[6] == m[6] or m[3] for m in f(r))))
        minutes = [m[6] for r, k in zip(S.res, S.keep) if k for m in f(r) if m[6] == m[6]]
        free = not g.startswith(("all", "under"))
        out.append([g, S.plain(lambda r: len(f(r))), say(a[0] / n, 1), say(ratio(a[1], a[0])), say(ratio(a[2], a[0])), say(ratio(a[3], a[0])), f"{say(ratio(a[4], a[0]))}, middle {np.median(minutes):.0f} min" if free and minutes else "", say(ratio(a[5], a[0])) if free else ""])
    return out


def at_as_many(p, goal):
    """Right marks at `goal` marks: from the last threshold that still makes enough towards the next one, as judge.same_marks."""
    k = np.flatnonzero(p[0] >= goal)
    if not len(k) or not goal > 0:
        return np.nan
    a, b = k[-1], min(k[-1] + 1, p.shape[1] - 1)
    f = 0 if p[0, a] == p[0, b] else (p[0, a] - goal) / (p[0, a] - p[0, b])
    return p[1, a] * (1 - f) + p[1, b] * f


def limits(S, key):
    """The keeper's three, for marks without a warning."""
    f = lambda r: [m for m in r["lists"][key]["marks"] if not m[1]]
    a = S.per(lambda r: (len(f(r)), sum(m[3] for m in f(r))))
    right = ratio(a[1], a[0])
    T = S.per(lambda r: (len(r["tornadoes"]), sum(t[2] and not w for t, (_, w) in zip(r["lists"][key]["tornadoes"], r["tornadoes"]))))
    new = ratio(T[1], T[0])
    out = {"right of 100": say(right), "1": bool(right[0] >= 15 and pct(right[1:])[0] >= 10)}
    there = np.array([r["there"] for r in S.res], float)[:, None]
    W, wins = S.W * there, []
    day = lambda g: np.array([g(r) for r in S.res], float).T
    mine = day(lambda r: (len(f(r)), sum(m[3] for m in f(r)))) @ W
    for s in ("probtor", "probtor_listed"):
        p = np.stack([r["probtor"][s] for r in S.res], 2) @ W  # marks and right ones x threshold x draw
        other = np.array([at_as_many(p[..., j], mine[0, j]) for j in range(W.shape[1])])
        d = ratio(mine[1] - other, mine[0])
        out[f"right of 100 more than {J.NAMES[s]}"] = say(d, 1, 0.5) + " (99%)"
        if s == "probtor_listed":  # the keeper's; the other one is shown
            wins.append(bool(np.isfinite(d[0]) and np.isfinite(d[1:]).mean() > 0.99 and pct(d[1:], 0.5)[0] > 0))
    out |= {"2": all(wins), "of 100 tornadoes only such a mark before touchdown": say(new, 1), "their number": S.plain(lambda r: sum(t[2] and not w for t, (_, w) in zip(r["lists"][key]["tornadoes"], r["tornadoes"]))), "3": bool(new[0] >= 3)}
    out["all three"] = out["1"] and out["2"] and out["3"]
    return out, float(new[0])


LONGEST = 120


def boxes(r, key):
    """Minutes since the issue x (with a mark: warnings, touchdowns; still without: warnings, touchdowns), and the simple four boxes."""
    n, s = np.zeros((4, LONGEST)), np.zeros(4)
    for at, y, _ in r["lists"][key]["warnings"]:
        for z in range(min(len(y), LONGEST)):
            if z == at:
                n[:2, z] += 1, y[z]
                break
            n[2:, z] += 1, y[z]
        s += (1, y[at], 0, 0) if at >= 0 else (0, 0, 1, y[0])
    return n, s


def part_b(S, key):
    b = [boxes(r, key) for r in S.res]
    n, s = np.stack([x[0] for x in b], 2) @ S.W, np.stack([x[1] for x in b], 1) @ S.W
    ok = (n[0] > 0) & (n[2] > 0)
    with np.errstate(all="ignore"):
        a, p = np.where(ok, n[0], 0), np.where(ok, n[3] / n[2], 0)
        share, rest = 100 * np.where(ok, n[1], 0).sum(0) / a.sum(0), 100 * (a * p).sum(0) / a.sum(0)
        times, simple = share / rest, (s[1] / s[0]) / (s[3] / s[2])
    plain = np.array([x[1] for x, k in zip(b, S.keep) if k]).sum(0).astype(int)
    return {"four boxes, numbers": f"with a mark {plain[1]} of {plain[0]} had a touchdown, without {plain[3]} of {plain[2]}", "simple, times": say(simple, 2), "fair, with a mark": say(share), "fair, without": say(rest), "fair, times": say(times, 2), "at 1.5 or more": bool(pct(times[1:])[0] >= 1.5), "middle": round(float(times[0]), 2), "a tornado on the ground at the issue": S.plain(lambda r: sum(x[2] for x in r["lists"][key]["warnings"]))}


def part_c(S, key):
    def f(r, big=False):
        n = np.zeros(7)
        for (has, ahead, _, strong, first), (ef2, w) in zip(r["lists"][key]["tornadoes"], r["tornadoes"]):
            if big and not ef2:
                continue
            low = has and not strong
            n += (1, w, not w and strong, not w and low, not w and not strong and not low, not w and low and ahead >= 300, w and low and first > 0)
        return n

    t, big = S.per(f), S.per(lambda r: f(r, True))
    x = lambda r: [m for m in r["lists"][key]["marks"] if m[7]]
    e = S.per(lambda r: (len(x(r)), sum(not m[3] for m in x(r)), sum(not m[1] for m in x(r)), sum(not m[1] and not m[3] for m in x(r))))
    n = S.W.sum(0)
    first = [t[4] / 60 for r, k in zip(S.res, S.keep) if k for t, (_, w) in zip(r["lists"][key]["tornadoes"], r["tornadoes"]) if w and t[0] and not t[3] and t[4] > 0]
    row = [say(ratio(t[i], t[0])) for i in (1, 2, 3, 4, 5, 6)]
    row[5] += f", middle {np.median(first):.0f} min" if first else ""
    return row + [say(e[0] / n, 1), say(ratio(e[1], e[0])), say(ratio(e[1], t[3], 1)), say(e[2] / n, 1), say(ratio(e[3], t[3], 1)), say(ratio(big[3], big[0])), S.plain(lambda r: f(r)[3]), S.plain(lambda r: f(r, True)[3])]


def lines(head, body):
    return "\n".join(["| " + " | ".join(head) + " |", "|---" * len(head) + "|", *("| " + " | ".join(map(str, r)) + " |" for r in body)])


def truth(work, days):
    """Tornadoes and warnings that began on a named day; the rest is dropped here."""
    keep, day = set(days), J.prepare.proof_draw.day_of
    tor = [x for x in J.prepare.tornadoes(work) if x["day"] in keep]
    war = [w for w in J.prepare.warnings(work) if day(w["t0"]) in keep]
    return tor, war


def gather(work, t, lev, days, tor, war):
    by = {v: dict(tuple(q.groupby("day"))) for v, q in t.items()}
    todo, there = [], []
    for d in days:
        b = J.prepare.run.begins(d)
        near = lambda x: x["t1"] > b - 7200 and x["t0"] < b + 93600
        said = pd.read_parquet(f"{work}/said/{d}.parquet")
        there.append(json.load(open(f"{work}/said/{d}.json"))["probsevere_there"] >= 0.9)
        prob = {s: said[said.source == s] for s in ("probtor", "probtor_listed")}
        todo.append((d, {v: (by[v].get(d, t[v][:0]), lev[v]) for v in t}, prob, [x for x in tor if near(x)], [w for w in war if near(w)], days))
    with Pool(4) as p:
        res = p.map(one_day, todo, chunksize=2)
    return [r | {"there": x} for r, x in zip(res, there)]


def report(days, res, w, lev):
    n = collections.Counter({d: len(r["tornadoes"]) for d, r in zip(days, res)})
    three = {d for d, _ in n.most_common(3)}
    even = dict.fromkeys(days, 1.0)
    views = {"weighted to ordinary days (decides)": Sums(days, res, w), "weighted, without the three days with the most tornadoes": Sums(days, res, w, three), "every day once": Sums(days, res, even)}
    print(f"{len(days)} days, {sum(n.values())} tornadoes in the hours that count, EF2 and stronger {sum(e for r in res for e, _ in r['tornadoes'])}; with a warning before touchdown {sum(b for r in res for _, b in r['tornadoes'])}; days with ProbSevere {sum(r['there'] for r in res)}")
    print("Left out at the edges to days that aren't named: tornadoes, warnings", np.sum([r["edge"] for r in res], 0).tolist(), "marks", {f"{v}, {k}": sum(r["lists"][v, k]["edge"] for r in res) for v in lev for k in lev[v]})
    for name, S in views.items():
        print(f"\n# {name}\n\n## A. The keeper's three limits, marks without a warning\n")
        best, body, head = {}, [], None
        for v in lev:
            for k in lev[v]:
                x, new = limits(S, (v, k))
                head = ["list", "level", *x]
                body.append([v, STAR(k), *("yes" if y is True else "no" if y is False else y for y in x.values())])
                if x["all three"] and k in LOW:
                    best[v, k] = new
        print(lines(head, body))
        print("\n* " + "; ".join(FROM.values()))
        print("\nMeets all three:", max(best, key=best.get) if best else "none")
        for v in lev:
            for k in lev[v]:
                print(f"\n### {v}, {k} ({lev[v][k]})\n" + (f"\n{FROM[k]}.\n" if k in FROM else ""))
                print(lines(["marks", "number", "a day", "right of 100", "touchdown still to come", "EF2+", "a warning follows within 30 min", "a warning follows or right"], part_a(S, (v, k))))
        print("\n## B. Warnings with and without our mark\n")
        b = {(v, k): part_b(S, (v, k)) for v in lev for k in lev[v]}
        print(lines(["list", "level", *next(iter(b.values()))], [[key[0], STAR(key[1]), *x.values()] for key, x in b.items()]))
        print("\nDecides:", *DECIDES, b[DECIDES]["at 1.5 or more"] if DECIDES in b else "")
        print("\n## C. Of 100 tornadoes\n")
        print(lines(["list", "level", "a warning before touchdown", "no warning, a strong mark", "neither, a low mark", "nothing", "low mark 5 min or more before", "warned, but the low mark came first and no strong one", "more marks a day", "of 100 of them without a tornado", "such marks for each tornado of the low mark", "more marks a day without a warning", "such without a tornado for each", "EF2+: neither, a low mark", "tornadoes", "EF2+"], [[v, STAR(k), *part_c(S, (v, k))] for v in lev for k in LOW if k in lev[v]]))


def count(work, one, two, out, skill=True):
    days = named()
    assert len(days) == 232
    lev = json.load(open(os.path.join(HERE, "eye-levels.json")))
    lev = {v: lev[v] for v in ("version 1", "version 2")}
    t = tables(one, two, days)
    os.makedirs(out, exist_ok=True)
    assert not os.listdir(out), "there is a count in that folder already"
    if not skill:  # each day gets another named day's marks, at the same hours
        r = np.random.default_rng(7).permutation(len(days))
        to = {days[a]: days[b] for a, b in zip(r, np.roll(r, 1))}
        go = {a: J.prepare.run.begins(b) - J.prepare.run.begins(a) for a, b in to.items()}
        t = {v: q.assign(t=q.t + q.day.map(go), day=q.day.map(to)) for v, q in t.items()}
    w = pd.read_csv(os.path.join(HERE, "eye-weights.csv"), dtype={0: str})
    w = dict(zip(w.iloc[:, 0], w.iloc[:, -1].astype(float)))
    assert set(w) == set(days)
    tor, war = truth(work, days)
    res = gather(work, t, lev, days, tor, war)
    pd.to_pickle((days, res, w, lev), f"{out}/days.pkl")
    report(days, res, w, lev)


if __name__ == "__main__":
    {"levels": levels, "count": count, "noskill": lambda *a: count(*a, skill=False)}[sys.argv[1]](*sys.argv[2:])
