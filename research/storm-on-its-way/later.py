"""Silent first, then a ring: how many real ones below 50 F never ring (PLAN.md).   python later.py <folder> <folder of the first count> <later.mjs>"""
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
from multiprocessing import Pool

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "../storm-over-you"))
spec = importlib.util.spec_from_file_location("way_judge", os.path.join(HERE, "judge.py"))
J = importlib.util.module_from_spec(spec)
spec.loader.exec_module(J)
LIMIT, STEP = "liquid 10 or flash 20 miles from the storm", 5


def silent(entries, flash, warned):
    """Whether one storm comes without a sound, by all its entries. `flash` and `warned`: whether any entry has one near, or the place or an entry is warned."""
    if flash or warned or not entries:
        return False
    v = lambda x, i: x[i] if x[i] is not None else 0
    return all(x[4] is not None and x[4] < 10 and v(x, 6) < 30 and v(x, 7) < 0.5 and v(x, 8) < 5 and not x[9] for x in entries)


def ring(looks, offsets, due, mine=None):
    """Minutes after the silent one until it rings, or None. looks: {offset: [(ids, silent)]}; `mine`: only a storm with one of these names."""
    for o in offsets:
        if o >= due:
            return None
        if any(not quiet and (mine is None or mine & set(ids)) for ids, quiet in looks.get(o, [])):
            return o
    return None


def schedules(due, rng):
    sleepy, t = [], 0
    while t < due:
        t += int(rng.choice([20, 25, 30]))
        sleepy.append(t)
    # At 0: beside the silent one another storm may ring at once.
    return {"every 15 minutes": range(0, 91, 15), "20 to 30 minutes": [0, *sleepy], "every 5 minutes": range(0, 91, 5)}


def block(a):
    import replay as R
    F, G, app, rows, year = a
    R.F = G
    r0 = rows[0]
    t0, day = pd.Timestamp(r0["block"]), pd.Timestamp(r0["day"])
    d, w = R.ATTR(r0["day"]), J.over.warnings(G, (year,) if year == 2026 else (2021, 2022))
    f = np.load(f"{F}/glm/{t0:%Y%m%d%H%M}.npz")["f"]
    f = f[np.argsort(f[:, 0])]
    at = {}
    for k, r in enumerate(rows):
        for o in range(0, max(1, int(r["eta"])), STEP):  # one that is due now has its own look alone
            at.setdefault(r["m"] + o, []).append((k, o))
    looks, keys = [], sorted(at)
    for m in keys:
        x = t0 + pd.Timedelta(minutes=m)
        q = d[(d.valid <= x - pd.Timedelta(minutes=R.LATE)) & (d.valid > x - pd.Timedelta(minutes=45))]
        q = q[q.valid == q.groupby("nexrad").valid.transform("max")]
        looks.append(dict(now=int((x - pd.Timestamp("1970-01-01")).total_seconds() * 1000), rows=q.assign(valid=q.valid.dt.strftime("%Y-%m-%dT%H:%M:%SZ")).to_dict("records"), places=[[rows[k]["lat"], rows[k]["lon"]] for k, _ in at[m]]))
    with tempfile.TemporaryDirectory() as t:
        json.dump(looks, open(f"{t}/i", "w"), default=str)
        subprocess.run(["node", app, f"{t}/i", f"{t}/o"], check=True)
        out = json.load(open(f"{t}/o"))
    seen, spots = [{} for _ in rows], []
    for m, places in zip(keys, out):
        for (k, o), storms in zip(at[m], places):
            for s in storms:
                spots += [(m, x[0], x[1]) for x in [[rows[k]["lat"], rows[k]["lon"]], *s["entries"]]]
    t = pd.Series([t0 + pd.Timedelta(minutes=x[0]) for x in spots])
    hit = iter(J.warned(w, t, pd.Series([x[1] for x in spots]), pd.Series([x[2] for x in spots])) if spots else [])
    for m, places in zip(keys, out):
        for (k, o), storms in zip(at[m], places):
            seen[k][o] = []
            for s in storms:
                warned = any([bool(next(hit)) for _ in range(1 + len(s["entries"]))])
                flash = any(J.flash(f, x[0], x[1], m - 15, m, J.MILE20) for x in s["entries"])
                seen[k][o].append((s["ids"], silent(s["entries"], flash, warned), s["entries"]))
    res = []
    for k, r in enumerate(rows):
        # Which of them the silent one was about: the storm with the same entry at that look.
        mine = {i for ids, _, e in seen[k][0] for i in ids if any(abs(x[0] - r["la0"]) < 1e-6 and abs(x[1] - r["lo0"]) < 1e-6 for x in e)}
        l = {o: [(ids, q) for ids, q, _ in v] for o, v in seen[k].items()}
        for name, offs in schedules(r["eta"], np.random.default_rng([20261229, r["n"]])).items():
            res.append(dict(n=r["n"], looks=name, found=bool(mine), any=ring(l, offs, r["eta"]), same=ring(l, offs, r["eta"], mine), late=(t0 + pd.Timedelta(minutes=r["m"] + r["eta"])) > day + pd.Timedelta(days=1)))
    return res


if __name__ == "__main__":
    F, G, APP = sys.argv[1:4]
    allrows = []
    for half in ("learn", "test"):
        c, e = pd.read_pickle(f"{F}/cases-{half}.pkl")[:2]
        c["real"] = c.lit | c.thunder.fillna(0).astype(bool) | c.report | c.warning
        q, f = J.part(c, e, (c.kind == "told") & c.whole & (c.temp < 50))
        q = q.reset_index(drop=True)
        q["half"], q["rings"] = half, J.stays(q, f, LIMIT)
        one = f.groupby("n").first()
        q["la0"], q["lo0"] = one.lat.reindex(q.index), one.lon.reindex(q.index)
        allrows.append(q)
    q = pd.concat(allrows, ignore_index=True)
    q["n"] = range(len(q))
    s = q[~q.rings]
    cols = ["n", "day", "block", "m", "eta", "lat", "lon", "la0", "lo0"]
    jobs = [(F, G, APP, g[cols].to_dict("records"), int(str(b)[:4])) for b, g in s.groupby("block")]
    with Pool(4) as p:
        r = pd.DataFrame([x for y in p.imap_unordered(block, jobs) for x in y])
    pd.to_pickle((q, r), f"{F}/later.pkl")
    print(f"below 50 F: {len(q)} notifications, {int(q.real.sum())} real; without a sound at first {len(s)}, {int(s.real.sum())} real; storm not found again at its own look: {int((~r[r.looks == 'every 15 minutes'].found).sum())}")
    fine = True
    for name, x in r.groupby("looks"):
        x = x.set_index("n")
        z = q.assign(late=x.late.reindex(q.index).eq(True))
        print(f"\n{name.upper()}   (due after midnight, left out: {int(z.late.sum())}, real {int((z.late & z.real).sum())})")
        z = z[~z.late]
        for how in ("any", "same"):
            when = x[how].reindex(z.index).astype(float)
            never = ~z.rings & when.isna()
            for title, k, top in (("2021/22", (z.half == "learn") & ~z.named, 10), ("2026", (z.half == "test") & ~z.named, 10), ("named days", z.named, 15)):
                D = J.Days(z.day[k])
                v = D.share(never[k], z.real[k])
                print(f"  {'any storm rings' if how == 'any' else 'only the same'}, {title}: real {int((z.real & k).sum())}, never ring {int((z.real & k & never).sum())}, of 100 {J.say(v)}; false {int((~z.real & k).sum())}, never ring {int((~z.real & k & never).sum())}")
                if how == "any" and name != "every 5 minutes":
                    fine &= v[0] <= top
            lead = (z.eta - when)[z.real & ~z.rings & when.notna()]
            print(f"    silent at first and rung later, real: {len(lead)}, minutes before due: middle {lead.median():.0f}, 10 or more at {int((lead >= 10).sum())}")
            if how == "any" and name != "every 5 minutes":
                fine &= bool(len(lead)) and (lead >= 10).mean() >= 0.5
    print("\nHOLDS" if fine else "\nDOESN'T HOLD")
