"""
Which days are looked at, and which third is put aside for the one confirmation at the end. Drawn before any outcome was read.

  python split.py <free-days.txt> <compare-days.txt>

Days run from 12 to 12 UTC and carry the date they begin on. The free days come from ../tornado-proof on branch
tornado-look-test, without the 200 days on which tornado models are compared. Days from 2016-01-01 to 2020-10-13 are free as
well and are split the same way, in case they are needed. Blocks of five days in a row stay together, because one weather
system lasts several days. One third of the blocks of each quarter of a year is put aside.
"""
import datetime as dt
import hashlib
import json
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SEED = 20261224
D = dt.date.fromisoformat

free = set(open(sys.argv[1]).read().split()) - set(open(sys.argv[2]).read().split())
d = D("2016-01-01")
while d < D("2020-10-14"):
    free.add(str(d))
    d += dt.timedelta(1)

strata = {}
for s in sorted(free):
    b = (D(s) - D("2016-01-01")).days // 5
    q = D("2016-01-01") + dt.timedelta(b * 5)
    strata.setdefault((s >= "2020-10-14", q.year, (q.month - 1) // 3), {}).setdefault(b, []).append(s)
rnd = random.Random(SEED)
aside, opened = [], []
for k in sorted(strata):
    blocks = sorted(strata[k])
    pick = set(rnd.sample(blocks, round(len(blocks) / 3)))
    for b in blocks:
        (aside if b in pick else opened).extend(strata[k][b])
# A block cut by a quarter's or the archive's edge must not lie on both sides.
side = {}
for s in aside:
    side[(D(s) - D("2016-01-01")).days // 5] = 1
move = [s for s in opened if (D(s) - D("2016-01-01")).days // 5 in side]
opened, aside = sorted(set(opened) - set(move)), sorted(aside + move)
out = {}
for name, days in (("open-days.txt", opened), ("confirm-days.txt", aside)):
    text = "\n".join(days) + "\n"
    open(os.path.join(HERE, name), "w").write(text)
    out[name] = {"days": len(days), "since 2020-10-14": sum(s >= "2020-10-14" for s in days), "sha256": hashlib.sha256(text.encode()).hexdigest()}
json.dump({"seed": SEED, **out}, open(os.path.join(HERE, "split.json"), "w"), indent=1)
print(json.dumps(out, indent=1))
