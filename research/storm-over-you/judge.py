"""The count (PLAN.md).  python judge.py <folder> choose  |  python judge.py <folder> test "<limit>"   (test: once)"""
import io
import json
import os
import sys
import zipfile

import numpy as np
import pandas as pd

from limits import LIMITS, RADAR_ONLY, never_touched

DRAWS, SEED = 2000, 20261228


def warnings(F, years):
    """Tornado and severe thunderstorm warnings with every change of their shape: from, to, shape."""
    import shapefile
    import shapely
    o = []
    for y in years:
        for k in ("TO", "SV"):
            z = zipfile.ZipFile(f"{F}/warn/{k}_{y}.zip")
            n = [x[:-4] for x in z.namelist() if x.endswith(".shp")][0]
            r = shapefile.Reader(**{e: io.BytesIO(z.read(f"{n}.{e}")) for e in ("shp", "shx", "dbf")})
            o += [(x.record["POLY_BEG"], x.record["POLY_END"], shapely.geometry.shape(x.shape.__geo_interface__)) for x in r.iterShapeRecords() if x.record["GTYPE"] == "P" and x.shape.points]
    w = pd.DataFrame(o, columns=["a", "b", "shape"])
    w["a"], w["b"] = [pd.to_datetime(w[c], format="%Y%m%d%H%M") for c in "ab"]
    w["shape"] = shapely.make_valid(w["shape"].to_numpy())
    return w[w.b > w.a].reset_index(drop=True)


def warned(w, t, la, lo):
    """Whether a warning holds at these places at their times."""
    import shapely
    i, j = shapely.STRtree(w["shape"].to_numpy()).query(shapely.points(np.asarray(lo, float), np.asarray(la, float)), predicate="intersects")
    t = pd.to_datetime(pd.Series(np.asarray(t)))
    ok = (w.a.to_numpy()[j] <= t.to_numpy()[i]) & (w.b.to_numpy()[j] > t.to_numpy()[i])
    out = np.zeros(len(t), bool)
    out[i[ok]] = True
    return out


def join(said, cells, w):
    """One row for each storm behind each sentence, with the sentence's row number `s`."""
    cells = cells.copy()
    cells["n"] = cells.groupby("t").cumcount()
    cells["warned"] = warned(w, cells.t, cells.lat, cells.lon)
    said = said.reset_index(drop=True)
    said["warned"] = warned(w, said.t, said.lat, said.lon)
    x = said[["t", "cells"]].explode("cells").reset_index(names="s").rename(columns=dict(cells="n")).dropna()
    x["n"] = x.n.astype(int)
    x = x.merge(cells.drop(columns=["lat", "lon", "temp", "zero", "lit", "before", "day", "named", "fake"], errors="ignore"), on=["t", "n"], how="left")
    for k in ("temp", "zero", "before"):
        x[k] = said[k].to_numpy()[x.s]
    x["always"] = never_touched(x) | said.warned.to_numpy()[x.s]
    said["dbz"], said["top"], said["vil"], said["poh"] = [x.groupby("s")[k].max().reindex(said.index) for k in ("dbz", "top", "vil", "poh")]
    said["always"] = x.groupby("s").always.any().reindex(said.index).fillna(True).astype(bool)
    return said, x


def stays(said, x, limit):
    return pd.Series(np.asarray(limit(x), bool) | x.always.to_numpy()).groupby(x.s.to_numpy()).any().reindex(said.index).fillna(True).to_numpy(bool)


class Days:
    """Shares with ranges, whole days drawn again. Cold months have 12 days and the others 8: weighted, so that a day of each month counts alike in the year."""

    def __init__(self, day):
        self.u, self.k = np.unique(np.asarray(day), return_inverse=True)
        m = pd.to_datetime(self.u).month
        n = pd.Series(m).map(pd.Series(m).value_counts()).to_numpy()
        self.w = pd.to_datetime(self.u).days_in_month.to_numpy() / n
        r = np.random.default_rng(SEED)
        self.W = np.vstack([np.ones(len(self.u)), r.multinomial(len(self.u), np.full(len(self.u), 1 / len(self.u)), DRAWS)]) * self.w

    def share(self, y, m=None):
        m = np.ones(len(y), bool) if m is None else np.asarray(m, bool)
        a, b = [self.W @ np.bincount(self.k[m], v, len(self.u)) for v in (np.asarray(y, float)[m], np.ones(m.sum()))]
        with np.errstate(invalid="ignore", divide="ignore"):
            q = 100 * a / b
        return q[0], *np.nanpercentile(q[1:], [2.5, 97.5]), int(m.sum()), len(np.unique(self.k[m]))


say = lambda s: "-" if s[3] == 0 else f"{s[0]:5.1f} [{s[1]:.1f} to {s[2]:.1f}] ({s[3]} on {s[4]} days)"
SEASON = lambda d: pd.to_datetime(d.day).dt.month.map(lambda m: {12: "Dec-Feb", 1: "Dec-Feb", 2: "Dec-Feb", 3: "Mar-May", 4: "Mar-May", 5: "Mar-May", 6: "Jun-Aug", 7: "Jun-Aug", 8: "Jun-Aug"}.get(m, "Sep-Nov"))
CUTS = dict(temp=("temperature, F", [-99, 30, 40, 50, 60, 70, 199]), top=("echo top, thousand feet", [0, 10, 15, 20, 25, 30, 40, 99]), dbz=("strongest echo, dBZ", [0, 50, 53, 56, 60, 99]), poh=("hail chance", [0, 1, 50, 101]), vil=("vertical liquid", [0, 5, 10, 15, 25, 199]),
            zero=("freezing level above ground, thousand feet", [0, 2, 4, 6, 8, 10, 13, 30]))


def groups(d, D, title):
    print(f"\n{title}: of 100, with lightning within 10 miles and 15 minutes")
    print("  all", say(D.share(d.lit)))
    if "fake" in d:
        print("  FAKE, the lightning of that day's other moment", say(D.share(d.fake.fillna(False))))
    for name, g in (("words", d.word), ("season", SEASON(d)), ("officially warned", d.warned), ("never touched by a limit", d.always)):
        for v in sorted(g.dropna().unique()):
            print(f"  {name}: {v}", say(D.share(d.lit, g == v)))
    month = pd.to_datetime(d.day).dt.month
    for name, m in (("December to February", month.isin([12, 1, 2])), ("below 35 F", d.temp < 35), ("December to February and below 35 F", month.isin([12, 1, 2]) & (d.temp < 35))):
        print(f"  WINTER, {name}: {int((m & d.lit.astype(bool)).sum())} of {int(m.sum())} had lightning, on {d.day[m & d.lit.astype(bool)].nunique()} of {d.day[m].nunique()} days;", say(D.share(d.lit, m)))
    for k, (name, cut) in CUTS.items():
        for a, b in zip(cut, cut[1:]):
            if (m := d[k].between(a, b, inclusive="left")).any():
                print(f"  {name}: {a} to {b}", say(D.share(d.lit, m)))


def score(d, x, D, limit):
    s = stays(d, x, limit)
    lit, cold = d.lit.to_numpy(bool), (d.temp < 50).to_numpy()
    return dict(lost=D.share(~s, lit), lost_cold=D.share(~s, lit & cold), away_cold=D.share(~s, ~lit & cold), away=D.share(~s, ~lit), stays=s)


def choose(d, x, D):
    T = {n: score(d, x, D, g) for n, g in LIMITS.items()}
    ok = {n: v for n, v in T.items() if v["lost"][0] <= 2 and not v["lost_cold"][0] > 5}
    best = max(ok, key=lambda n: ok[n]["away_cold"][0]) if ok else None
    order = RADAR_ONLY + [n for n in LIMITS if n not in RADAR_ONLY]
    pick = next((n for n in order if n in ok and ok[n]["away_cold"][0] >= ok[best]["away_cold"][0] - 3), None) if ok else None
    return T, ok, best, pick


def load(F, half):
    s, c = [pd.read_pickle(f"{F}/{n}-{half}.pkl") for n in ("said", "cells")]
    w = warnings(F, (2021, 2022) if half == "choose" else (2026,))
    return s, c, w


def main(F, half, chosen=None):
    s, c, w = load(F, half)
    s, x = join(s, c, w)
    for named in (False, True):
        for what, title in (("over", '"over you"'), ("comes", '"comes", within 15 minutes')):
            i = s.index[(s.named == named) & (s.what == what)]
            d, y = s.loc[i].reset_index(drop=True), x[x.s.isin(i)].copy()
            y["s"] = y.s.map(pd.Series(range(len(i)), index=i))
            if not len(d):
                continue
            D = Days(d.day)
            groups(d, D, ("NAMED DAYS, " if named else "") + title)
            if half == "choose" and not named and what == "over":
                T, ok, best, chosen = choose(d, y, D)
                print("\nLIMITS (all that lose at most 2 and in the cold 5 of 100; * the choice)")
                for n in sorted(ok, key=lambda n: -ok[n]["away_cold"][0])[:25] + [n for n in RADAR_ONLY if n not in ok]:
                    v = T[n]
                    print(f" {'*' if n == chosen else ' '} {n}: lost {say(v['lost'])}, below 50 F {say(v['lost_cold'])}; taken away below 50 F {say(v['away_cold'])}, at all temperatures {say(v['away'])}")
                print("best", best, "| chosen", chosen, "|", len(ok), "of", len(T), "allowed")
            if chosen:
                v = score(d, y, D, LIMITS[chosen])
                print(f"  LIMIT {chosen}: lost {say(v['lost'])}, below 50 F {say(v['lost_cold'])}; taken away below 50 F {say(v['away_cold'])}, all {say(v['away'])}")
                for q, z in (("December to February", pd.to_datetime(d.day).dt.month.isin([12, 1, 2])), ("below 35 F", d.temp < 35)):
                    z = z.to_numpy() & d.lit.to_numpy(bool)
                    print(f"  WINTER with lightning, {q}: {int(z.sum())}, of which lose the word: {int((z & ~v['stays']).sum())}")
                print("  with it, of 100 that still say storm, with lightning", say(D.share(d.lit, v["stays"])), "; below 50 F", say(D.share(d.lit, v["stays"] & (d.temp < 50).to_numpy())))
    k = c[~c.named].reset_index(drop=True)
    k["warned"] = warned(w, k.t, k.lat, k.lon)
    k["always"], k["word"] = never_touched(k), "a storm in the list"
    groups(k, Days(k.day), "EACH STORM ONCE, wherever it is")


if __name__ == "__main__":
    F, half = sys.argv[1:3]
    if half == "test":
        assert not os.path.exists(f"{F}/opened"), "the test days have been opened already"
        assert sys.argv[3] in LIMITS
        open(f"{F}/opened", "w").write(sys.argv[3])
    main(F, half, *sys.argv[3:])
