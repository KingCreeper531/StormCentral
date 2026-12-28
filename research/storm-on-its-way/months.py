"""The three cities' winter months again, with the notification's limit (PLAN.md).
python months.py <folder> <folder of the first count> get | hrrr | count "<limit>"     needs <first>/city/notified.json from today.py"""
import io
import os
import re
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pandas as pd

import importlib.util

HERE = os.path.dirname(os.path.abspath(__file__))
F, G, what = sys.argv[1:4]
N = pd.read_json(f"{G}/city/notified.json")
N = N[N.every == 15].reset_index(drop=True)
N["t"] = pd.to_datetime(N.now, unit="ms")
N["m"] = (N.now - N.now.min()) / 60000
N["end"] = [m + max(s["eta"] for s in x) + 30 for m, x in zip(N.m, N.storms)]
ZERO = pd.to_datetime(N.now.min(), unit="ms")
CITY = {0: (42.36, -71.06), 1: (42.89, -78.88), 2: (47.61, -122.33)}

spec = importlib.util.spec_from_file_location("first", os.path.join(HERE, "../storm-over-you/get.py"))
first = importlib.util.module_from_spec(spec)
spec.loader.exec_module(first)
if what == "hrrr":
    with ThreadPoolExecutor(4) as p:
        list(p.map(lambda t: first.hrrr(F, dict(t=str(t))), sorted(set(N.t.dt.round("h")))))
    print("temperatures done")
elif what == "get":
    import h5py
    os.makedirs(f"{F}/months", exist_ok=True)
    jobs = []
    for west, q in N.groupby(N.i == 2):
        spans = []
        for a, b in sorted(zip(q.m - 15, q.end)):
            if spans and a <= spans[-1][1]:
                spans[-1][1] = max(spans[-1][1], b)
            else:
                spans.append([a, b])
        for a, b in spans:
            jobs += [(west, h, a, b) for h in pd.date_range((ZERO + pd.Timedelta(minutes=a)).floor("h"), ZERO + pd.Timedelta(minutes=b), freq="h")]
    print(len(jobs), "hours of files", flush=True)

    def go(j):
        west, h, a, b = j
        p = f"{F}/months/{'west' if west else 'east'}-{h:%Y%m%d%H}-{int(a)}.npz"
        if os.path.exists(p):
            return
        base, got, n = f"https://noaa-{'goes17' if west else 'goes16'}.s3.amazonaws.com", [], 0
        for key in re.findall(r"<Key>([^<]+)", first.ask(f"{base}/?list-type=2&prefix=GLM-L2-LCFA/{h:%Y/%j/%H}/").decode()):
            m = (pd.to_datetime(re.search(r"_s(\d{13})", key)[1], format="%Y%j%H%M%S") - ZERO).total_seconds() / 60
            if not a <= m <= b:
                continue
            try:
                with h5py.File(io.BytesIO(first.ask(f"{base}/{key}")), "r") as f:
                    la, lo, q = f["flash_lat"][:], f["flash_lon"][:], f["flash_quality_flag"][:]
            except OSError:
                continue
            n += 1
            k = (q == 0) & (la > 37) & (la < 53)
            got.append(np.column_stack([la[k], lo[k], np.full(k.sum(), m)]))
        np.savez_compressed(p, f=np.vstack(got) if got else np.zeros((0, 3)), files=n, want=(min(b, (h - ZERO).total_seconds() / 60 + 60) - max(a, (h - ZERO).total_seconds() / 60)) * 3)
    with ThreadPoolExecutor(4) as p:
        list(p.map(go, jobs))
    print("months done")
else:
    spec = importlib.util.spec_from_file_location("way_judge", os.path.join(HERE, "judge.py"))
    J = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(J)
    import glob
    fl, short = {}, 0
    for w in ("east", "west"):
        z = [np.load(p) for p in glob.glob(f"{F}/months/{w}-*.npz")]
        short += sum(float(x["files"]) < 0.8 * float(x["want"]) - 3 for x in z)
        f = np.vstack([x["f"] for x in z])
        fl[w] = f[np.argsort(f[:, 0])]
    print("hours with too few satellite files:", short)
    rows, ent = [], []
    for n, r in N.iterrows():
        la, lo = CITY[r.i]
        f = fl["west" if r.i == 2 else "east"]
        e = [x for s in r.storms for x in s["entries"]]
        rows.append(dict(kind="told", day=str(r.t.date()), block=r.place, place=r.i, named=False, lat=la, lon=lo, m=r.m, end=r.end, t=r.t, again=False, lit=J.flash(f, la, lo, r.m - 15, r.end, J.MILE10), storm10=any(J.flash(f, x[0], x[1], r.m - 15, r.m, J.MILE10) for x in e),
                         storm20=any(J.flash(f, x[0], x[1], r.m - 15, r.m, J.MILE20) for x in e), before=False, temp=np.nan, zero=np.nan))
        ent += [(n, *x) for x in e]
    c, e = pd.DataFrame(rows), pd.DataFrame(ent, columns=["n", *J.E]).astype(float).astype(dict(n=int))
    w = J.over.warnings(G, (2021, 2022))
    e["warned"] = J.warned(w, c.t.to_numpy()[e.n], e.lat, e.lon)
    c["warned"] = J.warned(w, c.t, c.lat, c.lon)
    c["always"] = c.warned | e.groupby("n").warned.any().reindex(c.index).fillna(False) | ((e.tvs > 0) | (e.meso.fillna(0) >= 5) | (e.hail.fillna(0) >= 0.5) | (e.posh.fillna(0) >= 30)).groupby(e.n).any().reindex(c.index).fillna(True)
    c["real"], c["stays"], c["twice"], c["month"] = c.lit | c.warned, J.stays(c, e, sys.argv[4]), J.twice(c, e), c.t.dt.strftime("%Y-%m")
    c["city"] = N.place
    for t, ix in c.groupby(c.t.dt.round("h")).groups.items():
        c.loc[ix, "temp"], _ = J.ground(f"{F}/hrrr/{t:%Y%m%d%H}.grib2", c.lat[ix].to_numpy(), c.lon[ix].to_numpy())
    # As the app has it: nothing is held back below 50 F.
    c["app"] = c.stays | (c.temp < 50) | c.temp.isna()
    def most(q):
        """The longest row of notifications each of which is the same storm as one before it."""
        best = run = 1
        for again in q.sort_values("t").twice:
            run = run + 1 if again else 1
            best = max(best, run)
        return best
    for city, q in c.groupby("city"):
        print(f"{city}: {len(q)} in six months, {len(q) / 6:.1f} a month, real (lightning near or warned) {int(q.real.sum())}; the same storm again {int(q.twice.sum())}, on {q.day[q.twice].nunique()} days; most for one storm {most(q)}")
        print(f"   below 50 F: {int((q.temp < 50).sum())}, real of those {int((q.real & (q.temp < 50)).sum())}")
        for name, k in (("the limit at all temperatures (not used)", q.stays), ("as the app has it, nothing held back below 50 F", q.app)):
            s = q[k]
            print(f"   {name}: {len(s)}, {len(s) / 6:.1f} a month, on {s.day.nunique()} instead of {q.day.nunique()} days, real {int(s.real.sum())}; real ones lost {int((q.real & ~k).sum())}; by month", k.groupby(q.month).sum().to_dict())
        # A notification without a sound (proposed on December 28): what the limit would have held back in the cold.
        soft, rings, shown, last = q[~q.stays & (q.temp < 50)].sort_values("t"), 0, 0, None
        for n, r in soft.iterrows():
            if last is None or r.t - last >= pd.Timedelta(hours=3):
                shown, last = shown + 1, r.t
        print(f"   without a sound: {len(soft)}, {len(soft) / 6:.1f} a month, on {soft.day.nunique()} days; with one at most in three hours {shown}, {shown / 6:.1f} a month; ringing as today {len(q) - len(soft)}, {(len(q) - len(soft)) / 6:.1f} a month")
        f = fl["west" if q.place.iloc[0] == 2 else "east"]
        for n, r in soft[soft.real].iterrows():
            x = e[e.n == n]
            # Its later looks, every 15 minutes until it's here: a flash within 20 miles of where its track has it by then.
            later = None
            for k in range(1, int((r.end - 30 - r.m) // 15) + 1):
                for v in x.itertuples():
                    km, a = (v.kt or 0) * 1.852 * k / 4, np.radians((v.frm or 0) + 180)
                    la = v.lat + km * np.cos(a) / 111.195
                    if later is None and v.kt == v.kt and J.flash(f, la, v.lon + km * np.sin(a) / 111.195 / np.cos(np.radians(la)), r.m + 15 * k - 15, r.m + 15 * k, J.MILE20):
                        later = 15 * k
            g = f[J.over.R.far(r.lat, r.lon, f[:, 0], f[:, 1]) <= J.MILE10] if hasattr(J.over, "R") else f[J.far(r.lat, r.lon, f[:, 0], f[:, 1]) <= J.MILE10]
            g = g[(g[:, 2] >= r.m - 15) & (g[:, 2] <= r.end)]
            print(f"      a real one among them: {r.t:%Y-%m-%d %H:%M} UTC, {r.temp:.0f} F, liquid {x.vil.max():.0f}, here in {r.end - 30 - r.m:.0f} min; {len(g)} flashes within 10 miles, the first {(g[:, 2].min() - r.m) if len(g) else float('nan'):.0f} min after the notification; the storm itself would ring at a later look: {'after ' + str(later) + ' min' if later else 'no'}")
