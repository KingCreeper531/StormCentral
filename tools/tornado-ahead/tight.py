"""
The tightness gate (TIGHT.md).

  python tight.py power <folder>    what these rows can show at all, with made-up sizes; the real ones aren't read
  python tight.py count <folder>    once
"""
import sys

import warnings

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

import base as B

warnings.filterwarnings("ignore", category=FutureWarning)
J = B.J
NEAR, KEY = 0.2, ["day", "storm", "t"]
lab = lambda x: np.log(x / (1 - x))
BASE = ["first_", "ptor_", "vrot", "shear", "lvrot", "lshear", "cc", "rise", "km", "A", "none_before"]


def rows(folder, size):
    m = pd.read_parquet(f"{folder}/moments.parquet").reset_index(names="n")
    s = pd.read_parquet(f"{folder}/scans.parquet")
    for k in range(3):
        m = m.merge(s[s.look == k][["n", "end", "vrot", "shear", "wide", "cc"]].add_suffix(f"_{k}").rename(columns={f"n_{k}": "n"}), on="n", how="left", validate="one_to_one")
    m = m.merge(pd.read_parquet(f"{folder}/a.parquet"), on=KEY, how="left", validate="one_to_one")
    ok = m.wide_0.notna() & (m.vrot_0 > 0) & (m.end_0 + 55 <= m.t)
    print(f"{len(m)} marks, {ok.sum()} with a fitted rotation in time; without A's score {m.A[ok].isna().sum()}")
    m = m[ok].reset_index(drop=True)
    before = np.where(m.wide_2.notna(), 2, np.where(m.wide_1.notna(), 1, 0))
    then = lambda c: np.select([before == 2, before == 1], [m[f"{c}_2"], m[f"{c}_1"]], np.nan)
    m = m.assign(first_=lab(m["first"]), ptor_=np.log1p(m.probtor10.fillna(0)), vrot=m.vrot_0, shear=m.shear_0, lvrot=np.log(m.vrot_0), lshear=np.log(np.maximum(m.shear_0, 0.5)), cc=m.cc_0, rise=np.nan_to_num(m.vrot_0 - then("vrot")), none_before=(before == 0) * 1.0)
    m = m.assign(cc=m.cc.fillna(m.cc.median()), A=m.A.fillna(m.A.median()))
    if size:
        m = m.assign(wide=m.wide_0, tighter=np.nan_to_num(m.wide_0 - then("wide")))
    y = B.labelled(m.drop(columns=["n"]))[[*KEY, "y"]]
    # Is a tornado still to come among those it is right about? The keeper's kinds, as in gain.py.
    m = m.merge(y, on=KEY, how="left", validate="one_to_one")
    assert m.y.notna().all()
    tor = B.prepare.tornadoes(B.WORK)
    kind = []
    for r in m.itertuples():
        near = [x for x in tor if x["t1"] > r.t - 7200 and x["t0"] < r.t + 7200] if r.y != 0 else []
        got = [near[k] for k in J.right([[v] for v in (r.t, r.lat, r.lon, r.east, r.north)], 0, J.path(near))] if near else []
        kind.append("wrong" if r.y == 0 else "to come" if any(x["t0"] >= r.t for x in got) else "on ground" if any(x["t1"] >= r.t for x in got) else "over")
    m["kind"], m["right"] = kind, (m.y != 0).to_numpy()
    days = sorted(open(f"{B.DATA}/older-days.txt").read().split())
    total = pd.Series([x["day"] for x in tor]).value_counts()
    big = sorted(days, key=lambda d: -total.get(d, 0))[:3]
    return m, days, big


def folds(m, names):
    x = m[names].to_numpy(float)
    x = np.clip((x - x.mean(0)) / np.maximum(x.std(0), 1e-9), -5, 5)
    y, f, out, w = m.right.to_numpy(int), m.day.map(B.fold).to_numpy(), np.zeros(len(m)), []
    for k in range(5):
        learn = m.day.map(lambda d: B.apart(d, k)).to_numpy(bool)
        r = LogisticRegression(C=1.0, max_iter=2000).fit(x[learn], y[learn])
        out[f == k] = r.decision_function(x[f == k])
        w.append(r.coef_[0])
    return out, np.array(w)


def draws(days, n=10000):
    J.DRAWS = n
    return J.draws(days)


def pairs(m, base, score, days, w, yes=None, near=NEAR, less=True, km=None):
    """Won pairs of 100 among those with nearly the same base, less what the base itself wins in the same pairs; the draws of days too."""
    at = {d: i for i, d in enumerate(days)}
    yes = m.right.to_numpy() if yes is None else yes
    a, b = np.flatnonzero(yes), np.flatnonzero(~m.right.to_numpy())
    use = np.abs(base[a][:, None] - base[b][None]) <= near
    if km is not None:
        use &= np.abs(m.km.to_numpy()[a][:, None] - m.km.to_numpy()[b][None]) <= km
    i, j = np.nonzero(use)
    won = lambda s: (s[a[i]] > s[b[j]]) + 0.5 * (s[a[i]] == s[b[j]])
    win = won(score) - (won(base) if less else 0)
    d = m.day.map(at).to_numpy()
    used = np.unique(np.r_[d[a], d[b]])
    pos = np.full(len(days), -1)
    pos[used] = np.arange(len(used))
    G, N = np.zeros((len(used),) * 2), np.zeros((len(used),) * 2)
    np.add.at(G, (pos[d[a[i]]], pos[d[b[j]]]), win)
    np.add.at(N, (pos[d[a[i]]], pos[d[b[j]]]), 1)
    v = w[used]
    many = 100 * ((v * (G @ v)).sum(0)) / np.maximum((v * (N @ v)).sum(0), 1e-9)
    return 100 * win.mean(), many, len(i)


def say(name, r):
    v = np.percentile(r[1], [0.25, 5, 95, 99.75])
    print(f"  {name:42s} {r[0]:+.1f}   90% {v[1]:.1f} to {v[2]:.1f}   99.5% {v[0]:.1f} to {v[3]:.1f}   ({r[2]} pairs)")
    return r[0], v


def power(folder):
    m, days, big = rows(folder, False)
    base, _ = folds(m, BASE)
    a, b = base[m.right], base[~m.right]
    print(f"right {m.right.sum()} of {len(m)}, kinds {m.kind.value_counts().to_dict()}; three biggest {big}")
    print(f"the stand-in wins {100 * (a[:, None] > b).mean():.1f} of 100 of all pairs, the first chance alone {100 * (m.first_[m.right].to_numpy()[:, None] > m.first_[~m.right].to_numpy()).mean():.1f}")
    r, w = np.random.default_rng(3), draws(days, 2000)
    day = pd.factorize(m.day)[0]
    for shift in (0, 0.1, 0.2, 0.3, 0.4, 0.5):
        got, low, wide = [], [], []
        for _ in range(100):
            # A made-up size: a tenth belongs to the day, the rest to the mark; `shift` in standard deviations.
            z = 0.1**0.5 * r.normal(size=day.max() + 1)[day] + 0.9**0.5 * r.normal(size=len(m)) - shift * m.right
            q = m.assign(wide=z, tighter=r.normal(size=len(m)))
            new, c = folds(q, [*BASE, "wide", "tighter"])
            one, many, _ = pairs(m, base, new, days, w)
            got.append(one)
            low.append(np.percentile(many, 0.25) > 0 and (c[:, -2] < 0).all())
            wide.append(one - np.percentile(many, 0.25))
        print(f"  tighter by {shift} standard deviations: difference {np.mean(got):+.1f} (90 of 100 between {np.percentile(got, 5):.1f} and {np.percentile(got, 95):.1f}), range reaches {np.mean(wide):.1f} below, passes points 1 and 4 in {np.sum(low)} of 100", flush=True)


def count(folder):
    m, days, big = rows(folder, True)
    w = draws(days)
    base, _ = folds(m, BASE)
    new, c = folds(m, [*BASE, "wide", "tighter"])
    print(f"right {m.right.sum()} of {len(m)}, kinds {m.kind.value_counts().to_dict()}; three biggest {big}")
    print("weights in each fold, size:", c[:, -2].round(2), " change of size:", c[:, -1].round(2))
    one = say("THE NUMBER", pairs(m, base, new, days, w))
    keep = ~m.day.isin(big).to_numpy()
    rest = say("without the three biggest days", pairs(m[keep].reset_index(drop=True), base[keep], new[keep], days, w))
    come = say("right only if a tornado is still to come", pairs(m, base, new, days, w, (m.kind == "to come").to_numpy()))
    met = {"99.5% range above 0": one[1][0] > 0, "without the three biggest days above 0": rest[0] > 0, "to come above 0": come[0] > 0, "smaller is more dangerous in every fold": bool((c[:, -2] < 0).all())}
    for k, v in met.items():
        print("  met   " if v else "  MISSED", k)
    print("GATE", "PASSED" if all(met.values()) else "NOT PASSED")
    print("\n--- shown beside it, decides nothing")
    say("size alone, smaller, same base", pairs(m, base, -m.wide.to_numpy(), days, w, less=False))
    say("size alone, smaller, all pairs", pairs(m, base, -m.wide.to_numpy(), days, w, near=1e9, less=False))
    say("getting smaller, same base", pairs(m, base, -m.tighter.to_numpy(), days, w, less=False))
    for lo, hi in ((0, 50), (50, 100), (100, 150)):
        k = ((m.km > lo) & (m.km <= hi)).to_numpy()
        say(f"radar {lo} to {hi} km", pairs(m[k].reset_index(drop=True), base[k], new[k], days, w))
    for k in ("on ground", "over"):
        say(f"right only if {k}", pairs(m, base, new, days, w, (m.kind == k).to_numpy()))
    say("only pairs at a similar distance (25 km)", pairs(m, base, new, days, w, km=25))
    print("  won in all, not as a difference:")
    say("same base, stand-in", pairs(m, base, base, days, w, less=False))
    say("same base, with the size", pairs(m, base, new, days, w, less=False))
    say("all pairs, stand-in", pairs(m, base, base, days, w, near=1e9, less=False))
    say("all pairs, with the size", pairs(m, base, new, days, w, near=1e9, less=False))


if __name__ == "__main__":
    {"power": power, "count": count}[sys.argv[1]](sys.argv[2])
