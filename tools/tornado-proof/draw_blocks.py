"""
Off-limits time (public) and the proof blocks (secret).

  python draw_blocks.py weeks                                   → off-limits.json
  python draw_blocks.py blocks <secret file> <folder outside the repository>
  python draw_blocks.py rest <secret file> <folder outside the repository>      → the days for the hail and wind test
  python draw_blocks.py check <block's file>                    is it the block whose hash was published?

The secret is a random text that only the keeper has. The blocks follow from it and off-limits.json, and only their
SHA-256 goes into blocks.json. A block's file is published after its use, so that anybody can check it.
"""
import datetime as dt
import hashlib
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OLD = os.path.join(HERE, "..", "tornado-look", "used-days.json")
SEED = 20261224  # for the public part only
FIRST_CLOSED, LAST = dt.date(2026, 1, 1), dt.date(2026, 12, 20)
BLOCKS, FROM_2026, FROM_BEFORE = 3, 104, 66
VERSION_3 = "2025-08-05"  # NOAA's ProbSevere has been version 3 since then


def span(a, n):
    return [str(a + dt.timedelta(days=k)) for k in range(n)]


def weeks():
    """Two weeks in a row out of every two months of 2023 to 2025."""
    rng, out = np.random.default_rng(SEED), []
    for y in (2023, 2024, 2025):
        for m in range(1, 13, 2):
            a = dt.date(y, m, 1)
            n = (dt.date(y + (m + 2) // 13, (m + 1) % 12 + 1, 1) - a).days
            # At least four days between two of them.
            low = max(0, (out[-1] + dt.timedelta(days=18) - a).days) if out else 0
            out.append(a + dt.timedelta(days=int(rng.integers(low, n - 13))))
    return [[str(a), str(a + dt.timedelta(days=13))] for a in out]


def pool():
    closed = json.load(open(os.path.join(HERE, "off-limits.json")))
    used = set(json.load(open(OLD))["proof_days"])
    before = [d for a, _ in closed["two_weeks_each"] for d in span(dt.date.fromisoformat(a), 14)]
    return [[d for d in x if d not in used] for x in (span(FIRST_CLOSED, (LAST - FIRST_CLOSED).days + 1), before)]


def blocks(secret):
    rng = np.random.default_rng(int(hashlib.sha256(f"blocks {secret}".encode()).hexdigest(), 16))
    out = [[] for _ in range(BLOCKS)]
    for days, size in zip(pool(), (FROM_2026, FROM_BEFORE)):
        # Season by season (two months), so that every block gets its share of each; the rest stays unused.
        parts = [[d for d in days if (int(d[5:7]) - 1) // 2 == k] for k in range(6)]
        want = np.array([len(p) * size / len(days) for p in parts])
        n = np.floor(want).astype(int)
        for k in np.argsort(n - want, kind="stable")[: size - n.sum()]:
            n[k] += 1
        for p, k in zip(parts, n):
            p = list(rng.permutation(p))
            for b in range(BLOCKS):
                out[b] += p[b * k : (b + 1) * k]
    return [sorted(map(str, b)) for b in out]


def rest(secret):
    """Every closed day in no block since ProbSevere's version 3, and version 1's random proof days since then (used for tornadoes only)."""
    taken = {d for b in blocks(secret) for d in b}
    old = set(json.load(open(OLD))["proof_days"])
    return sorted(d for d in {x for p in pool() for x in p} | old if d >= VERSION_3 and d not in taken)


def as_text(number, days, secret, name="block"):
    salt = hashlib.sha256(f"salt {'' if name == 'block' else name + ' '}{number} {secret}".encode()).hexdigest()
    return f"{name} {number}\n" + "\n".join(days) + f"\nsalt {salt}\n"


if __name__ == "__main__":
    what = sys.argv[1]
    if what == "weeks":
        out = {
            "note": "Days run from 12 to 12 UTC and are named after the day they begin on. Not for learning, choosing or looking, for any candidate.",
            "closed_from": str(FIRST_CLOSED),
            "two_weeks_each": weeks(),
            "keep_clear_days_on_both_sides": 2,
        }
        json.dump(out, open(os.path.join(HERE, "off-limits.json"), "w"), indent=1)
    elif what == "blocks":
        secret, folder = open(sys.argv[2]).read().strip(), sys.argv[3]
        os.makedirs(folder, exist_ok=True)
        hashes = {}
        for k, days in enumerate(blocks(secret), 1):
            text = as_text(k, days, secret)
            open(f"{folder}/block-{k}.txt", "w").write(text)
            hashes[f"block {k}"] = {"days": len(days), "sha256": hashlib.sha256(text.encode()).hexdigest(), "used_by": None}
        json.dump(hashes, open(os.path.join(HERE, "blocks.json"), "w"), indent=1)
        print(json.dumps(hashes, indent=1))
    elif what == "rest":
        text = as_text(1, rest(secret := open(sys.argv[2]).read().strip()), secret, "hail and wind")
        open(f"{sys.argv[3]}/hail-and-wind-1.txt", "w").write(text)
        hashes = json.load(open(os.path.join(HERE, "blocks.json")))
        hashes["hail and wind 1"] = {"days": text.count("\n") - 2, "sha256": hashlib.sha256(text.encode()).hexdigest(), "used_by": None}
        json.dump(hashes, open(os.path.join(HERE, "blocks.json"), "w"), indent=1)
    else:
        text = open(sys.argv[2]).read()
        name = text.split("\n")[0]
        print(name, "is the published one" if hashlib.sha256(text.encode()).hexdigest() == json.load(open(os.path.join(HERE, "blocks.json")))[name]["sha256"] else "is NOT the published one")
