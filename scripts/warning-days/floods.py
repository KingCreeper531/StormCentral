"""Floods without a sound, held against the gauges' own codes: python floods.py <before.json> <after.json> <from, UTC>"""
import collections
import datetime as dt
import json
import sys

before, after = (json.load(open(f))["rings"] for f in sys.argv[1:3])
start = dt.datetime.fromisoformat(sys.argv[3].replace("Z", "+00:00")).timestamp() * 1000 + 180_000
F, n = collections.defaultdict(list), collections.Counter()
shown = lambda r: collections.Counter((x["p"], x.get("key"), x.get("level")) for x in r)
if shown(before) != shown(after):
    F["not shown, or shown more often"] = list(((shown(before) - shown(after)) + (shown(after) - shown(before))).items())
major = set()
for x in after:
    if x.get("danger") != "flood":
        n["other kinds, silent"] += x.get("silent", False)
        continue
    rang = [f for f in x["floods"] if f["rang"] and f["key"] != x["key"]]
    worst = max((f["bad"] for f in rang), default=-1)
    river = (x["p"], x["river"].split(" at ")[0].split(" near ")[0].lower())
    n["floods"] += 1
    n[f"code {x['bad']}, " + ("silent" if x["silent"] else "rang")] += 1
    if x["silent"]:
        if not rang:
            F["first word of any flood, silent"].append(x)
        if x["bad"] >= 2 and worst < x["bad"]:
            F["first word of moderate or major, silent"].append(x)
        if x["bad"] == 3 and river not in major:
            F["major of a river not heard as major, silent"].append(x)
        if x["nearer"] and not any(f["shape"] for f in rang):
            F["first outline, silent"].append(x)
    elif x["bad"] == 3:
        major.add(river)
count = lambda r: (sum(not x.get("silent") and x["t"] > start for x in r), sum(not x.get("silent") and x["t"] > start and x.get("danger") == "flood" for x in r))
print("rings, and those of floods: before", *count(before), "| after", *count(after), "|", dict(n))
for k, v in F.items():
    print("##", k, len(v), *[str(x)[:420] for x in v[:3]], sep="\n   ")
if not F:
    print("no fault")
