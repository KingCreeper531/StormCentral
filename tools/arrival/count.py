"""
Did it come when the app said?  python count.py <folder> <A|B|AB>      The rules: RULES.md.
"""
import json
import math
import sys

import numpy as np
import pandas as pd

STEP, WITHIN, AFTER = 2, 10, 30
STRONG = {"heavy, 50 dBZ": 50, "45 dBZ": 45, "moderate or more, 35 dBZ": 35, "any rain, 20 dBZ": 20}
BANDS = [(0, 0), (1, 5), (6, 10), (11, 15), (16, 20), (21, 30), (31, 45), (46, 60)]
WIDE = [(0, 0), (1, 15), (16, 30), (31, 60)]
name = lambda b: "now" if b[1] == 0 else f"{b[0]} to {b[1]} min"


def first(on):
    """The minutes of the first scan with it, per column; NaN without one."""
    return np.where(on.any(0), on.argmax(0) * STEP, np.nan).astype(float)


def kind(cells, s):
    """Alone, in a row or in a group, by the list of the storm's own radar: as in ../tornado-together/where.py."""
    x = cells[(cells.NEXRAD == s.radar) & (cells.MAX_DBZ >= 45)]
    dy, dx = (x.LAT - s.lat) * 111.195, (x.LON - s.lon) * 111.195 * math.cos(math.radians(s.lat))
    k = np.hypot(dx, dy) <= 75
    if k.sum() <= 2:
        return "alone"
    if k.sum() >= 5:
        e = np.sqrt(np.maximum(np.linalg.eigvalsh(np.cov(np.c_[dx[k], dy[k]].T)), 1e-9))
        if e[1] >= 2.5 * e[0]:
            return "row"
    return "group"


def load(w, sets):
    drawn, said = json.load(open(f"{w}/drawn.json")), json.load(open(f"{w}/said.json"))
    rows = pd.DataFrame(said["rows"])
    P, out, all_ = pd.DataFrame(drawn["places"], columns=["plat", "plon", "region"]), [], []
    for m, x in enumerate(drawn["moments"]):
        if x["set"] not in sets:
            continue
        z = np.load(f"{w}/came/{x['day']}.npz")
        s3, s10, sent = z["s3"], z["s10"], z["sent"]
        seen = (s3[0] > -128) & ((s3 == -128).mean(0) <= 0.1)  # a radar sees it, and at most one scan in ten is missing
        late = (int(z["base"]) - x["t"]) / 60  # the scan of the moment is up to two minutes before it
        month = int(x["day"][5:7])
        season = ["winter", "spring", "summer", "fall"][month % 12 // 3]
        a = pd.DataFrame({"day": x["day"], "p": np.arange(len(P)), "region": P.region, "season": season, "seen": seen})
        for n, v in STRONG.items():
            a[f"here {v}"], a[f"at {v}"] = s3[0] >= v, first(s3 >= v) + late
            a[f"sent {v}"] = first(sent >= v)
        a["near 50"] = first(s10 >= 50) + late
        r = rows[rows.m == m] if len(rows) else rows
        a["told"] = a.p.map(r[r.k == 0].set_index("p").told) if len(r) else np.nan
        all_.append(a[a.seen])
        if len(r):
            c = pd.read_csv(f"{w}/lists/{x['day']}.csv")
            c["MAX_DBZ"] = pd.to_numeric(c.MAX_DBZ, errors="coerce")
            c = c[pd.to_datetime(c.VALID.astype(str), format="%Y%m%d%H%M").astype("datetime64[s]").astype("int64") <= x["t"] - 384]
            c = c[c.VALID == c.groupby("NEXRAD").VALID.transform("max")]  # each radar's newest list by then
            r = r.merge(a.drop(columns="told"), on="p")
            r = r[r.seen]
            storm = r.drop_duplicates(["radar", "lat", "lon"])
            kinds = {(s.radar, s.lat, s.lon): kind(c, s) for s in storm.itertuples()}
            r["kind"] = [kinds[k] for k in zip(r.radar, r.lat, r.lon)]
            out.append(r)
    return (pd.concat(out, ignore_index=True) if out else rows), pd.concat(all_, ignore_index=True)


class Drawn:
    """90% ranges: whole days drawn again."""

    def __init__(self, days, n=2000):
        self.at = {d: i for i, d in enumerate(sorted(days))}
        self.w = np.random.default_rng(1).multinomial(len(self.at), np.full(len(self.at), 1 / len(self.at)), n).T

    def share(self, day, yes):
        i = day.map(self.at).to_numpy()
        a, b = np.bincount(i, np.asarray(yes, float), len(self.at)), np.bincount(i, minlength=len(self.at))
        if not b.sum():
            return "none"
        with np.errstate(all="ignore"):
            lo, hi = np.nanpercentile(100 * (a @ self.w) / (b @ self.w), [5, 95])
        return f"{100 * a.sum() / b.sum():.0f} [{lo:.0f} to {hi:.0f}]"


def judged(r, v):
    """For the lines where that strength isn't over the place already: how it came out."""
    r = r[~r[f"here {v}"]]
    off = r[f"at {v}"] - r.told
    came = off <= AFTER
    return r, off.where(came), came


def lines_table(r, D, v, groups):
    out = ["| | Lines | Days | Was here already | Came within 5 min of the time | Within 10 | Came, more than 10 off | Never | Minutes off: middle, 10 to 90 of 100 |", "|---" * 9 + "|"]
    for g, q in groups:
        here = q[f"here {v}"]
        x, off, came = judged(q, v)
        if not len(x):
            out.append(f"| {g} | {len(q)} | {q.day.nunique()} | | | | | | |")
            continue
        o = off.dropna()
        s = f"{o.median():+.0f}, {o.quantile(0.1):+.0f} to {o.quantile(0.9):+.0f}" if len(o) >= 10 else "too few"
        out.append(f"| {g} | {len(q)} | {q.day.nunique()} | {100 * here.mean():.0f} | {D.share(x.day, off.abs() <= 5)} | {D.share(x.day, off.abs() <= WITHIN)} | {D.share(x.day, came & (off.abs() > WITHIN))} | {D.share(x.day, ~came)} | {s} |")
    return "\n".join(out)


def rivals(a, D, v):
    """Of the places where it isn't yet: does it arrive within the hour? The line, the picture moved on, nothing changes."""
    x = a[~a[f"here {v}"]]
    came = x[f"at {v}"] <= 60
    out = [f"{int(came.sum())} arrivals at {int(came.groupby(x.day).any().sum())} moments, {len(x)} places without it at the start", "| | Of the arrivals announced | Of the announcements wrong | Announcements | Minutes off, 10 to 90 of 100 | Within 10 min, of the arrivals announced |", "|---" * 6 + "|"]
    for n, at in (("the storm line", x.told), ("the picture moved on", x[f"sent {v}"]), ("nothing changes", pd.Series(np.nan, x.index))):
        say = at.notna()
        off = (x[f"at {v}"] - at)[say & came]
        s = f"{off.median():+.0f}, {off.quantile(0.1):+.0f} to {off.quantile(0.9):+.0f}" if len(off) >= 10 else ""
        out.append(f"| {n} | {D.share(x.day[came], say[came])} | {D.share(x.day[say], ~came[say])} | {int(say.sum())} | {s} | {D.share(x.day[say & came], off.abs() <= 10) if len(off) else ''} |")
    return "\n".join(out)


def words(r, D):
    """The rule of RULES.md, "From numbers to words"."""
    out = ["| Minutes told | Lines | " + " | ".join(f"{n}: here or came by 30 min after" for n in STRONG) + " | Strongest word | Time |", "|---" * (len(STRONG) + 4) + "|"]
    for b in BANDS:
        q = r[r.told.between(*b)]
        if len(q) < 30:
            out.append(f"| {name(b)} | {len(q)} | too few |" + " |" * (len(STRONG) + 1))
            continue
        got = {n: (q[f"here {v}"] | (q[f"at {v}"] <= q.told + AFTER)) & (q[f"here {v}"] | (q[f"at {v}"] >= q.told - AFTER)) for n, v in STRONG.items()}
        share = {n: g.mean() for n, g in got.items()}
        sure, may = (next((n for n in STRONG if share[n] >= x), None) for x in (0.75, 0.5))
        word = f"{may}, may; {sure}, will" if may != sure else sure or "none"
        v = STRONG[sure or may] if (sure or may) else None
        time = "no time"
        if v:
            at = q[f"at {v}"].where(~q[f"here {v}"], 0)
            off = (at - q.told).where(got[sure or may])
            n5, n10 = (off.abs() <= 5).mean(), (off.abs() <= 10).mean()
            o = off.dropna().to_numpy()
            fits = [(hi - lo, abs(hi + lo), lo, hi) for lo in range(-30, 1, 5) for hi in range(0, 31, 5) if hi > lo and ((o >= lo) & (o <= hi)).mean() >= 0.75]
            lo, hi = min(fits)[2:] if fits else (-30, 30)
            time = f"{100 * n5:.0f} within 5, {100 * n10:.0f} within 10: " + ("stands alone" if n5 >= 0.75 else "\"about\"" if n10 >= 0.75 else f"range {lo:+d} to {hi:+d}")
        out.append(f"| {name(b)} | {len(q)} | " + " | ".join(D.share(q.day, g) for g in got.values()) + f" | {word} | {time} |")
    return "\n".join(out)


def main(w, sets):
    r, a = load(w, sets)
    D = Drawn(a.day.unique())
    lead = r[r.k == 0]
    print(f"Set {sets}: {a.day.nunique()} moments, {len(a)} places seen by radar; {len(lead)} places with a line at {lead.day.nunique()} moments, {len(r)} lines in all")
    for n, v in STRONG.items():
        print(f"\n## {n}\n\n" + lines_table(lead, D, v, [("all", lead), *((name(b), lead[lead.told.between(*b)]) for b in WIDE)]))
    for v in (50, 35):
        print(f"\n## By kind, season and region, {v} dBZ\n\n" + lines_table(lead, D, v, [(g, q) for c in ("kind", "season", "region") for g, q in lead.groupby(c)]))
    q = lead[(lead["here 50"] == False) & ~(lead["at 50"] <= lead.told + AFTER)]  # noqa: E712
    print(f"\nWhere heavy rain never came: 50 dBZ was within 10 km by then at {D.share(q.day, q['near 50'] <= q.told + AFTER)} of 100")
    print("\n## Later lines of the same place\n\n" + "\n\n".join(lines_table(r[r.k > 0], D, v, [("all", r[r.k > 0])]) for v in (50, 35)))
    for v in (50, 35):
        print(f"\n## Arriving within the hour, {v} dBZ\n\n" + rivals(a, D, v))
    print("\n## Words\n\n" + words(lead, D))


if __name__ == "__main__":
    main(*sys.argv[1:])
