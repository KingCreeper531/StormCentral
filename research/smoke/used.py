"""Marks in days.csv which days other tests here have used, read from their own lists on their branches. A note, not a condition:
nobody has compared smoke and storms on them before."""
import csv, re, subprocess
L = {"tornado-ai": "origin/tornado-ai-2:tools/tornado-ai/days-used.csv", "tornado-early": "origin/tornado-early:tools/tornado-early/days-read.txt",
     "storm-twins": "origin/storm-twins:tools/storm-twins/closed-days-with-known-dates.txt",
     "rotation-check": "origin/storm-twins:tools/rotation-check/level-days.txt",
     "first-storm": "origin/question-first-storm:research/first-storm/days.csv", "line-swirls": "origin/question-line-swirls:research/line-swirls/days.json",
     "giant-hail": "origin/question-giant-hail:research/giant-hail/open-spells.txt", "lightning-jump": "origin/question-lightning-jump:research/lightning-jump/days.json"}
U = {}
for k, f in L.items():
    t = subprocess.run(["git", "show", f], capture_output=True, text=True, check=True).stdout
    D = {f"{a}-{b}-{c}" for a, b, c in re.findall(r"\b(20[12]\d)-?([01]\d)-?([0-3]\d)\b", t)}
    for d in D:
        U.setdefault(d, []).append(k)
    print(k, len(D), "days written out")
R = list(csv.DictReader(open("days.csv")))
for r in R:
    r["used_elsewhere"] = " ".join(U.get(r["day"], []))
with open("days.csv", "w") as h:
    w = csv.DictWriter(h, list(R[0]), lineterminator="\n"); w.writeheader(); w.writerows(R)
for p in ("open", "closed"):
    x = [r for r in R if r["part"] == p]
    print(p, len(x), "used by one of the others:", sum(bool(r["used_elsewhere"]) for r in x), "; without first-storm:", sum(bool(r["used_elsewhere"].replace("first-storm", "").strip()) for r in x))
print("neighboring days on different sides:", sum(a["part"] != b["part"] and a["day"][:4] == b["day"][:4] for a, b in zip(R, R[1:])))
