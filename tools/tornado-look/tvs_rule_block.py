"""
The frozen TVS rule on the 2026 days of an opened proof block, once ("The next test, fixed before it" in RESULT.md).

  python tvs_rule_block.py <work> <days.txt> <out.json>

<work> as for ../tornado-proof/judge.py. Says no day: the block's list stays secret for now.
"""
import json
import sys

import tvs_rule as R

work, listed, out = sys.argv[1:4]
th = R.frozen()["threshold_percent"]
days = sorted(d for d in set(open(listed).read().split()) if d >= "2026")
tor, war = R.prepare.tornadoes(work), R.prepare.warnings(work)
ef = {q["id"]: q["ef"] for q in tor}
ms = R.add_probtor(R.tvs_marks(work, days, tor, war))
a = R.counts(ms, th, days, ef)
bare = [m for m in ms if m["right"] and not m["warned"]]
a["right_marks_without_a_warning_weakened"] = [sum(R.weaker(m, th) for m in bare), len(bare)]
a["without_moving_the_tvs"] = {k: v for k, v in R.counts(ms, th, days, ef, "probtor_unmoved").items() if k in ("wrong_marks_weakened", "right_marks_weakened", "right")}
r = {"threshold_percent": th, "days_of_2026": a, "limits": {
    "1 and 2 right marks weakened: at most 5 of 100, upper end at most 7": {"value": a["right_marks_weakened_of_100"], "range": a["range"], "met": a["right_marks_weakened_of_100"] <= 5 and a["range"][1] <= 7},
    "3 wrong marks weakened: at least a third, right of 100 rises": {"value": a["wrong_marks_weakened"], "rise_range": a["rise_range"], "met": a["wrong_marks_weakened"] >= 100 / 3 and a["rise_range"][0] > 0},
}}  # fmt: skip
r["holds"] = all(x["met"] for x in r["limits"].values())
with open(out, "w") as f:
    json.dump(r, f, indent=1)
print(json.dumps(r, indent=1))
