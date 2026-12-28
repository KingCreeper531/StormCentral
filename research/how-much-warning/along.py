"""
Question D (RULES.md): a tornado's start against the place it reaches after 10 minutes on the ground.
  python along.py <folder> places   the places, and how wrong a straight line with even speed is. Reads no warning
  python along.py <folder> made-up  made-up warnings on these places: how wide the range is, does the count find what was put in
  python along.py <folder>          the count, only after the "go": needs cover-along.pkl from  python along.py <folder> overlay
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


def shares(d, l0, l1, mask=None, W=None, k=None):
    """Of 100: under 5 minutes or none at the start, at the later place, and the difference. First row: the count itself."""
    m = np.ones(len(d), bool) if mask is None else np.asarray(mask)
    z = np.zeros(len(d), int)
    a, b = [C.held(100.0 * (l < 5), z, m, np.ones(1), W, k) for l in (l0, l1)]
    return a, b, b - a


def word(x):
    """What the share at the later place is called. Fixed before counting."""
    return "few" if x < 10 else "some" if x <= 25 else "many"


def answer(diff, lo, hi, need):
    ok = [n for n, v in need.items() if not (v * diff > 0 and abs(v) >= abs(diff) / 2)]
    return "can't tell" + (f" (fails: {', '.join(ok)})" if ok else "") if lo <= 0 <= hi or ok else "fewer without warning later on" if hi < 0 else "more without warning later on"


def points(d):
    """Three points for each tornado in one list: start, later, end."""
    n = len(d)
    return pd.DataFrame(dict(tor=np.tile(np.arange(n), 3), lat=np.r_[d.la0, d.la1, d.la2], lon=np.r_[d.lo0, d.lo1, d.lo2], t=np.r_[d.t0, d.t1, d.t2].astype(int)))


def moved(d, km, times=5, seed=C.SEED):
    """The later place moved in a random direction, as far as the straight line was off where that could be tried. `times` lists, one after the other."""
    r, n = np.random.default_rng(seed), len(d) * times
    f, k = r.uniform(0, 2 * np.pi, n), r.choice(np.asarray(km), n) / T.KM
    la, lo = np.tile(d.la1, times), np.tile(d.lo1, times)
    return pd.DataFrame(dict(lat=la + k * np.sin(f), lon=lo + k * np.cos(f) / np.cos(np.radians(la)), t=np.tile(d.t1, times).astype(int)))


def count(d, c, say=print, seed=C.SEED):
    """c: from count.cover over points(d), with other for places moved by the line's error"""
    n, t = len(d), points(d).t.to_numpy()
    L = C.lead(c["chain"], t).reshape(3, n)
    one = C.lead(c["single"], t).reshape(3, n)
    W, k = C.draws(d.block.to_numpy(), seed=seed)
    a, b, x = shares(d, L[0], L[1], None, W, k)
    r = lambda v: f"{v[0]:.1f} [{np.percentile(v[1:], 2.5):.1f} to {np.percentile(v[1:], 97.5):.1f}]"
    dif = lambda m, l0=L[0], l1=L[1]: shares(d, l0, l1, m)[2][0]
    top = d.day.value_counts().index[:10]
    need = {"end of the path instead": dif(None, L[0], L[2]), "a recorded place within 2 minutes of the tenth": dif(d.recorded <= 2), "EF2 and stronger": dif(d.strength >= 2), "without the ten biggest days": dif(~d.day.isin(top)),
            "first of the day only": dif(d["first"]), "one warning only": dif(None, one[0], one[1])}
    if "moved" in c:
        q = C.lead(c["moved"], np.tile(d.t1, 5).astype(int)).reshape(5, n)
        need["the later place moved by the line's error"] = np.mean([dif(None, L[0], v) for v in q])
    lo, hi = np.percentile(x[1:], [2.5, 97.5])
    say(f"{n} tornadoes on {d.day.nunique()} days\nunder 5 minutes or none: at the start {r(a)}, after {AFTER} minutes {r(b)} ({word(b[0])}), difference {r(x)} -> {answer(x[0], lo, hi, need)}")
    say("must hold:", {q: round(float(v), 1) for q, v in need.items()})
    z = np.zeros(n, int)
    for name, l in (("start", L[0]), ("after 10", L[1]), ("end", L[2])):
        say(f"none at all, {name}: {r(C.held(100.0 * (l < 0), z, np.ones(n, bool), np.ones(1), W, k))}")
    # who gets a warning on the way: was it sent after the tornado began, or was it on already and only didn't cover the start
    s = c["chain"]
    q = s.point.to_numpy() - n
    ok = (q >= 0) & (q < n)
    on = ok & (s.a.to_numpy() <= t[np.clip(s.point, 0, len(t) - 1)] - 1) & (s.b.to_numpy() >= t[np.clip(s.point, 0, len(t) - 1)])
    since = np.full(n, 10 ** 9)
    np.minimum.at(since, q[on], s.a.to_numpy()[on])
    u, w = L[0] < 0, L[1] >= 0
    old = u & w & (since <= d.t0.to_numpy() - 1)
    say("of 100:", {a: float(b) for a, b in {"warned at both": round(100 * (~u & w).mean(), 1), "neither": round(100 * (u & ~w).mean(), 1), "start only": round(100 * (~u & ~w).mean(), 1), "later only, warning sent after it began": round(100 * (u & w & ~old).mean(), 1),
                    "later only, warning on already": round(100 * old.mean(), 1)}.items()})
    for m in range(1, 31):  # all starts written m minutes too early or late: only the first point moves
        g = [dif(None, C.lead(c["chain"], np.r_[t[:n] + s * m, t[n:]]).reshape(3, n)[0]) for s in (1, -1)]
        if min(v * x[0] for v in g) <= 0:
            break
    else:
        m = None
    say("gone if all starting times were wrong by", m, "minutes")
    for g in ("strength", "year", "light", "ring"):
        for v in sorted(d[g].unique()):
            m = (d[g] == v).to_numpy()
            if m.sum() >= 100 and d.day[m].nunique() >= 50:
                a, b, y = shares(d, L[0], L[1], m, W, k)
                say(f"side finding, {g} {(C.NAMES[g] or {}).get(v, v)}: {m.sum()} on {d.day[m].nunique()} days, start {r(a)}, after {AFTER} {r(b)}, difference {r(y)}")
    return a, b, x


def made_up(d, start, later, seed, alike=0.16):
    """Warnings as spans, the same for all places of a tornado, with the luck of five days shared."""
    from scipy.stats import norm
    r, n = np.random.default_rng(seed), len(d)
    u, k = np.unique(d.block, return_inverse=True)
    z = norm.cdf(np.sqrt(alike) * r.normal(size=len(u))[k] + np.sqrt(1 - alike) * r.normal(size=n))
    # z below `later`: never. up to `start`: sent 0 to 4 minutes after it began (so 5 or more are left at the 10th). else 5 to 40 before
    a = np.where(z < start, d.t0 + r.integers(0, 5, n), d.t0 - r.integers(5, 40, n))
    on = np.flatnonzero(z >= later)
    p = np.concatenate([on, on + n, on + 2 * n])
    c = pd.DataFrame(dict(point=p, a=np.tile(a[on], 3), b=np.tile(d.t2.to_numpy()[on] + 5, 3)))
    return dict(chain=c, single=c)


if __name__ == "__main__":
    F, what = sys.argv[1], (sys.argv + [""])[2]
    if what == "places":
        raw = pd.concat([pd.read_csv(f"{F}/se/{y}.csv.gz", usecols=T.COLS, low_memory=False).query("EVENT_TYPE == 'Tornado'") for y in T.YEARS], ignore_index=True)
        r = T.clean(raw, lambda *a: None)
        t, tr = pd.read_pickle(f"{F}/tornadoes.pkl"), tracks(r)
        assert [x[0] for x in tr] == t.id.tolist()
        d, lost = places(t, tr)
        d.to_pickle(f"{F}/places.pkl")
        errors(tr).query("from10 <= 5").km.to_pickle(f"{F}/line-off.pkl")
        print(f"{len(d)} tornadoes on {d.day.nunique()} days; left out {lost}")
        print("by strength", d.strength.value_counts().sort_index().to_dict(), "by year", d.year.value_counts().sort_index().to_dict(), "\nwith a recorded place within 2 minutes of the tenth", int((d.recorded <= 2).sum()), "; km from the start at the tenth minute, middle",
              round(float(np.median(T.far(d.la0, d.lo0, d.la1, d.lo1))), 1))
        for name, e in (("all", errors(tr)), ("recorded 5 to 15 minutes after the start", errors(tr).query("from10 <= 5"))):
            print(f"\nstraight line and even speed, {name}: {len(e)} places in between")
            print("  km off, 50, 75, 90, 95 of 100 within", e.km.quantile([0.5, 0.75, 0.9, 0.95]).round(1).tolist(), "; beside the line", e.beside.quantile([0.5, 0.9]).round(1).tolist(), "; minutes along it", e.minutes.abs().quantile([0.5, 0.75, 0.9, 0.95]).round(1).tolist(), "; on average",
                  round(e.minutes.mean(), 1))
    elif what == "made-up":
        d = pd.read_pickle(f"{F}/places.pkl")
        print("made-up: 45 of 100 at the start, 25 after 10 minutes")
        count(d, made_up(d, 0.45, 0.25, 1))
        W, k = C.draws(d.block.to_numpy(), n=1000)
        t = points(d).t.to_numpy()
        for s, l in ((0.45, 0.25), (0.45, 0.10), (0.3, 0.3)):
            v = []
            for seed in range(100):
                L = C.lead(made_up(d, s, l, seed)["chain"], t).reshape(3, -1)
                _, b, x = shares(d, L[0], L[1], None, W, k)
                v.append([(np.percentile(q[1:], 97.5) - np.percentile(q[1:], 2.5)) / 2 for q in (b, x)] + [np.percentile(x[1:], 2.5) <= 100 * (l - s) <= np.percentile(x[1:], 97.5)])
            v = np.array(v, float).mean(0)
            print(f"put in {100 * s:.0f} and {100 * l:.0f}: half a 95% range {v[0]:.1f} points for the later place, {v[1]:.1f} for the difference, which holds the truth in {100 * v[2]:.0f} of 100 runs")
    elif what == "overlay":
        assert os.path.exists(f"{F}/go"), "not before the reader's go"
        d = pd.read_pickle(f"{F}/places.pkl")
        p, out = points(d), dict(single=[], chain=[], moved=[])
        m = moved(d, pd.read_pickle(f"{F}/line-off.pkl"))
        y, ym = np.tile(d.year, 3), np.tile(d.year, 5)
        for n in T.YEARS:
            w = pd.concat([C.warnings(f"{F}/iem/TO_{m}.zip") for m in range(max(2008, n - 1), n + 1)])
            c = C.cover(p[y == n], w.reset_index(drop=True))
            c["moved"] = C.cover(m[ym == n], w.reset_index(drop=True))["chain"]
            for q in out:
                out[q].append(c[q])
        pd.to_pickle({q: pd.concat(v, ignore_index=True) for q, v in out.items()}, f"{F}/cover-along.pkl")
    else:
        count(pd.read_pickle(f"{F}/places.pkl"), pd.read_pickle(f"{F}/cover-along.pkl"))
