"""From the members' fields to the inputs of RULES.md, for one run and day ahead: x[point, input] and their names."""
import numpy as np
from scipy.ndimage import uniform_filter
from get import NAMES

I = {n: i for i, n in enumerate(NAMES)}
TIMES = ("18", "00", "06")
#: The inputs of version A: the climate comes as the first.
SUM = ["near sqrt cape", "near cin", "near shear500", "near srh", "near pwat", "near q2", "near lapse", "near sqrt rain", "near sqrt capeshear"]
ONE = ["near sqrt capeshear"]


def inputs(v, on):
    """v: member x field x time x lat x lon, as get.py writes it; on: which points of the box are land."""
    v = np.nan_to_num(v.astype("f4"))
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
