"""
Step E, the proof on 2023 to 2026: 60 random days for "right out of 100", 800 random tornadoes for "found out of 100".

  python proof.py <work> lists                                  storm lists, one day per request with a pause
  python proof.py <work> network <decode.cjs> <tornet.onnx>     radar volumes through the network
  python proof.py <work> probsevere                             ProbTor for the same storms
  python proof.py <work> count                                  the tables and the limits → proof.json
"""
import glob
import json
import os
import sys

import jobs
import probsevere
import proof_draw
import result
import run
import score
import truth

HERE = os.path.dirname(os.path.abspath(__file__))
CHUNK = 18


def load(work):
    """All tornadoes, the drawn ones, the random days and every day needed."""
    draw = json.load(open(os.path.join(HERE, "proof-draw.json")))
    tor, _ = proof_draw.tornadoes(work)
    ids = set(draw["tornadoes"])
    pick = [q for q in tor if q["id"] in ids]
    return tor, pick, draw["days"], sorted({*draw["days"], *(q["day"] for q in pick)})


def storms_of(work, days, random, pick):
    """Every storm on the random days; on the others only those that a drawn tornado passed."""
    out = {}
    for d in days:
        e = run.linked(work, d)
        if d not in random:
            e = run.near(e, [q for q in pick if q["day"] == d])
        if len(e):
            out[d] = e
    return out


def fetch(work, what, *args):
    _, pick, random, days = load(work)
    for c in range(0, len(days), CHUNK):
        o = f"{work}/{'vol' if what == 'network' else 'ps'}{c // CHUNK:02d}"
        if not os.path.exists(o + ".json"):
            es = storms_of(work, days[c : c + CHUNK], random, pick)
            info = (run.volume_jobs if what == "network" else run.probsevere_jobs)(es, o + ".part")
            json.dump(info, open(o + ".info", "w"))
            os.rename(o + ".part", o + ".json")
        js = json.load(open(o + ".json"))
        jobs.score(js, *args, o) if what == "network" else probsevere.run(js, o)
        print(c // CHUNK, len(js), flush=True)


def plain(x):
    return x.item() if hasattr(x, "item") else str(x)


def warnings(work):
    # The yearly files overlap by a day.
    war = {w["id"]: w for w in truth.warnings(sorted(glob.glob(f"{work}/warn/*.zip")))}
    return sorted(war.values(), key=lambda w: w["t0"])


def scored(work):
    """The jobs, cell → score, what happened to the volumes, cells without a volume file."""
    js, net, volumes, without = [], {}, {}, 0
    for o in sorted(glob.glob(f"{work}/vol??.json")):
        js += json.load(open(o))
        without += json.load(open(o[:-5] + ".info"))[1]
        s, n = run.read_scores(o[:-5])
        net |= s
        volumes = {k: volumes.get(k, 0) + v for k, v in n.items()}
    return js, net, volumes, without


def count(work):
    frozen = proof_draw.frozen()
    tor, pick, random, days = load(work)
    war = warnings(work)
    js, net, volumes, without = scored(work)
    ps, there = {}, {}
    for o in sorted(glob.glob(f"{work}/ps??.json")):
        ps |= run.read_probtor(o[:-5])
        there |= json.load(open(o[:-5] + ".info"))[1]

    # Right out of 100: every storm of the random days. Found out of 100: the drawn tornadoes and the storms they passed.
    begins = {d: run.begins(d) for d in days}
    es = storms_of(work, random, random, pick)
    a = result.Counts(run.cases(es, js, net, ps, tor, war), tor, random, begins, {d: there.get(d, 0) for d in random})
    on = sorted({q["day"] for q in pick})
    each = {}
    for d in on:
        e = run.near(run.linked(work, d), [q for q in pick if q["day"] == d])
        if len(e):
            each[d] = e
    b = result.Counts(run.cases(each, js, net, ps, pick, war), pick, on, begins, {d: there.get(d, 1) for d in on})

    strong, weaker = result.index(frozen["strong_threshold"]), result.index(frozen["weaker_threshold_two_scans_in_a_row"])
    early = {}
    for name, src, th in (("network, strong", "network", frozen["strong_threshold"]), ("network, weaker", "two", frozen["weaker_threshold_two_scans_in_a_row"]), ("ProbTor at 30%", "probtor", 30), ("TVS", "tvs", 1)):
        x = score.unwarned(a.cases, src, th, tor, war, begins).values()
        early[name] = [sum(v[0] for v in x), sum(v[1] for v in x)]
    sources = {"network, strong": ("network", strong), "network, weaker": ("two", weaker), "ProbTor at 30%": ("probtor", 29), "TVS": ("tvs", 0), "tornado warnings": ("warned", 0)}
    rows = lambda c: {n: c.row(s, k, c.ps if s == "probtor" else None) for n, (s, k) in sources.items()}
    listed = {i for c in b.cases for i, _ in c.hits}
    drawn = {q["id"]: q for q in pick}
    out = {
        "random_days": {"days": len(random), "days_with_ProbSevere": int(a.ps.sum()), "storms": len(a.cases), "tornadoes": len(a.tornadoes), "ef2": int(a.strong.sum()), "rows": rows(a)},
        "drawn_tornadoes": {
            "tornadoes": len(pick), "days": len(on), "days_with_ProbSevere": int(b.ps.sum()), "ef2": int(b.strong.sum()),
            "from_reports": sum(str(q["id"]).startswith("report") for q in pick),
            "with_a_storm_on_the_list": len(listed & set(drawn)), "ef2_with_a_storm_on_the_list": sum(drawn[i]["ef"] >= 2 for i in listed if i in drawn),
            "rows": rows(b),
        },
        "right_marks_without_a_warning_in_effect": early,
        "limits_strong": result.limits(a, b, strong, early["network, strong"]),
        "limits_weaker": result.limits(a, b, weaker, early["network, weaker"], "two"),
        "scans": {**volumes, "asked for": len(js), "cells without a volume file": without},
    }  # fmt: skip
    json.dump(out, open(os.path.join(HERE, "proof.json"), "w"), indent=1, default=plain)
    return out, a, b


if __name__ == "__main__":
    work, what, *args = sys.argv[1:]
    if what == "lists":
        for f in ("cells", "st"):
            os.makedirs(f"{work}/{f}", exist_ok=True)
        for day in load(work)[3]:
            run.cells(work, day)
            run.linked(work, day)
    elif what == "count":
        print(json.dumps(count(work)[0], indent=1, default=plain))
    else:
        fetch(work, what, *args)
