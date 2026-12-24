"""
Which spells stay closed until the end (PLAN.md). Drawn before any storm of theirs was looked at.

  python closed.py <spells.json> <free-days.txt> <compare-days.txt>

Only spells before 2020-10-14 can be closed: every later free day is used by the tornado models, or soon will be. A spell with
a day that a project here has looked at (looked-at-days.txt) is open as a whole. One exception, decided before the draw:
days that only ef-estimate read may be closed. It read radar within 20 km of a tornado from 15 minutes before it, never a
quiet storm and none of the signs. They are marked, and the result is also given without them. Two thirds of the spells of
2013 to October 2020 are closed: first those that hold a day closed in the first split, then others drawn with a fixed seed.
"""
import hashlib
import json
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SEED, EDGE, FIRST = 20261224, "2020-10-14", "2013-01-01"
read = lambda f: open(f).read().split()

spells = json.load(open(sys.argv[1]))
free = set(read(sys.argv[2])) - set(read(sys.argv[3]))
who = {l.split()[0]: set(l.split()[1].split(",")) for l in open(f"{HERE}/looked-at-days.txt")}
looked = {d for d, w in who.items() if w - {"ef-estimate"}}
old_closed, known = set(read(f"{HERE}/confirm-days.txt")), set(read(f"{HERE}/open-days.txt"))
late = [[d for d in s if d in free] for s in spells if s[-1] >= EDGE]
late = [s for s in late if s]
early = [s for s in spells if FIRST <= s[0] and s[-1] < EDGE]
clean = [s for s in early if not set(s) & looked]
want = round(2 / 3 * len(early))
must = [s for s in clean if set(s) & old_closed]
rest = [s for s in clean if not set(s) & old_closed]
random.Random(SEED).shuffle(rest)
random.Random(SEED + 1).shuffle(must)
closed = sorted(must[:want] + rest[: max(0, want - len(must))])
opened = sorted(late + [s for s in early if s not in closed])
# Tornado dates of these were already read as a list, without looking at a storm: the result is also given without them.
seen = sorted(d for s in closed for d in s if d in known)
ef = sorted(d for s in closed for d in s if "ef-estimate" in who.get(d, ()))
open(f"{HERE}/closed-days-ef-estimate-read.txt", "w").write("\n".join(ef) + "\n")
text = "".join(" ".join(s) + "\n" for s in closed)
open(f"{HERE}/closed-spells.txt", "w").write(text)
open(f"{HERE}/open-spells.txt", "w").write("".join(" ".join(s) + "\n" for s in opened))
open(f"{HERE}/closed-days-with-known-dates.txt", "w").write("\n".join(seen) + "\n")
r = dict(seed=SEED, spells_before_oct_2020=len(early), closed_days_ef_estimate_read=len(ef), from_first_split=min(len(must), want), wanted_closed=want, clean_spells=len(clean), closed_spells=len(closed), closed_days=sum(map(len, closed)), open_spells=len(opened), open_days=sum(map(len, opened)), early_open_because_looked_at=len(early) - len(clean), closed_days_with_known_tornado_dates=len(seen), sha256_closed=hashlib.sha256(text.encode()).hexdigest())
json.dump(r, open(f"{HERE}/closed.json", "w"), indent=1)
print(json.dumps(r, indent=1))
