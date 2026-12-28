"""Levels and crests of 2022 to 2024 for the gauges in numbers.csv: python3 closed.py open-them. Only after LAST-RULES.md is pushed and read by somebody fresh.
python3 closed.py test: the same function on the open years; it has to give the crests that events.py gave."""
import csv, json, os, sys, time
import numpy as np
from crest import crests
from events import high_floor

RC = os.environ["RC"]
START, END = 368184, 394488  # hours since 1980 of 2022-01-01 and 2025-01-01


def high_waters(level, floor, minor, base):
    got = [(i, b) for i, b in crests(level, floor) if i >= 200 and i + 72 < len(level)]
    return [[i + base, b + base, round(float(level[i]), 2), bool(level[i] >= minor), round(float(level[b]), 2)] for i, b in got]


def main(what):
    g = {r["usgs"]: r for r in csv.DictReader(open("gauges.csv"))}
    ids = [r["gauge"] for r in csv.DictReader(open("numbers.csv"))]
    st = json.load(open(f"{RC}/stages.json"))

    def limits(s):
        """The exact high-water level of the open years (the table's is rounded), and the flood stage."""
        own = np.load(f"{RC}/open/{s}.npy")
        floor = float(min(high_floor(own, (~np.isnan(own[200:])).sum() / 8766), st[s]["minor"]))
        assert abs(floor - float(g[s]["high_water_ft"])) < 0.006
        return floor, st[s]["minor"]

    if what == "test":
        old = json.load(open(f"{RC}/events-open.json"))
        new = {s: high_waters(np.load(f"{RC}/open/{s}.npy"), *limits(s), 333120 - 200) for s in ids}
        same = sum(new[s] == old[s] for s in ids)
        print("the same crests at", same, "of", len(ids), "gauges;", sum(map(len, new.values())), "against", sum(len(old[s]) for s in ids))
        return
    assert what == "open-them"
    from levels import load

    unit = "h"
    assert np.datetime64("1980-01-01T00") + np.timedelta64(START, unit) == np.datetime64("2022-01-01T00") and np.datetime64("1980-01-01T00") + np.timedelta64(END, unit) == np.datetime64("2025-01-01T00")
    os.makedirs(f"{RC}/closed", exist_ok=True)
    where = json.load(open(f"{RC}/zipdir.json"))
    ev, part = {}, []
    for n, s in enumerate(ids):
        f = f"{RC}/closed/{s}.npy"
        if not os.path.exists(f):
            np.save(f, load(s, where, START - 200, END))
            time.sleep(1)
        level = np.load(f)
        part.append(float((~np.isnan(level[200:])).mean()))
        ev[s] = high_waters(level, *limits(s), START - 200)
        if n % 50 == 0:
            print(n, len(ids), flush=True)
    json.dump(ev, open(f"{RC}/events-closed.json", "w"))
    print("DONE", len(ev), "gauges; levels there, share of the hours, middle", np.median(part), "; gauges without any:", sum(p == 0 for p in part))
    print(sum(map(len, ev.values())), "high waters,", sum(e[3] for v in ev.values() for e in v), "floods")


if __name__ == "__main__":
    main(sys.argv[1])
