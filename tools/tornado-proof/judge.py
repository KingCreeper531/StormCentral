"""
Judges any list of marks by the same rules as ProbTor, TVS and the tornado warnings (RULES.md).

  python judge.py <work> <days.txt> <said.csv> <levels.json> [out.json]

said.csv, a row whenever the candidate says something about a storm (or one row per mark):
  day      the 12 to 12 UTC day it belongs to, 2021-05-17
  t        when a person could have seen it: seconds since 1970 (UTC)
  lat, lon the storm's place at that moment
  east, north  how it moves, m/s
  score    the higher the surer. Leave out what lies far below your lowest level, but keep enough for 25 marks a day.
  id       anything that stays the same for the same storm (may be empty)
levels.json: { "strong": 0.6, "weaker": 0.3 }, thresholds for the score; "strong" is the one the limits are for.
"""
import json
import math
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import prepare
import truth  # noqa: F401  (on the path since prepare)

BEFORE, AFTER, HOLDS, NEAR_KM = 5 * 60, 30 * 60, 30 * 60, 10
DRAWS, BLOCK_DAYS = 2000, 5
PROBTOR = np.r_[np.arange(2, 20), np.arange(20, 96, 5)].astype(float)
STEPS = 60
BASE = ("probtor", "probtor_listed", "tvs", "warnings")
NAMES = {"probtor": "ProbTor, all its storms", "probtor_listed": "ProbTor, listed storms", "tvs": "TVS", "warnings": "Tornado warnings"}
KM = 111.195
# Seen from a storm's place on the radars' list, a tornado on the ground is 5 km behind it and 3.7 km to its right (middle of
# 1,049 scans on 248 open days), whatever the storm's speed. So what is said at listed storms stands there.
BEHIND_KM, RIGHT_KM, LISTED = 5.0, 3.7, ("probtor_listed", "tvs", "warnings")


def marks(q, threshold):
    """
    Row numbers at which marks begin. A mark holds 30 minutes. While it does, nothing within 10 km of its moved place and
    nothing with its id begins another one, and a storm it has covered once stays covered until it ends.
    """
    t, lat, lon, east, north, score, name = q
    out, on, covered = [], [], {}
    for i in np.flatnonzero(score >= threshold).tolist():
        now, n = t[i], name[i]
        if n and covered.get(n, -1e18) >= now:
            continue
        on = [j for j in on if t[j] + HOLDS >= now]
        c = math.cos(math.radians(lat[i]))
        end = None
        for j in on:
            d = now - t[j]
            y = (lat[i] - lat[j]) * KM - north[j] * d / 1000
            x = (lon[i] - lon[j]) * KM * c - east[j] * d / 1000
            if x * x + y * y <= NEAR_KM * NEAR_KM:
                end = t[j] + HOLDS
                break
        if end is None:
            out.append(i)
            on.append(i)
            end = now + HOLDS
        if n:
            covered[n] = end
    return out


def at_tornado(d, behind=BEHIND_KM, right=RIGHT_KM):
    """The same rows where a listed storm's tornado usually is: behind its place and to the right of its motion."""
    v = np.hypot(d.east, d.north)
    e, n = (np.where(v > 1, x / np.maximum(v, 1e-6), 0) for x in (d.east, d.north))  # a storm that stands has no direction
    lon = d.lon + (right * n - behind * e) / (KM * np.cos(np.radians(d.lat)))
    return d.assign(lon=lon, lat=d.lat - (behind * n + right * e) / KM)


def right(q, i, points):
    """The tornadoes within 10 km of the mark's moved place at the same moment, 5 minutes before to 30 minutes after it begins."""
    t, lat, lon, east, north = (x[i] for x in q[:5])
    pt, pla, plo, pid = points
    a, b = np.searchsorted(pt, t - BEFORE), np.searchsorted(pt, t + AFTER, side="right")
    if a == b:
        return []
    d = pt[a:b] - t
    y = (pla[a:b] - lat) * KM - north * d / 1000
    x = (plo[a:b] - lon) * KM * math.cos(math.radians(lat)) - east * d / 1000
    return sorted(set(pid[a:b][x * x + y * y <= NEAR_KM**2].tolist()))


def path(tornadoes):
    """Every minute of every tornado: time, place, its number."""
    rows = []
    for k, q in enumerate(tornadoes):
        t = np.unique(np.r_[np.arange(q["t0"], q["t1"] + 1, 60), [x for p in q["pieces"] for x in p[:2]]]).astype(float)
        la, lo = truth.places(q, t)
        rows += [(a, b, c, k) for a, b, c in zip(t, la, lo) if b == b]
    rows.sort()
    p = np.array(rows, float).reshape(-1, 4)
    return p[:, 0], p[:, 1], p[:, 2], p[:, 3].astype(int)


def table(d):
    d = d.sort_values(["t", "score", "id"], ascending=[True, False, True], kind="stable")
    return (*(d[c].to_numpy(float) for c in ("t", "lat", "lon", "east", "north", "score")), d.id.astype(str).replace({"nan": "", "None": ""}).tolist())


def one_day(a):
    """Counts per source and threshold: marks, right ones, tornadoes found, of EF2 and stronger; first right marks; right marks without a warning."""
    import shapely

    work, day, mine, grid, tor, war = a
    begin = prepare.run.begins(day)
    said = pd.read_parquet(f"{work}/said/{day}.parquet")
    points = path(tor)
    out = {}
    for s in (*BASE, "mine"):
        q = mine if s == "mine" else said[said.source == s]
        q = table(at_tornado(q) if s in LISTED else q)
        th = {"mine": grid, "probtor": PROBTOR, "probtor_listed": PROBTOR}.get(s, np.array([1.0]))
        n, first, early, seen = np.zeros((4, len(th))), [], np.zeros((2, len(th))), {}
        for k, h in enumerate(th):
            f = {}
            for i in marks(q, h):
                if i not in seen:
                    r = right(q, i, points)
                    free = None
                    if r:
                        t, spots = q[0][i], [(q[2][i], q[1][i])] + [(tor[x]["lon"], tor[x]["lat"]) for x in r]
                        free = not any(w["t0"] <= t < w["t1"] and any(shapely.contains_xy(w["area"], x, y) for x, y in spots) for w in war)
                    seen[i] = r, free
                r, free = seen[i]
                if begin <= q[0][i] < begin + 86400:
                    n[0, k] += 1
                    n[1, k] += bool(r)
                    if r:
                        early[:, k] += free, 1
                for x in r:
                    if tor[x]["day"] == day:
                        f[tor[x]["id"]] = min(f.get(tor[x]["id"], np.inf), q[0][i])
            ef = {x["id"]: x["ef"] for x in tor}
            n[2, k], n[3, k] = len(f), sum(ef[x] >= 2 for x in f)
            first.append(f)
        out[s] = n, first, early
    return out


def share(a, b):
    a, b = np.broadcast_arrays(np.asarray(a, float), np.asarray(b, float))
    return 100 * np.divide(a, b, out=np.full(a.shape, np.nan), where=b > 0)


def between(x, digits=1):
    x = np.asarray(x, float)
    return [round(float(v), digits) for v in np.nanpercentile(x, [5, 95])] if np.isfinite(x).any() else None


def draws(days, seed=1):
    """How often each day comes up when blocks of 5 days in a row are drawn again."""
    b = np.array([pd.Timestamp(d).toordinal() // BLOCK_DAYS for d in days])
    names, which = np.unique(b, return_inverse=True)
    return np.random.default_rng(seed).multinomial(len(names), np.full(len(names), 1 / len(names)), DRAWS)[:, which].astype(float).T


def same_marks(n, goal):
    """Marks and right marks a day of a source whose threshold is moved until it makes `goal` marks in all."""
    m = n[0].sum(1)
    k = np.flatnonzero(m >= goal)
    if not len(k):
        return n[0, 0], n[1, 0]
    a, b = k[-1], min(k[-1] + 1, len(m) - 1)
    f = 0 if m[a] == m[b] else (m[a] - goal) / (m[a] - m[b])
    return n[0, a] * (1 - f) + n[0, b] * f, n[1, a] * (1 - f) + n[1, b] * f


class Judged:
    def __init__(self, work, days, said, levels, processes=4):
        self.days, self.levels = days, levels
        said = said[said.day.isin(set(days))]
        s = said.score.to_numpy(float)
        # Thresholds for "at the same number of marks": evenly over the scores, and the levels themselves.
        self.grid = np.unique(np.r_[np.quantile(s, np.linspace(0, 1, STEPS)) if len(s) else [], list(levels.values())])
        tor, war = prepare.tornadoes(work), prepare.warnings(work)
        self.tornadoes = [q for q in tor if q["day"] in set(days)]
        meta = [json.load(open(f"{work}/said/{d}.json")) for d in days]
        self.there = np.array([m["probsevere_there"] >= 0.9 for m in meta], float)
        by, none, todo = dict(tuple(said.groupby("day"))), said[:0], []
        for d in days:
            b = prepare.run.begins(d)
            near = lambda x: x["t1"] > b - 7200 and x["t0"] < b + 93600
            todo.append((work, d, by.get(d, none), self.grid, [q for q in tor if near(q)], [w for w in war if near(w)]))
        with Pool(processes) as p:
            parts = p.map(one_day, todo, chunksize=4)
        self.n = {s: np.stack([p[s][0] for p in parts], 2) for s in parts[0]}
        self.early = {s: np.stack([p[s][2] for p in parts], 2) for s in parts[0]}
        self.first = {s: [[p[s][1][k] for p in parts] for k in range(self.n[s].shape[1])] for s in parts[0]}
        at = {d: i for i, d in enumerate(days)}
        self.all, self.strong = np.zeros(len(days)), np.zeros(len(days))
        for q in self.tornadoes:
            self.all[at[q["day"]]] += 1
            self.strong[at[q["day"]]] += q["ef"] >= 2
        self.w = draws(days)
        self.begin = {q["id"]: q["t0"] for q in self.tornadoes}

    def level(self, name):
        return int(np.flatnonzero(self.grid == self.levels[name])[0])

    def row(self, s, k, on):
        m, r, a, e = self.n[s][:, k] * on
        t, t2, w = self.all * on, self.strong * on, self.w
        lead = [(self.begin[i] - x) / 60 for f, o in zip(self.first[s][k], on) if o for i, x in f.items()]
        one = lambda a, b: None if not b else round(100 * float(a) / float(b), 1)
        free = self.early[s][:, k] * on
        return {
            "marks_a_day": round(float(m.sum() / on.sum()), 2), "marks": int(m.sum()), "right": one(r.sum(), m.sum()), "right_range": between(share(r @ w, m @ w)),
            "found": one(a.sum(), t.sum()), "found_range": between(share(a @ w, t @ w)), "ef2_found": one(e.sum(), t2.sum()), "ef2": f"{int(e.sum())} of {int(t2.sum())}",
            "minutes_ahead": round(float(np.median(lead)), 1) if lead else None,
            "right_marks_before_or_without_a_warning": None if s == "warnings" else [int(free[0].sum()), int(free[1].sum())],
        }  # fmt: skip

    def against(self, k, other, on):
        """Right marks at the same number of marks. ProbTor's threshold is moved to the level's marks; for TVS and warnings the candidate's own."""
        if other.startswith("probtor"):
            on = on * self.there
            a, b = self.n["mine"][:2, k] * on, same_marks(self.n[other] * on, (self.n["mine"][0, k] * on).sum())
        else:
            b = self.n[other][:2, 0] * on
            a = same_marks(self.n["mine"] * on, b[0].sum())
        d = share((a[1] - b[1]) @ self.w, np.maximum(on @ self.w, 1)) / 100
        out = {"marks": [round(float(a[0].sum()), 1), round(float(b[0].sum()), 1)], "right_marks": [round(float(a[1].sum()), 1), round(float(b[1].sum()), 1)], "difference_a_day": round(float((a[1] - b[1]).sum() / on.sum()), 3), "range": between(d, 3)}
        # Too few rows or marks to compare fairly?
        out["comparable"] = bool(abs(out["marks"][0] - out["marks"][1]) <= 0.05 * max(out["marks"][1], 1))
        return out

    def table(self, on):
        rows = {f"Candidate, {name}": self.row("mine", self.level(name), on) for name in self.levels}
        for name in self.levels:
            goal = (self.n["mine"][0, self.level(name)] * on * self.there).sum()
            m = (self.n["probtor"][0] * on * self.there).sum(1)
            k = int(np.argmin(abs(m - goal)))
            rows[f"ProbTor at {PROBTOR[k]:.0f}%, about as many marks as {name}"] = self.row("probtor", k, on * self.there)
        rows["ProbTor at 30%, all its storms"] = self.row("probtor", int(np.flatnonzero(PROBTOR == 30)[0]), on * self.there)
        rows["ProbTor at 30%, listed storms"] = self.row("probtor_listed", int(np.flatnonzero(PROBTOR == 30)[0]), on * self.there)
        return rows | {NAMES[s]: self.row(s, 0, on) for s in ("tvs", "warnings")}

    def part(self, on):
        out = {"days": int(on.sum()), "days_with_ProbSevere": int((on * self.there).sum()), "tornadoes": int((self.all * on).sum()), "ef2_and_stronger": int((self.strong * on).sum()), "table": self.table(on)}
        out["at_the_same_number_of_marks"] = {name: {NAMES[s]: self.against(self.level(name), s, on) for s in BASE} for name in self.levels}
        return out

    def result(self):
        every = np.ones(len(self.days))
        big = int(np.argmax(self.all))
        rest = every.copy()
        rest[big] = 0
        a = self.part(every)
        out = {"all_days": a, "biggest_day": {"day": self.days[big], "tornadoes": int(self.all[big])}, "without_the_biggest_day": self.part(rest)}
        r, x = a["table"]["Candidate, strong"], a["at_the_same_number_of_marks"]["strong"]
        free = r["right_marks_before_or_without_a_warning"]
        beats = lambda s: x[NAMES[s]]["comparable"] and x[NAMES[s]]["range"][0] > 0
        out["limits"] = {
            "1 right: at least 25 of 100, low end at least 18": bool((r["right"] or 0) >= 25 and r["right_range"][0] >= 18),
            "2 found: at least 20 of 100, and 40 of EF2 and stronger": bool((r["found"] or 0) >= 20 and (r["ef2_found"] or 0) >= 40),
            "3 more right marks than ProbTor (both ways) and TVS at the same number": bool(beats("probtor") and beats("probtor_listed") and beats("tvs")),
            "4 at least 10% of the right marks before a warning or without one": bool(free[1] and free[0] >= 0.1 * free[1]),
        }
        out["good_enough"] = all(out["limits"].values())
        return out


def text(part):
    f = lambda v, r=None: "–" if v is None else f"{v}" + (f" [{r[0]} to {r[1]}]" if r else "")
    lines = ["| | marks a day | right of 100 | found of 100 | EF2 and stronger | minutes ahead | right marks before or without a warning |", "|---|---|---|---|---|---|---|"]
    for name, r in part["table"].items():
        early = r["right_marks_before_or_without_a_warning"]
        lines.append(f"| {name} | {r['marks_a_day']} | {f(r['right'], r['right_range'])} | {f(r['found'], r['found_range'])} | {r['ef2']} | {f(r['minutes_ahead'])} | {'–' if early is None else f'{early[0]} of {early[1]}'} |")
    return "\n".join(lines)


def judge(work, days, said, levels, processes=4):
    missing = [d for d in days if not prepare.made(work, d)]
    if missing:
        raise SystemExit(f"prepare.py first: {len(missing)} days are missing or made by an older version")
    if "strong" not in levels:
        raise SystemExit('levels.json needs "strong"')
    said = said.copy()
    said["id"] = said["id"].fillna("").astype(str) if "id" in said else ""
    bad = said[["t", "lat", "lon", "east", "north", "score"]].isna().any(axis=1)
    if bad.any():
        raise SystemExit(f"{int(bad.sum())} rows with gaps")
    b = said.day.map(prepare.run.begins)
    if ((said.t < b - 2700) | (said.t > b + 86400 + 1800)).any():
        raise SystemExit("rows outside their day (12 UTC minus 45 minutes to 12 UTC plus 30)")
    return Judged(work, days, said, {k: float(v) for k, v in levels.items()}, processes)


if __name__ == "__main__":
    work, days, said, levels = sys.argv[1:5]
    days = sorted(set(open(days).read().split()))
    said = pd.read_parquet(said) if said.endswith(".parquet") else pd.read_csv(said, dtype={"day": str, "id": str})
    r = judge(work, days, said, json.load(open(levels))).result()
    if len(sys.argv) > 5:
        json.dump(r, open(sys.argv[5], "w"), indent=1)
    for k in ("all_days", "without_the_biggest_day"):
        p = r[k]
        print(f"\n{k.replace('_', ' ')}: {p['days']} days, {p['tornadoes']} tornadoes, {p['ef2_and_stronger']} of EF2 and stronger\n\n{text(p)}\n")
        for level, x in p["at_the_same_number_of_marks"].items():
            for s, v in x.items():
                print(f"{level} against {s}: {v['right_marks'][0]} right marks to {v['right_marks'][1]} of {v['marks'][1]}; a day {v['difference_a_day']} {v['range']}{'' if v['comparable'] else ' (not comparable: too few rows)'}")
    print("\nbiggest day:", r["biggest_day"], "\n")
    for k, v in r["limits"].items():
        print("met   " if v else "MISSED", k)
