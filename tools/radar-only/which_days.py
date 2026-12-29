"""Which days may be read, and for what. Tornado records exist here only for `teach`: the scripts refuse them for every other day."""
import os

HERE = os.path.dirname(os.path.abspath(__file__))
FROM = "2020-10-14"
_read = lambda n: set(open(os.path.join(HERE, "..", "tornado-proof", "radar-only-days", f"{n}.txt")).read().split())
TEACH, FIRST, SECOND, HELD, TRIAL = (_read(n) for n in ("teach", "first", "second", "held", "trial"))
EVERY_TEACH = TEACH
if os.environ.get("OUTSIDE"):  # treats a day of `teach` like any other: the mean of the five models speaks; and no outcome can be read at all
    TEACH = set()


def may_read(days, second=False):
    """Radar, lists and the hourly model."""
    bad = [d for d in days if d in HELD or d in SECOND and not second or d not in EVERY_TEACH | FIRST | SECOND]
    if bad:
        raise SystemExit(f"these days aren't read: {bad[:3]}")
    return sorted(days)


def may_know(days):
    """Tornadoes, reports, warnings."""
    bad = [d for d in days if d not in TEACH or d < FROM]
    if bad:
        raise SystemExit(f"nothing that happened may be read for {bad[:3]}")
    return sorted(days)


def tornadoes(folder):
    """The tornadoes of `teach`. Lines of the 2020 file from before October 14 are dropped unread but for their date."""
    import csv
    import gzip
    import sys

    sys.path[:0] = [os.path.join(HERE, "..", "tornado-look")]
    import objects as O
    import truth

    out = os.path.join(folder, "teach-2020.csv.gz")
    if not os.path.exists(out):
        with gzip.open(f"{folder}/events/2020.csv.gz", "rt", encoding="utf-8", errors="replace", newline="") as i, gzip.open(out + ".part", "wt", newline="") as o:
            r, w = csv.reader(i), csv.writer(o)
            head = next(r)
            ym, day = head.index("BEGIN_YEARMONTH"), head.index("BEGIN_DAY")
            w.writerow(head)
            w.writerows(x for x in r if (int(x[ym]), int(x[day])) >= (202010, 14))
        os.rename(out + ".part", out)
    tor = truth.tornadoes([out, *(f"{folder}/events/{y}.csv.gz" for y in (2021, 2022))])
    for q in tor:
        q["day"] = O.day_of(q["t0"])
    return [q for q in tor if q["day"] in TEACH]
