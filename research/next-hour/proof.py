"""Everything that has to be fixed before the proof days, and the verdicts A to D of TEST.md.

    proof.py fix <choose results> <train results> <cuts.json> <folder with the weights> <network>   writes chosen.json
    proof.py check <set> <results folder>                                                          reads it

chosen.json holds what "within the hour" means for each method (counted on
training days: chance in thousandths for 0, 1, ... 1000, the highest chance of
any lead), all cut-offs, and the fingerprints of the weights.
"""
import hashlib, json, os, sys
import numpy as np
from report import *
from chance import P, STEPS, brier, days_of
from reach import pairs, table_from

FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "chosen.json")
SIMPLE, BLURS, TODAY = ("persistence", "app_fine", "flow"), ("blurred", "blurred_app"), "app_fine"

def word(d): lo, hi = span(d[1]); return "win" if lo > 0 else "loss" if hi < 0 else "tie"
def less(x, y): return x[0] - y[0], x[1] - y[1]

def said_at(h, u):
    """Per day: came and announced, announced, came, when a highest chance of `u` or more counts as announced."""
    return np.stack([h[:, 1, u:].sum(1), h[:, 0, u:].sum(1), h[:, 1].sum(1)], 1)

def fix(choose, train, cuts, store, network):
    names = [TODAY, *BLURS, network]
    C, T = Results("choose", choose, names), Results("train", train, names)
    out = {"network": network, "within": {}, "announce": {}, "cuts": {n: json.load(open(cuts))[n] for n in names[1:]},
           "sha256": {f: hashlib.sha256(open(f"{store}/{f}", "rb").read()).hexdigest() for f in ("blurred.npz", "blurred_app.npz", f"{network}.pt")}}
    for t in (20, 35):
        today = far(said_at(pairs(C, TODAY, t), 1).sum(0))
        for n in names:
            out["within"].setdefault(n, {})[t] = np.round(1000 * table_from(T, n, t)).astype(int).tolist()
            if n == TODAY: continue
            # The lowest cut-off whose share of false alarms on the choose days isn't above today's.
            h = pairs(C, n, t)
            out["announce"].setdefault(n, {})[t] = next(u for u in range(1, 1001) if far(said_at(h, u).sum(0)) <= today)
    json.dump(out, open(FILE, "w"), separators=(",", ":"))

def steps(R, h, p):
    """Said and came per step, in points, with their range, and the number of places."""
    b = np.digitize(p, STEPS) - 1
    for j in range(len(STEPS) - 1):
        k = b == j; two = np.stack([h[:, 1, k].sum(1), h[:, 0, k].sum(1)], 1); n = two[:, 1].sum()
        if n: yield j, 100 * (h[:, 0, k] * p[k]).sum() / n, tuple(100 * x for x in R.value(lambda x: x[0] / np.maximum(x[1], 1), two)), n

def question_a(R, n):
    bad, blurs = [], () if n in BLURS else BLURS  # a blurred method is measured against 1 to 3 only
    def need(ok, text):
        if not ok: bad.append(text)
    hits = lambda m, l, t, g="all": R.value(csi, R.by_day(m, f"hits_{l}_{t}", g))
    for l, t in ((30, 20), (60, 20), (30, 35), (60, 35)):
        x = hits(n, l, t); b = R.value(bias, R.by_day(n, f"hits_{l}_{t}"))[0]; need(0.8 <= b <= 1.25, f"bias {b:.2f} at {l} min, {t} dBZ")
        near = R.value(fss(1), R.by_day(n, f"fss_{l}_{t}"))
        for m in (*SIMPLE, *blurs):
            y = hits(m, l, t); d = less(x, y)
            need(word(d) == "win" and (m in blurs or x[0] >= 1.05 * y[0]), f"CSI against {m}, {l} min, {t} dBZ: {show(d)}, {100 * (x[0] / y[0] - 1):.0f} % higher")
            d = less(near, R.value(fss(1), R.by_day(m, f"fss_{l}_{t}"))); need(d[0] > 0, f"FSS at 10 km against {m}, {l} min, {t} dBZ: {show(d)}")
    for m in (*SIMPLE, *blurs):
        for l in SCORED:
            for t in THRESHOLDS:
                d = less(hits(n, l, t), hits(m, l, t)); need(word(d) != "loss", f"clearly worse than {m}, {l} min, {t} dBZ: {show(d)}")
        for g in ("winter", "spring", "summer", "fall", *REGIONS):
            d = less(hits(n, 30, 20, g), hits(m, 30, 20, g)); need(word(d) != "loss", f"clearly worse than {m} in {g}: {show(d)}")
    for t in (20, 35):
        for l in SCORED:
            h = days_of(R, n, l, t); some = h[:, 0, 1:].sum()
            for j, said, came, c in steps(R, h, P): need(c < 0.01 * some or abs(said - came[0]) <= 5, f"{l} min, {t} dBZ: said {said:.0f}, came {show(came, 0)}")
            for m in blurs:
                d = R.value(lambda a, b: 100 * (1 - a[0] / b[0]), brier(h), brier(days_of(R, m, l, t)))
                need(word(d) == "win", f"Brier skill against {m}, {l} min, {t} dBZ, %: {show(d, 1)}")
    return bad

def check(which, folder):
    F = json.load(open(FILE)); net = F["network"]
    R = Results(which, folder, [*SIMPLE, *BLURS, net]); print(f"{len({i for i, _ in R.meta})} days, {len(R.meta)} starts\n")
    for n in (net, *BLURS[::-1]):
        print(f"## {n}\n"); bad = question_a(R, n)
        print("- A, clearly better: " + ("yes, every point" if not bad else "no"), *(f"  - {b}" for b in bad), sep="\n")
        for t in (20, 35):
            h, p = pairs(R, n, t), np.array(F["within"][n][str(t)]) / 1000
            some = h[:, 0, p >= .05].sum(); rows, worst = [], 0
            for j, said, came, c in steps(R, h, p):
                counts = c >= 0.01 * some and said >= 5
                rows.append(f"said {said:.0f}, came {show(came, 0)}" + ("" if counts else " (not counted)"))
                if counts: worst = max(worst, abs(said - came[0]))
            print(f"- B, within the hour, {t} dBZ: {'win' if worst <= 5 else 'loss'}, at most {worst:.1f} points off\n  - " + "\n  - ".join(rows))
            q = pairs(R, TODAY, t); pt = np.array(F["within"][TODAY][str(t)]) / 1000
            wrong = lambda h, p: np.stack([(h[:, 1] * (1 - p) ** 2 + (h[:, 0] - h[:, 1]) * p ** 2).sum(1), h[:, 0].sum(1)], 1)
            d = R.value(lambda a, b: 100 * (1 - a[0] / b[0]), wrong(h, p), wrong(q, pt)); print(f"- C, {t} dBZ, better than today's picture by %: {show(d, 1)}: {word(d)}")
            x, y = said_at(h, F["announce"][n][str(t)]), said_at(q, 1)
            c, f = less(R.value(pod, x), R.value(pod, y)), less(R.value(far, x), R.value(far, y))
            print(f"- D, {t} dBZ: caught {show(R.value(pod, x))} and today {show(R.value(pod, y))}, difference {show(c)}; false {show(R.value(far, x))} and {show(R.value(far, y))}, difference {show(f)}: "
                  + ("win" if word(c) == "win" and span(f[1])[0] <= 0 else "loss" if word(c) == "loss" else "tie"))
        print()

if __name__ == "__main__":
    if sys.argv[1] == "fix": fix(*sys.argv[2:7])
    else: check(sys.argv[2], sys.argv[3])
