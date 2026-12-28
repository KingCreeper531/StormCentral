"""
Version 2's one count on its 307 days (tornado-proof/VERSION-2.md), ready to start with one command. How it's used: ONCE.md.

  python once.py check <days.txt> <path 2's folder>                        is that table fit to be used? Reads no truth
  python once.py freeze <work> <one> <two> <voice.parquet> <line.json>     only after a lead by THIRD.md: the line with the voice, learned on the 232 days
  python once.py places <word.json> <out folder>                           only for a voice: what it is asked on the 307 days. Reads no truth
  python once.py count <work> <word.json> <out folder>                     the count, once
  python once.py rehearse <work> <one> <real> <two> <out folder>           the same on the 232 used days, whose numbers are known

word.json is the parent session's written word, put into the repository before the count:
  {"word": "<their sentence>", "list": "line" or "voice", "line": "<file>", "line_sha256": "…", "days": "<file with the 307>",
   "one": "<as-counted.parquet#chance>", "real": "<real.parquet#chance>", "two": "<folder>", "two_sha256": {"<file>": "…"},
   "one_sha256": "…", "real_sha256": "…", "voice": {"counted": "<row, chance>", "real": "<row, chance>"}, "voice_sha256": {"counted": "…", "real": "…"}}
The voice's two lines only for a voice, and for `places` not yet.
"""
import glob
import hashlib
import json
import os
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import rows
import join
import version2 as V

LINE = "191766f0bf05a1518c4fde07c0e49ab477a2bb67ef2cc6fd7684ccccb72ab6f8"
ASK = 0.02
TWO = {"day", "t", "lat", "lon", "east", "north", "id", "blend"}
sha = lambda f: hashlib.sha256(open(f, "rb").read()).hexdigest()
OF_ONE = {"one": "8c4fc7e1c039", "real": "2dba2fd817a6"}  # storms/late-lists on tornado-tables, as the keeper named them
lines_of = lambda f: open(f).read().split()
used = lambda: lines_of(os.path.join(rows.HERE, "counted/days.txt"))
files = lambda folder: sorted(glob.glob(f"{folder}/*.parquet"))


def check(listed, folder):
    import prepare

    want, bad = set(lines_of(listed)), []
    q = pd.concat([pd.read_parquet(f) for f in files(folder)], ignore_index=True)
    q["day"] = q.day.astype(str)
    say = lambda ok, what: (print("ok " if ok else "NO ", what), bad.append(what) if not ok else None)
    say(set(q) == TWO, f"only the agreed columns, so no truth: {sorted(q)}")
    say(set(rows.allowed(want)) == want, f"{len(want)} days, all free, none closed")
    say(not want & set(used()), "none of the 232 used days")
    say(set(q.day) <= want, "no row of another day")
    b = q.day.map({d: prepare.run.begins(d) for d in q.day.unique()})
    say(bool(((q.t >= b - 2700) & (q.t <= b + 86400 + 1800)).all()), "every row in its own 12 to 12 UTC day (45 min before, 30 after)")
    say(not q[list(TWO)].isna().any().any() and q.blend.between(0, 1).all(), "no gaps, chances from 0 to 1")
    say(not q.duplicated(["day", "t", "id"]).any(), "no storm twice at one moment")
    n = lambda x: f"{len(x) / len(want):.1f} a day"
    print(f"    rows on {q.day.nunique()} days; {n(q)}, of these {n(q[q.blend >= 0.3])} with 0.3 or more")
    for f in files(folder):
        print("   ", os.path.basename(f), sha(f))
    raise SystemExit(f"not fit: {bad}" if bad else 0)


def with_voice(q, row, voice, lines=None):
    """The asked rows with the voice's chance, and by `lines` the chance of each day's own fold."""
    import third

    v = pd.read_parquet(voice)
    assert v.row.is_unique and set(v.row) <= set(row), "rows that weren't asked about"
    q = q.iloc[row].assign(row=row)
    q["voice"] = q.row.map(v.set_index("row").chance.astype(float)).clip(0.01, 0.99).to_numpy()
    if lines is None:
        return q
    x, f, p = third.columns(q, third.THREE), q.day.map({d: rows.fold(d) for d in q.day.unique()}).to_numpy(), np.zeros(len(q))
    for k, m in enumerate(lines):
        p[f == k] = 1 / (1 + np.exp(-(((x[f == k] - m["mean"]) / m["sd"]) @ np.array(m["weights"]) + m["constant"])))
    return q.assign(score=p)


def freeze(work, one, two, voice, out):
    import count as C
    import third

    days = rows.allowed(used())
    q = join.table(rows.load(one, days), rows.load(two, days), C.Truth(work), days)
    ask = pd.read_parquet(os.path.join(rows.HERE, third.ASKED))
    assert (q.id.to_numpy()[ask.row] == ask.id.to_numpy()).all(), "other tables than those the places were made from"
    q, w, lines = with_voice(q, ask.row.to_numpy(), voice), rows.day_weights(days, work), []
    x, y, u = third.columns(q, third.THREE), q.y.to_numpy(bool), q.day.map(w).to_numpy(float)
    for f in range(5):
        k = q.day.map({d: rows.apart(d, f) for d in days}).to_numpy(bool)
        m = join.Line(x[k], y[k], u[k])
        lines.append({"mean": m.m.tolist(), "sd": m.s.tolist(), "weights": m.lr.coef_[0].tolist(), "constant": float(m.lr.intercept_[0]), "days": int(q.day[k].nunique())})
    json.dump({"inputs": [n + e for n in third.THREE for e in ("", " says something")], "folds": lines}, open(out, "w"), indent=1)
    print(out, sha(out))


def read(word, rehearsal=False, answered=True):
    w = json.load(open(word)) if isinstance(word, str) else word
    days = lines_of(w["days"])
    assert w["word"].strip() and w["list"] in ("line", "voice"), "no written word"
    assert sha(w["line"]) == w["line_sha256"], "another line than the one named"
    assert w["list"] == "voice" or w["line_sha256"] == LINE, "not the line frozen on 2026-12-25"
    assert rows.allowed(days) == sorted(days) and len(set(days)) == len(days), "a day that may not be opened, or one twice"
    if not rehearsal:
        assert len(days) == 307 and not set(days) & set(used()), "not the 307 days"
        assert {os.path.basename(f): sha(f) for f in files(w["two"])} == w["two_sha256"], "path 2's table isn't the one handed over"
        for k, begins in OF_ONE.items():
            assert sha(w[k].partition("#")[0]) == w[f"{k}_sha256"] and w[f"{k}_sha256"].startswith(begins), f"another table of path 1 than the one named: {k}"
            assert w[k].endswith("#chance"), f"another column than the frozen chance: {k}"
        if w["list"] == "voice" and answered:
            for k in ("counted", "real"):
                assert sha(w["voice"][k]) == w["voice_sha256"][k], f"another file of the voice than the one named: {k}"
    return w, sorted(days)


def said(w, days, one):
    """What both paths say, and the two-path line's chance: no truth anywhere near."""
    q = join.table(rows.load(one, days), rows.load(w["two"], days), V.Silent(), days).drop(columns="y")
    q["two_line"] = V.line(q, json.load(open(os.path.join(rows.HERE, "version-2-line.json")))["folds"])
    return q


asked = lambda q: np.flatnonzero((q.two_line >= ASK) | (q.score >= ASK))


def places(word, out):
    w, days = read(word, answered=False)
    os.makedirs(out, exist_ok=True)
    for name, one in (("counted", w["one"]), ("real", w["real"])):
        q = said(w, days, one)
        k = asked(q)
        f = f"{out}/places-{name}.parquet"
        q.iloc[k][["day", "t", "lat", "lon", "east", "north", "id"]].assign(row=k).to_parquet(f, index=False)
        print(name, len(k), "places on", q.day.iloc[k].nunique(), "of", len(days), "days", sha(f))


def lists(w, days, name):
    q = said(w, days, w["one"] if name == "counted" else w["real"])
    old = q.loc[q["from"] == "one", V.KEEP]
    if w["list"] == "line":
        return old, q.assign(score=q.two_line)[V.KEEP]
    return old, with_voice(q, asked(q), w["voice"][name], json.load(open(w["line"]))["folds"])[V.KEEP]


def by_line(old, new, days, tor, war):
    """gain.py at 5 marks a day."""
    import gain

    out = []
    for q in (old, new):
        b = q.day.map({d: gain.prepare.run.begins(d) for d in days}).astype(float)
        out.append(gain.count(q[(q.t >= b - 2700) & (q.t <= b + 88200)].assign(day=q.day.astype(str)), days, tor, war, 5)[0])
    return out


def by_voice(old, new, days, tor, war):
    """Tornadoes with a right mark before touchdown at 2.7 marks a day, days not weighted."""
    import alone as A
    import gain

    out, none = [], np.empty(0)
    near = lambda d: [x for x in tor if x["t1"] > gain.prepare.run.begins(d) - 7200 and x["t0"] < gain.prepare.run.begins(d) + 93600]
    for q in (old, new):
        by = dict(tuple(q.groupby("day")))
        A.GOT.update(near={d: near(d) for d in days}, by={d: by.get(d, q[:0]) for d in days})
        with Pool(4) as pool:
            r = A.at_level(pool, {d: by[d].score.to_numpy(float) if d in by else none for d in days}, days, dict.fromkeys(days, 1), 2.7)[1]
        out.append({"marks": np.array([x[0] for x in r], float), "right": np.array([x[1] for x in r], float), "before touchdown": A.before(r), "found": np.array([len(x[2]) for x in r], float)})
    return out


def count(work, word, out, rehearsal=False):
    import gain

    w, days = read(word, rehearsal)
    print("word:", w["word"], "| word.json" if isinstance(word, str) else "", sha(word) if isinstance(word, str) else "")
    os.makedirs(out, exist_ok=True)
    assert not os.listdir(out), "there is something in the folder: it is counted once"
    line = w["list"] == "line"
    number, how = ("to come", by_line) if line else ("before touchdown", by_voice)
    made = {name: lists(w, days, name) for name in ("counted", "real")}  # all of it before the truth is opened
    for name, pair in made.items():
        for who, q in zip(("idea-6", "version-2"), pair):
            q.to_parquet(f"{out}/{name}-{who}.parquet")
            print(f"{name}-{who}.parquet", len(q), "rows", sha(f"{out}/{name}-{who}.parquet"), flush=True)
    tor, war = gain.prepare.tornadoes(work), gain.prepare.warnings(work)
    total = np.array([sum(x["day"] == d for x in tor) for d in days], float)
    big = np.argsort(-total, kind="stable")[:3]
    gain.J.DRAWS = gain.DRAWS
    draws, verdict = gain.J.draws(days), {}
    print(f"\n{len(days)} days, {int(total.sum())} tornadoes; the three biggest: {', '.join(days[k] for k in big)}")
    for name, (old, new) in made.items():
        a, b = how(old, new, days, tor, war)
        print(f"\n**{'As counted' if name == 'counted' else 'With the real times'}**\n\n| | idea 6 | version 2 | difference | 90% | 95% | 99% | 99.5% | without the three biggest days |\n" + "|---" * 9 + "|")
        d = {}
        for k in a:
            x = b[k] - a[k]
            y = x.copy()
            y[big] = 0
            r = lambda p: "{:+.0f} to {:+.0f}".format(*np.percentile(x @ draws, [50 - p / 2, 50 + p / 2]))
            d[k] = x.sum(), y.sum(), np.percentile(x @ draws, 0.5), a[k].sum(), b[k].sum()
            print(f"| {k} | {a[k].sum():.0f} | {b[k].sum():.0f} | {x.sum():+.0f} | {r(90)} | {r(95)} | {r(99)} | {r(99.5)} | {y.sum():+.0f} |")
        m = " (real times)" if name == "real" else ""
        if name == "counted":
            verdict[f"99% range of '{number}' above zero"] = d[number][2] > 0
        else:
            verdict[f"'{number}' above zero{m}"] = d[number][0] > 0
        verdict[f"above zero without the three biggest days{m}"] = d[number][1] > 0
        if line:
            verdict[f"right marks don't fall, with and without those days{m}"] = d["right"][0] >= 0 and d["right"][1] >= 0
        else:
            verdict[f"right marks at least 95 of 100{m}"] = d["right"][4] >= 0.95 * d["right"][3]
    print("\n" + "\n".join(f"- {k}: {'yes' if v else 'NO'}" for k, v in verdict.items()))
    if isinstance(word, str):
        print("\nword.json", sha(word))
    print("\nBy VERSION-2.md:", ("PASSED" if all(verdict.values()) else "not shown") + (" (a rehearsal on used days, worth nothing)" if rehearsal else ""))


def rehearse(work, one, real, two, out, line=None, counted=None, voice_real=None):
    f = line or os.path.join(rows.HERE, "version-2-line.json")
    count(work, {"word": "a rehearsal", "list": "voice" if line else "line", "line": f, "line_sha256": sha(f), "days": os.path.join(rows.HERE, "counted/days.txt"), "one": one, "real": real, "two": two, "voice": {"counted": counted, "real": voice_real}}, out, True)


if __name__ == "__main__":
    {"check": check, "freeze": freeze, "places": places, "count": count, "rehearse": rehearse}[sys.argv[1]](*sys.argv[2:])
