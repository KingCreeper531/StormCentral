"""
How often does the radar contradict the tornado record we learn from (ANSWER-KEY.md)? Only days of `teach`; nothing is learned.

  python answer_key.py test
  python answer_key.py count <tools of radar-only> <looks: ro-half2> <rows-half-2.parquet> <work with events/> <base.py of tornado-ahead>     once, after the keeper's yes
"""
import bisect
import importlib.util
import json
import math
import os
import sys

import numpy as np
import pandas as pd

KM = 111.195
NEAR_RADAR, TOGETHER, GAP_S, EARLY_S = 100, 10, 720, 300
BEHIND, RIGHT = 5.0, 3.7  # km, tornado-proof/judge.py


def off(la, lo, lb, lob):
    return math.hypot((la - lb) * KM, (lo - lob) * KM * math.cos(math.radians(la)))


def moved(la, lo, e, n, s):
    return la + n * s / 1000 / KM, lo + e * s / 1000 / (KM * math.cos(math.radians(la)))


def middle(site, az, km, e, n):
    """The table gives the way to the storm list's place; rotations and debris are measured from where the tornado usually is."""
    la = site[0] + km * math.cos(math.radians(az)) / KM
    lo = site[1] + km * math.sin(math.radians(az)) / (KM * math.cos(math.radians(la)))
    v = math.hypot(e, n)
    e, n = (e / v, n / v) if v > 1 else (0.0, 0.0)
    return la - (BEHIND * n + RIGHT * e) / KM, lo + (RIGHT * n - BEHIND * e) / (KM * math.cos(math.radians(la)))


def clear(looks, loose=False):
    """Per look of one storm in order of time: is it part of clear debris?"""
    d, v, t = (np.array([x[k] for x in looks], float) for k in ("debris", "vrot", "t"))
    if loose:
        return d > 0
    one = (d >= 2) & (v >= 20)
    some = d >= 1
    pair = np.zeros(len(looks), bool)
    for i in range(len(looks) - 1):
        if some[i] and some[i + 1] and t[i + 1] - t[i] <= GAP_S:
            pair[i] = pair[i + 1] = True
    return one | pair


def at(tor, t):
    """Where the recorded tornado is at t, held at its ends."""
    t = min(max(t, tor["t0"]), tor["t1"])
    p = min(tor["pieces"], key=lambda p: max(p[0] - t, t - p[1], 0))
    f = 0 if p[1] <= p[0] else min(max((t - p[0]) / (p[1] - p[0]), 0), 1)
    return p[2] + (p[4] - p[2]) * f, p[3] + (p[5] - p[3]) * f


def new(t0, t1, a, b, ef, name, day):
    t1 = max(t0, t1)
    return {"t0": t0, "t1": t1, "lat": a[0], "lon": a[1], "ef": ef, "id": name, "day": day, "pieces": [[t0, t1, *a, *b, ef, name]]}


def corrected(storms, tor, day, loose=False):
    """(the tornadoes by the rule, {id: which rule}) for one day. storms: a list of looks for each storm (t, lat, lon, east, north, debris, vrot, spots: [(lat, lon, vrot)])."""
    out, why, marked = [], {}, [clear(s, loose) for s in storms]

    def other(x, but=None, before=900, after=0):
        for q in tor:
            if q is but or q["t1"] < x["t"] - before or q["t0"] > x["t"] + after:
                continue
            u = min(max(x["t"], q["t0"]), q["t1"])
            if off(*moved(x["lat"], x["lon"], x["east"], x["north"], u - x["t"]), *at(q, u)) <= TOGETHER:
                return True
        return False

    for q in tor:
        got = None
        mine = []  # the looks whose storm passes here at the start
        for s, c in zip(storms, marked):
            k = [i for i, x in enumerate(s) if abs(x["t"] - q["t0"]) <= 2700 and off(*moved(x["lat"], x["lon"], x["east"], x["north"], q["t0"] - x["t"]), q["lat"], q["lon"]) <= TOGETHER]
            if k:
                mine.append((s, c, k))
        first = None
        for s, c, k in mine:
            end, one = q["t0"], None
            for i in sorted(k, reverse=True):
                x = s[i]
                if x["t"] > q["t0"]:
                    continue
                if end - x["t"] > GAP_S:
                    break
                if c[i] and not other(x, q):
                    end = x["t"]
                    if q["t0"] - x["t"] >= EARLY_S:
                        one = x
            if one is not None and (first is None or one["t"] < first["t"]):
                first = one
        if first is not None:
            got = "1 earlier", new(first["t"], q["t1"], (first["lat"], first["lon"]), at(q, q["t1"]), q["ef"], q["id"], day)
        looks = [x for s, c, k in mine for x in s]
        strong = lambda x, v, lo, hi: [p for p in x["spots"] if p[2] >= v and lo <= off(p[0], p[1], *at(q, x["t"])) <= hi]
        if got is None:
            near = [x for x in looks if abs(x["t"] - q["t0"]) <= 240 and x["seen"]]
            if near:
                x = min(near, key=lambda x: abs(x["t"] - q["t0"]))
                far = strong(x, 20, 5, 15)
                if not strong(x, 10, 0, 5) and far:
                    p, o = max(far, key=lambda p: p[2]), at(q, x["t"])
                    dy, dx = p[0] - o[0], p[1] - o[1]
                    got = "2 place", {**q, "lat": q["lat"] + dy, "lon": q["lon"] + dx, "pieces": [[a[0], a[1], a[2] + dy, a[3] + dx, a[4] + dy, a[5] + dx, *a[6:]] for a in q["pieces"]]}
        if got is None:
            then = [x for x in looks if 0 <= x["t"] - q["t0"] <= 360 and x["seen"]]
            if then and not any(strong(x, 10, 0, 5) for x in then):
                late = [x for s, c, k in mine for i, x in enumerate(s) if c[i] and EARLY_S < x["t"] - q["t0"] <= 1800 and not other(x, q)]
                if late:
                    x = min(late, key=lambda x: x["t"])
                    got = "3 later", new(x["t"], max(q["t1"], x["t"]), (x["lat"], x["lon"]), at(q, q["t1"]) if q["t1"] > x["t"] else (x["lat"], x["lon"]), q["ef"], q["id"], day)
        if got:
            why[q["id"]] = got[0]
        out.append(got[1] if got else q)
    found = []
    for n, (s, c) in enumerate(zip(storms, marked)):
        run = []
        for i in [i for i in np.flatnonzero(c) if not other(s[i], None, 1800, 1800)] + [None]:
            if i is not None and (not run or s[i]["t"] - s[run[-1]]["t"] <= GAP_S):
                run.append(i)
                continue
            if run:
                a, b = s[run[0]], s[run[-1]]
                # the same one seen as two storms counts once
                if not any(a["t"] <= f["t1"] + GAP_S and b["t"] >= f["t0"] - GAP_S and off(a["lat"], a["lon"], *at(f, a["t"])) <= TOGETHER for f in found):
                    f = new(a["t"], b["t"], (a["lat"], a["lon"]), (b["lat"], b["lon"]), -1, f"new {day} {n} {len(found)}", day)
                    found.append(f)
                    why[f["id"]] = "4 not in the record"
            run = [i] if i is not None else []
    return out + found, why


def test():
    look = lambda t, d=0, v=5, lat=35.0, lon=-97.0, spots=None: dict(t=t, lat=lat, lon=lon, east=0.0, north=0.0, debris=d, vrot=v, seen=True, spots=[(lat, lon, v)] if spots is None else spots)
    T = lambda t0, t1, lat=35.0, lon=-97.0, name="a": new(t0, t1, (lat, lon), (lat, lon), 1, name, "d")
    quiet = [look(t, 0, 12) for t in range(0, 7200, 300)]
    deb = lambda a, b: [look(t, 3 if a <= t <= b else 0, 25 if a <= t <= b else 12) for t in range(0, 7200, 300)]
    f = lambda s, tor, **k: corrected(s, tor, "d", **k)
    assert f([quiet], [T(3600, 4000)])[1] == {}
    o, w = f([deb(3000, 3900)], [T(3600, 4000)])
    assert w == {"a": "1 earlier"} and o[0]["t0"] == 3000 and o[0]["t1"] == 4000
    assert f([deb(3600, 3900)], [T(3600, 4000)])[1] == {} and f([deb(3400, 3900)], [T(3700, 4000)])[1] == {}  # 100 s before: not 5 minutes
    assert f([deb(1200, 1500)], [T(3600, 4000)])[1] == {"new d 0 0": "4 not in the record"}  # a gap of 35 minutes and more: not the same
    assert f([deb(3000, 3900)], [T(2900, 3500, name="b"), T(3600, 4000)])[1] == {}  # another one's debris
    o, w = f([[look(t, 0, 25, spots=[(35.09, -97.0, 25)]) for t in range(0, 7200, 300)]], [T(3600, 4000)])
    assert w == {"a": "2 place"} and abs(o[0]["lat"] - 35.09) < 1e-9
    o, w = f([[look(t, 3 if t >= 4500 else 0, 25 if t >= 4500 else 5) for t in range(0, 5100, 300)]], [T(3600, 4000)])
    assert w == {"a": "3 later"} and o[0]["t0"] == 4500
    o, w = f([deb(3000, 3900)], [])
    assert len(o) == 1 and (o[0]["t0"], o[0]["t1"]) == (3000, 3900)
    assert len(f([deb(3000, 3900), deb(3000, 3900)], [])[0]) == 1
    assert f([[look(0), look(300, 1.2, 16), look(600)]], [])[0] == [] and len(f([[look(0), look(300, 1.2, 16), look(600)]], [], loose=True)[0]) == 1
    a, b = middle((35.0, -97.0), 90, 50, 10.0, 0.0)  # a storm 50 km east that moves east: 5 km behind is west, 3.7 km to the right is south
    assert abs((a - 35) * KM + 3.7) < 0.05 and abs((b + 97) * KM * math.cos(math.radians(35)) - 45) < 0.05
    print("the rule does what the page says")


def count(tools, looks, rows, work, base):
    sys.path[:0] = [f"{tools}/radar-only"]
    os.environ.setdefault("PATH1", os.path.join(tools, ".."))
    import stand_in as S
    import scan
    import which_days as D
    J = S.J
    s = importlib.util.spec_from_file_location("base_a", base)
    B = importlib.util.module_from_spec(s)
    os.environ.setdefault("DATA", "-")
    os.environ.setdefault("WORK", work)
    s.loader.exec_module(B)
    B.J = J
    days = D.may_know(sorted(f[:10] for f in os.listdir(looks) if f.endswith("-far.json")))
    assert len(days) == 244
    tor = D.tornadoes(work)
    every = pd.read_parquet(rows)
    every["day"] = every.day.astype(str)
    every = J.at_tornado(every)
    ex, tors, res = [], [], {"rule": [], "loose": [], "ten later": [0, 0], "right ones": [0, 0]}
    calm = {"halves": 0.0, "made": 0}
    for day in days:
        b = J.prepare.run.begins(day)
        T = [q for q in tor if q["t1"] > b - 7200 and q["t0"] < b + 93600]
        r = every[every.day == day].sort_values("t", kind="stable")
        g = pd.read_parquet(f"{looks}/{day}.parquet")
        storms, byname = [], {}
        if len(g) and "debris" in g:
            g = g[g.km.notna() & (g.km <= NEAR_RADAR) & g.b_vrot.notna()].sort_values("start", kind="stable")
            R = {k: (v.t.to_numpy(float), v.east.to_numpy(float), v.north.to_numpy(float)) for k, v in r.groupby("storm")}
            for k, v in g.groupby("storm"):
                if k not in R:
                    continue
                t, e, n = R[k]
                L = []
                for x in v.itertuples():
                    i = scan.SITES.index(x.site)
                    j = int(np.abs(t - x.start).argmin())
                    la, lo = middle((scan.SLAT[i], scan.SLON[i]), x.az, x.km, float(e[j]), float(n[j]))
                    sp = json.loads(x.spots) if isinstance(x.spots, str) else []
                    c = [(p[2], p) for p in sp if math.hypot(p[0], p[1]) <= 7]
                    p = max(c, key=lambda q: q[0])[1] if c else (0, 0)
                    f = lambda e_, n_: (la + n_ / KM, lo + e_ / (KM * math.cos(math.radians(la))))
                    P = f(p[0], p[1])
                    L.append(dict(t=float(x.start) + 30, end=float(x.end), lat=P[0], lon=P[1], east=float(e[j]), north=float(n[j]), debris=float(x.debris), vrot=float(x.b_vrot), km=float(x.km), seen=isinstance(x.spots, str), spots=[(*f(q[0], q[1]), q[3]) for q in sp]))
                storms.append(L)
                byname[k] = L
        keys = {n: corrected(storms, T, day, n == "loose") for n in ("rule", "loose")}
        # does the rule see an error at all?
        late = [new(q["t0"] + 600, q["t1"] + 600, (q["lat"], q["lon"]), at(q, q["t1"]), q["ef"], q["id"], q["day"]) for q in T]
        w = corrected(storms, late, day)[1]
        marked = [clear(s) for s in storms]
        for q in T:
            # a start the radar confirms: does the rule move it once the debris of its first 10 minutes is left out?
            sure = q["day"] == day and any(c and 0 <= x["t"] - q["t0"] <= 600 and off(x["lat"], x["lon"], *at(q, x["t"])) <= 5 for s, cl in zip(storms, marked) for x, c in zip(s, cl))
            if sure:
                bare = [[{**x, "debris": 0.0} if q["t0"] - 2700 <= x["t"] <= q["t0"] + 600 else x for x in s] for s in storms]
                res["right ones"][1] += 1
                res["right ones"][0] += corrected(bare, T, day)[1].get(q["id"], "")[:1] in ("2", "3")
            if q["day"] != day:
                continue
            m = [(x, c) for s, cl in zip(storms, marked) for x, c in zip(s, cl) if q["t0"] - 1800 <= x["t"] <= q["t1"] + 600]
            m = [(x, c) for x, c in m if off(*moved(x["lat"], x["lon"], x["east"], x["north"], min(max(x["t"], q["t0"]), q["t1"]) - x["t"]), *at(q, x["t"])) <= TOGETHER]
            at_start = [x for x, _ in m if abs(x["t"] - q["t0"]) <= 360]
            deb = any(c for _, c in m)
            if at_start:
                tors.append(dict(day=day, ef=q["ef"], km=min(at_start, key=lambda x: abs(x["t"] - q["t0"]))["km"], debris=deb, rule=keys["rule"][1].get(q["id"], ""), loose=keys["loose"][1].get(q["id"], "")))
                during = any(c and q["t0"] <= x["t"] <= q["t1"] + 300 and x["t"] <= q["t0"] + 600 for x, c in m)
                if during:
                    res["ten later"][1] += 1
                    res["ten later"][0] += w.get(q["id"], "").startswith("1")
        k = r[r["first"] >= 0.02049].assign(begun=lambda x: x.t + 30)
        k = k[(k.begun >= b) & (k.begun < b + 86400)]
        ok = np.zeros(len(k), bool)
        for i, (storm, t) in enumerate(zip(k.storm, k.begun)):
            L = byname.get(storm, [])
            ok[i] = any(x["end"] + 55 <= t and x["t"] - 30 >= t - 720 for x in L)
        k = k[ok]
        if not len(k):
            continue
        y = {"record": B.label((k.assign(t=k.begun), T)).y.to_numpy()}
        for n in ("rule", "loose"):
            y[n] = B.label((k.assign(t=k.begun), keys[n][0])).y.to_numpy()
        only4 = [q for q in keys["rule"][0] if str(q["id"]).startswith("new")]
        y["without 4"] = B.label((k.assign(t=k.begun), [q for q in keys["rule"][0] if not str(q["id"]).startswith("new")])).y.to_numpy()
        d = pd.DataFrame(dict(day=day, storm=k.storm.to_numpy(), half=(k.begun // 1800).to_numpy(), **y))
        d["w"] = 1 / d.groupby(["storm", "half"]).day.transform("size")
        d["calm"] = not any(q["day"] == day for q in T)
        d["new"] = len(only4)
        ex.append(d)
    d, t = pd.concat(ex, ignore_index=True), pd.DataFrame(tors)
    J.DRAWS = 10_000
    use = sorted(days)
    W = np.c_[np.ones(len(use)), J.draws(use)]
    n = lambda k: d[k].groupby("day").w.sum().reindex(use).fillna(0).to_numpy() @ W
    yes = n(d.record == 1)
    say = lambda x: f"{x[0]:.1f} [99%: {np.nanpercentile(x[1:], 0.5):.1f} to {np.nanpercentile(x[1:], 99.5):.1f}]"
    print(f"{len(d)} examples on {d.day.nunique()} of {len(days)} days, weight {d.w.sum():.0f}: yes {yes[0]:.0f}, left out {d.w[d.record == -1].sum():.0f}, no {d.w[d.record == 0].sum():.0f}")
    for k in ("rule", "without 4", "loose"):
        a, z = n((d.record != 1) & (d[k] == 1)), n((d.record == 1) & (d[k] != 1))
        print(f"{k:10s} changed for each 100 yes: {say(100 * (a + z) / yes)}; become yes {100 * a[0] / yes[0]:.1f}, stop being yes {100 * z[0] / yes[0]:.1f}; of all examples {100 * (a + z)[0] / d.w.sum():.2f}")
    four = lambda k: d.w[k & (d.record == 0) & (d["without 4"] != 1) & (d.rule == 1)].sum()
    c, o = d.calm, ~d.calm
    print(f"rule 4 makes yes of a no, for each 1,000 noes: days without a recorded tornado {1000 * four(c) / d.w[c & (d.record == 0)].sum():.2f}, with one {1000 * four(o) / d.w[o & (d.record == 0)].sum():.2f}")
    a, z = (d.record != 1) & (d.rule == 1), (d.record == 1) & (d.rule != 1)
    noise = four(c) / d.w[c & (d.record == 0)].sum() * d.w[d.record == 0].sum()
    print(f"with rule 4 cut by that: {100 * (d.w[a | z].sum() - min(noise, four(c | o))) / yes[0]:.1f}")
    print(f"\n{len(t)} tornadoes with a look near the start within {NEAR_RADAR} km")
    print("rule:", t["rule"].replace("", "0 unchanged").value_counts().to_dict(), " looser sign:", t.loose.replace("", "0 unchanged").value_counts().to_dict())
    t["earlier"], t["moved"] = t["rule"].str.startswith("1"), t["rule"].str[:1].isin(["1", "3"])
    t["group"] = np.where(t.ef >= 2, "EF2+", np.where(t.ef == 1, "EF1", "EF0, unknown"))
    t["far"] = np.where(t.km <= 50, "0-50 km", "50-100 km")
    for c in ("group", "far"):
        print(t.groupby(c).agg(tornadoes=("ef", "size"), time_moved=("moved", "sum"), place=("rule", lambda x: x.str.startswith("2").sum()), with_debris=("debris", "sum"), debris_early=("earlier", "sum")).to_string())
    q = t[t.debris]
    print(f"of {len(q)} with clear debris {q.earlier.sum()} had it 5 minutes or more before the recorded start")
    e, a = (x.groupby("day").size().reindex(use).fillna(0).to_numpy(float) @ W for x in (q[q.earlier], q))
    print(f"  of 100: {100 * e[0] / a[0]:.1f} [90%: {np.nanpercentile(100 * e[1:] / a[1:], 5):.1f} to {np.nanpercentile(100 * e[1:] / a[1:], 95):.1f}]")
    print(f"starts the radar confirms, their debris left out: {res['right ones'][0]} of {res['right ones'][1]} moved by rules 2 and 3 all the same")
    print(f"moved 10 minutes later by hand, of those with clear debris in the first 10 minutes: {res['ten later'][0]} of {res['ten later'][1]} moved back")


if __name__ == "__main__":
    test() if sys.argv[1] == "test" else count(*sys.argv[2:])
