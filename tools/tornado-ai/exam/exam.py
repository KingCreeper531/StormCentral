"""
The one exam of a frozen candidate on the 55 closed days of 2023 to 2025 (tools/tornado-proof/GAIN.md), and its rehearsal on open days.

  python exam.py rehearse <candidate's folder> <days.txt> <work> --net <folder>     open days only; any closed day stops it
  python exam.py exam     <candidate's folder> <work> --net <folder> --once         the 55 days, once for a frozen version

Step by step, each can go on where it stopped: 1. the folder is what its frozen.json says; 2. the candidate's own marks.py, exam model,
its rows written and their SHA-256 printed BEFORE anything about tornadoes is read; 3. truth, warnings, ProbTor and TVS (prepare.py);
4. the common judge; 5. one line, PASSED or FAILED, and the table. README.md says what decides and what is only shown.
"""
import argparse
import datetime as dt
import hashlib
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PROOF = os.path.join(HERE, "..", "..", "tornado-proof")
LISTED = "probtor_listed"
# Belongs to every result, word for word (the parent session, 2026-12-25).
WORTH = "A fail would mean something is really wrong, and a pass is what's expected anyway and proves little."


def sha(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def run(*command):
    subprocess.run([sys.executable, "-W", "ignore", *map(str, command)], check=True)


def main():
    a = argparse.ArgumentParser()
    a.add_argument("what", choices=["rehearse", "exam"])
    a.add_argument("folder")
    a.add_argument("rest", nargs="+")
    a.add_argument("--net", required=True)
    a.add_argument("--processes", type=int, default=4)
    a.add_argument("--once", action="store_true")
    a = a.parse_args()
    now = lambda: f"{dt.datetime.now(dt.timezone.utc):%Y-%m-%d %H:%M} UTC"
    with open(os.path.join(HERE, "..", "closed-days.txt")) as f:
        closed = set(f.read().split())
    with open(os.path.join(a.folder, "frozen.json")) as f:
        state = json.load(f)["state"]
    version = sha(os.path.join(a.folder, "frozen.json"))
    book = os.path.join(HERE, f"result-{version[:12]}.json")
    if a.what == "exam":
        days, (work,) = sorted(d for d in closed if d >= "2023"), a.rest
        if len(days) != 55:
            raise SystemExit(f"{len(days)} exam days instead of 55")
        if not a.once:
            raise SystemExit("this opens the 55 closed days for good: only on the word of who decides, with --once")
        if state != "frozen":
            raise SystemExit(f'frozen.json says "{state}"')
        if os.path.exists(book):
            raise SystemExit("this version has had its exam")
    else:
        listed, work = a.rest
        with open(listed) as f:
            days = sorted(set(f.read().split()))
        if closed & set(days):
            raise SystemExit("closed days in a rehearsal")
        if any(d >= "2026" for d in days):
            raise SystemExit("days of 2026 in a rehearsal")
    said = subprocess.run([sys.executable, os.path.join(a.folder, "freeze.py"), a.net, "check"], capture_output=True, text=True, check=True).stdout.strip()
    if said != "all the same":
        raise SystemExit(f"not the files of frozen.json: {said}")
    print(f"{'EXAM' if a.what == 'exam' else 'REHEARSAL (says nothing about the candidate: its model may have learned from these days)'}\n{now()}, {len(days)} days, frozen.json {version} ({state})", flush=True)

    os.makedirs(work, exist_ok=True)
    listed, rows = os.path.join(work, "days.txt"), os.path.join(work, "rows.csv")
    with open(listed, "w") as f:
        f.write("\n".join(days) + "\n")
    if not os.path.exists(rows):
        run(os.path.join(a.folder, "marks.py"), listed, rows + ".part", "--model", "exam", "--work", os.path.join(work, "marks"), "--net", a.net, "--processes", a.processes, *(["--open"] if a.what == "exam" else []))
        os.rename(rows + ".part", rows)
    print(f"{now()}, the candidate's rows are written, SHA-256 {sha(rows)}; only now the tornadoes", flush=True)

    truth = os.path.join(work, "truth")
    run(os.path.join(PROOF, "prepare.py"), truth, listed, a.processes)
    sys.path.insert(0, PROOF)
    import numpy as np
    import pandas as pd

    import judge as J

    q = pd.read_csv(rows, dtype={"day": str, "id": str})
    b = q.day.map(J.prepare.run.begins)
    q = q[(q.t >= b - 2700) & (q.t <= b + 86400 + 1800)]
    with open(os.path.join(a.folder, "levels.json")) as f:
        levels = json.load(f)
    r = J.judge(truth, days, q, levels, a.processes)
    result, rival = r.result(), J.NAMES[LISTED]
    print(f"\n{result['all_days']['tornadoes']} tornadoes, {result['all_days']['ef2_and_stronger']} of EF2 and stronger; on {result['all_days']['days_with_ProbSevere']} days ProbSevere is there\n\n{J.text(result['all_days'])}\n\nAt the same number of marks, right marks (90% range of the difference a day):")
    for level, x in result["all_days"]["at_the_same_number_of_marks"].items():
        for s, v in x.items():
            print(f"  {level}, {s}: {v['right_marks'][0]:g} to {v['right_marks'][1]:g} of {v['marks'][1]:g} marks; a day {v['difference_a_day']} {v['range']}{'' if v['comparable'] else ' (too few rows of theirs for as many marks)'}")
    print(f"\nWithout the biggest day ({result['biggest_day']['day']}, {result['biggest_day']['tornadoes']} tornadoes):\n\n{J.text(result['without_the_biggest_day'])}\n\nThe proof's four limits, only shown (55 days are too few for them):")
    for k, v in result["limits"].items():
        print("  met   " if v else "  missed", k)
    v = result["all_days"]["at_the_same_number_of_marks"]["strong"][rival]
    mine, theirs = v["right_marks"]
    passed = bool(mine > theirs)
    line = f"{'PASSED' if passed else 'FAILED'}: {mine:g} right marks to ProbTor's {theirs:g} at listed storms, at the same number of marks, strong level ({levels['strong']})"
    print(f"\n{'EXAM' if a.what == 'exam' else 'REHEARSAL'} {line}\n{WORTH}\n{now()}", flush=True)
    clean = lambda x: x.item() if isinstance(x, np.generic) else str(x)
    out = {"what": a.what, "utc": now(), "frozen_json_sha256": version, "rows_sha256": sha(rows), "days": days, "passed": passed, "line": line, "what_it_is_worth": WORTH, "result": result}
    with open(book if a.what == "exam" else os.path.join(work, "result.json"), "w") as f:
        json.dump(out, f, indent=1, default=clean)


if __name__ == "__main__":
    main()
