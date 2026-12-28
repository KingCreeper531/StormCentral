"""
Step E, the draw: 60 random days and 800 random tornadoes of 2023 to 2026. Refuses to run before frozen.json exists.

  python proof_draw.py <work folder>     (needs events/2023.csv.gz … 2026.csv.gz and reports.csv there)
"""
import datetime as dt
import hashlib
import json
import os
import sys

import numpy as np
import pandas as pd

import truth

HERE = os.path.dirname(os.path.abspath(__file__))
SEED = 20261223
LAST_DAY = dt.date(2026, 12, 21)
UTC = dt.timezone.utc


def frozen():
    text = open(os.path.join(HERE, "frozen.json"), "rb").read()
    want = open(os.path.join(HERE, "frozen.sha256")).read().split()[0]
    if hashlib.sha256(text).hexdigest() != want:
        raise SystemExit("frozen.json isn't what was frozen")
    return json.loads(text)


def reports(csv, after):
    """Tornado reports (points) for the months Storm Events doesn't have yet; the same tornado reported twice counts once."""
    d = pd.read_csv(csv, dtype=str, on_bad_lines="skip")
    d = d[d.TYPETEXT.str.upper().eq("TORNADO") & ~d.STATE.isin(["AK", "HI", "PR", "GU", "VI", "AS"])]
    out = []
    for r in d.itertuples():
        t = int(dt.datetime.strptime(r.VALID, "%Y%m%d%H%M").replace(tzinfo=UTC).timestamp())
        la, lo = float(r.LAT), float(r.LON)
        if t < after or any(abs(t - q["t0"]) <= 600 and truth.km(la, lo, q["lat"], q["lon"]) <= 5 for q in out[-200:]):
            continue
        out.append({"id": f"report-{t}-{la:.2f}-{lo:.2f}", "t0": t, "t1": t, "lat": la, "lon": lo, "ef": -1, "pieces": [[t, t, la, lo, la, lo, -1, ""]]})
    return out


def day_of(t):
    return str(dt.datetime.fromtimestamp(t - 12 * 3600, UTC).date())


def tornadoes(work):
    tor = truth.tornadoes([f"{work}/events/{y}.csv.gz" for y in range(2023, 2027)])
    # Storm Events comes by the month: reports take over at the first month after its last tornado.
    last = dt.datetime.fromtimestamp(max(q["t0"] for q in tor), UTC)
    after = dt.datetime(last.year + last.month // 12, last.month % 12 + 1, 1, tzinfo=UTC).timestamp()
    tor += reports(f"{work}/reports.csv", after)
    for q in tor:
        q["day"] = day_of(q["t0"])
    lo, hi = "2023-01-01", str(LAST_DAY)
    return sorted((q for q in tor if lo <= q["day"] <= hi), key=lambda q: q["t0"]), after


def draw(work):
    rng = np.random.default_rng(SEED)
    days = []
    for month in range(1, 13):
        # One day of every year, and a fifth of a random year.
        years = [2023, 2024, 2025, 2026, int(rng.integers(2023, 2027))]
        for y in years:
            first = dt.date(y, month, 1)
            n = min((dt.date(y + month // 12, month % 12 + 1, 1) - first).days, (LAST_DAY - first).days + 1)
            while (d := str(first + dt.timedelta(days=int(rng.integers(0, n))))) in days:
                pass
            days.append(d)
    tor, after = tornadoes(work)
    pick = sorted(rng.choice(len(tor), 800, replace=False).tolist())
    return {"days": sorted(days), "tornadoes": [tor[i]["id"] for i in pick], "of": len(tor), "reports_from": str(dt.datetime.fromtimestamp(after, UTC).date())}


if __name__ == "__main__":
    frozen()
    d = draw(sys.argv[1])
    json.dump(d, open(os.path.join(HERE, "proof-draw.json"), "w"), indent=1)
    print(len(d["days"]), "days,", len(d["tornadoes"]), "of", d["of"], "tornadoes; reports from", d["reports_from"])
