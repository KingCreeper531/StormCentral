"""
frozen.json: the SHA-256 of all that version 2 runs on.

  python freeze.py <net folder> [draft]     writes it
  python freeze.py <net folder> check       "all the same", or what isn't (path-1/ also against version 1's own frozen.json)
"""
import datetime as dt
import hashlib
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))


def sha(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def load(*path):
    with open(os.path.join(HERE, *path)) as f:
        return json.load(f)


net, *mode = sys.argv[1:]
here = [os.path.relpath(os.path.join(a, f), HERE) for a, _, fs in os.walk(HERE) for f in fs if "__pycache__" not in a]
now = {p: sha(os.path.join(HERE, p)) for p in sorted(here) if p != "frozen.json"} | {f"net/{f}": sha(os.path.join(net, f)) for f in load("files.json")}
one = load("path-1", "tornado-ai", "both-places", "frozen.json")["sha256"]
other = [f"path 1's {p}" for p, h in one.items() if now.get(p if p.startswith("net/") else f"path-1/{p}") != h]
if mode == ["check"]:
    was = load("frozen.json")["sha256"]
    print(other + [p for p in sorted({*was, *now}) if was.get(p) != now.get(p)] or "all the same")
else:
    if other:
        raise SystemExit(f"not version 1 as it is frozen: {other}")
    with open(os.path.join(HERE, "frozen.json"), "w") as f:
        json.dump({"state": "draft, not frozen" if mode == ["draft"] else "frozen", "utc": f"{dt.datetime.now(dt.timezone.utc):%Y-%m-%d %H:%M}", "sha256": now}, f, indent=1)
    print(len(now), "files")
