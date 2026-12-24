"""python hashes.py write | check: SHA-256 of everything the frozen version runs → frozen.json"""
import hashlib
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
FILES = [f"final/{f}" for f in ("marks.py", "judge_wind.py", "past.txt", "lives.txt", "curve.json", "RULE.md", "packages.txt", "three-days.txt", "three-days.json", "freeze.py")]
FILES += ["both.py", "count.py", "draw_days.py", "learn.py", "noaa.py", "outlines.py", "past.py", "published.py", "reports.py", "stormrows.py", "check-days.txt", "v3-days-2023.txt", "days.txt"]
FILES += [f"../tornado-look/{f}" for f in ("probsevere.py", "radar.py", "truth.py", "score.py", "storms.py", "v2/features.py", "v2/fetch.py", "v2/objects.py", "v2/train.py", "v2/judge.py", "v2/surroundings.json")]
now = {f: hashlib.sha256(open(os.path.join(HERE, "..", f), "rb").read()).hexdigest() for f in FILES}
if sys.argv[1] == "write":
    json.dump(now, open(f"{HERE}/frozen.json", "w"), indent=1)
else:
    old = json.load(open(f"{HERE}/frozen.json"))
    bad = [f for f in old if now.get(f) != old[f]]
    print("unchanged" if not bad else f"changed: {bad}")
