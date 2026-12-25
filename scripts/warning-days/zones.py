"""
Warnings, watches and advisories that go by zones (winter, wind, cold): a plain reader, and the comparison.

  python zones.py read <folder> <day> <truth.json> <places.json> <how many zones>
  python zones.py compare <truth.json> <places.json> <from> <to> <app.json>
"""
import collections
import datetime as dt
import json
import random
import re
import sys
from zoneinfo import ZoneInfo

from reader import LINE, UTC, bulletins, parts, when

KINDS = "WS WW BZ LE IS WC HW WI HZ FZ".split()
IANA = {"E": "America/New_York", "C": "America/Chicago", "M": "America/Denver", "P": "America/Los_Angeles"}
clock = lambda t: dt.datetime.fromtimestamp(t, UTC).strftime("%d %H:%M")


def purge(seg, sent):
    m = re.search(r"(\d{2})(\d{2})(\d{2})-\s*$", seg[: LINE.search(seg).start()], re.M)
    d = dt.datetime.fromtimestamp(sent, UTC)
    for k in range(0, 8):
        x = d + dt.timedelta(days=k)
        if m and x.day == int(m[1]):
            return int(x.replace(hour=int(m[2]), minute=int(m[3]), second=0).timestamp())
    return None


def read(folder, day, truth, places, n):
    state, tz = collections.defaultdict(list), {}
    for b in bulletins(folder, day):
        for ugc, lines, seg in parts(b):
            z = re.search(r"\b\d{3,4} [AP]M ([ECMP])[SD]T\b", seg)
            for cls, act, office, ph, sig, num, t0, t1 in lines:
                if cls != "O" or ph not in KINDS or num == "0000":
                    continue
                k = f"{office}.{ph}.{sig}.{num}"
                for c in ugc:
                    if z:
                        tz.setdefault(c, IANA[z[1]])
                    s = state[c, k]
                    if s and s[-1]["to"] > b["sent"]:
                        s[-1]["to"] = b["sent"]
                    if act in ("CAN", "EXP", "UPG"):
                        continue
                    end = when(t1) or b["sent"] + 7 * 86400
                    # One that has begun says no beginning any more.
                    s.append({"from": b["sent"], "to": end, "begin": when(t0) or b["sent"], "end": when(t1), "purge": purge(seg, b["sent"])})
    out = [dict(zone=z, key=k, spans=[x for x in s if x["to"] > x["from"]]) for (z, k), s in state.items()]
    json.dump(out, open(truth, "w"))
    warned = sorted({e["zone"] for e in out if ".W." in e["key"] and e["spans"]} & set(tz))
    pick = random.Random(7).sample(warned, min(int(n), len(warned)))
    json.dump([dict(id=z, name=z, zone=z, tz=tz[z], lat=40, lon=-90) for z in pick], open(places, "w"))
    print(len({e["key"] for e in out}), "events,", len({e["zone"] for e in out}), "zones,", len(warned), "with a warning,", len(pick), "looked at")


def compare(truth, places, a, b, app):
    U = lambda s: int(dt.datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp())
    a, b, d = U(a), U(b), json.load(open(app))
    T = collections.defaultdict(list)
    for e in json.load(open(truth)):
        for s in e["spans"]:
            T[e["zone"]].append((e["key"], s))
    F, n = collections.defaultdict(list), collections.Counter()
    for p in json.load(open(places)):
        z, tz, st, j, cur, first = p["zone"], ZoneInfo(p["tz"]), [x for x in d["states"] if x[1] == p["id"]], 0, [], {}
        for t in range(a, b + 1, 300):
            while j < len(st) and st[j][0] // 1000 <= t:
                cur = st[j][2]
                j += 1
            want = {k: s for k, s in T[z] if s["from"] <= t < s["to"]}
            got = {x[0]: x for x in cur}
            n["looks"] += len(want)
            n["after the bulletin itself ran out"] += sum(bool(s["purge"]) and s["purge"] <= t for s in want.values())
            for k in want:
                if ".W." in k:
                    first.setdefault(k, t)
            for k in set(want) - set(got):
                F["missing"].append(f"{z} {k} {clock(t)}")
            for k in set(got) - set(want):
                F["too much"].append(f"{z} {k} {clock(t)}")
            grades = ["Y" if ".W." not in x[0] else "W" for x in cur]
            if "YW" in "".join(grades):
                F["a warning below a watch or advisory"].append(f"{z} {clock(t)} {[(x[0], x[1]) for x in cur]}")
            for k, s in want.items():
                if k not in got or not s["end"]:
                    continue
                says, L = got[k][2] or "", lambda q: dt.datetime.fromtimestamp(q, tz)
                n["ends compared"] += 1
                e, now = L(s["end"]), L(t)
                h = e.strftime("%-I:%M %p")
                text = says.replace("noon", "12:00 PM").replace("midnight", "12:00 AM")
                right = h in text.rsplit("until", 1)[-1]
                # The day has to be named unless it's today; midnight belongs to the day that ends.
                last = L(s["end"] - 1)
                named = last.date() == now.date() or any(w in text.rsplit("until", 1)[-1] for w in (last.strftime("%a"), e.strftime("%a"), "tonight", "tomorrow", e.strftime("%b")))
                # "from Thu 6:00 AM until midnight": the same day as its beginning, which is named.
                named = named or ("from" in says and L(s["begin"]).strftime("%a") in says and last.date() == L(s["begin"]).date())
                if not right or not named:
                    F["end reads wrong"].append(f"{z} {k} {clock(t)} app '{says}' bulletin {e.strftime('%a %H:%M')} (now {now.strftime('%a %H:%M')})")
                if (s["begin"] > t) != ("from" in says):
                    F["beginning"].append(f"{z} {k} {clock(t)} app '{says}' begins {L(s['begin']).strftime('%a %H:%M')}")
        got = [x for x in d["notes"] if x[1] == p["id"]]
        n["notifications"] += len(got)
        n["warnings to tell"] += len(first)
        if len(got) != len(first):
            F["notifications"].append(f"{z} due {[(clock(t), k) for k, t in first.items()]} got {[(clock(x[0] // 1000), x[3], x[4][:70]) for x in got]}")
    print(dict(n))
    for k, v in F.items():
        print(k, len(v), "different", len({" ".join(x.split()[:2]) for x in v}))
        for x in list({" ".join(x.split()[:2]): x for x in v}.values())[:7]:
            print("    ", x[:420])


if __name__ == "__main__":
    read(*sys.argv[2:]) if sys.argv[1] == "read" else compare(*sys.argv[2:])
