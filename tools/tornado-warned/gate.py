"""
The gate's number (PLAN.md): at the same chance of the join's line and the same distance, in how many of 100 pairs is the score higher for the place with a tornado to come?

  python gate.py power <gate folder>       made-up scores on the real rows: what the gate can see
  python gate.py growth <gate folder>      the simple opponent alone, needs growth.parquet
  python gate.py count <gate folder>       needs scores.parquet (day, id, t, warned network "W", old network "A", "control")
"""
import sys

import numpy as np
import pandas as pd

WIDTH, KM, HALF, DRAWS = 0.1, (60, 120), 0.25, 10_000


class Pairs:
    """A yes against the no rows of the same step of the line (0.1 in the logit) and range of distance. Every tornado weighs the same, and every no place and half hour."""

    def __init__(self, q, same_day=False, third=None):
        y = (q.y == 1).to_numpy()
        self.q, self.y = q, y
        step = np.floor(np.log(q.line / (1 - q.line)).to_numpy() / WIDTH).astype(int) * 10 + np.digitize(q.km, KM)
        self.group = pd.factorize(q.day.to_numpy() + "/" + step.astype(str).astype(object) if same_day else step)[0]
        if third is not None:
            step = step * 10 + np.asarray(third)
            self.group = pd.factorize(step)[0]
        key = np.where(y, "t" + q.who.astype(str), q.day + "/" + q.id.astype(str) + "/" + (q.t // 1800).astype(int).astype(str))
        self.w = 1 / pd.Series(key).groupby(key).transform("size").to_numpy()
        self.block = np.unique(pd.to_datetime(q.day).map(lambda d: d.toordinal() // 5), return_inverse=True)[1]
        self.n = self.block.max() + 1
        self.times = np.random.default_rng(1).multinomial(self.n, np.full(self.n, 1 / self.n), DRAWS).T.astype(np.float32)

    def __call__(self, score):
        """The number, and its draws."""
        s, up, of = np.asarray(score, float), 0.0, 0.0
        times = np.c_[np.ones(self.n, np.float32), self.times]
        for g in np.unique(self.group[self.y]):
            i, j = np.flatnonzero((self.group == g) & self.y), np.flatnonzero((self.group == g) & ~self.y)
            if not len(j):
                continue
            j = j[np.argsort(s[j], kind="stable")]
            add = np.zeros((len(j), self.n), np.float32)
            add[np.arange(len(j)), self.block[j]] = self.w[j]
            run = np.r_[np.zeros((1, times.shape[1]), np.float32), np.cumsum(add @ times, 0)]
            a, b = np.searchsorted(s[j], s[i], "left"), np.searchsorted(s[j], s[i], "right")
            v = self.w[i][:, None] * times[self.block[i]] * (run[-1] > 0)
            up = up + (v * (run[a] + run[b]) / 2 / np.maximum(run[-1], 1e-9)).sum(0)
            of = of + v.sum(0)
        z = 100 * up / np.maximum(of, 1e-9)
        return float(z[0]), z[1:]


def text(r):
    v = np.nanpercentile(r[1], [0.5, 5, 95, 99.5])
    return f"{r[0]:5.1f}  90% [{v[1]:.1f} to {v[2]:.1f}]  99% [{v[0]:.1f} to {v[3]:.1f}]"


def load(folder, scores=True):
    m = pd.read_parquet(f"{folder}/moments.parquet")
    a = m.merge(pd.read_parquet(f"{folder}/truth.parquet"), on=["day", "id", "t"], validate="1:1")
    if scores:
        a = a.merge(pd.read_parquet(f"{folder}/scores.parquet"), on=["day", "id", "t"], validate="1:1")
    return a[a.y != -1].reset_index(drop=True)


def big(q):
    return list(q[q.y == 1].groupby("day").who.nunique().sort_values(ascending=False).index[:3])


def say(title, q, names, same_day=False, third=None):
    p = Pairs(q, same_day, third)
    print(f"\n{title}: {q[q.y == 1].who.nunique()} tornadoes on {q[q.y == 1].day.nunique()} days, {int((q.y == 0).sum())} no rows")
    r = {n: p(q[n]) for n in names}
    for n in names:
        print(f"  {n:8s}", text(r[n]))
    for a in ("line", "A", "growth"):
        for b in ("W", "growth"):
            if a in r and b in r and a != b and (b == "W" or a == "line"):
                r[b, a] = r[b][0] - r[a][0], r[b][1] - r[a][1]
                print(f"  {b} minus {a}", text(r[b, a]))
    return r


def power(folder):
    q = load(folder, False)
    q = q[(q.line >= HALF) & q.four].reset_index(drop=True)
    r = np.random.default_rng(2)
    small = ~q.day.isin(big(q)).to_numpy()
    parts = [np.ones(len(q), bool), small, q.warned.to_numpy(), ~q.warned.to_numpy()]
    P, line = [Pairs(q[k].reset_index(drop=True)) for k in parts], q.line.to_numpy()
    L = [p(line[k]) for p, k in zip(P, parts)]
    print("the line itself:", "; ".join(f"{t} {text(x)}" for t, x in zip(("all", "without the biggest days", "warned", "unwarned"), L)))
    storm = pd.factorize(q.day + "/" + q.id.astype(str))[0]
    y = (q.y == 1).to_numpy()
    for lead in (0, 0.1, 0.18, 0.25, 0.35, 0.5):
        x, ok = [], []
        for _ in range(30):
            # Half of a score belongs to the storm, half to the moment. The others have a small lead of their own (0.1).
            z = [(r.normal(size=storm.max() + 1)[storm] + r.normal(size=len(q))) / 2**0.5 + v * y for v in (lead, 0.1, 0.1)]
            g = [p(z[0][k]) for p, k in zip(P, parts)]
            low = np.percentile(g[0][1] - L[0][1], 0.5)
            others = max(P[0](v)[0] for v in z[1:])
            x.append((g[0][0], g[0][0] - L[0][0] - low))
            ok.append(low > 0 and np.percentile(g[0][1], 0.5) > 50 and g[1][0] > L[1][0] and g[0][0] > others and all(g[k][0] > max(50, L[k][0]) for k in (2, 3)))
        x = np.array(x)
        print(f"  lead {lead}: number {np.median(x[:, 0]):.1f}, the 99% range against the line reaches {np.median(x[:, 1]):.1f} below; passes {np.mean(ok) * 100:.0f} of 100", flush=True)


def judge(q, name, others):
    """The rule for one number: the line has to be beaten with the 99% range, the others in the middle; warned and unwarned places each above 50 and above the line."""
    names = [name, *others]
    cut = lambda k: q[k].reset_index(drop=True)
    days = big(q)
    one = say(f"THE NUMBER, line from {HALF}", q, names)
    two = say("without " + ", ".join(days), cut(~q.day.isin(days)), names)
    war, free = say("warned places alone", cut(q.warned), names), say("unwarned places alone", cut(~q.warned), names)
    met = {"above the line, 99% range": np.percentile(one[name, "line"][1], 0.5) > 0, "above the line without the three biggest days": two[name, "line"][0] > 0}
    if name == "W":
        met["its own 99% range above 50"] = np.percentile(one[name][1], 0.5) > 50
        met |= {f"above {o} in the middle": one["W", o][0] > 0 for o in ("A", "growth")}
    for t, r in (("warned", war), ("unwarned", free)):
        met[f"{t} places: above 50 and above the line"] = r[name][0] > 50 and r[name, "line"][0] > 0
    print()
    for k, v in met.items():
        print("met   " if v else "MISSED", k)
    print("GATE", name, "PASSED" if all(met.values()) else "NOT PASSED")


def simple(folder):
    """The opponent alone, before any network is scored."""
    a = load(folder, False).merge(pd.read_parquet(f"{folder}/growth.parquet"), on=["day", "id", "t"], validate="1:1")
    judge(a[a.line >= HALF].reset_index(drop=True), "growth", ["line"])


def count(folder):
    a = load(folder)
    ok = a[["W", "A", "growth"]].notna().all(axis=1)
    print(f"{int(ok.sum())} of {len(a)} rows have all numbers; yes {ok[a.y == 1].mean() * 100:.0f} of 100, no {ok[a.y == 0].mean() * 100:.0f} of 100")
    a = a[ok].reset_index(drop=True)
    q, names = a[a.line >= HALF].reset_index(drop=True), ["W", "A", "growth", "control", "line"]
    cut = lambda k: q[k].reset_index(drop=True)
    judge(q, "W", names[1:])
    print("\n--- shown beside it, decides nothing")
    judge(q, "growth", ["line"])
    say("tornado 10 minutes or more ahead", cut((q.y == 0) | (q.ahead >= 10)), names)
    for k, t in enumerate(("radar under 60 km", "60 to 120 km", "farther")):
        say(t, cut(np.digitize(q.km, KM) == k), names)
    third = pd.qcut(q.control, 3, labels=False)
    say("only pairs in the same third of the control", q, names, third=third)
    for k in range(3):
        say(f"the control's third {k + 1}", cut(third == k), names)
    say("pairs of the same day", q, names, True)
    say("line from 0.2", a, names)


if __name__ == "__main__":
    {"power": power, "growth": simple, "count": count}[sys.argv[1]](sys.argv[2])
