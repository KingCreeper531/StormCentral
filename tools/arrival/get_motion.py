"""The text of each warning in effect, for its motion line: get_motion.py <folder>   Writes motion.json."""
import datetime as dt
import json
import re
import sys
import time

from get_warnings import get

w = sys.argv[1]
UTC = dt.timezone.utc
TML = re.compile(r"TIME\.\.\.MOT\.\.\.LOC\s+(\d{4})Z\s+(\d{1,3})DEG\s+(\d{1,3})KT((?:\s+\d{3,5}\s+\d{3,5})+)")
sec = lambda s: int(dt.datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp())
out, none = [], 0
for m in json.load(open(f"{w}/drawn.json"))["moments"]:
    for f in json.load(open(f"{w}/warn/{m['day']}.json"))["features"]:
        p = f["properties"]
        if p["phenomena"] not in ("TO", "SV", "SQ", "EW") or p["significance"] != "W" or p["status"] in ("EXP", "CAN"):
            continue
        name = p["product_id"]
        try:
            text = open(f"{w}/warn/{name}.txt").read()
        except FileNotFoundError:
            text = get(f"https://mesonet.agron.iastate.edu/api/1/nwstext/{name}")
            open(f"{w}/warn/{name}.txt", "w").write(text)
            time.sleep(1)
        # One message can hold several warnings, each with its own number.
        part = [x for x in text.split("$$") if re.search(rf"\.{p['phenomena']}\.W\.{p['eventid']:04d}\.", x)]
        g = TML.search(part[0]) if part else None
        if not g:
            none += 1
            continue
        begin = sec(p["polygon_begin"])
        at = min((begin - begin % 86400 + k * 86400 + int(g[1][:2]) * 3600 + int(g[1][2:]) * 60 for k in (-1, 0, 1)), key=lambda x: abs(x - begin))
        iso = dt.datetime.fromtimestamp(at, UTC).strftime("%Y-%m-%dT%H:%M:00Z")
        # The end the message itself gives, as the live list has it: later changes weren't known yet.
        v = re.search(rf"\.{p['phenomena']}\.W\.{p['eventid']:04d}\.\d{{6}}T\d{{4}}Z-(\d{{6}}T\d{{4}})Z", part[0])
        ends = int(dt.datetime.strptime(v[1], "%y%m%dT%H%M").replace(tzinfo=UTC).timestamp())
        out.append({"day": m["day"], "t": m["t"], "set": m["set"], "id": f"{p['wfo']}-{p['phenomena']}-{p['eventid']}", "event": p["ps"], "at": at, "ends": ends, "motion": f"{iso}...storm...{g[2]}DEG...{g[3]}KT...{' '.join(g[4].split())}", "geometry": f["geometry"]})
json.dump(out, open(f"{w}/motion.json", "w"))
print(len(out), "with a motion line,", none, "without")
