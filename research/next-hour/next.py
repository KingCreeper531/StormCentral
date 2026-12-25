"""The rules of NEXT.md, 2, for a new network against the one the map runs with.

    next.py fix <choose results> <choose2 results> <new> <out.json>       what "within the hour" means for the new one (counted on the first choose days) and its cut-offs
    next.py check <set> <results folder> <new> <fixed.json> [others]      the rules 1 to 6; others are only shown

Today's network keeps its table and cut-offs from chosen.json.
"""
import json, sys
import numpy as np
from report import *
from chance import P, brier, days_of
from groups import pairs_in
from proof import FILE, less, said_at, steps, word
from reach import pairs, table_from
from score import POINT

OLD = "net_a"
wrong = lambda h, p: np.stack([(h[:, 1] * (1 - p) ** 2 + (h[:, 0] - h[:, 1]) * p ** 2).sum(1), h[:, 0].sum(1)], 1)
skill = lambda R, a, b: R.value(lambda x, y: 100 * (1 - x[0] / np.maximum(y[0], 1e-9)), a, b)

def fix(choose, choose2, new, out):
    F, res = json.load(open(FILE)), {"within": {}, "announce": {}}
    C, D = Results("choose", choose, [new]), Results("choose2", choose2, [new, OLD])
    for t in (20, 35):
        res["within"][t] = np.round(1000 * table_from(C, new, t)).astype(int).tolist()
        most = far(said_at(pairs(D, OLD, t), F["announce"][OLD][str(t)]).sum(0)); h = pairs(D, new, t)
        res["announce"][t] = next(u for u in range(1, 1001) if far(said_at(h, u).sum(0)) <= most)
    json.dump(res, open(out, "w"), separators=(",", ":"))

def check(which, folder, new, fixed, others=()):
    F, G = json.load(open(FILE)), json.load(open(fixed)); names = [new, OLD, new + "_blind", *others]; R = Results(which, folder, names)
    print(f"{new} against {OLD}, {len({i for i, _ in R.meta})} days, {len(R.meta)} starts\n"); met = []
    def rule(n, ok, text): met.append((n, ok)); print(f"- {n}. {'yes' if ok else 'NO'}: {text}")
    table = {(n, t): np.array(F["within"][OLD][str(t)] if n == OLD else G["within"][str(t)]) / 1000 for n in names for t in (20, 35)}
    h = {(n, t): pairs(R, n, t) for n in names for t in (20, 35)}
    for t, least in ((20, .02), (35, .04)):
        x, y = said_at(h[new, t], G["announce"][str(t)]), said_at(h[OLD, t], F["announce"][OLD][str(t)])
        c, f = less(R.value(pod, x), R.value(pod, y)), less(R.value(far, x), R.value(far, y))
        rule(1, c[0] >= least and word(c) == "win" and span(f[1])[0] <= 0, f"{t} dBZ caught {show(R.value(pod, x))} and {show(R.value(pod, y))}, difference {show(c)}; false {show(R.value(far, x))} and {show(R.value(far, y))}, difference {show(f)}")
    for t in (20, 35):
        d = skill(R, wrong(h[new, t], table[new, t]), wrong(h[OLD, t], table[OLD, t])); rule(2, word(d) == "win", f"{t} dBZ within the hour, Brier score better by {show(d, 1)} %")
    for t in (20, 35):
        for l in SCORED:
            d = skill(R, brier(days_of(R, new, l, t)), brier(days_of(R, OLD, l, t))); rule(3, word(d) != "loss", f"{t} dBZ, {l} min, Brier score better by {show(d, 1)} %")
    y, x = np.meshgrid(np.arange(146) * POINT + POINT // 2, np.arange(292) * POINT + POINT // 2, indexing="ij")
    reg, whole = region_map()[np.minimum(y // 250, 6), np.minimum(x // 250, 13)], range(1, 13)
    for name, months, where in [*((s, m, reg > -1) for s, m in (("winter", (12, 1, 2)), ("spring", (3, 4, 5)), ("summer", (6, 7, 8)), ("fall", (9, 10, 11)))), *((g, whole, reg == k) for k, g in enumerate(REGIONS))]:
        for t in (20, 35):
            d = skill(R, *(wrong(pairs_in(R, n, t, months, where), table[n, t]) for n in (new, OLD))); rule(3, word(d) != "loss", f"{t} dBZ within the hour, {name}, Brier score better by {show(d, 1)} %")
    a, b = (R.value(csi, R.by_day(n, "new_60_35")) for n in (new, OLD)); d = less(a, b); rule(4, word(d) == "win", f"new storms, 60 min, CSI {show(a)} and {show(b)}, difference {show(d)}")
    for t in (20, 35):
        p = table[new, t]; some = h[new, t][:, 0, p >= .05].sum()
        rows = [(said, came) for j, said, came, c in steps(R, h[new, t], p) if c >= 0.01 * some and said >= 5]
        rule(5, max(abs(s - c[0]) for s, c in rows) <= 5, f"{t} dBZ, said and came: " + "; ".join(f"{s:.0f}: {show(c, 0)}" for s, c in rows))
    for t in (20, 35):
        d = skill(R, wrong(h[new + "_blind", t], table[new, t]), wrong(h[OLD, t], table[OLD, t])); rule(6, d[0] >= -1, f"{t} dBZ within the hour with every extra missing, Brier score better by {show(d, 1)} %")
    print("\nRules met: " + ", ".join(f"{n} {'yes' if all(ok for k, ok in met if k == n) else 'NO'}" for n in range(1, 7)))
    for n in others:
        # A table and cut-offs of its own would need more days: the chances of each lead can be compared as they are.
        print(f"\n{n} against {OLD}, Brier score better by %: " + "; ".join(f"{t} dBZ, {l} min {show(skill(R, brier(days_of(R, n, l, t)), brier(days_of(R, OLD, l, t))), 1)}" for t in (20, 35) for l in SCORED))
        print(f"\n{new} against {n}, Brier score better by %: " + "; ".join(f"{t} dBZ, {l} min {show(skill(R, brier(days_of(R, new, l, t)), brier(days_of(R, n, l, t))), 1)}" for t in (20, 35) for l in SCORED))

if __name__ == "__main__":
    if sys.argv[1] == "fix": fix(*sys.argv[2:6])
    else: check(*sys.argv[2:6], sys.argv[6].split(",") if len(sys.argv) > 6 else ())
