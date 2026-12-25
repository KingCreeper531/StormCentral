"""Add up the counts of score.py: report.py <set> <results folder> <method,method> [first method is compared with the rest]"""
import os, sys
import numpy as np
from days import SETS
from methods import SCORED, THRESHOLDS

RNG_SEED, DRAWS = 1, 2000
REGIONS = ("West", "Rockies and High Plains", "South Plains", "Midwest", "Southeast", "Northeast")

def region_map():
    """A region for each 250 x 250 block (5 degrees), by its middle."""
    out = np.full((7, 14), -1)
    for y in range(7):
        for x in range(14):
            lat, lon = 55 - 5 * y - 2.5, -130 + 5 * x + 2.5
            if lon < -115: r = 0
            elif lon < -100: r = 1
            elif lon < -90 and lat < 37.5: r = 2
            elif lon < -80 and lat >= 37.5: r = 3
            elif lat < 37.5: r = 4
            else: r = 5
            out[y, x] = r
    return out

class Results:
    def __init__(self, which, folder, names):
        self.days, self.names = SETS[which], names
        self.tab, self.meta = {n: {} for n in names}, {}
        for i, d in enumerate(self.days):
            for h in range(23):
                fs = [f"{folder}/{d}_{h:02}_{n}.npz" for n in names]
                if not all(map(os.path.exists, fs)): continue  # the same starts for all methods
                self.meta[i, h] = dict(np.load(f"{folder}/{d}_{h:02}_truth.npz"))
                for n, f in zip(names, fs): self.tab[n][i, h] = dict(np.load(f))
        rng = np.random.default_rng(RNG_SEED)
        have = sorted({i for i, _ in self.meta})
        self.weights = np.stack([np.bincount(rng.choice(have, len(have)), minlength=len(self.days)) for _ in range(DRAWS)])
        self.masks = {}

    def mask(self, group):
        """{start: which blocks belong to the group}"""
        if group in self.masks: return self.masks[group]
        reg, out = region_map(), {}
        for (i, h), m in self.meta.items():
            month, some = int(self.days[i][4:6]), m["cover"] > 0
            if group == "all": k = some
            elif group in REGIONS: k = reg == REGIONS.index(group)
            elif group in ("winter", "spring", "summer", "fall"): k = some & (("winter", "spring", "summer", "fall").index(group) == month % 12 // 3)
            elif group == "quiet": k = some & (m["rain"] < 0.005 * np.maximum(m["cover"], 1))
            elif group == "line": k = m["line"] > 0
            elif group == "rotating": k = m["rot"] > 0
            elif group == "popup": k = (month in (6, 7, 8)) & (h >= 16 or h < 1) & (m["cells"] >= 5) & (m["longest"] <= 60)
            out[i, h] = np.broadcast_to(k, (7, 14))
        self.masks[group] = out
        return out

    def by_day(self, name, key, group="all"):
        """Counts per day: (days, ...)"""
        out = None
        for s, r in self.tab[name].items():
            if key not in r: continue
            v = r[key] * self.mask(group)[s] if r[key].shape[-2:] == (7, 14) else r[key]
            v = v.sum((-2, -1), dtype=np.float64)
            if out is None: out = np.zeros((len(self.days), *v.shape))
            out[s[0]] += v
        return out if out is not None else np.zeros((len(self.days), 3))

    def value(self, f, *tables):
        """The score of all days, and of each drawing of days."""
        return f(*[t.sum(0) for t in tables]), f(*[np.moveaxis(np.tensordot(self.weights, t, 1), 0, -1) for t in tables])

def csi(t): return t[0] / np.maximum(t[1] + t[2] - t[0], 1e-9)
def pod(t): return t[0] / np.maximum(t[2], 1e-9)
def far(t): return 1 - t[0] / np.maximum(t[1], 1e-9)
def bias(t): return t[1] / np.maximum(t[2], 1e-9)
def fss(j): return lambda t: 1 - t[j][0] / np.maximum(t[j][1], 1e-9)
def span(x): return np.nanpercentile(x, [2.5, 97.5])
def show(v, d=3): return f"{v[0]:.{d}f} ({span(v[1])[0]:.{d}f} to {span(v[1])[1]:.{d}f})"

def table(R, score, key, leads=SCORED, thresholds=THRESHOLDS, group="all"):
    for t in thresholds:
        for n in R.names:
            print(f"| {t} dBZ | {n} | " + " | ".join(show(R.value(score, R.by_day(n, key.format(l, t), group))) for l in leads) + " |")

def change(R, name, lead):
    """Growing and dying blocks: CSI, and area forecast / observed."""
    out = {}
    for kind in ("growing", "steady", "dying"):
        t = np.zeros((len(R.days), 3))
        for (i, h), r in R.tab[name].items():
            if f"change_{lead}_35" not in r: continue
            a = r[f"change_{lead}_35"].astype(np.float64)
            k = (a[2] >= 1.5 * a[3]) & (a[2] > 0) if kind == "growing" else (a[2] <= a[3] * 2 / 3) & (a[3] > 0) if kind == "dying" else (a[2] < 1.5 * a[3]) & (a[2] > a[3] * 2 / 3)
            t[i] += (a[:3] * k).sum((1, 2))
        out[kind] = t
    return out

def arrival(R, name, t):
    """Per day: points caught, forecast, hit, minutes off, within 10 minutes."""
    out = np.zeros((len(R.days), 5))
    for (i, h), r in R.tab[name].items():
        m = R.meta[i, h]
        if f"arrive_{t}" not in r or (m["arrive"] == 255).all((1, 2)).any(): continue
        ok = (m["start"] < 2 * t) & (m["arrive"] != 255).all(0)
        o, f = (m["arrive"] >= 2 * t), r[f"arrive_{t}"]
        oy, fy = o.any(0) & ok, f.any(0) & ok
        off = np.abs(o.argmax(0) - f.argmax(0)) * 10
        b = oy & fy
        out[i] += [b.sum(), fy.sum(), oy.sum(), off[b].sum(), (off[b] <= 10).sum()]
    return out

if __name__ == "__main__":
    which, folder, names = sys.argv[1:4]
    R = Results(which, folder, names.split(","))
    print(f"{len({i for i, _ in R.meta})} days, {len(R.meta)} starts\n")
    head = "| | | " + " | ".join(f"{45 if l == 44 else l} min" for l in SCORED) + " |\n|" + " --- |" * (len(SCORED) + 2)
    for title, f in (("CSI", csi), ("Hit rate", pod), ("False alarm share", far), ("Bias", bias)):
        print(f"\n**{title}**\n\n{head}"); table(R, f, "hits_{}_{}")
    for j, km in enumerate((2, 10, 40)):
        print(f"\n**FSS, {km} km**\n\n{head}"); table(R, fss(j), "fss_{}_{}")
    print(f"\n**New storms, 35 dBZ: hit rate**\n\n{head}"); table(R, pod, "new_{}_{}", thresholds=(35,))
    print(f"\n**New storms, 35 dBZ: false alarm share**\n\n{head}"); table(R, far, "new_{}_{}", thresholds=(35,))
    for kind in ("growing", "dying"):
        for title, f in (("CSI", csi), ("area forecast / observed", bias)):
            print(f"\n**{kind}, 35 dBZ: {title}**\n\n{head}")
            for n in R.names: print(f"| 35 dBZ | {n} | " + " | ".join(show(R.value(f, change(R, n, l)[kind])) for l in SCORED) + " |")
    print("\n**Arrival at a point within the hour**\n\n| | | hit rate | false alarm share | mean error, min | within 10 min |\n| --- | --- | --- | --- | --- | --- |")
    for t in (20, 35):
        for n in R.names:
            a = arrival(R, n, t)
            print(f"| {t} dBZ | {n} | " + " | ".join((show(R.value(pod, a)), show(R.value(far, a)), show(R.value(lambda x: x[3] / np.maximum(x[0], 1), a), 1), show(R.value(lambda x: x[4] / np.maximum(x[0], 1), a)))) + " |")
    print("\n**CSI by group**\n\n| | | 20 dBZ, 30 min | 20 dBZ, 60 min | 35 dBZ, 30 min | 35 dBZ, 60 min |\n| --- | --- | --- | --- | --- | --- |")
    for g in ("winter", "spring", "summer", "fall", *REGIONS, "quiet", "line", "rotating", "popup"):
        for n in R.names:
            print(f"| {g} | {n} | " + " | ".join(show(R.value(csi, R.by_day(n, f"hits_{l}_{t}", g))) for t in (20, 35) for l in (30, 60)) + " |")
    print("\n**First method minus the others, CSI, same drawn days**\n")
    a = R.names[0]
    for n in R.names[1:]:
        for t in THRESHOLDS:
            row = []
            for l in SCORED:
                x, y = R.value(csi, R.by_day(a, f"hits_{l}_{t}")), R.value(csi, R.by_day(n, f"hits_{l}_{t}"))
                row.append(show((x[0] - y[0], x[1] - y[1])))
            print(f"| {t} dBZ | {a} - {n} | " + " | ".join(row) + " |")
