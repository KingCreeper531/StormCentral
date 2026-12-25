#!/usr/bin/env python3
"""
Does a new number tell places with a tornado ahead from others at the same chance?

  python gate.py <tornado-tables folder> <list of days> <folder of the new numbers> [name, default: column]
  python gate.py <tornado-tables folder> <list of days> try        made-up numbers in place of the new one: what the gate can see

Of 100 pairs, in how many has the place with a tornado the higher value (equal: half). Rules: ROUNDS.md, round 15.
"""
import glob, os, sys

import numpy as np
import pandas as pd

LEAST, WIDTH, KM = 0.01, 0.1, (60, 120)
MARKS = float(os.environ.get("MARKS", 0.11))  # half the level at 4 marks a day
DRAWS = int(os.environ.get("DRAWS", 10000))


def places(tables, days):
    q = pd.concat([pd.read_parquet(f, filters=[("blend", ">=", LEAST)]) for f in sorted(glob.glob(f"{tables}/open-days/places-*.parquet"))], ignore_index=True)
    q["day"] = q.day.astype(str)
    q = q[q.day.isin(days)]
    y = (q.right & q.minutes_to_it.between(3, 30)).to_numpy()
    q = q.assign(y=y)[y | ~q.right.to_numpy(bool)].reset_index(drop=True)
    p = q.blend.clip(1e-4, 0.999)
    q["bin"] = np.floor(np.log(p / (1 - p)) / WIDTH).astype(int) * 10 + np.digitize(q.radar_km, KM)
    # Every tornado counts once, however many rows it has: they are told apart by day and the minute it begins.
    begins = np.round((q.time + 60 * q.minutes_to_it) / 60).where(q.y, -1)
    q["w"] = np.where(q.y, 1 / q.groupby(["day", begins]).day.transform("size"), 1.0)
    q["block"] = pd.to_datetime(q.day).map(lambda d: d.toordinal() // 5)
    return q


class Pairs:
    def __init__(self, q, name, same=False):
        q = q[q[name].notna()]
        s = q.groupby(["day", "bin"] if same else ["bin"]).ngroup().to_numpy()
        v = q[name].to_numpy(float)
        o = np.lexsort((v, s))
        s, v = s[o], v[o]
        self.y, self.w = q.y.to_numpy()[o], q.w.to_numpy(float)[o]
        self.blocks, self.who = np.unique(q.block.to_numpy()[o], return_inverse=True)
        self.tie = np.cumsum(np.r_[True, (s[1:] != s[:-1]) | (v[1:] != v[:-1])]) - 1
        self.of = s[np.flatnonzero(np.r_[True, self.tie[1:] != self.tie[:-1]])]

    def won(self, times=None):
        w = self.w if times is None else self.w * times[self.who]
        a, b = np.bincount(self.tie, w * self.y), np.bincount(self.tie, w * ~self.y)
        n = np.bincount(self.of, b)
        below = np.cumsum(b) - b - np.r_[0, np.cumsum(n)[:-1]][self.of]
        ok = n[self.of] > 0
        return 100 * (a * (below + b / 2) / np.maximum(n[self.of], 1e-9))[ok].sum() / a[ok].sum()

    def draws(self, n=DRAWS):
        r, k = np.random.default_rng(0), len(self.blocks)
        return np.array([self.won(np.bincount(r.integers(0, k, k), minlength=k).astype(float)) for _ in range(n)])


def say(q, name, title, same=False, n=DRAWS):
    p = Pairs(q, name, same)
    d = p.draws(n)
    a, (l99, l90, h90, h99) = p.won(), np.nanpercentile(d, [0.5, 5, 95, 99.5])
    t = q[q.y & q[name].notna()]
    print(f"{title:42s} {a:5.1f}  99% [{l99:4.1f} to {h99:4.1f}]  90% [{l90:4.1f} to {h90:4.1f}]  {t.w.sum():.0f} tornadoes on {t.day.nunique()} days", flush=True)
    return a, l99


if __name__ == "__main__":
    tables, days, folder = sys.argv[1:4]
    days = set(open(days).read().split())
    q = places(tables, days)
    big = q[q.y].groupby("day").w.sum().sort_values(ascending=False).index[:3]
    print(len(days), "days,", int(q.y.sum()), "rows with a tornado ahead,", int((~q.y).sum()), "without; three biggest days", *big)
    print("the chance itself, in the same pairs (50: the steps are narrow enough):")
    say(q, "blend", "  all pairs", n=1000)
    say(q, "blend", "  pairs of the same day", True, n=1000)
    high = q.blend >= MARKS
    say(q[high], "blend", f"  chance of {MARKS} or more", n=1000)
    if folder == "try":
        r = np.random.default_rng(1)
        for more in (0, 0.1, 0.2, 0.3, 0.5):
            # Half of it belongs to the storm's 20 minutes, half to the row; a third of the places have nothing at all.
            key = pd.factorize(q.day + q.track.astype(str) + (q.time // 1200).astype(int).astype(str))[0]
            v = (r.normal(size=key.max() + 1)[key] + r.normal(size=len(q))) / 2**0.5 + more * q.y
            q["made"] = np.maximum(v, -0.43)
            say(q, "made", f"made up, {more} deviations higher", n=1000)
        sys.exit()
    name = sys.argv[4] if len(sys.argv) > 4 else "column"
    have = {f[-18:-8]: f for f in glob.glob(f"{folder}/*.parquet")}
    if days - set(have):
        sys.exit(f"{len(days - set(have))} days aren't there yet; nothing is counted on a part of them")
    new = pd.concat([pd.read_parquet(have[d]).assign(day=d) for d in sorted(days)], ignore_index=True)
    q = q.merge(new, on=["day", "row"], how="left", validate="1:1")
    q["change"] = q.column - q.column_old
    seen = [100 * np.average(q[name].notna()[k], weights=q.w[k]) for k in (q.y, ~q.y)]
    print("with a number: %.0f of 100 with a tornado ahead, %.0f of 100 others" % tuple(seen))
    a, low = say(q, name, "THE NUMBER: all pairs")
    b, _ = say(q[~q.day.isin(big)], name, "without the three biggest days")
    c, _ = say(q, name, "pairs of the same day", True)
    ok = {"55 or more": a >= 55, "99% range above 50": low > 50, "53 or more without the biggest days": b >= 53, "52 or more on the same day": c >= 52, "a number for 70 of 100": seen[0] >= 70}
    print("PASSED" if all(ok.values()) else "NOT PASSED", ok)
    d, _ = say(q[q.blend >= MARKS], name, f"near the marks: chance of {MARKS} or more")
    print("    under 52 there: the keeper is told before any of the 205 days is used" if d < 52 else "    52 or more there")
    print("\nShown, deciding nothing:")
    say(q[~q.y | (q.minutes_to_it >= 10)], name, "10 minutes or more ahead")
    for k, t in enumerate(("radar under 60 km", "60 to 120 km", "farther")):
        say(q[np.digitize(q.radar_km, KM) == k], name, t)
    say(q, "change", "change over 10 minutes")
