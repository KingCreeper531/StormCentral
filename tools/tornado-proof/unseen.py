"""
Lets a frozen version speak about the days nobody can have seen (UNSEEN.md), and writes one checksum a day. Reads no tornado, report or warning.

  python unseen.py <frozen folder> <net folder> <private folder> <book.csv> <first day> [--one <version 1's private folder> <version 1's book.csv>] [--test <days.txt>]

Every day whose end is two days past and that isn't in the book is run by the candidate's own marks.py with its final model. The rows go to
<private folder>/<day>.csv and are never shown. The book gets: day, SHA-256 of the rows, when it was made, and what the archives lacked. On the screen: only the days that
were made and what was missing. --one: version 2 joins the rows that version 1 has already made for the day (only if their SHA-256 is the one in version 1's book), so
version 1's days come first. --test: given open days instead, nothing goes into the book.
"""
import csv
import datetime as dt
import glob
import hashlib
import os
import shutil
import subprocess
import sys

args = sys.argv[1:]
test = args.pop(args.index("--test") + 1) if "--test" in args else None
one = None
if "--one" in args:
    i = args.index("--one")
    one = args[i + 1 : i + 3]
    del args[i : i + 3]
folder, net, private, book, first = [x for x in args if x != "--test"]
now = dt.datetime.now(dt.timezone.utc)
D, day = dt.date.fromisoformat, dt.timedelta(1)
ends = lambda d: dt.datetime.combine(D(d) + day, dt.time(12), dt.timezone.utc)

said = subprocess.run([sys.executable, os.path.join(folder, "freeze.py"), net, "check"], capture_output=True, text=True, check=True).stdout.strip()
if said != "all the same":
    raise SystemExit(f"not the files of frozen.json: {said}")
# Two files version 1 runs on that its frozen.json leaves out (LEDGER.md, 2026-12-28).
ALSO = {
    "run.py": "64b3f31c7a62a4e45e1cc0109f2f83d7ead2778293a74d9a167e78dd646c48f2",
    "v2/surroundings.json": "d4e8a48a961d4a5a14e904aaba97f503c8afc901ec2b00b8df02465af8eece3d",
}
if os.path.basename(os.path.normpath(folder)) == "both-places":
    for name, want in ALSO.items():
        if hashlib.sha256(open(os.path.join(folder, "..", "..", "tornado-look", name), "rb").read()).hexdigest() != want:
            raise SystemExit(f"{name} has changed since the freeze")
version_2 = os.path.basename(os.path.normpath(folder)) == "version-2"
if version_2 != bool(one):
    raise SystemExit("version 2 needs --one, and nobody else takes it")
FIRST = "2026-12-28" if version_2 else "2026-12-26"  # the first day that began after the freeze
have = {r["day"] for r in csv.DictReader(open(book))} if os.path.exists(book) else set()
if test:
    days = open(test).read().split()
    if any(d >= "2026" for d in days):
        raise SystemExit("only open days in a test")
else:
    if first < FIRST:
        raise SystemExit("not a day that began after the freeze")
    days = [str(D(first) + day * i) for i in range((now.date() - D(first)).days + 1)]
    days = [d for d in days if d not in have and now >= ends(d) + 2 * day]


def gaps(marks, d):
    """What the archives lacked, so that a day isn't taken for a quiet one: ProbSevere comes every 2 minutes, and some radar always lists a cell."""
    import pandas as pd

    b, out = (ends(d) - day).timestamp(), []
    t = [pd.read_parquet(f, columns=["t"]).t for f in glob.glob(f"{marks}/ps/*.parquet")]
    n = pd.concat(t).loc[lambda x: (x >= b) & (x < b + 86400)].nunique() if t else 0
    if n < 684:
        out.append(f"ONLY {n} of 720 ProbSevere files")
    f = glob.glob(f"{marks}/lists/*{d}*.parquet")
    t = pd.concat([pd.read_parquet(x, columns=["t"]).t for x in f]) if f else pd.Series(dtype=float)
    h = {int((x - b) // 3600) for x in t if b <= x < b + 86400}
    if len(h) < 23:
        out.append(f"storm lists in ONLY {len(h)} of 24 hours")
    return out


def ones(d):
    """Version 1's rows of the day and what the archives lacked for them; None if they aren't there or aren't the ones in its book."""
    rows = f"{one[0]}/{d}.csv"
    if not os.path.exists(rows):
        return None
    if test:
        return rows, []
    was = {r["day"]: r for r in csv.DictReader(open(one[1]))}.get(d)
    if was is None or was["sha256 of the rows"] != hashlib.sha256(open(rows, "rb").read()).hexdigest():
        return None
    return rows, [x for x in was["what the archives lacked"].split("; ") if x]


os.makedirs(private, exist_ok=True)
for d in days:
    given = ones(d) if one else None
    if one and given is None:
        print(f"{d}: NOT MADE, version 1's rows aren't there or aren't those of its book", flush=True)
        continue
    work, rows = f"{private}/work-{d}", f"{private}/{d}.csv"
    os.makedirs(work, exist_ok=True)
    with open(f"{work}/day.txt", "w") as f:
        f.write(d + "\n")
    with open(f"{private}/{d}.log", "w") as log:
        code = subprocess.run([sys.executable, "-W", "ignore", os.path.join(folder, "marks.py"), f"{work}/day.txt", rows + ".part", "--model", "final", "--work", f"{work}/marks", "--net", net, "--open", *(["--one", given[0]] if one else [])], stdout=log, stderr=log).returncode
    if code or not os.path.exists(rows + ".part"):
        print(f"{d}: NOT MADE, error {code}; the log is {private}/{d}.log", flush=True)
        continue
    os.rename(rows + ".part", rows)
    if one:
        with open(rows + ".part.lacks") as f:
            lacks = [f"path 1: {x}" for x in given[1]] + [f"path 2: {x.split(': ', 1)[1]}" for x in f.read().splitlines()]
        os.remove(rows + ".part.lacks")
    else:
        lacks = gaps(f"{work}/marks", d)
    h = hashlib.sha256(open(rows, "rb").read()).hexdigest()
    if not test:
        new = not os.path.exists(book)
        with open(book, "a", newline="") as f:
            w = csv.writer(f)
            if new:
                w.writerow(["day", "sha256 of the rows", "made (UTC)", "what the archives lacked"])
            w.writerow([d, h, f"{dt.datetime.now(dt.timezone.utc):%Y-%m-%d %H:%M}", "; ".join(lacks)])
    print(f"{d}: made{', ' + h if test else ''}{'; ' + '; '.join(lacks) if lacks else ''}", flush=True)
    shutil.rmtree(work)
if not days:
    print("no day is due")
