"""From the members' fields to the inputs of RULES.md, for one run and day ahead: x[point, input] and their names."""
import numpy as np
from scipy.ndimage import uniform_filter
from get import NAMES

I = {n: i for i, n in enumerate(NAMES)}
TIMES = ("18", "00", "06")
#: The inputs of version A: the climate comes as the first.
SUM = ["near sqrt cape", "near cin", "near shear500", "near srh", "near pwat", "near q2", "near lapse", "near sqrt rain", "near sqrt capeshear"]
ONE = ["near sqrt capeshear"]


#: What a value can be, in the units get.py keeps. NOAA's files hold a few broken maps (helicity of minus 4 billion in one member) and single points with impossible values.
CAN_BE = {"cape": (0, 9000), "cin": (-1500, 100), "srh": (-1000, 2000), "pwat": (0, 100), "t2": (200, 330), "q2": (0, 40), "u10": (-70, 70), "v10": (-70, 70),
          "msl": (-1300, 900), "u850": (-100, 100), "v850": (-100, 100), "u500": (-130, 130), "v500": (-130, 130), "t700": (210, 310), "t500": (200, 290), "rain": (0, 500)}
#: These can really be the same everywhere (0 on a cold or dry night): only broken if every other member has a value beyond this somewhere.
CLEAR = {"cape": 500, "cin": 50, "rain": 5}


def clean(v):
    """A map with more than 1 in 100 values that can't be (or that isn't there), or with the same value everywhere, is replaced by the mean of the other members, single values are cut to
    the limit. Fewer than three good members: an error, never a zero. -> the maps, how many were replaced"""
    v, broken = v.astype("f4"), 0
    for n, i in I.items():
        lo, hi = CAN_BE[n]
        a = v[:, i]
        bad = (~((a >= lo - 1) & (a <= hi + 1))).mean((2, 3)) > 0.01  # member x time
        flat = np.ptp(np.nan_to_num(a), (2, 3)) == 0
        if n in CLEAR:
            high = np.abs(np.nan_to_num(a)).max((2, 3)) > CLEAR[n]
            flat &= np.array([[np.delete(high[:, t], m).all() for t in range(a.shape[1])] for m in range(len(a))])
        bad |= flat
        for t in range(a.shape[1]):
            if bad[:, t].sum() > 2: raise ValueError(f"{n} at {TIMES[t]}: only {(~bad[:, t]).sum()} good members")
            if bad[:, t].any():
                a[bad[:, t], t] = np.clip(np.nan_to_num(a[~bad[:, t], t]), lo, hi).mean(0)
                broken += int(bad[:, t].sum())
        v[:, i] = np.clip(np.nan_to_num(a), lo, hi)
    return v, broken


def inputs(v, on):
    """v: member x field x time x lat x lon, as get.py writes it; on: which points of the box are land."""
    v, _ = clean(v)
    f = {n: v[:, i] for n, i in I.items()}
    f["shear500"] = np.hypot(f["u500"] - f["u10"], f["v500"] - f["v10"])
    f["shear850"] = np.hypot(f["u850"] - f["u10"], f["v850"] - f["v10"])
    f["lapse"] = f["t700"] - f["t500"]
    f["capeshear"] = f["cape"] * f["shear500"]
    out, names = [], []

    def add(name, a):
        out.append(a.ravel()[on])
        names.append(name)

    near = lambda a, n=3: uniform_filter(a, n, mode="nearest")
    for n, a in f.items():
        for t, h in enumerate(TIMES): add(f"{n} {h}", a[:, t].mean(0))
    # The day in one number for each member, then their mean, their spread, and the mean of the points around.
    day = {n: (f[n].max(1) if n in ("cape", "capeshear", "srh") else f[n].sum(1) if n == "rain" else f[n].mean(1)) for n in ("cape", "cin", "srh", "pwat", "q2", "msl", "shear500", "shear850", "lapse", "capeshear", "rain")}
    for n in ("cape", "capeshear", "rain"): day["sqrt " + n] = np.sqrt(np.maximum(day.pop(n), 0))
    for n, a in day.items():
        m = a.mean(0)
        add(f"spread {n}", a.std(0))
        add(f"near {n}", near(m))
        add(f"wide {n}", near(m, 9))
    for name, a in (
        ("storms", (f["cape"] > 1000) & (f["shear500"] > 15)),
        ("strong", (f["capeshear"] > 30000)),
        ("strong with rain", (f["capeshear"] > 20000) & (f["rain"] > 1)),
    ):
        share = a.any(1).mean(0).astype("f4")
        add(f"members {name}", share)
        add(f"near members {name}", near(share))
        add(f"wide members {name}", near(share, 9))
    return np.stack(out, 1).astype("f4"), names
