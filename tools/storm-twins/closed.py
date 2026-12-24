"""
Which spells stay closed until the end (PLAN.md). Drawn before any storm of theirs was looked at.

  python closed.py <spells.json> <free-days.txt> <compare-days.txt>

Clean ground is only what lies before 2020-10-14: every later free day is used by the tornado models, or soon will be. A
spell with a day that any project here has looked at (looked-at-days.txt) is open as a whole. Of the rest so many are closed,
drawn with a fixed seed, that two thirds of all usable spells are closed; if there are fewer, all of them.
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
looked = {l.split()[0] for l in open(f"{HERE}/looked-at-days.txt")}
old_closed, known = set(read(f"{HERE}/confirm-days.txt")), set(read(f"{HERE}/open-days.txt"))
late = [[d for d in s if d in free] for s in spells if s[-1] >= EDGE]
late = [s for s in late if s]
early = [s for s in spells if FIRST <= s[0] and s[-1] < EDGE]
clean = [s for s in early if not set(s) & looked]
want = round(2 / 3 * (len(late) + len(early)))
must = [s for s in clean if set(s) & old_closed]
rest = [s for s in clean if not set(s) & old_closed]
random.Random(SEED).shuffle(rest)
closed = sorted(must + rest[: max(0, want - len(must))])
opened = sorted(late + [s for s in early if s not in closed])
# Tornado dates of these were already read as a list, without looking at a storm: the result is also given without them.
seen = sorted(d for s in closed for d in s if d in known)
text = "".join(" ".join(s) + "\n" for s in closed)
open(f"{HERE}/closed-spells.txt", "w").write(text)
open(f"{HERE}/open-spells.txt", "w").write("".join(" ".join(s) + "\n" for s in opened))
open(f"{HERE}/closed-days-with-known-dates.txt", "w").write("\n".join(seen) + "\n")
r = dict(seed=SEED, usable_spells=len(late) + len(early), wanted_closed=want, clean_spells=len(clean), closed_spells=len(closed), closed_days=sum(map(len, closed)), open_spells=len(opened), open_days=sum(map(len, opened)), early_open_because_looked_at=len(early) - len(clean), closed_days_with_known_tornado_dates=len(seen), sha256_closed=hashlib.sha256(text.encode()).hexdigest())
json.dump(r, open(f"{HERE}/closed.json", "w"), indent=1)
print(json.dumps(r, indent=1))
