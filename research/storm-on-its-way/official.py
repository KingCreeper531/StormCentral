"""Was something official out at the places of the lost real ones? (PLAN.md)   python official.py <folder> learn|test"""
import json
import os
import sys
import time
import urllib.error
import urllib.request

import pandas as pd

WINTER = {"WS", "IS", "BZ", "LE"}


def at(s):
    return pd.to_datetime(s, utc=True).tz_localize(None)


def out(events, a, b):
    """(a winter storm warning, any warning or advisory) in force between a and b. A watch isn't one."""
    on = [e for e in events if e["issue"] and e["expire"] and at(e["issue"]) <= b and at(e["expire"]) >= a and at(e["issue"]) < at(e["expire"])]
    return any(e["phenomena"] in WINTER and e["significance"] == "W" for e in on), any(e["significance"] in ("W", "Y") for e in on)


def ask(F, la, lo, t):
    p = f"{F}/official/{la:.3f},{lo:.3f},{t:%Y%m%d}.json"
    if not os.path.exists(p):
        # Long warnings begin days before, so the list goes from five days before to two after.
        u = f"https://mesonet.agron.iastate.edu/json/vtec_events_bypoint.py?lat={la:.3f}&lon={lo:.3f}&sdate={t - pd.Timedelta(days=5):%Y-%m-%d}&edate={t + pd.Timedelta(days=2):%Y-%m-%d}"
        for wait in (20, 60, 0):
            try:
                body = urllib.request.urlopen(u, timeout=60).read()
                json.loads(body)["events"]
                open(p, "wb").write(body)
                break
            except (urllib.error.URLError, TimeoutError, ValueError, KeyError):
                if not wait:
                    return None
                time.sleep(wait)
        time.sleep(1.5)
    return json.load(open(p))["events"]


if __name__ == "__main__":
    F, half = sys.argv[1:3]
    os.makedirs(f"{F}/official", exist_ok=True)
    for kind, name in (("told", "THE NOTIFICATION"), ("lines", "THE LINE ON THE PAGE")):
        for named in ("-named", ""):
            q = pd.read_pickle(f"{F}/lost-{half}-{kind}{named}.pkl")
            got = [(e := ask(F, r.lat, r.lon, r.t)) is not None and out(e, r.t, r.t + pd.Timedelta(minutes=r.eta)) for r in q.itertuples()]
            ok = [g for g in got if g]
            print(f"{half}, {name}, {'named' if named else 'all other'} days: lost {len(q)}, no list for {len(q) - len(ok)}; winter storm, ice storm, blizzard or lake effect warning in force {sum(g[0] for g in ok)}; any warning or advisory {sum(g[1] for g in ok)}", flush=True)
