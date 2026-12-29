"""TODAY.md, step 3: the version frozen in today-frozen.json on March to August 2026, once. usage, in the data folder:
  today_final.py rehearse   the same on the runs of March to August 2025, every second day (flattering: the repair was fitted on them), into rehearsal-today.txt
  today_final.py count      2026. Only with the pushed, unchanged today-frozen.json, and only once: results/today-final.txt mustn't exist
Beside y/ it needs spc_2026_2026.npz (spc.py 2026) and truth-2026.npz (truth_today.py 2026), in rehearsal those of 2025."""
import contextlib, datetime as dt, hashlib, io, json, os, subprocess, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
WHAT = sys.argv[1]
assert WHAT in ("rehearse", "count")
COUNT, RESULT, FROZEN = WHAT == "count", f"{HERE}/results/today-final.txt", f"{HERE}/today-frozen.json"
if COUNT and os.path.exists(RESULT): raise SystemExit("it was counted already: results/today-final.txt")
if not os.path.exists(FROZEN): raise SystemExit("no today-frozen.json")
if COUNT and subprocess.run("git fetch -q && git ls-files --error-unmatch today-frozen.json today_final.py && git diff --quiet @{u} -- .", shell=True, cwd=HERE).returncode: raise SystemExit("today-frozen.json or a program isn't pushed as it is here")
J = json.load(open(FROZEN))
sha = lambda f: hashlib.sha256(open(f, "rb").read()).hexdigest()
for f, s in J["code"].items():
    if sha(f"{HERE}/{f}") != s: raise SystemExit(f"{f} has changed since it was frozen")

import final, repair
from final import cut, diff, err, line, say, use_steps
from learn import lat, lon, w
from score import D0, climate, over
from today import CLOSED, REPAIR

for f, s in repair.F["models"].items():
    if sha("m/" + f) != s: raise SystemExit(f"the model {f} has changed")
YEAR = 2026 if COUNT else 2025
DAYS = CLOSED if COUNT else [d for d in REPAIR if dt.date(2025, 3, 1) <= d <= dt.date(2025, 8, 24)]
BLOCK, MAIN = 8 if COUNT else 4, [3, 4, 5]
repair.BLOCK = BLOCK  # for the range beside "15 % or more" on days 3 to 5


def complete(leads):
    """As in the repair: archive holes stand in results/final-not-there.txt."""
    f = f"{HERE}/results/final-not-there.txt"
    gone = {dt.date.fromisoformat(x.split()[0]) for x in open(f) if x.strip()} if COUNT and os.path.exists(f) else set()
    for l in leads:
        lost = [d for d in DAYS if not os.path.exists(f"y/{d:%Y%m%d}_{l}.npy")]
        if sum(d not in gone for d in lost) > 0.02 * len(DAYS) or len(lost) > 0.05 * len(DAYS): raise SystemExit(f"day {l}: {len(lost)} of {len(DAYS)} runs are missing. Nothing was counted")
        print(f"day {l}: {len(DAYS) - len(lost)} of {len(DAYS)} runs; missing: {', '.join(map(str, lost)) or 'none'}")


def main():
    clim = climate(final.T["any"], lat, lon, range(2000, 2015))
    truth, first = (np.load("truth-2026.npz")["any"], dt.date(2026, 1, 1)) if COUNT else (np.load("truth-today.npz")["any"], dt.date(2021, 1, 1))
    leads = J["leads"]
    if not set(MAIN) <= set(leads): print("days dropped by the repair among 3 to 5: the main question is asked of all three all the same")
    use = sorted(set(leads) | set(MAIN))
    complete(use)
    Z = np.load(f"spc_{YEAR}_{YEAR}.npz")
    P, Y, K, D, S = {}, {}, {}, {}, {}
    for l in use:
        days = D[l] = [d for d in DAYS if os.path.exists(f"y/{d:%Y%m%d}_{l}.npy")]
        m, cols, own, to = J["mapped"].get(str(l)), [], None, None
        if m:
            cols = [repair.learn.NAMES.index(n) for n in m["names"]]
            own, to = ({(int(k[0]), int(k[1])): np.array(v) for k, v in m[x].items()} for x in ("own", "to"))
        # a day the repair dropped has no line of its own there: the first one
        P[l] = line(J["correction"].get(str(l), repair.F["correction"][str(l)]), [repair.chances(l, repair.raw(days, l, clim, cols, own, to))])
        Y[l] = truth[np.array([(d - first).days + l - 1 for d in days])].astype("f4")
        K[l] = clim[np.array([(d + dt.timedelta(l - 1)).timetuple().tm_yday - 1 for d in days])]
        there = {int(d): a for (d, q), a in zip(Z["same_key"], Z["same"]) if q == l}
        S[l] = [there.get((d - D0).days) for d in days]
    both = sorted(set.intersection(*(set(D[l]) for l in MAIN)))
    at = {l: [D[l].index(d) for d in both] for l in MAIN}
    e, c = (sum(err(q[l][at[l]], Y[l][at[l]]) for l in MAIN) for q in (P, K))
    t = diff(e, c, c, None, BLOCK, 95)
    o = repair.pooled([P[l][at[l]] for l in MAIN], [Y[l][at[l]] for l in MAIN])
    good = lambda t, o: t[1] > 0 and o is not None and 0.8 <= o[1] / o[0] <= 1.25
    told = lambda o: "15 % or more never said" if o is None else f"15 % or more: said {100*o[0]:.1f}, came true {100*o[1]:.1f} ({100*o[2]:.1f} to {100*o[3]:.1f}), {o[1]/o[0]:.2f} times as said, {o[5]} days, {100*o[4]:.0f} % of the reports"
    passed = good(t, o)
    print(f"\nTHE QUESTION: days 3, 4 and 5 together, {len(both)} runs, March to August {YEAR}. Skill against the climate, 95 % ranges\n  {say(t)}; {told(o)}\n  RESULT: {'PASSES' if passed else 'DOES NOT PASS'}")
    for l in use:
        print(f"\nDAY {l}")
        a, k = err(P[l], Y[l]), err(K[l], Y[l])
        t, o = diff(a, k, k, None, BLOCK, 95), over(P[l], Y[l], w, 0.15, BLOCK)
        print(f"  {say(t)}; {told(o)}: {'may be offered' if passed and l in leads and good(t, o) else 'NOT offered'}")
        month = np.array([(d + dt.timedelta(l - 1)).month for d in D[l]])
        print("  by month, skill: " + ", ".join(f"{m} {100*(1 - a[month == m].sum() / k[month == m].sum()):+.1f}" for m in np.unique(month)))
        if l < 3: continue  # SPC's day 2 is by kind of storm only
        has = np.array([m is not None for m in S[l]])
        m, y, cl = np.stack([m for m in S[l] if m is not None]), Y[l][has], K[l][has]
        spc, ours, ck = err(use_steps(repair.F["spc"][str(l)], m, cl), y), err(use_steps(repair.F["ours"][str(l)], cut(P[l][has], l), cl), y), err(cl, y)
        x = diff(ours, spc, ck, None, BLOCK, 99)
        print(f"  beside SPC, {has.sum()} runs with an issue: SPC {100*(1-spc.sum()/ck.sum()):+.2f}, ours in the same steps {100*(1-ours.sum()/ck.sum()):+.2f}; ours minus SPC, 99 % {say(x)}: " + ("clearly worse, change 15 applies" if x[2] < 0 else "clearly better" if x[1] > 0 else "no clear difference"))
        for g in final.cuts(l):
            q = [(n, d) for n, d in (("SPC", m >= g), ("ours", cut(P[l][has], l) >= g)) if d.any()]
            print(f"    {g} % or more: " + "; ".join(f"{n} on {d.any(1).sum()} days, {100*(d*w).sum()/(w.sum()*len(d)):.1f} % of the area, came true {100*((y*w)[d].sum()/np.broadcast_to(w, d.shape)[d].sum()):.0f} %" for n, d in q))


if __name__ == "__main__":
    b = io.StringIO()
    class Two:
        def write(self, s): b.write(s); sys.__stdout__.write(s)
        def flush(self): sys.__stdout__.flush()
    with contextlib.redirect_stdout(Two()): main()
    open(RESULT if COUNT else "rehearsal-today.txt", "w").write(b.getvalue())
