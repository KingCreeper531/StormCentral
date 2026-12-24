"""Which downloaded days didn't come whole, from the numbers of files alone. parts.py PART [again]: "again" removes them so ingest.py fetches them once more."""
import json
import os
import sys

from sets import HERE, whole_day

part = sys.argv[1]
want = [d["day"] for d in json.load(open(f"{HERE}/days.json"))["days"] if d["part"] == part]
log = {}
for r in map(json.loads, open(f"{HERE}/data/log-{part}.jsonl")):
    log[r["day"]] = r | {"tries": log.get(r["day"], {}).get("tries", 0) + 1}
bad = [d for d in want if d in log and not whole_day(log[d])]
print(part, "drawn", len(want), "here", len(log), "not here", len(set(want) - set(log)), "not whole", len(bad))
for d in bad:
    print(log[d])
    if sys.argv[-1] == "again" and log[d]["tries"] < 2:
        for k in ("obj", "glm"):
            if os.path.exists(f"{HERE}/data/{k}/{d}.parquet"):
                os.remove(f"{HERE}/data/{k}/{d}.parquet")
