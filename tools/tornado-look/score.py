"""
Scores the network, ProbTor, TVS and warnings on the same storms, with the same truth and the same time window (RULES.md).
Everything is counted per day (12 to 12 UTC), so that whole days can be drawn again for the ranges.
"""
import numpy as np

from storms import Storm
from truth import km, places

BEFORE, AFTER, HOLDS, NEAR_KM = 5 * 60, 30 * 60, 30 * 60, 10
LIST_S, CALC_S, KDP_WAIT_S, PAIR_S = 7 * 60, 30, 12 * 60, 12 * 60
DRAWS = 2000


def ready(start, up):
    """When the network's answer for a scan could be on the screen; up: uploads of KDP ×2, velocity ×2."""
    late = [u for u in up[:2] if u and u - start <= KDP_WAIT_S] + [u for u in up[2:] if u]
    return max([start + LIST_S, *late]) + CALC_S


class Case:
    """One storm: what each source said and when, and the tornadoes it passed."""

    def __init__(self, day, g, tornadoes, warnings):
        """g: its cells with start, ready, score, tvs. tornadoes, warnings: the ones that could matter (time order)."""
        self.day, self.storm = day, Storm(g)
        s = self.storm
        start, score = g.start.to_numpy(float), g.score.to_numpy(float)
        self.network = np.c_[g.ready.to_numpy(float), score]
        two = np.zeros(len(g))
        for i in range(1, len(g)):
            earlier = np.flatnonzero((start[:i] < start[i]) & (start[i] - start[:i] <= PAIR_S))
            if len(earlier):
                two[i] = min(score[i], score[earlier[-1]])
        self.two = np.c_[self.network[:, 0], two]
        self.tvs = np.c_[start + LIST_S, g.tvs.to_numpy(float)]
        self.probtor = np.zeros((0, 2))
        self.network, self.two = (x[np.argsort(x[:, 0], kind="stable")] for x in (self.network, self.two))
        # One mark per warning whose polygon holds the storm while it's in effect and the storm is in its window.
        import shapely

        self.warned = []
        for w in warnings:
            if w["t0"] > s.end or w["t1"] < s.begin:
                continue
            t = np.arange(max(w["t0"], s.begin), min(w["t1"], s.end) + 1, 60)
            if len(t):
                la, lo = s.place(t)
                if shapely.contains_xy(w["area"], lo, la).any():
                    self.warned.append(w["t0"])
        # Tornadoes: the moments when one was within 10 km.
        self.hits = []
        for q in tornadoes:
            if q["t0"] > s.t[-1] + 3 * 3600 or q["t1"] < s.t[0] - 3600:
                continue
            t = np.unique(np.r_[np.arange(q["t0"], q["t1"] + 1, 60), [x for p in q["pieces"] for x in p[:2]]]).astype(float)
            a, o = places(q, t)
            la, lo = s.place(t)
            near = km(la, lo, a, o) <= NEAR_KM
            if near.any():
                self.hits.append((q["id"], t[near]))

    def right(self, t):
        """The tornadoes a mark at t is right about."""
        return [i for i, x in self.hits if ((x >= t - BEFORE) & (x <= t + AFTER)).any()]


def marks(signal, threshold):
    """Times at which marks begin."""
    out = []
    for t in signal[signal[:, 1] >= threshold, 0]:
        if not out or t > out[-1] + HOLDS:
            out.append(t)
    return out


def evaluate(cases, source, thresholds, days, tornadoes, begins):
    """
    Per threshold and day: marks, right marks, tornadoes found, of EF2 and stronger. days: list of names; begins: day → its first second.
    Also, per threshold, the first right mark of each tornado found.
    """
    at = {d: i for i, d in enumerate(days)}
    n = np.zeros((4, len(thresholds), len(days)))
    info = {q["id"]: (at.get(q["day"]), q["ef"]) for q in tornadoes}
    first = [{} for _ in thresholds]
    for c in cases:
        d = at[c.day]
        for k, th in enumerate(thresholds):
            ms = c.warned if source == "warned" else marks(getattr(c, source), th)
            if not ms:
                if source != "warned":
                    break  # thresholds go up
                continue
            for t in ms:
                r = c.right(t) if c.hits else []
                if begins[c.day] <= t < begins[c.day] + 86400:
                    n[0, k, d] += 1
                    n[1, k, d] += bool(r)
                for i in r:
                    if i in info and info[i][0] is not None:
                        first[k][i] = min(first[k].get(i, np.inf), t)
    for k, f in enumerate(first):
        for i in f:
            d, ef = info[i]
            n[2, k, d] += 1
            n[3, k, d] += ef >= 2
    return n, first


def draws(days, seed=1):
    """How often each day comes up in each draw of whole days."""
    rng = np.random.default_rng(seed)
    return rng.multinomial(days, np.full(days, 1 / days), DRAWS).astype(float)


def share(a, b):
    return 100 * np.divide(a, b, out=np.full(np.broadcast(a, b).shape, np.nan), where=np.asarray(b) > 0)


def between(x):
    return [round(float(v), 1) for v in np.nanpercentile(x, [5, 95])]


def at_found(n, total, goal, w=None):
    """Right out of 100 at the highest threshold that finds `goal` of 100 (its most if it never does). w: draws of days."""
    if w is None:
        w = np.ones((1, n.shape[2]))
    m, r, f = (n[i] @ w.T for i in range(3))
    have = share(f, (total @ w.T)[None, :])
    out, found = [], []
    for j in range(w.shape[0]):
        ok = np.flatnonzero(have[:, j] >= goal)
        k = ok[-1] if len(ok) else int(np.nanargmax(have[:, j]))
        out.append(share(r[k, j], m[k, j]))
        found.append(have[k, j])
    return np.array(out, float), np.array(found)


def same_marks(n, goal):
    """Per day: marks and right marks of a source with its threshold moved until it makes `goal` marks in all."""
    m = n[0].sum(1)  # falls with the threshold
    k = np.flatnonzero(m >= goal)
    if not len(k):
        return n[0, 0], n[1, 0]
    a = k[-1]
    b = min(a + 1, len(m) - 1)
    f = 0 if m[a] == m[b] else (m[a] - goal) / (m[a] - m[b])
    return n[0, a] * (1 - f) + n[0, b] * f, n[1, a] * (1 - f) + n[1, b] * f


def total(tornadoes, days, ef=-9):
    out = np.zeros(len(days))
    at = {d: i for i, d in enumerate(days)}
    for q in tornadoes:
        if q["ef"] >= ef and q["day"] in at:
            out[at[q["day"]]] += 1
    return out


def ahead(first, tornadoes):
    """Minutes from the first right mark to the beginning, for the tornadoes found."""
    t0 = {q["id"]: q["t0"] for q in tornadoes}
    return np.array([(t0[i] - t) / 60 for i, t in first.items()])


def unwarned(cases, source, threshold, tornadoes, warnings, begins):
    """Of the right marks: how many began with no warning in effect for the storm's place or the tornado's beginning. (count, all) per day."""
    import shapely

    by = {q["id"]: q for q in tornadoes}
    out = {}
    for c in cases:
        for t in marks(getattr(c, source), threshold):
            r = c.right(t) if c.hits else []
            if not r or not begins[c.day] <= t < begins[c.day] + 86400:
                continue
            la, lo = c.storm.place([t])
            points = [(lo[0], la[0])] + [(by[i]["lon"], by[i]["lat"]) for i in r if i in by]
            on = any(w["t0"] <= t < w["t1"] and any(shapely.contains_xy(w["area"], x, y) for x, y in points) for w in warnings)
            a, b = out.get(c.day, (0, 0))
            out[c.day] = (a + (not on), b + 1)
    return out
