"""
The days of a version 3 (VERSION-3.md), from lists that are all public.

  python version_3_days.py            writes version-3-days/*.txt
  python version_3_days.py check      are they the same?
"""
import datetime as dt
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
read = lambda f: set(open(os.path.join(HERE, f)).read().split())
number = lambda d: dt.date.fromisoformat(d).toordinal()


def lists():
    free, compare = read("free-days.txt"), read("compare-days.txt")
    october = read("version-3-days/october.txt")  # the 307 days that wait for version 2 against version 1
    first, second, held = (read(f"radar-only-days/{k}.txt") for k in ("first", "second", "held"))
    gate = {d for d in held if d >= "2015"}
    near = {number(d) + k for d in gate for k in range(-3, 4)}
    return {
        "learn": free - compare - october,
        "exam": {d for d in compare if d >= "2023"},
        "gate": gate,
        "old": {d for d in first | second if number(d) not in near},
    }


if __name__ == "__main__":
    for name, days in lists().items():
        text, path = "\n".join(sorted(days)) + "\n", f"{HERE}/version-3-days/{name}.txt"
        if sys.argv[1:] == ["check"]:
            print(name, len(days), "the same" if open(path).read() == text else "DIFFERS")
        else:
            with open(path, "w") as f:
                f.write(text)
            print(name, len(days))
