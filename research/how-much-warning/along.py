"""
Question D (RULES.md): a tornado's start against the place it reaches after 10 minutes on the ground.
  python along.py <folder> places   the places, and how wrong a straight line with even speed is. Reads no warning
  python along.py <folder> made-up  the whole count once on made-up warnings with shapes
  python along.py <folder>          the count, only after the "go": after  python count.py <folder> december  and  python along.py <folder> overlay
"""
import os
import sys

import numpy as np
import pandas as pd

import count as C
import tornadoes as T

AFTER = 10
LEAST_KM = 2  # nearer than this it is still the place where it began


def tracks(r):
    """Each tornado's recorded places and times in order: start and end of every piece."""
    after, before = T.join(r)
    a = {c: r[c].to_numpy() for c in ("b", "e", "BEGIN_LAT", "BEGIN_LON", "END_LAT", "END_LON", "odd", "EVENT_ID", "km")}
    out = []
    for s in np.flatnonzero(before < 0):
        k, v = s, []
        while k >= 0:
            v += [(a["b"][k], a["BEGIN_LAT"][k], a["BEGIN_LON"][k]), (a["e"][k], a["END_LAT"][k], a["END_LON"][k])]
            odd = a["odd"][k] if k == s else odd or a["odd"][k]
            k = after[k]
        v = np.array(v, float)
        v[:, 0] = np.maximum.accumulate(v[:, 0])
        out.append((a["EVENT_ID"][s], bool(odd), v))
    return out


def at(v, t):
    """Where it was at minute t: straight and even between recorded places."""
    return np.interp(t, v[:, 0], v[:, 1]), np.interp(t, v[:, 0], v[:, 2])


def places(t, tr):
    """Rows: tornadoes that count. start, later (after 10 minutes), end: place and minute."""
    rows, lost = [], dict(short=0, odd=0, stayed=0)
    for i, (e, odd, v) in enumerate(tr):
        b, end = v[0, 0], v[-1, 0]
        if end - b < AFTER:
            lost["short"] += 1
        elif odd:
            lost["odd"] += 1
        else:
            la, lo = at(v, b + AFTER)
            if T.far(la, lo, v[0, 1], v[0, 2]) < LEAST_KM:
                lost["stayed"] += 1
                continue
            rows.append((i, b, v[0, 1], v[0, 2], b + AFTER, la, lo, end, v[-1, 1], v[-1, 2], np.abs(v[1:, 0] - b - AFTER).min()))
    d = pd.DataFrame(rows, columns=["tor", "t0", "la0", "lo0", "t1", "la1", "lo1", "t2", "la2", "lo2", "recorded"])  # recorded: minutes from the 10th to the nearest recorded place
    k = ["id", "strength", "light", "ring", "year", "season", "region", "first", "day", "block", "minutes_long"]
    return pd.concat([d, t.loc[d.tor, k].reset_index(drop=True)], axis=1), lost


def errors(tr):
    """Tornadoes with recorded places in between: forget them, draw the line from first to last, and see how far off it is there."""
    o = []
    for _, odd, v in tr:
        b, e = v[0, 0], v[-1, 0]
        if odd or len(v) < 4 or e - b < AFTER:
            continue
        w = v[[0, -1]]
        for t, la, lo in v[1:-1:2]:  # the end of each piece but the last
            if b + 3 <= t <= e - 3:
                x, y = at(w, t)
                f = np.linspace(0, 1, 401)
                d = T.far(w[0, 1] + f * (w[1, 1] - w[0, 1]), w[0, 2] + f * (w[1, 2] - w[0, 2]), la, lo)
                k = d.argmin()
                o.append((T.far(x, y, la, lo), d[k], f[k] * (e - b) - (t - b), abs(t - b - AFTER)))
    return pd.DataFrame(o, columns=["km", "beside", "minutes", "from10"])


BORDERS = (10, 25)


def word(x):
    """Fixed before counting. Below 10 there is no word, so that nothing sounds like safety."""
    return "no word (under 10)" if x < BORDERS[0] else "some" if x <= BORDERS[1] else "many"


def words(lo, hi):
    """Both ends of the range are named if they differ. No word if the lower end is under 10."""
    return word(lo) if lo < BORDERS[0] else word(lo) if word(lo) == word(hi) else f"{word(lo)} to {word(hi)}"


def stands(x, checks):
    """x: the middle value, its word counts. The word stands if every check has the same word or lies within 3 points."""
    return [n for n, v in checks.items() if not (word(v) == word(x) or abs(v - x) <= 3)]


def answer(diff, lo, hi, need, none):
    """Named after what is measured. none: range of the difference in 'none at all'."""
    bad = [n for n, v in need.items() if not (v * diff > 0 and abs(v) >= abs(diff) / 2)]
    if lo <= 0 <= hi or bad:
        return "can't tell" + (f" (fails: {', '.join(bad)})" if bad else "")
    return ("fewer" if hi < 0 else "more") + " with less than 5 minutes or none" + (", and fewer without any warning" if none[1] < 0 and hi < 0 else "")


ROWS = ["start", "later", "end", "the start itself ten minutes later", "as far on the other side"]


def points(d):
    """Five places for each tornado in one list, see ROWS. The last two are the fake control: no tornado was there then."""
    n = len(d)
    return pd.DataFrame(dict(tor=np.tile(np.arange(n), 5), lat=np.r_[d.la0, d.la1, d.la2, d.la0, 2 * d.la0 - d.la1], lon=np.r_[d.lo0, d.lo1, d.lo2, d.lo0, 2 * d.lo0 - d.lo1], t=np.r_[d.t0, d.t1, d.t2, d.t1, d.t1].astype(int)))


def rest(d, tr):
    """All places from the tenth minute to the end, at most 1 km apart. tor: row in d."""
    o = []
    for i, k in enumerate(d.tor):
        v = tr[k][2]
        x = np.unique(np.r_[d.t1[i], v[(v[:, 0] > d.t1[i]), 0]])
        la, lo = at(v, x)
        w = [(x[0], la[0], lo[0])]
        for q in range(1, len(x)):
            m = int(np.ceil(T.far(la[q - 1], lo[q - 1], la[q], lo[q]))) or 1
            f = np.arange(1, m + 1) / m
            w += list(zip(x[q - 1] + f * (x[q] - x[q - 1]), la[q - 1] + f * (la[q] - la[q - 1]), lo[q - 1] + f * (lo[q] - lo[q - 1])))
        o.append(np.column_stack([np.full(len(w), i), np.array(w)]))
    o = pd.DataFrame(np.vstack(o), columns=["tor", "t", "lat", "lon"])
    o["t"] = np.floor(o.t + 1e-6)
    return o.astype(dict(tor=int, t=int))


def moved(d, km, times=5, seed=C.SEED):
    """The later place moved in a random direction, as far as the straight line was off where that could be tried. `times` lists, one after the other."""
    r, n = np.random.default_rng(seed), len(d) * times
    f, k = r.uniform(0, 2 * np.pi, n), r.choice(np.asarray(km), n) / T.KM
    la, lo = np.tile(d.la1, times), np.tile(d.lo1, times)
    return pd.DataFrame(dict(lat=la + k * np.sin(f), lon=lo + k * np.cos(f) / np.cos(np.radians(la)), t=np.tile(d.t1, times).astype(int)))


def overlay(d, way, km, load, say=print):
    """load(year) -> warnings. Covers for the five places, the places moved by the line's error, the rest of the way, and when each warning was sent."""
    n, p, m = len(d), points(d), moved(d, km)
    out, sent = dict(single=[], chain=[], moved=[], way=[]), {}
    for y in sorted(d.year.unique()):
        w = load(y)
        sent.update(w.groupby("event").a.min())
        on = (d.year == y).to_numpy()
        c = C.cover(p[np.tile(on, 5)], w)
        out["single"].append(c["single"]), out["chain"].append(c["chain"])
        out["moved"].append(C.cover(m[np.tile(on, 5)], w)["chain"]), out["way"].append(C.cover(way[on[way.tor]], w)["chain"])
    out = {k: pd.concat(v, ignore_index=True).astype(dict(point=int, a=int, b=int)) for k, v in out.items()}  # a year without any hit has no types
    out["single"]["sent"] = out["single"].event.map(sent).astype(int)
    return out


def count(d, way, c, say=print, seed=C.SEED):
    n, p = len(d), points(d)
    t, t0 = p.t.to_numpy(), d.t0.to_numpy()
    lead = lambda x, s=0: C.lead(x, t + s).reshape(5, n)
    L, one, all_ = lead(c["chain"]), lead(c["single"]), np.ones(n, bool)
    W, k = C.draws(d.block.to_numpy(), seed=seed)
    z = np.zeros(n, int)
    share = lambda y, m=all_: C.held(np.asarray(y, float), z, np.asarray(m), np.ones(1), W, k)
    ends = lambda v: tuple(np.nanpercentile(v[1:], [2.5, 97.5]))
    r = lambda v, plus="": f"{v[0]:{plus}.1f} [{ends(v)[0]:{plus}.1f} to {ends(v)[1]:{plus}.1f}]"
    u = lambda l: 100.0 * (l < 5)
    say(f"{n} tornadoes on {d.day.nunique()} days. Of 100 tornadoes:")

    # the warnings that have to do with this tornado: sent from its first minute on, or over its start when it began
    s = c["single"]
    row, tor = s.point.to_numpy() // n, s.point.to_numpy() % n
    a, b, ev, sent = s.a.to_numpy(), s.b.to_numpy(), s.event.to_numpy(), s.sent.to_numpy()
    at0 = (row == 0) & (a <= t0[tor]) & (b >= t0[tor])
    over = set(zip(tor[at0], ev[at0]))
    own = C.lead(s[(sent >= t0[tor]) | np.array([x in over for x in zip(tor, ev)], bool)], t).reshape(5, n)

    # wrong hours: unwarned at both places, but warned at one if moved
    q = c["chain"][c["chain"].point < 2 * n]
    h = C.hours(d, p[:2 * n], q)
    # the most: what fits an hour or two off above what still fits three hours off on that side. Storms that last make this too high rather than too low
    most = {x: round(h["curve"][x] - h["curve"][180 if x > 0 else -180], 1) for x in (-120, -60, 60, 120)} if h["unwarned"].any() else {}
    lost = sum(max(v, 0) for v in most.values()) / 100 * h["unwarned"].sum()

    if lost > h["unwarned"].sum():
        raise ValueError(f"wrong hours: {lost:.0f} to take off, but only {h['unwarned'].sum()} are unwarned at both places")
    b1, b0 = share(u(L[1])), share(u(L[0]))
    off = (b1 * n - 100 * lost) / (n - lost)
    top = d.day.value_counts().index[:10]
    rec = (d.recorded <= 2).to_numpy()
    ended = rec & (d.minutes_long <= AFTER + 2).to_numpy()
    mv = np.mean([u(v) for v in C.lead(c["moved"], np.tile(d.t1, 5).astype(int)).reshape(5, n)], axis=0)
    vote = {"recorded places only": share(u(L[1]), rec), "places moved by the line's error": share(mv), "one warning only": share(u(one[1])), "only warnings that have to do with this tornado": share(u(own[1])),
            "wrong hours taken off": off, "12 minutes and longer": share(u(L[1]), d.minutes_long >= 12)}
    lo, hi = ends(b1)
    bad = stands(b1[0], {x: v[0] for x, v in vote.items()})
    say(f"THE NUMBER: under 5 minutes or none where it was at the tenth minute: {r(b1)}, 1 in {100 / max(b1[0], 1e-9):.1f} -> " + (words(lo, hi) if not bad else f"no word, the checks spread from {min(v[0] for v in vote.values()):.1f} to {max(v[0] for v in vote.values()):.1f} (not the same: {', '.join(bad)})"))
    five = [share(u(lead(c["chain"], m)[1])) for m in (5, -5)]
    say(f"   If all times in the record were 5 minutes too early, it would be {r(five[0])}. If they were 5 minutes too late, {r(five[1])}.")
    g = np.random.default_rng(seed)
    alone = share(np.mean([u(lead(c["chain"], np.tile(g.integers(-5, 6, n), 5))[1]) for _ in range(20)], axis=0))
    say(f"   Each tornado's time off on its own by up to 5 minutes (average of 20): {r(alone)}")
    for x, v in vote.items():
        say(f"   check with a vote, {x}: {r(v)}")
    beside = {f"all times {abs(m)} minute(s) {'earlier' if m < 0 else 'later'}": share(u(lead(c["chain"], m)[1])) for m in (-3, -1, 1, 3)}
    beside |= {"ended within 2 minutes of the tenth": share(u(L[1]), ended), "a recorded place in between": share(u(L[1]), rec & ~ended), "place worked out": share(u(L[1]), ~rec), "15 minutes and longer": share(u(L[1]), d.minutes_long >= 15), "end of the path": share(u(L[2]))}
    for x, v in beside.items():
        say(f"   beside it, {x}: {r(v)}")
    way_l = C.lead(c["way"], way.t.to_numpy())
    f = np.bincount(way.tor, u(way_l), n) / np.bincount(way.tor, minlength=n)
    say(f"all places from the tenth minute to the end, each tornado once: under 5 or none {r(share(f))}, none {r(share(np.bincount(way.tor, 100.0 * (way_l < 0), n) / np.bincount(way.tor, minlength=n)))}")
    say(f"wrong hours: {h['unwarned'].sum()} unwarned at both, of 100 of them the most that errors of one or two hours can make {most}, together {lost:.0f} tornadoes; moved by, would be warned: {h['curve']}")

    x, zero = b1 - b0, share(100.0 * (L[1] < 0)) - share(100.0 * (L[0] < 0))
    dif = lambda m=all_, l0=L[0], l1=L[1]: (share(u(l1), m) - share(u(l0), m))[0]
    need = {"end of the path instead": dif(l1=L[2]), "recorded places only": dif(rec), "places moved by the line's error": share(mv)[0] - b0[0], "EF2 and stronger": dif(d.strength >= 2), "without the ten biggest days": dif(~d.day.isin(top)),
            "first of the day only": dif(d["first"]), "one warning only": dif(l0=one[0], l1=one[1])}
    say(f"\nAt the start {r(b0)}. Difference {r(x, '+')} -> {answer(x[0], *ends(x), need, ends(zero))}")
    say("   must hold:", {q: round(float(v), 1) for q, v in need.items()})
    for name, i in (("start", 0), ("tenth minute", 1), ("end", 2)):
        say(f"   none at all, {name}: {r(share(100.0 * (L[i] < 0)))}")
    say(f"   none at all, difference {r(zero, '+')}")
    say("FAKE, places where no tornado was:")
    for i in (3, 4):
        say(f"   {ROWS[i]}: under 5 or none {r(share(u(L[i])))}, difference to the start {r(share(u(L[i])) - b0, '+')}; none at all {r(share(100.0 * (L[i] < 0)))}")

    # only the later place warned: when was the first of the warnings on there sent
    on = (row == 1) & (a <= t[s.point.to_numpy()] - 1) & (b >= t[s.point.to_numpy()])
    first = np.full(n, 10 ** 9)
    np.minimum.at(first, tor[on], sent[on])
    g = (L[0] < 0) & (L[1] >= 0)
    say("of 100:", {q: round(100 * float(v.mean()), 1) for q, v in {"warned at both": (L[0] >= 0) & (L[1] >= 0), "at neither": (L[0] < 0) & (L[1] < 0), "only at the start": (L[0] >= 0) & (L[1] < 0), "only later, sent after it began": g & (first > t0),
                    "only later, sent in the minute it began": g & (first == t0), "only later, on already but not over the start": g & (first < t0)}.items()})
    for g in ("strength", "year", "light", "ring"):
        for v in sorted(d[g].unique()):
            m = (d[g] == v).to_numpy()
            if m.sum() >= 100 and d.day[m].nunique() >= 50:
                say(f"side finding, {g} {(C.NAMES[g] or {}).get(v, v)}: {m.sum()} on {d.day[m].nunique()} days, start {r(share(u(L[0]), m))}, tenth minute {r(share(u(L[1]), m))}")
    return dict(later=b1, start=b0, vote=vote, bad=bad, wrong=lost, five=five, alone=alone)


def made_up(d, start, later, seed, alike=0.16):
    """Made-up warnings with shapes: one box over the whole way and its surroundings for each warned tornado, days sharing their luck.
    `later` of all tornadoes get none, up to `start` get one 0 to 4 minutes after they began, the others 5 to 40 before."""
    import shapely
    from scipy.stats import norm
    r, n = np.random.default_rng(seed), len(d)
    u, k = np.unique(d.block, return_inverse=True)
    z = norm.cdf(np.sqrt(alike) * r.normal(size=len(u))[k] + np.sqrt(1 - alike) * r.normal(size=n))
    a = np.where(z < start, d.t0 + r.integers(0, 5, n), d.t0 - r.integers(5, 40, n)).astype(int)
    q, x = d[["la0", "la1", "la2"]].to_numpy(), d[["lo0", "lo1", "lo2"]].to_numpy()
    w = pd.DataFrame(dict(event=[f"M{i}" for i in range(n)], a=a, b=d.t2.to_numpy(int) + 5, year=d.year))
    w["shape"] = shapely.box(x.min(1) - 0.15, q.min(1) - 0.15, x.max(1) + 0.15, q.max(1) + 0.15)
    return w[z >= later]


if __name__ == "__main__":
    F, what = sys.argv[1], (sys.argv + [""])[2]
    if what == "places":
        raw = pd.concat([pd.read_csv(f"{F}/se/{y}.csv.gz", usecols=T.COLS, low_memory=False).query("EVENT_TYPE == 'Tornado'") for y in T.YEARS], ignore_index=True)
        r = T.clean(raw, lambda *a: None)
        t, tr = pd.read_pickle(f"{F}/tornadoes.pkl"), tracks(r)
        assert [x[0] for x in tr] == t.id.tolist()
        d, lost = places(t, tr)
        way = rest(d, tr)
        d.to_pickle(f"{F}/places.pkl"), way.to_pickle(f"{F}/way.pkl")
        errors(tr).query("from10 <= 5").km.to_pickle(f"{F}/line-off.pkl")
        rec, short = d.recorded <= 2, d.minutes_long <= AFTER + 2
        print(f"{len(d)} tornadoes on {d.day.nunique()} days; left out {lost}")
        print("by strength", d.strength.value_counts().sort_index().to_dict(), "by year", d.year.value_counts().sort_index().to_dict())
        print("minutes on the ground: exactly 10:", int((d.minutes_long == 10).sum()), "; 12 and more:", int((d.minutes_long >= 12).sum()), "; 15 and more:", int((d.minutes_long >= 15).sum()))
        print("place at the tenth minute: the end, within 2 minutes:", int((rec & short).sum()), "; recorded in between:", int((rec & ~short).sum()), "; worked out:", int((~rec).sum()), "; km from the start, middle", round(float(np.median(T.far(d.la0, d.lo0, d.la1, d.lo1))), 1))
        print("places from the tenth minute to the end:", len(way))
        for name, e in (("all", errors(tr)), ("recorded 5 to 15 minutes after the start", errors(tr).query("from10 <= 5"))):
            print(f"\nstraight line and even speed, {name}: {len(e)} places in between")
            print("  km off, 50, 75, 90, 95 of 100 within", e.km.quantile([0.5, 0.75, 0.9, 0.95]).round(1).tolist(), "; beside the line", e.beside.quantile([0.5, 0.9]).round(1).tolist(), "; minutes along it", e.minutes.abs().quantile([0.5, 0.75, 0.9, 0.95]).round(1).tolist(), "; on average",
                  round(e.minutes.mean(), 1))
        sys.exit()
    d, way, km = [pd.read_pickle(f"{F}/{x}.pkl") for x in ("places", "way", "line-off")]
    if what == "made-up":  # the whole way once, with shapes
        for s, l in ((0.45, 0.25), (0.45, 0.08)):
            w = made_up(d, s, l, 1)
            print(f"\nMADE UP: {100 * s:.0f} of 100 at the start, {100 * l:.0f} at the tenth minute")
            count(d, way, overlay(d, way, km, lambda y: w[w.year == y].reset_index(drop=True)))
    elif what == "overlay":
        assert os.path.exists(f"{F}/go") and C.passed(F), "not before the reader's go and the test against December with this very code"
        pd.to_pickle(overlay(d, way, km, lambda y: C.files(F, y)), f"{F}/cover-along.pkl")
    else:
        assert os.path.exists(f"{F}/go") and C.passed(F), "not before the reader's go and the test against December with this very code"
        count(d, way, pd.read_pickle(f"{F}/cover-along.pkl"))
