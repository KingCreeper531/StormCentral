"""How often a phone rang: python rings.py <name>=<out of rings.mjs>=<from, UTC> ..."""
import collections
import datetime as dt
import json
import sys
from zoneinfo import ZoneInfo

U = lambda s: dt.datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp() * 1000
pick = lambda x, q: x[min(len(x) - 1, int(len(x) * q))]
every = []
for arg in sys.argv[1:]:
    name, file, start = arg.split("=")
    d = json.load(open(file))
    tz = {p: ZoneInfo(z) for p, z in d["days"]}
    # What was on already at the start isn't a ring of that moment.
    r = [x for x in d["rings"] if not x.get("silent") and x["t"] > U(start) + 180_000]
    n = collections.Counter((x["p"], dt.datetime.fromtimestamp(x["t"] / 1000, tz[x["p"]]).date()) for x in r)
    v = sorted(n.values())
    s = collections.Counter(x["says"] for x in r)
    night = sum(not 7 <= dt.datetime.fromtimestamp(x["t"] / 1000, tz[x["p"]]).hour < 22 for x in r)
    print(f"{name}: {len(d['days'])} places, {len(r)} rings on {len(v)} days of a place with one or more | middle {pick(v, .5)}, worst in ten {pick(v, .9)}, most {v[-1]} {n.most_common(1)[0][0][0]} | at night {night} |", dict(s))
    every += [dict(x, day=name) for x in r]
print()
kinds = collections.defaultdict(collections.Counter)
for x in every:
    kinds[x["event"]][x["says"]] += 1
for k, c in sorted(kinds.items(), key=lambda i: -sum(i[1].values())):
    print(f"{k:30s} {sum(c.values()):5d} ", dict(c))
print()
for says in ("longer", "nothing"):
    for k in kinds:
        x = [y for y in every if y["event"] == k and y["says"] == says]
        if len(x) < 5:
            continue
        by, left = sorted(y["by"] for y in x), sorted(y["left"] for y in x)
        print(f"{says}: {k} {len(x)} | ends later by, middle {pick(by, .5)}, one in ten more than {pick(by, .9)} | the one on had left, middle {pick(left, .5)}, up to {left[-1]} | within 15 min of its end {sum(y <= 15 for y in left)} | same kind on {sum(y['event'] in y['others'] for y in x)}")
under = [x for x in every if x.get("danger") == "thunderstorm" and x["tornado"]]
print("thunderstorm warnings while a tornado warning is on", len(under), collections.Counter(x["says"] for x in under))
flood = [x for x in every if x.get("danger") == "flood" and "flash flood" in x["with"]]
print("flood warnings while a flash flood warning is on", len(flood), collections.Counter(x["says"] for x in flood))

# The rule proposed: a flood warning (not a flash flood warning) makes no sound while another one is on there and told, unless it's worse, or the first with an outline.
quiet = lambda x: x.get("danger") == "flood" and x["says"] in ("longer", "nothing") and not x["nearer"]
print("\nthe rule would keep silent", sum(map(quiet, every)), "of", len(every), "| ends later by, middle and one in ten more than", *(pick(sorted(max(0, x["by"]) for x in every if quiet(x)), q) for q in (.5, .9)), "| rings all the same for its outline", sum(x.get("danger") == "flood" and x["says"] in ("longer", "nothing") and x["nearer"] for x in every))
for name in dict.fromkeys(x["day"] for x in every):
    zone = {x["p"]: x["tz"] for x in every if x["day"] == name and "tz" in x}
    for label, keep in (("before", lambda x: True), ("after", lambda x: not quiet(x))):
        r = [x for x in every if x["day"] == name and keep(x) and x["p"] in zone]
        at = lambda x: dt.datetime.fromtimestamp(x["t"] / 1000, ZoneInfo(zone[x["p"]]))
        v = sorted(collections.Counter((x["p"], at(x).date()) for x in r).values())
        print(f"  {name} {label}: rings {len(r)}, middle {pick(v, .5)}, worst in ten {pick(v, .9)}, most {v[-1]}, at night {sum(not 7 <= at(x).hour < 22 for x in r)}")
