"""
Counts the output of marks.py against ProbWind on the same storms, minutes and reports. Prints and writes totals only, no day.

  FINAL=1 python judge_wind.py <work> <days.txt> <out.csv> <result.json>

Reports: NOAA Storm Events; for months it doesn't have yet, local storm reports from Iowa State: wind damage, and gusts of 58 mph and more.
"""
import glob
import json
import os
import re
import sys
import time

import numpy as np
import pandas as pd
import requests

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
import count as C  # noqa: E402
import noaa as N  # noqa: E402
import outlines  # noqa: E402
import reports as R  # noqa: E402

EVENTS = "https://www.ncei.noaa.gov/pub/data/swdi/stormevents/csvfiles/"
IOWA = "https://mesonet.agron.iastate.edu/cgi-bin/request/gis/lsr.py"
STATES = set("AL AR AZ CA CO CT DC DE FL GA IA ID IL IN KS KY LA MA MD ME MI MN MO MS MT NC ND NE NH NJ NM NV NY OH OK OR PA RI SC SD TN TX UT VA VT WA WI WV WY".split())
PEOPLE = "https://www2.census.gov/geo/docs/reference/cenpop2020/tract/CenPop2020_Mean_TR.txt"
LEVEL, MINUTES = 50, 60  # what decides


def fetch(url, path):
    if not os.path.exists(path):
        for k in range(6):
            r = requests.get(url, timeout=300)
            if r.status_code == 200 and len(r.content) > 20:
                with open(path, "wb") as f:
                    f.write(r.content)
                return
            time.sleep(20 * (k + 1))
        raise RuntimeError(f"{url}: {r.status_code}")


def local(work, day):
    """Local storm reports of the days Storm Events doesn't have yet."""
    b = pd.Timestamp(day)
    e = b + pd.Timedelta(days=1)
    f = f"{work}/local-{day}.csv"
    fetch(f"{IOWA}?wfo=ALL&sts={b:%Y-%m-%d}T12:00Z&ets={e:%Y-%m-%d}T14:00Z&fmt=csv", f)
    time.sleep(1)
    q = pd.read_csv(f, dtype=str, on_bad_lines="skip")
    q = q[q.TYPETEXT.isin(["TSTM WND DMG", "TSTM WND GST"]) & q.STATE.isin(STATES)]
    mph, gust = pd.to_numeric(q.MAG, errors="coerce").fillna(0), q.TYPETEXT == "TSTM WND GST"
    q, mph, gust = (x[~gust | (mph >= 58)] for x in (q, mph, gust))
    t = pd.to_datetime(q.VALID, format="%Y%m%d%H%M", utc=True).map(lambda x: int(x.timestamp()))
    return pd.DataFrame({"t0": t, "t1": t, "lat": q.LAT.astype(float), "lon": q.LON.astype(float), "kind": "wind", "size": mph * 0.869, "measured": gust & (q.QUALIFIER == "M"), "id": ""}).drop_duplicates(["t0", "lat", "lon"])


def reports(work, days, only_local=False):
    os.makedirs(work, exist_ok=True)
    names, files = requests.get(EVENTS, timeout=120).text, []
    for y in sorted({int(d[:4]) for d in days}):
        have = glob.glob(f"{work}/StormEvents*_d{y}_*.csv.gz")
        n = os.path.basename(have[0]) if have else max(re.findall(rf"StormEvents_details-ftp_v1\.0_d{y}_c\d+\.csv\.gz", names), default=None)
        if n:
            fetch(EVENTS + n, f"{work}/{n}")
            files.append(f"{work}/{n}")
    q = R.events(files)
    last = pd.Timestamp(int(q.t0.max()), unit="s")
    until = str((last.replace(day=1) + pd.offsets.MonthEnd(0)).date())  # its last whole month
    b = {d: R.O.begins(d) for d in days}
    out, told = [], []
    for d in days:
        if d < until and not only_local:
            x = q[(q.t0 >= b[d]) & (q.t0 < b[d] + 90000) & (q.kind == "wind")]
        else:
            x = local(work, d)
            told.append(d)
        out.append((d, x.reset_index(drop=True)))
    return dict(out), len(told)


def one_day(folder, day, q, r, grid):
    """Counts of one day for NOAA and the improved chance, for all wind reports and for measured gusts."""
    own = pd.DataFrame(columns=["row", "track", "km", "t0", "wind", "gust"])
    if len(r) and len(q):
        D = outlines.Day(folder, day)
        own = pd.DataFrame(R.owners(D, r), columns=["row", "track", "km"])
        own["t0"] = r.t0.to_numpy()[own.row]
        for k in ("wind", "gust"):
            own[k] = R.KINDS[k](r).to_numpy()[own.row]
    own = own.astype({"wind": bool, "gust": bool, "track": int, "row": int})
    x = pd.DataFrame({"_now": q.t, "_lat": q.lat, "_lon": q.lon, "_east": q.east, "_south": -q.north, "_track": q.id.astype(int), "_people": R_crowd(q)}).reset_index(drop=True)
    D = C.Day(x, own, R.O.begins(day))
    return {k: (D.count(q.noaa.to_numpy(), N.LEVELS["noaa"], k, MINUTES), D.count(q.score.to_numpy(), grid, k, MINUTES)) for k in ("wind", "gust")}


def R_crowd(q):
    import stormrows

    return stormrows.crowded(q.lat.to_numpy(float), q.lon.to_numpy(float))


def result(days, got, rep):
    w, W = np.ones(len(days)), C.draws(days)
    rest = np.setdiff1d(np.arange(len(days)), np.argsort(-rep, kind="stable")[:3])
    n = {k: [np.stack([g[k][i] for g in got], -1) for i in (0, 1)] for k in ("wind", "gust")}
    out = {"days": len(days), "wind_reports": int(rep.sum())}
    for level in (LEVEL, 20, 30, 40):
        goal = n["wind"][0][0, list(N.LEVELS["noaa"]).index(level)].sum()
        for k in ("wind", "gust"):
            (a, ok), (b, _) = C.at_marks(n[k][1], w, goal), C.at_marks(n[k][0], w, goal)
            d, f = a[1] - b[1], a[4] - b[4]
            row = {"marks_a_day": goal / len(days), "right_of_100": [100 * a[1].sum() / goal, 100 * b[1].sum() / goal], "right_where_people_live": [100 * v[3].sum() / max(v[2].sum(), 1e-9) for v in (a, b)], "levels_enough": bool(ok)}
            for name, j in (("right_marks_a_day", np.arange(len(days))), ("without_the_3_biggest_days", rest)):
                draw = (d[j] @ W[j]) / np.maximum(W[j].sum(0), 1e-9)
                row[name] = {"more": d[j].mean(), "90": C.between(draw, 90), "99": C.between(draw, 99)}
            row["reports_found_more_a_day"] = {"more": f.mean(), "90": C.between((f @ W) / W.sum(0), 90)}
            out[f"{k} at NOAA's {level}%"] = row
    a, b = out[f"wind at NOAA's {LEVEL}%"], out[f"gust at NOAA's {LEVEL}%"]
    out["limits"] = {
        "1 more right marks than ProbWind, 90% range above zero": bool(a["right_marks_a_day"]["90"][0] > 0),
        "2 without the three biggest days still above zero": bool(a["without_the_3_biggest_days"]["more"] > 0),
        "3 measured gusts not worse": bool(b["right_marks_a_day"]["more"] >= 0),
    }
    out["shown"] = all(out["limits"].values())
    return out


def rounded(x):
    return {k: rounded(v) for k, v in x.items()} if isinstance(x, dict) else [rounded(v) for v in x] if isinstance(x, list) else round(x, 3) if isinstance(x, float) else x


def main(work, listed, said, only_local=False):
    days = sorted(set(open(listed).read().split()))
    R.allowed(days)
    rep, told = reports(work, days, only_local)
    fetch(PEOPLE, f"{work}/people.txt")
    os.environ["PEOPLE"] = f"{work}/people.txt"
    s = pd.read_csv(said, dtype={"day": str})
    grid = np.unique(np.quantile(s.score, 1 - np.geomspace(0.1, 0.00002, 60)))
    by = dict(tuple(s.groupby("day")))
    got = [one_day(said + ".storms", d, by.get(d, s[:0]), rep[d], grid) for d in days]
    r = result(days, got, np.array([(rep[d].t0 < R.O.begins(d) + 86400).sum() for d in days], float))
    return rounded(r | {"days_with_local_reports": told})


if __name__ == "__main__":
    r = main(*sys.argv[1:4], only_local="--local" in sys.argv)
    json.dump(r, open(sys.argv[4], "w"), indent=1)
    print(json.dumps(r, indent=1))
