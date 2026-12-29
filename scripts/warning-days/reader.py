"""
A plain reader of the weather service's bulletins, to hold the app against. It shares nothing with the app.

  python reader.py <folder with <day>-*.txt> <day> <out.json>

An event is an office, a kind, a grade and a number (KBMX.TO.W.0052). It is in effect from its first bulletin until its end,
or until bulletins have cancelled it for all its counties. Its outline and its words are those of the newest part that goes on.
"""
import datetime as dt
import glob
import json
import re
import sys

UTC = dt.timezone.utc
HEAD = re.compile(r"^([A-Z]{4}\d{2}) ([A-Z]{4}) (\d{2})(\d{2})(\d{2})(?: ([A-Z]{3}))?\s*$", re.M)
LINE = re.compile(r"^/([OTEX])\.([A-Z]{3})\.([A-Z]{4})\.([A-Z]{2})\.([A-Z])\.(\d{4})\.(\d{6}T\d{4})Z-(\d{6}T\d{4})Z/", re.M)
ZONES = {"EST": -5, "EDT": -4, "CST": -6, "CDT": -5, "MST": -7, "MDT": -6, "PST": -8, "PDT": -7, "AKST": -9, "AKDT": -8, "HST": -10, "AST": -4}


def when(s):
    return None if s.startswith("000000") else int(dt.datetime.strptime(s, "%y%m%dT%H%M").replace(tzinfo=UTC).timestamp())


def counties(lines):
    """ALC009-073-115-280015- or ALC009>012-...: the codes and the time they run out (day, hour, minute)."""
    codes, state = [], ""
    for p in "".join(x.strip() for x in lines).split("-"):
        if not p or re.fullmatch(r"\d{6}", p):
            continue
        a, _, b = p.partition(">")
        if len(a) == 6:
            state, a = a[:3], a[3:]
        codes += [f"{state}{n:03d}" for n in range(int(a), int(b or a) + 1)] if a.isdigit() else [state + a]
    return codes


def corners(text):
    m = re.search(r"^LAT\.\.\.LON((?:\s+\d{4,5})+)", text, re.M)
    if not m:
        return None
    n = [int(x) for x in m[1].split()]
    # Four digits each. West of 100 degrees a longitude over 100 is written without its first digit, or with five.
    ring = [[-(b / 100 if b >= 3000 else b / 100 + 100), a / 100] for a, b in zip(n[::2], n[1::2])]
    return ring + [ring[0]] if ring[0] != ring[-1] else ring


def spoken_end(text, sent):
    """'UNTIL 645 PM CDT': the first one, as a time in UTC. None when there is none, or it can't be told."""
    m = re.search(r"\bUNTIL\s+(?:(\d{3,4})\s+([AP])M|(NOON|MIDNIGHT))\s+([A-Z]{3,4})(?:\s*/\s*\d{3,4} [AP]M [A-Z]{3,4}/)?(?:\s+(MONDAY|TUESDAY|WEDNESDAY|THURSDAY|FRIDAY|SATURDAY|SUNDAY))?", text.upper())
    if not m or m[4] not in ZONES:
        return None
    h, mi = (12, 0) if m[3] == "NOON" else (0, 0) if m[3] else (int(m[1][:-2]) % 12 + (12 if m[2] == "P" else 0), int(m[1][-2:]))
    if m[3] or h < 24:
        local = dt.datetime.fromtimestamp(sent, UTC) + dt.timedelta(hours=ZONES[m[4]])
        end = local.replace(hour=h, minute=mi, second=0)
        days = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]
        if m[5]:
            end += dt.timedelta(days=(days.index(m[5]) - end.weekday()) % 7)
        elif end < local - dt.timedelta(minutes=5):
            end += dt.timedelta(days=1)
        return [int((end - dt.timedelta(hours=ZONES[m[4]])).timestamp()), m[4], (m[3] or f"{int(m[1][:-2])}:{m[1][-2:]} {m[2]}M")]
    return None


def bulletins(folder, day):
    start = dt.datetime.fromisoformat(day).replace(tzinfo=UTC)
    seen, out = set(), []
    for f in sorted(glob.glob(f"{folder}/{day}-*.txt")):
        for raw in open(f, encoding="latin1").read().split("\x03"):
            raw = raw.replace("\r", "").replace("\x01", "")
            h = HEAD.search(raw)
            if not h:
                continue
            body = raw[h.end() :]
            pil = body.strip().split("\n", 1)[0].strip()
            # The day of the month, near the day asked for.
            sent = next((d for k in range(-2, 40) if (d := start + dt.timedelta(days=k)).day == int(h[3])), None)
            sent = int(sent.replace(hour=int(h[4]), minute=int(h[5])).timestamp())
            key = (h[2], pil, sent, re.sub(r"\s+", " ", body))
            if key in seen:
                continue
            seen.add(key)
            out.append(dict(office=h[2], pil=pil, sent=sent, mark=h[6], body=body))
    return sorted(out, key=lambda b: b["sent"])


def parts(b):
    """Each part of a bulletin: its counties, its event lines and its words."""
    for seg in re.split(r"^\$\$", b["body"], flags=re.M):
        lines = LINE.findall(seg)
        if not lines:
            continue
        before = seg[: LINE.search(seg).start()].strip("\n").split("\n")
        ugc = []
        for l in reversed(before):
            if re.fullmatch(r"(?:(?:[A-Z]{2}[CZ])?(?:\d{3}|ALL|\d{6})[->])+", l.strip()):
                ugc.insert(0, l)
            else:
                break
        yield counties(ugc), lines, seg


def level(seg, kind):
    s = re.sub(r"\s+", " ", seg.upper())
    tag = lambda name: (re.search(rf"^{name}\.\.\.\s*(.+?)\s*$", seg.upper(), re.M) or [None, ""])[1]
    threat = {tag("TORNADO DAMAGE THREAT"), tag("THUNDERSTORM DAMAGE THREAT"), tag("FLASH FLOOD DAMAGE THREAT")}
    named = ("TORNADO EMERGENCY" in s if kind == "TO" else "FLASH FLOOD EMERGENCY" in s) or "CATASTROPHIC" in threat
    pds = "PARTICULARLY DANGEROUS SITUATION" in s or (kind == "TO" and "CONSIDERABLE" in threat)
    seen = tag("TORNADO") == "OBSERVED"
    grade = 3 if named else 2 if pds or "DESTRUCTIVE" in threat or ("CONSIDERABLE" in threat and kind != "SV") else 1 if seen or "CONSIDERABLE" in threat else 0
    grade += 0.5 if kind == "SV" and tag("TORNADO") == "POSSIBLE" else 0
    confirmed = kind == "TO" and re.search(r"CONFIRMED (?:LARGE )?(?:AND EXTREMELY DANGEROUS )?TORNADO|TORNADO (?:WAS|HAS BEEN) (?:REPORTED|SPOTTED|CONFIRMED)", s) is not None
    return dict(emergency=named, pds=pds, observed=seen, confirmed=confirmed, grade=grade)


def events(bs):
    ev = {}
    for b in bs:
        # A bulletin about an event speaks of all of it: a county it no longer names has been dropped.
        for k in {f"{l[2]}.{l[3]}.{l[4]}.{l[5]}" for _, lines, _ in parts(b) for l in lines}:
            if k in ev:
                ev[k]["left"].clear()
        for ugc, lines, seg in parts(b):
            for cls, act, office, ph, sig, num, t0, t1 in lines:
                if cls != "O" or sig != "W" or ph not in ("TO", "SV", "FF", "EW", "MA", "SQ", "DS"):
                    continue
                k = f"{office}.{ph}.{sig}.{num}"
                e = ev.setdefault(k, dict(key=k, kind=ph, steps=[], left={}))
                end = when(t1)
                # A corrected cancellation says so only in words.
                gone = act in ("CAN", "EXP", "UPG") or (act == "COR" and re.search(r"IS\s+CANCELL?ED", seg.upper()) is not None)
                if gone and act == "COR":
                    act = "CAN"
                for c in ugc:
                    if gone:
                        e["left"].pop(c, None)
                    else:
                        e["left"][c] = end
                step = dict(at=b["sent"], act=act, ugc=ugc, end=end, over=not e["left"], pil=b["pil"])
                if not gone:
                    step.update(ring=corners(seg), spoken=spoken_end(seg, b["sent"]), **level(seg, ph))
                e["steps"].append(step)
    for e in ev.values():
        del e["left"]
        spans, last = [], None
        for s in e["steps"]:
            if last and s["at"] < last["to"]:
                last["to"] = s["at"] if s["over"] or s["act"] not in ("CAN", "EXP", "UPG") else last["to"]
            if s["act"] in ("CAN", "EXP", "UPG"):
                continue
            # A part that is only sent for the counties' sake (the same minute, the same event) isn't a new state.
            if last and last["from"] == s["at"]:
                spans.pop()
            end = s["end"] or (last and last["end"])
            last = {"from": s["at"], "to": end, "end": end, **{q: s[q] for q in ("ring", "spoken", "emergency", "pds", "observed", "confirmed", "grade")}}
            spans.append(last)
        e["spans"] = [s for s in spans if s["to"] and s["to"] > s["from"]]
    return sorted(ev.values(), key=lambda e: e["key"])


if __name__ == "__main__":
    folder, day, out = sys.argv[1:4]
    bs = bulletins(folder, day)
    ev = events(bs)
    json.dump(ev, open(out, "w"))
    import collections

    print(len(bs), "bulletins,", len(ev), "events", dict(collections.Counter(e["kind"] for e in ev)))
    print("without a first bulletin here:", sum(e["steps"][0]["act"] != "NEW" for e in ev), "| without an outline:", sum(not s["ring"] for e in ev for s in e["spans"]))
    ts = sorted({s["from"] for e in ev for s in e["spans"]})
    most = max(ts, key=lambda t: sum(s["from"] <= t < s["to"] for e in ev for s in e["spans"]))
    print("most at once:", sum(s["from"] <= most < s["to"] for e in ev for s in e["spans"]), dt.datetime.fromtimestamp(most, UTC))
    bad = [(e["key"], s["from"], s["end"], s["spoken"]) for e in ev for s in e["spans"] if s["spoken"] and s["spoken"][0] != s["end"]]
    print("bulletins whose words and event line differ on the end:", len(bad), "of", sum(bool(s["spoken"]) for e in ev for s in e["spans"]))
    for k, a, x, sp in bad[:25]:
        print("  ", k, dt.datetime.fromtimestamp(a, UTC).strftime("%d %H:%M"), "line", dt.datetime.fromtimestamp(x, UTC).strftime("%d %H:%M"), "words", dt.datetime.fromtimestamp(sp[0], UTC).strftime("%d %H:%M"), sp[1:])
