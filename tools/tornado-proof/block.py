"""
Opens a proof block for one or two frozen versions (RULES.md, VERSION-2.md). Two steps, so that every row is fixed before anything about a tornado is read.

  python block.py rows  <plan.json> <private folder>             each version speaks about the block's days; the SHA-256 of its rows go into marks.json
  python block.py count <plan.json> <private folder> <commit>    only if marks.json was pushed in that commit: the truth, the judge, the first look
  python block.py check <plan.json> <private folder>            only the list and the frozen files; opens nothing
  either with --rehearse: open days only, nothing is opened, no commit needed

plan.json: {"block": "block 1", "list": "<file with the days>", "public": "<folder for marks.json and result.json>", "record": "<folder of prepare.py, may be empty>",
  "versions": [{"name": "version-1", "folder": "…", "net": "…", "frozen": "<SHA-256 of its frozen.json>", "python": "<its environment>"}, {…, "one": "version-1"}]}
"one": this version gets the rows of that one with --one, so nothing is run twice.

No day's name comes onto the screen or into the public folder: what the programs say goes to <private folder>/log.txt, and here every date is masked.
The table without the biggest day is only on the screen and in the private folder: beside the whole one it would tell which day that was.
"""
import hashlib
import json
import os
import re
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
BRANCH = "origin/tornado-look-test"
rehearse = "--rehearse" in sys.argv
step, plan, private, *commit = [x for x in sys.argv[1:] if x != "--rehearse"]
with open(plan) as f:
    plan = json.load(f)
private, public = os.path.abspath(private), os.path.abspath(plan["public"])
os.makedirs(private, exist_ok=True), os.makedirs(public, exist_ok=True)
sha = lambda f: hashlib.sha256(open(f, "rb").read()).hexdigest()
lines = lambda f: open(os.path.join(HERE, f)).read().split()
now = lambda: time.strftime("%Y-%m-%d %H:%M UTC", time.gmtime())
hide = lambda x: re.sub(r"20[12]\d-?[01]\d-?[0-3]\d", "<day>", x)
# Two files version 1 runs on that its frozen.json leaves out (LEDGER.md, 2026-12-28).
ALSO = {"run.py": "64b3f31c7a62a4e45e1cc0109f2f83d7ead2778293a74d9a167e78dd646c48f2", "v2/surroundings.json": "d4e8a48a961d4a5a14e904aaba97f503c8afc901ec2b00b8df02465af8eece3d"}


def run(*command, show=False):
    p = subprocess.run(list(map(str, command)), capture_output=True, text=True)
    with open(f"{private}/log.txt", "a") as f:
        f.write(f"\n--- {now()} {os.path.basename(str(command[3]) if len(command) > 3 else '')}\n{p.stdout}{p.stderr}")
    if p.returncode:
        raise SystemExit(f"stopped, error {p.returncode}: {hide((p.stderr.strip().splitlines() or ['?'])[-1])[:300]}  (all of it: {private}/log.txt)")
    if show:
        print(hide(p.stdout), flush=True)
    return p.stdout


# A block's file has two more lines, its name and the secret text (draw_blocks.py): only whole dates are days.
days = sorted(set(re.findall(r"^20\d\d-\d\d-\d\d$", open(plan["list"]).read(), re.M)))
with open(os.path.join(HERE, "blocks.json")) as f:
    book = json.load(f)
if rehearse:
    if not set(days) <= set(lines("free-days.txt")):
        raise SystemExit("a rehearsal takes free days only")
    print("REHEARSAL: says nothing about any version")
else:
    run(sys.executable, "-W", "ignore", os.path.join(HERE, "draw_blocks.py"), "check", plan["list"])
    if sha(plan["list"]) != book[plan["block"]]["sha256"]:
        raise SystemExit("not the list whose checksum was published")
    if len(days) != book[plan["block"]]["days"]:
        raise SystemExit("not as many days as were published")
    if book[plan["block"]]["used_by"]:
        raise SystemExit("this block is used up")
for v in plan["versions"]:
    if sha(f"{v['folder']}/frozen.json") != v["frozen"] or (json.load(open(f"{v['folder']}/frozen.json"))["state"] != "frozen" and not rehearse):
        raise SystemExit(f"{v['name']}: not the frozen version named in the plan")
    if run(v["python"], "-W", "ignore", f"{v['folder']}/freeze.py", v["net"], "check").strip() != "all the same":
        raise SystemExit(f"{v['name']}: a file differs from its freeze")
    if os.path.basename(os.path.normpath(v["folder"])) == "both-places":
        for name, want in ALSO.items():
            if sha(f"{v['folder']}/../../tornado-look/{name}") != want:
                raise SystemExit(f"{name} has changed since the freeze")
book_of_marks = f"{public}/marks.json"
print(f"{now()}: {plan['block']}, {len(days)} days; the list and every frozen file are the ones named", flush=True)

if step == "check":
    raise SystemExit(0)
if step == "rows":
    if os.path.exists(book_of_marks):
        raise SystemExit("the rows are made and fixed already")
    listed, out = f"{private}/days.txt", []
    with open(listed, "w") as f:
        f.write("\n".join(days) + "\n")
    for v in plan["versions"]:
        rows, begun = f"{private}/{v['name']}.csv", time.time()
        if not os.path.exists(rows):
            one = ["--one", f"{private}/{v['one']}.csv"] if v.get("one") else []
            run(v["python"], "-W", "ignore", f"{v['folder']}/marks.py", listed, rows + ".part", "--model", "final", "--work", f"{private}/work-{v['name']}", "--net", v["net"], *one, *([] if rehearse else ["--open"]))
            os.rename(rows + ".part", rows)
            if os.path.exists(rows + ".part.lacks"):
                os.rename(rows + ".part.lacks", rows + ".lacks")
        out.append({"version": v["name"], "frozen.json": v["frozen"], "SHA-256 of its rows": sha(rows), "written": now()})
        print(f"{now()}: {v['name']} has spoken ({(time.time() - begun) / 3600:.1f} hours), {out[-1]['SHA-256 of its rows']}", flush=True)
    with open(book_of_marks, "w") as f:
        json.dump({"block": plan["block"], "days": len(days), "SHA-256 of the list": sha(plan["list"]), "versions": out}, f, indent=1)
    print("Push marks.json now. Only then: count.")
    raise SystemExit

# count
if os.path.exists(f"{public}/result.json"):
    raise SystemExit("this block has been counted")
with open(book_of_marks) as f:
    fixed = {x["version"]: x["SHA-256 of its rows"] for x in json.load(f)["versions"]}
for v in plan["versions"]:
    if sha(f"{private}/{v['name']}.csv") != fixed[v["name"]]:
        raise SystemExit(f"{v['name']}: other rows than those fixed")
if not rehearse:
    git = lambda *x: subprocess.run(["git", "-C", HERE, *x], capture_output=True, check=True).stdout
    git("fetch", "-q", "origin", BRANCH.split("/", 1)[1])
    if commit[0].encode() not in git("rev-list", "--abbrev=40", BRANCH) or git("show", f"{commit[0]}:./{os.path.relpath(book_of_marks, HERE)}") != open(book_of_marks, "rb").read():
        raise SystemExit("marks.json isn't pushed in that commit (its whole name is needed)")
truth, listed = plan["record"], f"{private}/days.txt"
run(sys.executable, "-W", "ignore", os.path.join(HERE, "prepare.py"), truth, listed, 4)

import pandas as pd  # noqa: E402

import judge as J  # noqa: E402

said, results = {}, {}
for v in plan["versions"]:
    q = pd.read_csv(f"{private}/{v['name']}.csv", dtype={"day": str, "id": str}, keep_default_na=False)
    b = q.day.map(J.prepare.run.begins)
    said[v["name"]] = q = q[(q.t >= b - 2700) & (q.t <= b + 86400 + 1800)].reset_index(drop=True)
    q.to_parquet(f"{private}/{v['name']}.parquet")
    with open(f"{v['folder']}/levels.json") as f:
        levels = json.load(f)
    r = J.judge(truth, days, q, levels).result()
    late = [d for d in days if d >= "2026"]
    newest = J.judge(truth, late, q[q.day.isin(set(late))], levels).result()["all_days"] if late else None
    with open(f"{private}/{v['name']}-result.json", "w") as f:
        json.dump(r | {"days of 2026": newest}, f, indent=1, default=str)
    big = r["without_the_biggest_day"]
    results[v["name"]] = {"levels": levels, "all four limits": r["good_enough"], "limits": r["limits"], "all days": r["all_days"], "days of 2026": newest}
    a = r["all_days"]
    print(f"\n{'=' * 20} {v['name']}: {'MEETS ALL FOUR LIMITS' if r['good_enough'] else 'MISSES A LIMIT'} {'=' * 20}\n{a['tornadoes']} tornadoes, {a['ef2_and_stronger']} of EF2 and stronger; on {a['days_with_ProbSevere']} days ProbSevere is there\n")
    print("\n".join(("  met    " if x else "  MISSED ") + k for k, x in r["limits"].items()), f"\n\n{J.text(a)}\n\nAt the same number of marks, right marks (90% range of the difference a day):")
    for level, x in a["at_the_same_number_of_marks"].items():
        for s, y in x.items():
            print(f"  {level}, {s}: {y['right_marks'][0]:g} to {y['right_marks'][1]:g} of {y['marks'][1]:g} marks; a day {y['difference_a_day']} {y['range']}{'' if y['comparable'] else ' (too few rows of theirs)'}")
    print(f"\nWithout the biggest day:\n\n{J.text(big)}" + (f"\n\nThe {len(late)} days of 2026 alone (shown, not judged):\n\n{J.text(newest)}" if late else ""), flush=True)
look = {}
if len(plan["versions"]) == 2:
    a, b = (v["name"] for v in plan["versions"])
    print(f"\n{'=' * 20} A first look: {b} (new) beside {a} (old). It decides nothing. {'=' * 20}")
    for goal in (5, 2.7):
        look[f"{goal} marks a day"] = hide(run(sys.executable, "-W", "ignore", os.path.join(HERE, "gain.py"), truth, listed, f"{private}/{a}.parquet", f"{private}/{b}.parquet", goal, show=True))
clean = lambda x: x.item() if hasattr(x, "item") else str(x)
with open(f"{public}/result.json", "w") as f:
    text = hide(json.dumps({"block": plan["block"], "rows": fixed, "versions": results, "first look": look}, indent=1, default=clean))
    f.write(json.dumps({"counted": now()})[:-1] + "," + text[1:])
print(f"\n{now()}: counted. Tell the parent session before anything else. The list stays secret; used_by in blocks.json is still to be set.")
