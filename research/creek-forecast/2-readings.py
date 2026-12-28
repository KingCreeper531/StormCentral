"""The sample, its gauges' readings, their reaches in the National Water Model and the model's thresholds. python 2-readings.py FOLDER"""

import json, subprocess, datetime as D, concurrent.futures as cf, os, sys

P = sys.argv[1].rstrip("/") + "/"
T = lambda s: D.datetime.fromisoformat(s.replace("Z", "+00:00"))
ev = [e for e in json.load(open(P + "events.json")) if e["gauges"] and e["wfo"] not in ("JSJ", "HFO", "AFC", "GUM", "AJK", "AFG")]
best = {}
for e in ev:
    k = (e["issue"][:10], e["wfo"])
    if k not in best or len(e["gauges"]) > len(best[k]["gauges"]):
        best[k] = e
S = sorted(best.values(), key=lambda e: -len(e["gauges"]))[:36]
for e in S:
    e["run"] = (T(e["issue"]) - D.timedelta(minutes=105)).strftime("%Y%m%d %H")


def get(u):
    for _ in range(3):
        r = subprocess.run(["curl", "-s", "-m", "40", "--fail", u], capture_output=True)
        if r.returncode == 0:
            try:
                return json.loads(r.stdout)
            except Exception:
                pass
    return None


lids = sorted({g for e in S for g in e["gauges"]})


def g(l):
    a = get("https://api.water.noaa.gov/nwps/v1/gauges/" + l)
    b = get(f"https://api.water.noaa.gov/nwps/v1/gauges/{l}/stageflow/observed")
    if not a or not b:
        return l, None
    return l, dict(
        name=a["name"],
        reach=a.get("reachId"),
        usgs=a.get("usgsId"),
        flood=a.get("flood", {}).get("categories"),
        units=a.get("flood", {}).get("stageUnits"),
        unit=b.get("primaryUnits"),
        pname=b.get("primaryName"),
        obs=[(x["validTime"], x["primary"], x["secondary"]) for x in b.get("data", [])],
    )


with cf.ThreadPoolExecutor(8) as ex:
    G = dict(ex.map(g, lids))
json.dump(G, open(P + "readings.json", "w"))
json.dump(S, open(P + "sample.json", "w"))
r = sorted({x["reach"] for x in G.values() if x and x["reach"]})
th = {}
for i in range(0, len(r), 100):
    q = ",".join("'%s'" % x for x in r[i : i + 100])
    d = subprocess.run(
        [
            "curl",
            "-s",
            "-m",
            "60",
            "--data-urlencode",
            f"where=feature_id IN ({q})",
            "-d",
            "outFields=feature_id,name,strm_order,high_water_threshold,rf_2_0_17c&returnGeometry=false&f=json",
            "https://maps.water.noaa.gov/server/rest/services/reference/static_nwm_flowlines/MapServer/0/query",
        ],
        capture_output=True,
    ).stdout
    for f in json.loads(d).get("features", []):
        th[f["attributes"]["feature_id"]] = f["attributes"]
json.dump(th, open(P + "thresholds.json", "w"))
print(
    len(S),
    "warnings",
    len(lids),
    "gauges",
    sum(v is None for v in G.values()),
    "failed",
    len(r),
    "reaches",
    len(th),
    "thresholds",
    len({e["run"] for e in S}),
    "runs",
)
