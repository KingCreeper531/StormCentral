"""python freeze.py <folder with decode.cjs and more.onnx> [draft]     → frozen.json: SHA-256 of all this candidate runs on (check: python freeze.py <folder> check)"""
import datetime as dt
import hashlib
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.normpath(os.path.join(HERE, "..", ".."))
USED = """tornado-ai/closed-days.txt
tornado-look/compare.py tornado-look/decode.ts tornado-look/jobs.py tornado-look/network.py tornado-look/probsevere.py tornado-look/proof_draw.py tornado-look/radar.py tornado-look/radars.json
tornado-look/score.py tornado-look/storms.py tornado-look/truth.py tornado-proof/judge.py tornado-proof/prepare.py
tornado-look/v2/chains.py tornado-look/v2/features.py tornado-look/v2/fetch.py tornado-look/v2/judge.py tornado-look/v2/lists.py tornado-look/v2/netjoin.py
tornado-look/v2/objects.py tornado-look/v2/report.py tornado-look/v2/scan.py tornado-look/v2/stack.py tornado-look/v2/train.py tornado-look/v2/turn.py""".split()


def sha(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


net, *mode = sys.argv[1:]
here = [os.path.relpath(os.path.join(a, f), TOOLS) for a, _, fs in os.walk(HERE) for f in fs if f != "frozen.json" and "__pycache__" not in a]
now = {p: sha(os.path.join(TOOLS, p)) for p in sorted(here + USED)} | {f"net/{f}": sha(os.path.join(net, f)) for f in ("decode.cjs", "more.onnx")}
out = os.path.join(HERE, "frozen.json")
if mode == ["check"]:
    with open(out) as f:
        was = json.load(f)["sha256"]
    print([p for p in sorted({*was, *now}) if was.get(p) != now.get(p)] or "all the same")
else:
    with open(out, "w") as f:
        json.dump({"state": "draft, not frozen" if mode == ["draft"] else "frozen", "utc": f"{dt.datetime.now(dt.timezone.utc):%Y-%m-%d %H:%M}", "sha256": now}, f, indent=1)
    print(len(now), "files")
