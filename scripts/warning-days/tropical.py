"""
A hurricane's days: a plain reader of what goes by zones without an end, of river floods and of special weather
statements, and the comparison. It shares nothing with the app, nor with tropical.ts.

  python tropical.py read <folder> <day> <truth.json> <places.json>
  python tropical.py compare <truth.json> <places.json> <from> <to> <app.json> [stays] [minutes between two looks]
"""
import collections
import datetime as dt
import json
import random
import re
import sys
from zoneinfo import ZoneInfo

from shapely.geometry import Point, Polygon

from reader import LINE, UTC, bulletins, corners, counties, when
from zones import IANA, clock, purge

NAME = {"HU": "Hurricane", "TR": "Tropical Storm", "SS": "Storm Surge", "FL": "Flood", "FA": "Flood", "WS": "Winter Storm", "WW": "Winter Weather", "BZ": "Blizzard", "LE": "Lake Effect Snow", "IS": "Ice Storm", "WC": "Wind Chill", "HW": "High Wind", "WI": "Wind", "HZ": "Hard Freeze", "FZ": "Freeze"}
WINTER = {"WS", "WW", "BZ", "LE", "IS", "WC", "HW", "WI", "HZ", "FZ"}
GRADE = {"W": "Warning", "A": "Watch", "Y": "Advisory"}
CODES = re.compile(r"(?:(?:[A-Z]{2}[CZ])?(?:\d{3}|ALL|\d{6})(?:-|>|$))+")
# The bulletin's own code for a river: the point, how bad (N none, 0 areal, 1 minor, 2 moderate, 3 major, U unknown).
RIVER = re.compile(r"^/(\w{5})\.([0-3NU])\.\w{2}\.", re.M)


def segments(b):
    for seg in re.split(r"^\$\$", b["body"], flags=re.M):
        rows = [x.strip() for x in seg.split("\n")]
        i = next((i for i, x in enumerate(rows) if re.match(r"[A-Z]{2}[CZ]\d{3}[->]", x)), None)
        if i is None:
            continue
        j = i
        while j < len(rows) and not re.search(r"\d{6}-$", rows[j]):
            j += 1
        m = re.search(r"(\d{2})(\d{2})(\d{2})-$", rows[j]) if j < len(rows) else None
        if not m:
            continue
        sent = dt.datetime.fromtimestamp(b["sent"], UTC)
        out = next(x for k in range(9) if (x := sent + dt.timedelta(days=k)).day == int(m[1]))
        yield counties(rows[i : j + 1]), int(out.replace(hour=int(m[2]), minute=int(m[3]), second=0).timestamp()), seg


def read(folder, day, truth, places):
    ev, tz, sps = collections.defaultdict(list), {}, 0
    for b in bulletins(folder, day):
        if b["office"] == "KNHC":
            continue
        for ugc, out, seg in segments(b):
            z, ring = re.search(r"\b\d{3,4} [AP]M ([ECMP])[SD]T\b", seg), corners(seg)
            if z:
                for c in ugc:
                    tz.setdefault(c, IANA[z[1]])
            step = dict(at=b["sent"], ugc=ugc, purge=out, ring=ring, tz=IANA[z[1]] if z else None)
            if b["pil"].startswith("SPS"):
                sps += 1
                ev[f"SPS {b['office']} {sps}"].append(dict(step, name="Special Weather Statement", over=False, begin=b["sent"], end=None, river=0))
                continue
            for cls, act, office, ph, sig, num, t0, t1 in LINE.findall(seg):
                if cls == "O" and ph in NAME and sig in GRADE and num != "0000":
                    bad = [int(x) if x in "123" else 0 for _, x in RIVER.findall(seg)]
                    ev[f"{office}.{ph}.{sig}.{num}"].append(dict(step, name=f"{NAME[ph]} {GRADE[sig]}", over=act in ("CAN", "EXP", "UPG"), begin=when(t0) or b["sent"], end=when(t1), river=max(0, max(bad, default=0) - 1) if ph == "FL" and sig == "W" else 0, act=act))
    json.dump(ev, open(truth, "w"))
    zones = collections.defaultdict(set)
    for k, steps in ev.items():
        for s in steps:
            if not s["ring"]:
                for c in s["ugc"]:
                    zones[c].add(k.split(".")[1] if "." in k else "SPS")
    r, pick = random.Random(7), []
    storm = sorted(z for z, k in zones.items() if k & ({"HU", "TR", "SS"} | WINTER) and z in tz)
    said = sorted(z for z, k in zones.items() if k == {"SPS"} and z in tz)
    # In a winter week, places that had a warning, and more of them.
    warned = sorted({c for k, steps in ev.items() if k[5:7] in WINTER and ".W." in k for x in steps for c in x["ugc"]} & set(tz))
    for z in r.sample(warned, min(240, len(warned))) if warned else r.sample(storm, min(90, len(storm))) + r.sample(said, min(40, len(said))):
        pick.append(dict(id=z, name=z, zone=z, tz=tz[z], lat=40, lon=-140))
    shapes = [(k, s) for k, steps in ev.items() for s in steps[:1] if s["ring"] and s["tz"]]
    river = [x for x in shapes if x[0][5:9] in ("FL.W", "FA.W")]
    rest = [x for x in shapes if x not in river]
    for k, s in river + r.sample(rest, min(50, len(rest))):
        q = Polygon(s["ring"]).buffer(0).representative_point()
        pick.append(dict(id=f"at {k}", name=f"Town{len(pick)}", zone="", tz=s["tz"], lat=round(q.y, 4), lon=round(q.x, 4)))
    json.dump(pick, open(places, "w"))
    print(len(ev), "events", dict(collections.Counter(k.split(".")[1] + "." + k.split(".")[2] if "." in k else "SPS" for k in ev)), "|", len(storm), "storm zones,", len(pick), "places")


def compare(truth, places, a, b, app, stays="", every="5"):
    U = lambda s: int(dt.datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp())
    a, b, d, ev = U(a), U(b), json.load(open(app)), json.load(open(truth))
    F, n = collections.defaultdict(list), collections.Counter()
    for p in json.load(open(places)):
        z, tz, point = p["id"], ZoneInfo(p["tz"]), Point(p["lon"], p["lat"])
        mine = {}
        for k, steps in ev.items():
            s = [x for x in steps if (not x["ring"] and p["zone"] in x["ugc"] if p["zone"] else x["ring"] or x["over"])]
            if s and (p["zone"] or any(x["ring"] and Polygon(x["ring"]).buffer(0).covers(point) for x in s)):
                mine[k] = s
        st, j, cur, due = [x for x in d["states"] if x[1] == z], 0, [], []
        sh, sj, showing, off = [x for x in d.get("shows", []) if x[1] == z], 0, [], {}
        top = {}
        for t in range(a, b + 1, int(every) * 60):
            while j < len(st) and st[j][0] // 1000 <= t:
                cur, j = st[j][2], j + 1
            while sj < len(sh) and sh[sj][0] // 1000 <= t:
                showing, sj = sh[sj][2], sj + 1
            want, inforce = {}, set()
            for k, steps in mine.items():
                on = [x for x in steps if x["at"] <= t]
                x = on[-1] if on else None
                if not x or x["over"] or (x["end"] and x["end"] <= t):
                    continue
                if not p["zone"] and not Polygon(x["ring"]).buffer(0).covers(point):
                    continue
                if ".W." in k:
                    inforce.add(k)
                if x["purge"] <= t and not (stays and x["end"]):
                    n["goes on, but its bulletin has run out" if "." in k else "statement over"] += 1
                    continue
                want[k] = x
            told = {k for _, k, _ in due} | {k for k in want if ".W." in k}
            for k in set(showing) | inforce:
                wrong = "a notification that is over still shows" if k in showing and k not in inforce else "a notification is gone, its warning isn't" if k in told and k in inforce and k not in showing else None
                since = off.setdefault((k, wrong), t) if wrong else None
                for q in [q for q in off if q[0] == k and q[1] != wrong]:
                    del off[q]
                if wrong and t - since >= 600 and off[k, wrong] is not True and (k, wrong, "said") not in off:
                    off[k, wrong, "said"] = t
                    F[wrong].append(f"{z} {k} {clock(since)}")
            # A statement has no number: it's known by its office, and how many there are.
            short = lambda k: " ".join(k.split()[:2]) if k.startswith("SPS") else k
            w, g = collections.Counter(map(short, want)), collections.Counter(short(x[0]) for x in cur)
            n["looks"] += sum(w.values())
            for k in w - g:
                F["missing"].append(f"{z} {k} {clock(t)}")
            for k in g - w:
                F["too much"].append(f"{z} {k} {clock(t)}")
            grades = "".join("W" if ".W." in x[0] else "o" for x in cur)
            if "oW" in grades:
                F["a warning below something less"].append(f"{z} {clock(t)} {[(x[0], x[1]) for x in cur]}")
            for k, x in want.items():
                if ".W." in k and x["river"] > top.get(k, -1):
                    top[k] = x["river"]
                    due.append((t, k, x["river"]))
                row = next((r for r in cur if r[0] == k), None)
                if not row:
                    continue
                if row[1] != x["name"]:
                    F["name"].append(f"{z} {k} {clock(t)} app '{row[1]}'")
                says, L = row[2] or "", lambda q: dt.datetime.fromtimestamp(q, tz)
                n[("no end" if not x["end"] else "end") + " compared"] += 1
                if k.startswith("SPS"):
                    n["statements, which end with their bulletin"] += 1
                elif not x["end"]:
                    n[f"says: {re.sub(r'[0-9:]+ [AP]M|Mon|Tue|Wed|Thu|Fri|Sat|Sun', '#', says)}"] += 1
                    if re.search(r"until.*\d|until (?:noon|midnight)", says):
                        F["an end where there is none"].append(f"{z} {k} {clock(t)} app '{says}'")
                    continue
                e = L(x["end"] or x["purge"])
                text = says.replace("noon", "12:00 PM").replace("midnight", "12:00 AM").rsplit("until", 1)[-1]
                h = e.strftime("%-I:%M %p")
                last = L((x["end"] or x["purge"]) - 1)
                named = last.date() == L(t).date() or any(q in text for q in (last.strftime("%a"), e.strftime("%a"), "tonight", "tomorrow", e.strftime("%b"))) or ("from" in says and L(x["begin"]).strftime("%a") in says and last.date() == L(x["begin"]).date())
                if (h not in text and h.replace(":00", "") not in text) or not named:
                    F["end reads wrong"].append(f"{z} {k} {clock(t)} app '{says}' bulletin {e.strftime('%a %H:%M')}")
                if (x["begin"] > t) != ("from" in says):
                    F["beginning"].append(f"{z} {k} {clock(t)} app '{says}' begins {L(x['begin']).strftime('%a %H:%M')}")
        got = sorted((x[0] // 1000, x[3], x[4]) for x in d["notes"] if x[1] == z)
        n["notifications"] += len(got)
        n["due"] += len(due)
        if [t for t, *_ in got] != sorted(t for t, *_ in due):
            F["notifications"].append(f"{z} due {[(clock(t), k, r) for t, k, r in due]} got {[(clock(t), h, b[:90]) for t, h, b in got]}")
    if d.get("push"):
        # Every zone, not only the ones looked at: named once for each warning, within a minute of its bulletin.
        first = {}
        for k, steps in ev.items():
            for x in steps:
                if ".W." in k and not x["ring"] and not x["over"] and a < x["at"] <= b and x["purge"] > x["at"]:
                    for c in x["ugc"]:
                        first.setdefault((c, k), x["at"])
        before = {(c, k) for k, steps in ev.items() for x in steps if x["at"] <= a and not x["over"] for c in x["ugc"]}
        got = collections.defaultdict(list)
        for t, c, k, why in d["push"]:
            got[c, k].append(t // 1000)
        n["zones the server names"] = len(got)
        for q, t in first.items():
            if q not in got and q not in before:
                F["server: a zone not named"].append(f"{q[0]} {q[1]} {clock(t)}")
            elif q in got and q not in before and got[q][0] - t > 60:
                F["server: named late"].append(f"{q[0]} {q[1]} {clock(t)} named {clock(got[q][0])}")
        for q, ts in got.items():
            if len(ts) > 1:
                F["server: named again"].append(f"{q[0]} {q[1]} {[clock(t) for t in ts]}")
            if q not in first and q not in before:
                F["server: named without a bulletin"].append(f"{q[0]} {q[1]} {clock(ts[0])}")
    print(json.dumps(n, indent=1))
    for k, v in F.items():
        one = list({" ".join(x.split()[:4]) if x.startswith("at ") else " ".join(x.split()[:2]): x for x in v}.values())
        print(k, len(v), "different", len(one))
        for x in one[:6]:
            print("    ", x[:700])


if __name__ == "__main__":
    read(*sys.argv[2:]) if sys.argv[1] == "read" else compare(*sys.argv[2:])
