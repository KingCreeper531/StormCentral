"""python test_count.py [draws]: made-up tornadoes. Night is put among strong ones, winter and far radars, which differ by themselves; what's added for night has to come out, and 0 when nothing is."""
import sys

import numpy as np
import pandas as pd

import count as C

C.DRAWS = 400


def make(effect, seed, n=9000):
    r = np.random.default_rng(seed)
    days = pd.date_range("2009-01-01", periods=900, freq="4D")
    d = r.integers(0, 900, n)
    part = r.choice(C.PARTS, n, p=[0.47, 0.33, 0.11, 0.09])
    night = np.isin(part, ["late", "after"])
    ef = np.where(r.random(n) < np.where(night, 0.6, 0.35), r.integers(1, 5, n), 0)
    lon = np.where(night, r.uniform(-95, -78, n), r.uniform(-105, -80, n))
    km = r.uniform(5, 160, n) + 20 * night
    z = -0.2 + 0.5 * ef - 0.008 * km + 0.03 * (lon + 90) + 0.5 * r.standard_normal(900)[d]
    q = 1 / (1 + np.exp(-(z + effect * night)))
    lead = np.where(r.random(n) < q, r.integers(5, 40, n) * 60.0, np.where(r.random(n) < 0.3, 120.0, np.nan))
    a = pd.DataFrame(dict(t=days[d].astype("int64") / 1e9 + r.integers(0, 86400, n), day=days[d].strftime("%Y-%m-%d"), lat=35.0, lon=lon, ef=ef, deaths=(r.random(n) < 0.01 * (1 + ef) * np.where(night, 2, 1)) * 1, km=km, part=part, lead=lead, late=np.nan, lead2=lead, lead_join=lead, lead_off=lead, alive=True, noticed=r.random(n) < 0.5, tvs=r.random(n) < 0.1))
    t = 100 * (1 / (1 + np.exp(-(z + effect))) - 1 / (1 + np.exp(-z)))[night].mean()
    return a, t


for effect in (0.0, -0.5):
    a, true = make(effect, 3)
    p = C.prepare(a)
    W = C.draws(p.block.max() + 1)
    x = C.equal(p, "min5", W)
    plain = 100 * (p.min5[p.night].mean() - p.min5[p.part == "day"].mean())
    print(f"put in {true:+.1f}, plain difference {plain:+.1f}, held equal {x['number']:+.1f} [{x['low']:+.1f} to {x['high']:+.1f}]; without a model {C.matched(p, 'min5', W)[1]}")
    assert x["low"] < true < x["high"] and (effect == 0) == (x["p"] > 0.05)
o = C.run(a)
assert 1.3 < o[3]["number"] < 2.9 and o["2a"]["low"] < 0 < o["2a"]["high"]
C.verdict(o, o)
print("fine")
