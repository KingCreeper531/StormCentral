"""Step 2: smoke episodes from the smoke maps alone, then the draw of open and closed days (fixed seed).
Episode: days with at least 3% of the region (29-49N, 105-72W) under >= 30 mg/m2 of smoke; gaps up to 2 days stay inside.
A spell longer than 14 days is cut at its thinnest smoke (first version without the cut: one unit of 75 days in 2021 held 17
of all 45 smoke area-days, so the split was drawn anew; only smoke had been looked at). "spell" keeps the uncut one.
The other days are cut into stretches of about 10. A third of the units is open, two thirds closed; episodes are
drawn within groups of three neighbors in size, so big ones don't all end on one side."""
import csv, numpy as np, datetime as dt
from common import *

z = np.load(WORK + "/smokemaps.npz")
D = [dt.date.fromisoformat(d) for d in z["days"]]
lat, lon = block_ll()
reg = (lat > 29) & (lat < 49) & (lon > -105) & (lon < -72)
f = (z["col"][:, reg] >= 30).mean(1)
unit, kind, last, n = [None] * len(D), {}, None, 0
for i, x in enumerate(f):
    if x >= .03:
        if last is not None and (D[i] - D[last]).days <= 3:
            for k in range(last + 1, i + 1):
                unit[k] = unit[last]
        else:
            n += 1
            unit[i] = f"S{n:02d}"
            kind[unit[i]] = "smoke"
        last = i
spell = list(unit)


def cut(w):
    """Splits a run of day numbers until no piece is over 14 days, at the day with the least smoke, pieces of 5+ days."""
    if len(w) <= 14:
        return [w]
    k = w[5] + int(np.argmin(f[w[5]:w[-1] - 3]))
    return cut([x for x in w if x < k]) + cut([x for x in w if x >= k])


kind = {}
for s in sorted({s for s in spell if s}):
    P = cut([i for i, x in enumerate(spell) if x == s])
    for q, w in enumerate(P):
        for k in w:
            unit[k] = s + (chr(97 + q) if len(P) > 1 else "")
        kind[unit[w[0]]] = "smoke"
i = c = 0
while i < len(D):
    if unit[i] is None:
        j = i
        while j < len(D) and unit[j] is None and D[j].year == D[i].year:
            j += 1
        for part in np.array_split(np.arange(i, j), max(1, round((j - i) / 10))):
            c += 1
            for k in part:
                unit[k] = f"C{c:02d}"
            kind[f"C{c:02d}"] = "clean"
        i = j
    else:
        i += 1
unit = np.array(unit)
size = {u: f[unit == u].sum() for u in kind}
rng = np.random.default_rng(20261224)
openu = set()
for k in ("smoke", "clean"):
    U = sorted([u for u in kind if kind[u] == k], key=lambda u: -size[u] if k == "smoke" else u)
    for a in range(0, len(U), 3):
        g = U[a:a + 3]
        openu.add(g[rng.integers(3)] if len(g) == 3 else None if rng.random() > len(g) / 3 else g[rng.integers(len(g))])
with open("days.csv", "w") as h:
    w = csv.writer(h, lineterminator="\n")
    w.writerow(["day", "unit", "spell", "part", "smoke_area_share"])
    for d, u, s, x in zip(D, unit, spell, f):
        w.writerow([d, u, s or u, "open" if u in openu else "closed", f"{x:.3f}"])
for u in sorted((u for u in kind if kind[u] == "smoke"), key=lambda u: -size[u]):
    w = np.where(unit == u)[0]
    print(u, D[w[0]], len(w), "days, area-days", round(size[u], 2), "open" if u in openu else "closed")
print("days open", sum(u in openu for u in unit), "of", len(D), "; smoke units", sum(k == "smoke" for k in kind.values()), "clean", c)
