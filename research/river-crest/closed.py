"""Levels and crests of 2022 to 2024 for the gauges in numbers.csv: python3 closed.py open-them. Only after LAST-RULES.md is pushed and read by somebody fresh.
python3 closed.py test: the same function on the open years; it has to give the crests that events.py gave."""
import csv, json, os, sys, time
import numpy as np
from crest import crests
from events import high_floor, size

RC = os.environ["RC"]
START, END = 368184, 394488  # hours since 1980 of 2022-01-01 and 2025-01-01


def lost(found, level, minor, km2, table):
    """Counts the crests at or above flood stage that a gap or the slip rule threw out, by size."""
    c = size(km2)
    for i, why in found:
        if i >= 200 and i + 72 < len(level) and level[i] >= minor:
            table[why][c] += 1


def say_lost(table, ev, st):
    floods = np.zeros(6, int)
    for s, es in ev.items():
        floods[size(st[s]["km2"])] += sum(e[3] for e in es)
    print("floods kept, by size:", floods, "; thrown out as slips:", table["slip"], "; for gaps:", table["gap"])


def high_waters(level, floor, minor, base, dropped=None):
    got = [(i, b) for i, b in crests(level, floor, dropped=dropped) if i >= 200 and i + 72 < len(level)]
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
        new, table = {}, {"slip": np.zeros(6, int), "gap": np.zeros(6, int)}
        for s in ids:
            level, out = np.load(f"{RC}/open/{s}.npy"), []
            new[s] = high_waters(level, *limits(s), 333120 - 200, out)
            lost(out, level, st[s]["minor"], st[s]["km2"], table)
        say_lost(table, new, st)
        same = sum(new[s] == old[s] for s in ids)
        print("the same crests at", same, "of", len(ids), "gauges;", sum(map(len, new.values())), "against", sum(len(old[s]) for s in ids))
        return
    assert what == "open-them"
    from levels import load

    unit = "h"
    assert np.datetime64("1980-01-01T00") + np.timedelta64(START, unit) == np.datetime64("2022-01-01T00") and np.datetime64("1980-01-01T00") + np.timedelta64(END, unit) == np.datetime64("2025-01-01T00")
    os.makedirs(f"{RC}/closed", exist_ok=True)
    where = json.load(open(f"{RC}/zipdir.json"))
    ev, part, high, table = {}, [], [], {"slip": np.zeros(6, int), "gap": np.zeros(6, int)}
    for n, s in enumerate(ids):
        f = f"{RC}/closed/{s}.npy"
        if not os.path.exists(f):
            np.save(f, load(s, where, START - 200, END))
            time.sleep(1)
        level = np.load(f)
        part.append(float((~np.isnan(level[200:])).mean()))
        own = level[200:][~np.isnan(level[200:])]
        if len(own) and (own >= st[s]["minor"]).mean() > 0.05:
            high.append((s, g[s]["name"], round(100 * float((own >= st[s]["minor"]).mean()), 1)))
        out = []
        ev[s] = high_waters(level, *limits(s), START - 200, out)
        if not high or high[-1][0] != s:
            lost(out, level, st[s]["minor"], st[s]["km2"], table)
        if n % 50 == 0:
            print(n, len(ids), flush=True)
    json.dump(ev, open(f"{RC}/events-closed.json", "w"))
    # The crests of the gauges that are left out stay in the file, marked by this list: count.py takes them out, and shows question 3 once with them.
    json.dump([h[0] for h in high], open(f"{RC}/left-out.json", "w"))
    ev = {s: v for s, v in ev.items() if s not in {h[0] for h in high}}
    print("DONE", len(ev), "gauges; levels there, share of the hours, middle", np.median(part), "; gauges without any:", sum(p == 0 for p in part))
    print("left out, at or above flood stage in more than 5% of the hours:", len(high), high)
    say_lost(table, ev, st)
    print(sum(map(len, ev.values())), "high waters,", sum(e[3] for v in ev.values() for e in v), "floods")


if __name__ == "__main__":
    main(sys.argv[1])
