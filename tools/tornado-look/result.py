"""Tables, the quick stop, the choice of thresholds and the limits, exactly as RULES.md says. Used for the choice days and the proof."""
import numpy as np

import score as S

THRESHOLDS = np.round(np.r_[np.arange(0.02, 0.90, 0.01), np.arange(0.90, 0.9951, 0.005)], 3)
PERCENT = np.arange(1, 101)
USUAL_PROBTOR = 30


class Counts:
    """All four sources on some days: per threshold and day marks, right marks, tornadoes found, of EF2 and stronger."""

    def __init__(self, cases, tornadoes, days, begins, probsevere_there):
        self.cases, self.tornadoes, self.days, self.begins = cases, [q for q in tornadoes if q["day"] in set(days)], days, begins
        self.n, self.first = {}, {}
        for src, th in (("network", THRESHOLDS), ("two", THRESHOLDS), ("probtor", PERCENT), ("tvs", [1]), ("warned", [1])):
            self.n[src], self.first[src] = S.evaluate(cases, src, th, days, self.tornadoes, begins)
        self.all, self.strong = S.total(self.tornadoes, days), S.total(self.tornadoes, days, 2)
        # Days on which ProbTor can be compared.
        self.ps = np.array([probsevere_there[d] >= 0.9 for d in days], float)
        self.w = S.draws(len(days))

    def row(self, src, k=0, mask=None):
        mask = np.ones(len(self.days)) if mask is None else mask
        m, r, a, e = self.n[src][:, k] * mask
        w, t, t2 = self.w.T, self.all * mask, self.strong * mask
        ids = {q["id"] for q, on in ((q, mask[self.days.index(q["day"])]) for q in self.tornadoes) if on}
        lead = S.ahead({i: x for i, x in self.first[src][k].items() if i in ids}, self.tornadoes)
        pct = lambda a, b: round(float(S.share(a, b)), 1)
        return {
            "marks_a_day": round(m.sum() / mask.sum(), 2),
            "marks": int(m.sum()),
            "right": pct(r.sum(), m.sum()),
            "right_range": S.between(S.share(r @ w, m @ w)),
            "found": pct(a.sum(), t.sum()),
            "found_range": S.between(S.share(a @ w, t @ w)),
            "tornadoes": int(t.sum()),
            "ef2_found": pct(e.sum(), t2.sum()) if t2.sum() else None,
            "ef2": f"{int(e.sum())} of {int(t2.sum())}",
            "minutes_ahead": round(float(np.median(lead)), 1) if len(lead) else None,
            "ahead_at_all": pct((lead > 0).sum(), len(lead)) if len(lead) else None,
        }

    def quick_stop(self, goal=20):
        ps = self.ps
        n, p, t = self.n["network"] * ps, self.n["probtor"] * ps, self.all * ps
        a, fa = S.at_found(n, t, goal)
        b, fb = S.at_found(p, t, goal)
        a_, _ = S.at_found(n, t, goal, self.w)
        b_, _ = S.at_found(p, t, goal, self.w)
        ra = S.between(a_)
        return {
            "network_right": round(float(a[0]), 1), "network_range": ra, "network_found": round(float(fa[0]), 1),
            "probtor_right": round(float(b[0]), 1), "probtor_range": S.between(b_), "probtor_found": round(float(fb[0]), 1),
            "difference_range": S.between(a_ - b_), "stop": bool(ra[1] < b[0]),
        }  # fmt: skip

    def choose(self):
        """The strong and the weaker threshold."""
        m, r, a, e = (self.n["network"][i].sum(1) for i in range(4))
        worst = np.nan_to_num(np.minimum.reduce([S.share(r, m) / 25, S.share(a, self.all.sum()) / 20, S.share(e, self.strong.sum()) / 40]))
        k = int(np.flatnonzero(worst >= worst.max() - 1e-9)[-1])
        ps = self.ps
        p = self.n["probtor"][:, USUAL_PROBTOR - 1] * ps
        usual = S.share(p[1].sum(), p[0].sum())
        m2, r2 = self.n["two"][0].sum(1), self.n["two"][1].sum(1)
        ok = np.flatnonzero((S.share(r2, m2) >= usual) & (m2 <= 3 * m[k]) & (THRESHOLDS < THRESHOLDS[k]))
        return {"strong": float(THRESHOLDS[k]), "strong_weakest_limit": round(float(worst[k]), 3), "weaker": float(THRESHOLDS[ok[0]]) if len(ok) else None, "probtor_30_right": round(float(usual), 1)}

    def against(self, src, other):
        """Right marks a day more than ProbTor or TVS at the same number of marks. src: (source, threshold's number)."""
        if other == "probtor":
            ps = self.ps
            mine, theirs = self.n[src[0]][:, src[1]] * ps, S.same_marks(self.n["probtor"] * ps, (self.n[src[0]][0, src[1]] * ps).sum())
            a, b = mine[1], theirs[1]
            marks = mine[0].sum(), theirs[0].sum()
        else:
            ps = np.ones(len(self.days))
            theirs = self.n["tvs"][:, 0]
            mine = S.same_marks(self.n[src[0]], theirs[0].sum())
            a, b = mine[1], theirs[1]
            marks = mine[0].sum(), theirs[0].sum()
        w = self.w.T
        d = ((a - b) @ w) / np.maximum(ps @ w, 1)
        return {"marks": [round(float(x), 1) for x in marks], "right_marks": [round(float(a.sum()), 1), round(float(b.sum()), 1)], "difference_a_day": round(float((a - b).sum() / ps.sum()), 3), "range": [round(float(x), 3) for x in np.percentile(d, [5, 95])]}


def index(threshold):
    return int(np.argmin(np.abs(THRESHOLDS - threshold)))


def limits(precision, recall, k, early, src="network"):
    """The four limits. precision: Counts of the random days, recall: Counts of the random tornadoes, early: (without a warning, all right marks)."""
    a, b = precision.row(src, k), recall.row(src, k)
    p, t = precision.against((src, k), "probtor"), precision.against((src, k), "tvs")
    e = 100 * early[0] / early[1] if early[1] else 0.0
    return {
        "1 right": {"value": a["right"], "range": a["right_range"], "met": bool(a["right"] >= 25 and a["right_range"][0] >= 18)},
        "2 found": {"value": b["found"], "ef2": b["ef2_found"], "met": bool(b["found"] >= 20 and (b["ef2_found"] or 0) >= 40)},
        "3 against ProbTor": p | {"met": p["range"][0] > 0},
        "3 against TVS": t | {"met": t["range"][0] > 0},
        "4 before a warning or without": {"value": round(e, 1), "of": early[1], "met": e >= 10},
    }
