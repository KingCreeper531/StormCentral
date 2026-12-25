"""Quiet blocks, within the hour: is today's picture better there? quiet.py <set> <results> <train results> <method,method,...>

The first method is today's picture. A quiet block (5 x 5 degrees) has echo of
20 dBZ or more on less than half a percent of its covered cells at the start.
"""
import sys
from reach import *

SIZE, STEP = 250, 12  # score.py: BLOCK, POINT

def quiet_points(R):
    """{start: which points lie in quiet blocks}"""
    y, x = (np.minimum((np.arange(n) * STEP + STEP // 2) // SIZE, k) for n, k in ((146, 6), (292, 13)))
    return {s: m[np.ix_(y, x)] for s, m in R.mask("quiet").items()}

def masked(R, name, t, where):
    out = np.zeros((len(R.days), 2, 1001))
    for (i, h), r in R.tab[name].items():
        m = R.meta[i, h]
        if (m["arrive"] == 255).all((1, 2)).any(): continue
        ok = (m["start"] < 2 * t) & (m["arrive"] != 255).all(0) & where[i, h]
        came = (m["arrive"] >= 2 * t).any(0)
        u = r[f"reach_{t}"] if f"reach_{t}" in r else r[f"arrive_{t}"].any(0) * 1000
        out[i] += [np.bincount(u[ok], minlength=1001), np.bincount(u[ok & came], minlength=1001)]
    return out

if __name__ == "__main__":
    which, folder, train, names = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4].split(",")
    R, T = Results(which, folder, names), Results("train", train, names); where, there = quiet_points(R), quiet_points(T)
    for t in (20, 35):
        err = {}
        print(f"\n{t} dBZ within the hour, quiet blocks only")
        for n in names:
            h = masked(R, n, t, where); own = masked(T, n, t, there).sum(0)
            # Today's picture gets the percentages of quiet blocks, which is kind to it; the others keep those of the whole country.
            p = isotonic_regression(own[1] / np.maximum(own[0], 1), weights=np.maximum(own[0], 1e-6)).x if n == names[0] else table_from(T, n, t)
            err[n] = np.stack([(h[:, 1] * (1 - p) ** 2 + (h[:, 0] - h[:, 1]) * p ** 2).sum(1), h[:, 0].sum(1)], 1)
            up = np.cumsum(h[..., ::-1], -1)[..., ::-1]; seen = h[:, 1].sum(1)
            if n == names[0]: cuts = {"yes": 1000}; made = up[:, 0, 1000].sum()
            else: cuts = {"from 50 %": int(np.searchsorted(p, .5)), "from 30 %": int(np.searchsorted(p, .3)), "from 15 %": int(np.searchsorted(p, .15)), "as often as today's picture": 1 + int(np.argmin(np.abs(up[:, 0, 1:].sum(0) - made)))}
            for w, c in cuts.items():
                x = np.stack([up[:, 1, min(c, 1000)], up[:, 0, min(c, 1000)], seen], 1); print(f"  {n}, {w}: caught {show(R.value(pod, x))}, false {show(R.value(far, x))}, CSI {show(R.value(csi, x))}")
            if n != names[0]:
                b = np.digitize(p, STEPS) - 1; row = []
                for j in range(1, len(STEPS) - 1):
                    k = b == j; two = h[:, :, k].sum((0, 2))
                    if two[0] >= 50: row.append(f"{100 * (h[:, 0, k] * p[k]).sum() / two[0]:.0f}->{100 * two[1] / two[0]:.0f} ({two[0]:.0f})")
                print("  said -> came:", ", ".join(row))
        for n in names[1:]: print(f"  Brier skill of {n} against {names[0]}: " + show(R.value(lambda a, b: 100 * (1 - a[0] / b[0]), err[n], err[names[0]]), 1) + " %")
