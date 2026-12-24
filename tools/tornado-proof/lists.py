"""Public lists for the builders: free-days.txt (learning and choosing) and compare-days.txt (where all candidates are compared)."""
import datetime as dt
import json
import os

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
FIRST = dt.date(2020, 10, 14)  # ProbSevere's first day in NOAA's public store


def main():
    closed = json.load(open(f"{HERE}/off-limits.json"))
    used = json.load(open(f"{HERE}/../tornado-look/used-days.json"))
    clear = dt.timedelta(days=closed["keep_clear_days_on_both_sides"])
    spans = [(dt.date.fromisoformat(a) - clear, dt.date.fromisoformat(b) + clear) for a, b in closed["two_weeks_each"]]
    end = dt.date.fromisoformat(closed["closed_from"]) - clear
    old = {dt.date.fromisoformat(d) for d in used["proof_days"]}
    days = [FIRST + dt.timedelta(days=k) for k in range((end - FIRST).days)]
    free = [d for d in days if d not in old and not any(a <= d <= b for a, b in spans)]
    choice = {dt.date.fromisoformat(d) for d in used["choice_days"]}
    late = [d for d in free if d.year >= 2023]
    pick = np.random.default_rng(20261225).choice(len(late), 128, replace=False)
    compare = sorted(choice | {late[i] for i in pick})
    for name, x in (("free-days.txt", free), ("compare-days.txt", compare)):
        with open(f"{HERE}/{name}", "w") as f:
            f.write("\n".join(map(str, x)) + "\n")
        print(name, len(x), {y: sum(d.year == y for d in x) for y in range(2020, 2026)})


if __name__ == "__main__":
    main()
