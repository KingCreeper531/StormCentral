#!/usr/bin/env python3
"""
The storms scored low, closer, and what opening the rules would cost (WHERE-LOST.md, second plan). It explains, it decides nothing.

  python lost_low.py <work> <list of days> <blend scores> <warnings> <lost.parquet> <lost-ordinary.parquet> <the join's counted folder> <out folder>
"""
import glob, json, math, os, sys

import numpy as np
import pandas as pd
import shapefile

import lost as W  # brings rounds' judge and learn
from truth import km

C, J, O, L = W.C, W.J, W.O, W.L


def basis(folder):
    """What each warning says it is based on, from its first text: RADAR INDICATED or OBSERVED."""
    out = {}
    for f in sorted(glob.glob(f"{folder}/*.zip")):
        for r in shapefile.Reader(f).iterRecords():
            if r["PHENOM"] == "TO" and r["SIG"] == "W":
                out.setdefault(f"{r['WFO']}{r['VTEC_YR']}-{r['ETN']}", (r["TORNTAG"] or "not said").strip().lower())
    return out


def hold(q, h, near=10, stays=True):
    """judge.marks with another distance, and with or without "a storm covered once stays covered"."""
    t, lat, lon, east, north, score, name = q
    out, on, covered = [], [], {}
    for i in np.flatnonzero(score >= h).tolist():
        now, n = t[i], name[i]
        if stays and n and covered.get(n, -1e18) >= now:
            continue
        on = [j for j in on if t[j] + J.HOLDS >= now]
        c, end = math.cos(math.radians(lat[i])), None
        for j in on:
            d = now - t[j]
            y = (lat[i] - lat[j]) * J.KM - north[j] * d / 1000
            x = (lon[i] - lon[j]) * J.KM * c - east[j] * d / 1000
            if x * x + y * y <= near * near:
                end = t[j] + J.HOLDS
                break
        if end is None:
            out.append(i)
            on.append(i)
            end = now + J.HOLDS
        if n:
            covered[n] = end
    return out


def count(q, h, tor, days, how=None):
    """Marks, right marks, first right mark per tornado."""
    by, n, r, first = dict(tuple(q[q.score >= h].groupby("day"))), 0, 0, {}
    for d in days:
        if d not in by:
            continue
        b, x = W.B(d), J.table(by[d])
        near = [a for a in tor if abs(a["t0"] - b - 43200) < 54000]
        p = J.path(near)
        for i in (how or J.marks)(x, h):
            k = J.right(x, i, p)
            if b <= x[0][i] < b + 86400:
                n, r = n + 1, r + bool(k)
            for a in k:
                if near[a]["day"] == d:
                    first[near[a]["id"]] = min(first.get(near[a]["id"], np.inf), x[0][i])
    return n, r, first


def main(work, listed, scores, warnings, lost, ordinary, counted, out):
    days = sorted(open(listed).read().split())
    w = pd.Series(L.weights(days, work)).sort_index()
    m, half = pd.read_parquet(lost), pd.read_parquet(ordinary)
    q = pd.read_parquet(scores)
    q = q.assign(day=q.day.astype(str))
    q = q[q.day.isin(set(days))]
    h, *_ = W.level(C.cut(q, len(days)), w)
    m["kind"] = W.kind(m, h, float(np.percentile(half.rot, 90)))
    tor = O.tornadoes(work)
    by_id = {a["id"]: a for a in tor}
    draws, at = J.draws(days)[:, :2000], m.day.map({d: i for i, d in enumerate(days)}).to_numpy()

    def share(yes, of):
        a, b = (np.bincount(at[np.asarray(k)], minlength=len(days)) for k in (np.asarray(yes) & of, of))
        r = 100 * (a @ draws) / np.maximum(b @ draws, 1)
        return f"{100 * a.sum() / max(b.sum(), 1):4.0f} [{np.percentile(r, 5):.0f} to {np.percentile(r, 95):.0f}]"

    # Warnings: the first one that held at the touchdown's place and minute.
    war, why = W.prepare.warnings(os.path.dirname(os.path.abspath(warnings))), basis(warnings)
    lead, said = [], []
    for a in m.itertuples():
        t = by_id[a.id]
        v = [c for c in war if c["t0"] <= a.t0 < c["t1"] and W.shapely.contains_xy(c["area"], t["lon"], t["lat"])]
        c = min(v, key=lambda c: c["t0"]) if v else None
        lead.append((a.t0 - c["t0"]) / 60 if c else np.nan)
        said.append(why.get(c["id"], "not said") if c else "")
    m["lead"], m["said"] = lead, said
    hours = pd.to_datetime(m.t0, unit="s")
    m["lat"], m["lon"] = m.id.map(lambda i: by_id[i]["lat"]), m.id.map(lambda i: by_id[i]["lon"])
    m["sun"] = (hours.dt.hour + hours.dt.minute / 60 + m.lon / 15) % 24
    m["length"] = m.id.map(lambda i: float(sum(km(p[2], p[3], p[4], p[5]) for p in by_id[i]["pieces"])))
    m["earlier"] = [any(0 < a.t0 - x["t0"] <= 7200 and x["id"] != a.id and km(a.lat, a.lon, x["lat"], x["lon"]) <= 40 for x in tor if abs(x["t0"] - a.t0) <= 7200) for a in m.itertuples()]
    E, F = (m.kind == "E scored low").to_numpy(), (m.kind == "found before").to_numpy()
    every = np.ones(len(m), bool)

    print(f"1. {E.sum()} scored low, beside {F.sum()} found before touchdown and all {len(m)}; of 100 [90%]")
    parts = {
        "STP (mean around) under 0.5": m.e_stp_avg < 0.5, "  0.5 to 1": m.e_stp_avg.between(0.5, 1, inclusive="left"), "  1 to 2": m.e_stp_avg.between(1, 2, inclusive="left"), "  2 and more": m.e_stp_avg >= 2,
        "helicity 0-1 km under 100": m.e_srh1_avg < 100, "  100 to 200": m.e_srh1_avg.between(100, 200, inclusive="left"), "  200 and more": m.e_srh1_avg >= 200,
        "shear 0-6 km under 15 m/s": m.e_sh6_avg < 15, "  15 to 25": m.e_sh6_avg.between(15, 25, inclusive="left"), "  25 and more": m.e_sh6_avg >= 25,
        "in a line": m.line, "radar under 60 km": m.km < 60, "  60 to 100": m.km.between(60, 100, inclusive="left"), "  over 100": m.km >= 100,
        "4 to 9 pm by the sun": m.sun.between(16, 21), "9 pm to 7 am": (m.sun >= 21) | (m.sun < 7), "October to March": hours.dt.month.isin([10, 11, 12, 1, 2, 3]),
        "another tornado before, 40 km, 2 h": m.earlier,
        "warned: 20 minutes or more before": m.lead >= 20, "  10 to 20": m.lead.between(10, 20, inclusive="left"), "  5 to 10": m.lead.between(5, 10, inclusive="left"), "  0 to 5": m.lead.between(0, 5, inclusive="left"), "  no warning at touchdown": m.lead.isna(),
    }
    for k, v in parts.items():
        v = v.to_numpy(bool)
        print(f"  {k:36s} low {share(v, E):18s} found {share(v, F):18s} all {share(v, every)}")
    for name, g in (("low", E), ("found", F)):
        print(f"  {name}: what the warnings in effect said they were based on:", m[g & m.lead.notna()].said.value_counts().to_dict())
    z = m[E]
    for lo, hi, t in ((-1, 0, "EF0, unknown"), (1, 1, "EF1"), (2, 5, "EF2+")):
        g = z[z.ef.between(lo, hi)]
        print(f"  low, {t}: {len(g)}; warned 5 minutes or more before {int((g.lead >= 5).sum())}, 10 or more {int((g.lead >= 10).sum())}; of the 5 or more with no tornado before: {int(((g.lead >= 5) & ~g.earlier).sum())}")
    # How often the warnings themselves are right on these days.
    n = good = 0
    ids = set()
    for d in days:
        b = W.B(d)
        x = [a for a in tor if abs(a["t0"] - b - 43200) < 54000]
        p = J.path(x)
        for c in war:
            if b <= c["t0"] < b + 86400 and c["id"] not in ids:
                ids.add(c["id"])
                i, k = np.searchsorted(p[0], c["t0"]), np.searchsorted(p[0], c["t1"], "right")
                n, good = n + 1, good + bool(k > i and W.shapely.contains_xy(c["area"], p[2][i:k], p[1][i:k]).any())
    print(f"  tornado warnings on these days: {n} ({n / len(days):.1f} a day), with a tornado in them {good} ({100 * good / n:.0f} of 100)")

    print("\n  path 1 and the join on them, each at its own level for 2.7 marks a day (weighted):")
    for name, f in (("path 1", "one"), ("the join (line)", "line")):
        p = pd.read_parquet(f"{counted}/{f}.parquet")
        p = p.assign(day=p.day.astype(str), id=p.id.astype(str))
        k, *_ = W.level(p, w)
        n, r, first = count(p, k, tor, days)
        t = m.id.map(first)
        a, b = (t < m.t0).to_numpy(), (t >= m.t0).to_numpy()
        m[f"by_{f}"] = np.select([a, b], ["before", "late"], "no")
        print(f"  {name:16s} level {k:.3f}, {n} marks, {len(first)} found in all; of the low ones before {int((a & E).sum())} ({share(a, E)}), late {int((b & E).sum())} ({share(b, E)})")
        for t_, g in (("warned 10 min or more before", m.lead >= 10), ("no warning at touchdown", m.lead.isna())):
            print(f"      {t_:30s} {int((a & E & g).sum())} of {int((E & g).sum())} found before")

    # The 60 cases.
    z = m[E & (m.lead >= 5)].sort_values(["ef", "length", "lead"], ascending=False)
    keep = []
    for a in z.itertuples():
        if all(abs(a.t0 - x.t0) > 3600 or km(a.lat, a.lon, x.lat, x.lon) > 40 for x in keep):
            keep.append(a)
    print(f"\n  cases: {len(z)} with 5 minutes or more, {len(keep)} after one per storm; the list holds the first 60")
    names = json.load(open(os.path.join(L.HERE, "../tornado-look/radars.json")))
    code, spot = list(names), np.array(list(names.values()), float)[:, :2]
    where = {}
    for y in sorted({d[:4] for d in days}):
        e = pd.read_csv(f"{work}/events/{y}.csv.gz", dtype=str, usecols=["EVENT_ID", "STATE", "CZ_NAME", "BEGIN_LOCATION"])
        where |= {i: (s.title(), c.title(), str(l).title()) for i, s, c, l in zip(e.EVENT_ID, e.STATE, e.CZ_NAME, e.BEGIN_LOCATION)}
    rows = []
    for k, a in enumerate(keep[:60], 1):
        d = km(a.lat, a.lon, spot[:, 0], spot[:, 1])
        i = np.argsort(d)[:2]
        s, c, l = where.get(a.id, ("", "", ""))
        rows.append(dict(nr=k, touchdown_utc=pd.Timestamp(a.t0, unit="s").strftime("%Y-%m-%d %H:%M"), state=s, county=c, near=l, lat=round(a.lat, 3), lon=round(a.lon, 3), ef="EFU" if a.ef < 0 else f"EF{a.ef}", path_km=round(a.length, 1), radar=code[i[0]], radar_km=round(d[i[0]]), second_radar=code[i[1]], second_km=round(d[i[1]]),
            warned_min_before=round(a.lead), warning_says=a.said, tornado_before=("yes" if a.earlier else "no"), line=("yes" if a.line else "no"), our_highest_chance=round(a.best_before if a.best_before == a.best_before else 0, 3), rotation=round(a.rot7, 1), stp=round(a.e_stp_avg, 1), path_1=a.by_one, join=a.by_line))
    t = pd.DataFrame(rows)
    t.to_csv(f"{out}/low-but-warned-60.csv", index=False)
    print("  in the list:", t.ef.value_counts().to_dict(), "; another tornado before", int((t.tornado_before == "yes").sum()), "; said observed", int((t.warning_says == "observed").sum()), "; path 1 found before", int((t.path_1 == "before").sum()), "; middle lead", t.warned_min_before.median(), "min; radar over 100 km", int((t.radar_km > 100).sum()))

    print("\n2. The cost of the rules on these days, unweighted")
    ways = {"as it is": dict(), "V1 not covered for good": dict(stays=False), "V2 holds 5 km": dict(near=5), "V3 both": dict(near=5, stays=False)}
    n0 = None
    for name, how in ways.items():
        n, r, first = count(q, h, tor, days, lambda x, y: hold(x, y, **how))
        n0 = n if n0 is None else n0
        early = sum(first[i] < by_id[i]["t0"] for i in first)
        text = f"  {name:26s} same level: {n} marks, {r} right, {n - r} wrong, found {len(first)}, before touchdown {early}"
        if how:
            lo, hi = h, 0.9
            for _ in range(12):  # the level that gives as many marks as before
                k = (lo + hi) / 2
                lo, hi = (k, hi) if count(q, k, tor, days, lambda x, y: hold(x, y, **how))[0] > n0 else (lo, k)
            n, r, first = count(q, hi, tor, days, lambda x, y: hold(x, y, **how))
            text += f" | same marks (level {hi:.3f}): {n}, {r} right, found {len(first)}, before {sum(first[i] < by_id[i]['t0'] for i in first)}"
        print(text)
    for x in (0.03, W.LOW):
        n, r, first = count(q, x, tor, days)
        print(f"  D, level {x}: {n / len(days):.0f} marks a day, {100 * r / n:.1f} of 100 right, found {len(first)}, before touchdown {sum(first[i] < by_id[i]['t0'] for i in first)}")
    m.drop(columns=["looks"]).to_parquet(f"{os.path.dirname(os.path.abspath(lost))}/lost-low.parquet")


if __name__ == "__main__":
    main(*sys.argv[1:9])
