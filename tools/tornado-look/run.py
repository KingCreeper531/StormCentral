"""
Puts the pieces together: storm lists → storms → radar volumes and ProbSevere files → scores → cases to count.

A work folder holds cells/<day>.csv (Iowa State's storm lists, 11 UTC to 13 UTC the next day), events/<year>.csv.gz
(Storm Events) and warn/<year>.zip (Iowa State's warning polygons). Everything made from them goes there too.
"""
import datetime as dt
import glob
import json
import os
import time
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import numpy as np
import pandas as pd

import jobs
import probsevere
import score
import storms
import truth

UTC = dt.timezone.utc
BEFORE, AFTER = 2700, 900  # scans looked at outside the day, for marks and tornadoes at its edges


def begins(day):
    return dt.datetime.fromisoformat(day + "T12:00+00:00").timestamp()


def cells(work, day, pause=2):
    """One day per request, with a pause."""
    import requests

    f = f"{work}/cells/{day}.csv"
    if os.path.exists(f"{work}/st/{day}.parquet") or os.path.exists(f):
        return
    a = dt.date.fromisoformat(day)
    for k in range(6):
        r = requests.get(f"https://mesonet.agron.iastate.edu/cgi-bin/request/gis/nexrad_storm_attrs.py?sts={a}T11:00Z&ets={a + dt.timedelta(days=1)}T13:00Z&radar=ALL&fmt=csv", timeout=240)
        time.sleep(pause)
        if r.status_code == 200 and r.text.startswith("VALID"):
            with open(f + ".part", "w") as out:
                out.write(r.text)
            os.rename(f + ".part", f)
            return
        time.sleep(20 * (k + 1))
    raise RuntimeError(f"no storm list for {day}")


def linked(work, day):
    """The day's storms; the big list is thrown away once they're made."""
    o = f"{work}/st/{day}.parquet"
    if not os.path.exists(o):
        storms.link(storms.eligible(f"{work}/cells/{day}.csv")).to_parquet(o)
        os.remove(f"{work}/cells/{day}.csv")
    e = pd.read_parquet(o)
    e["cell"] = [f"{day}/{i}" for i in e.index]
    b = begins(day)
    return e[(e.t >= b - BEFORE) & (e.t <= b + 86400 + AFTER)].copy()


def near(e, tornadoes):
    """Only the storms that one of these tornadoes passed within 10 km, up to that moment."""
    keep = []
    for _, g in e.groupby("storm"):
        last = [x.max() for x in hits(storms.Storm(g), tornadoes)]
        if last:
            keep.append(g[g.t <= max(last) + score.BEFORE])
    return pd.concat(keep) if keep else e[:0]


def hits(s, tornadoes):
    for q in tornadoes:
        if q["t0"] <= s.t[-1] + 3 * 3600 and q["t1"] >= s.t[0] - 3600:
            t = np.unique(np.r_[np.arange(q["t0"], q["t1"] + 1, 60), [x for p in q["pieces"] for x in p[:2]]]).astype(float)
            a, o = truth.places(q, t)
            k = truth.km(*s.place(t), a, o) <= score.NEAR_KM
            if k.any():
                yield t[k]


def volume_jobs(es, out):
    """One job per radar volume with all its cells."""
    scans = {(r, t) for e in es.values() for r, t in zip(e.radar, e.t)}
    found, js, without = jobs.lookup(scans), {}, 0
    for e in es.values():
        for (r, t), g in e.groupby(["radar", "t"]):
            q = found.get((r, t))
            if q is None:
                without += len(g)
                continue
            if q["key"] not in js:
                # A KDP file that's too late isn't waited for.
                kdp = [None if up and up - q["start"] > score.KDP_WAIT_S else k for k, up in zip(q["kdp"], q["l3_up"])]
                js[q["key"]] = {**q, "kdp": kdp, "cells": []}
            js[q["key"]]["cells"] += [[c, int(a), int(m)] for c, a, m in zip(g.cell, g.az, g.rangeM)]
    js = list(js.values())
    json.dump(js, open(out, "w"))
    return len(js), without


def probsevere_jobs(es, out):
    """Every ProbSevere file in the window of a storm, and the share of a day's files that is there."""
    utc = sorted({dt.date.fromisoformat(d) + dt.timedelta(days=k) for d in es for k in (0, 1)})
    with ThreadPoolExecutor(16) as ex:
        files = dict(zip(utc, ex.map(probsevere.files, utc)))
    js, there = [], {}
    for d, e in es.items():
        s = {f"{d}/{k}": storms.Storm(g) for k, g in e.groupby("storm")}
        names, b = list(s), begins(d)
        lo, hi = np.array([x.begin for x in s.values()]), np.array([x.end for x in s.values()])
        a = dt.date.fromisoformat(d)
        both = files[a] + files[a + dt.timedelta(days=1)]
        there[d] = sum(b <= t < b + 86400 for t, _, _ in both) / 720
        for t, up, k in both:
            w = np.flatnonzero((lo <= t) & (t <= hi)) if len(names) and b - BEFORE <= t <= b + 86400 + AFTER else []
            if len(w):
                p = [s[names[i]].place([t]) for i in w]
                js.append({"key": k, "t": t, "up": up, "storms": [names[i] for i in w], "lat": [float(x[0][0]) for x in p], "lon": [float(x[1][0]) for x in p]})
    json.dump(js, open(out, "w"))
    return len(js), there


def read_scores(folder):
    """Cell → score (only where both velocity files were there), and what happened to the volumes."""
    out, n = {}, {"volumes": 0, "not decoded": 0, "without a velocity file": 0}
    for r in jobs.scores(folder).values():
        n["volumes"] += 1
        if "scores" not in r:
            n["not decoded"] += 1
        elif not all(r.get("guided") or [0]):
            n["without a velocity file"] += 1
        else:
            out |= r["scores"]
    return out, n


def read_probtor(folder):
    out = {}
    for f in glob.glob(f"{folder}/*.jsonl"):
        for line in open(f):
            r = json.loads(line)
            for s, p in r.get("p", {}).items():
                out.setdefault(s, []).append((r["up"], p))
    return out


def _cases(a):
    day, e, found, net, ps, tor, war = a
    e["start"] = [found.get(c, (t, None))[0] for c, t in zip(e.cell, e.t)]
    e["ready"] = [score.ready(s, found.get(c, (0, None))[1] or [None] * 4) for c, s in zip(e.cell, e.start)]
    e["score"] = [net.get(c, 0.0) for c in e.cell]
    out = []
    for k, g in e.sort_values("start", kind="stable").groupby("storm"):
        c = score.Case(day, g, tor, war)
        if f"{day}/{k}" in ps:
            c.probtor = np.array(sorted(ps[f"{day}/{k}"]))
        out.append(c)
    return out


def cases(es, js, net, ps, tor, war):
    """Every storm as a score.Case."""
    found = {c[0]: (j["start"], j["l3_up"]) for j in js for c in j["cells"]}
    todo = []
    for d, e in es.items():
        b, mine = begins(d), {f"{d}/{k}" for k in e.storm.unique()}
        inside = lambda x: b - 7200 < x["t1"] and x["t0"] < b + 86400 + 7200
        todo.append((d, e, {c: found[c] for c in e.cell if c in found}, {c: net[c] for c in e.cell if c in net}, {s: ps[s] for s in mine if s in ps}, [q for q in tor if inside(q)], [w for w in war if inside(w)]))
    with Pool(4) as p:
        return [c for r in p.imap(_cases, todo, chunksize=2) for c in r]
