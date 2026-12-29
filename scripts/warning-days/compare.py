"""Holds what the app said against the plain reader. python compare.py <truth.json> <places.json> <from> <to> <app.json>..."""
import collections
import datetime as dt
import json
import sys

from shapely.geometry import Point, Polygon

truth, places, a, b = sys.argv[1:5]
U = lambda s: int(dt.datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp())
clock = lambda t: dt.datetime.fromtimestamp(t, dt.timezone.utc).strftime("%d %H:%M")
a, b = U(a), U(b)
ev = {e["key"]: e for e in json.load(open(truth))}
apps = [json.load(open(f)) for f in sys.argv[5:]]
P = {p["id"]: p for p in json.load(open(places))}
F = collections.defaultdict(list)
spans = [(k, s) for k, e in ev.items() for s in e["spans"]]
now = lambda t: {k: s for k, s in spans if s["from"] <= t < s["to"]}

# 1 to 3 and 9: the whole country's list, minute by minute.
lost, extra = collections.defaultdict(list), collections.defaultdict(list)
minutes = pairs = 0
for t, got, unread in apps[0]["list"]:
    t //= 1000
    want = now(t)
    minutes += 1
    pairs += len(want)
    if unread:
        F["unread"].append(clock(t))
    keys = [g[0] for g in got]
    for k in set(want) - set(keys):
        lost[k].append(t)
    for k in set(keys) - set(want):
        extra[k].append(t)
    for k, n in collections.Counter(keys).items():
        if n > 1:
            F["twice in the list"].append(k)
    for k, end, tags, _ in got:
        s = want.get(k)
        if not s:
            continue
        if end // 1000 != s["end"]:
            F["end differs"].append(f"{k} {clock(t)} app {clock(end // 1000)} bulletin {clock(s['end'])}")
        if (("TORNADO EMERGENCY" in tags) or ("FLASH FLOOD EMERGENCY" in tags)) != s["emergency"]:
            F["emergency differs"].append(f"{k} {clock(t)} app {tags}")
        if ("PDS" in tags) != (s["pds"] and not s["emergency"]):
            F["dangerous situation differs"].append(f"{k} {clock(t)} app {tags} bulletin pds {s['pds']} emergency {s['emergency']}")
        if ("OBSERVED" in tags) != s["observed"]:
            F["observed differs"].append(f"{k} {clock(t)} app {tags}")
        if s["confirmed"] and not s["observed"] and not {"OBSERVED", "TORNADO EMERGENCY", "PDS"} & set(tags):
            F["(told) confirmed only in words"].append(k)
    # 5: an emergency below something milder.
    hot = [i for i, g in enumerate(got) if want.get(g[0], {}).get("emergency")]
    if hot and max(hot) >= len(hot):
        F["order"].append(clock(t))
print("minutes", minutes, "| warnings in effect, added up over the minutes", pairs)
for name, d in (("lost", lost), ("too long or never there", extra)):
    print(name + ":", len(d), "warnings,", sum(map(len, d.values())), "minutes", [(k, clock(v[0]), len(v)) for k, v in sorted(d.items(), key=lambda x: -len(x[1]))[:12]])

# 4, 5, 8: places.
KM = 111.2
shape = {id(s): Polygon(s["ring"]) for _, s in spans if s["ring"]}
state = collections.defaultdict(list)
for x in apps:
    for t, p, *rest in x["states"]:
        state[p].append((t // 1000, rest))
notes = collections.defaultdict(list)
for x in apps:
    for t, p, i, title, body in x["notes"]:
        notes[p].append((t // 1000, i, title, body))
checked = told_ok = untils = 0
for pid, p in P.items():
    pt = Point(p["lon"], p["lat"])
    near = [(k, s) for k, s in spans if s["ring"] and shape[id(s)].distance(pt) < 0.3]
    mine = [(k, s, shape[id(s)].contains(pt), shape[id(s)].exterior.distance(pt) * KM * 0.8 > 0.1) for k, s in near]
    st = state[pid]
    j, cur = 0, None
    first, worst, told, due = {}, {}, {}, []
    for t in range(a, b + 1, 60):
        while j < len(st) and st[j][0] <= t:
            cur = st[j][1]
            j += 1
        here = {k: s for k, s, inside, sure in mine if s["from"] <= t < s["to"] and inside}
        unsure = {k for k, s, inside, sure in mine if s["from"] <= t < s["to"] and not sure}
        for k, s in here.items():
            first.setdefault(k, t)
            if s["grade"] > told.get(k, -1):
                told[k] = s["grade"]
                due.append((clock(t), k, s["grade"]))
            if s["emergency"]:
                worst.setdefault(k, t)
        app = [k for k in cur[4] if k in ev and t < 1e12] if cur else []
        checked += bool(here)
        for k in set(here) - set(app) - unsure:
            F["place: warning missing"].append(f"{pid}: {k} {clock(t)}")
        for k in set(app) - set(here) - unsure:
            F["place: warning too much"].append(f"{pid}: {k} {clock(t)}")
        if here and app:
            hot = {k for k, s in here.items() if s["emergency"]}
            if hot and app[0] not in hot:
                F["place: emergency doesn't lead"].append(f"{pid} {clock(t)} leads {app[0]}, emergency {sorted(hot)}")
            lead = here.get(app[0])
            seen = {k for k, s in here.items() if ".TO." in k and (s["observed"] or s["pds"] or s["emergency"])}
            if seen and app[0] not in seen | unsure:
                F["place: a tornado that was seen doesn't lead"].append(f"{pid} {clock(t)} leads {app[0]}, seen {sorted(seen)}")
            tor = [k for k in here if ".TO." in k]
            if tor and ".TO." not in app[0] and not (lead and lead["emergency"]):
                F["place: something milder than a tornado warning leads"].append(f"{pid} {clock(t)} {app[0]}")
            z = {"America/New_York": "ET", "America/Chicago": "CT"}.get(p["tz"])
            sp = lead and lead["spoken"]
            if sp and sp[1][0] + "T" == z and cur[2]:
                untils += 1
                m = __import__("re").search(r"until (?:(\w{3}) )?(.+)$", cur[2])
                said = m[2].replace(" EDT", "").replace(" CDT", "").replace(" EST", "").replace(" CST", "").replace(":00 ", ":00 ")
                norm = {"NOON": "12:00 PM", "MIDNIGHT": "12:00 AM"}.get(sp[2], sp[2])
                if said.lower().replace("noon", "12:00 pm").replace("midnight", "12:00 am").replace(" tonight", "") != norm.lower() and sp[0] == lead["end"]:
                    F["place: the end reads differently"].append(f"{pid} {clock(t)} app '{cur[2]}' bulletin '{sp[2]} {sp[1]}'")
    # 6 and 7: notifications.
    got = notes[pid]
    ids = collections.Counter(i for _, i, _, _ in got)
    for i, n in ids.items():
        if n > 1:
            F["told twice"].append(f"{pid} {[(clock(t), title) for t, j, title, _ in got if j == i]}")
    if len(got) != len(due):
        near_line = any(not sure for *_, sure in mine)
        F[("(told, near a line) " if near_line else "") + ("fewer" if len(got) < len(due) else "more") + " notifications than news"].append(f"{pid} due {due} got {[(clock(t), title, body[:40]) for t, _, title, body in got]}")
    for k, t in worst.items():
        if not any(abs(x[0] - t) <= 60 and "Emergency" in x[2] for x in got):
            F["emergency not told"].append(f"{pid} {k} {clock(t)} got {[(clock(x[0]), x[2]) for x in got]}")
print("places", len(P), "| minutes under a warning", checked, "| ends compared", untils, "| notifications", sum(map(len, notes.values())))

# The phones' watcher: one new for each event, and worse at each emergency.
news = apps[0]["push"]
new = {e.split(".", 1)[1] for _, e, why, *_ in news if why == "new"}
began = {k for k, e in ev.items() if e["spans"] and a <= e["spans"][0]["from"] <= b}
print("watcher: new", len(new), "of", len(began), "| missing", sorted(began - new)[:8], "| news", collections.Counter(x[2] for x in news))
hot = {k: next(s["from"] for s in e["spans"] if s["emergency"]) for k, e in ev.items() if any(s["emergency"] for s in e["spans"])}
for k, t in sorted(hot.items()):
    if not a <= t <= b:
        continue
    x = [n for n in news if n[1].endswith(k) and n[3] == 3]
    if not x:
        F["watcher: emergency not told"].append(f"{k} {clock(t)}")
    elif any(n[4] for n in x):
        F["watcher: emergency taken as only named"].append(f"{k} {clock(x[0][0] // 1000)}")
print()
for name, v in F.items():
    print(f"{name}: {len(v)}")
    for x in list(dict.fromkeys(v))[:8]:
        print("    ", x[:420])
