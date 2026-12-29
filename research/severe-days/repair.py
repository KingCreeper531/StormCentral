"""TODAY.md, step 2: does the frozen relation hold for the operational ensemble of 2021 to 2025, and which repair does it need? usage, in the data folder:
  repair.py count    A none, B one correction of the chances, C shifted inputs mapped, then B; each year scored by a fit on the others. Writes results/repair.txt and repair.json
  repair.py freeze   fits what was chosen on all five years: today-frozen.json, with checksums. Only if it didn't end
  repair.py try      the program itself on 2015 and 2016 of the reforecast (no result: the frozen version was fitted on them)"""
import contextlib, datetime as dt, glob, hashlib, io, json, os, sys
import numpy as np
import final, learn
from final import HERE, diff, err, expit, files, fit_line, line, logit, one_model, say
from learn import ALL, N, lat, lon, w
from score import D0, climate, over
from today import REPAIR

LEADS, MAIN, BLOCK = [2, 3, 4, 5, 6, 7], [3, 4, 5], 4  # every second day: 4 runs are 8 days
REGION, LEVELS = np.digitize(lon, [-105, -90]), np.linspace(0, 100, 201)
F = json.load(open(final.FROZEN))
season = lambda d, l: (d + dt.timedelta(l - 1)).month % 12 // 3
TRY = sys.argv[1] == "try"
FOLDER = "x" if TRY else "y"
YEARS = [2015, 2016] if TRY else [2021, 2022, 2023, 2024, 2025]


def there(l, folder, a, b):
    return sorted(d for d in (dt.datetime.strptime(os.path.basename(f)[:8], "%Y%m%d").date() for f in glob.glob(f"{folder}/*_{l}.npy")) if a <= d.year <= b)


def quantiles(days, l, folder, cols):
    """{(season, region): level x column}"""
    out = {}
    for s in range(4):
        a = np.stack([np.load(f"{folder}/{d:%Y%m%d}_{l}.npy")[:, cols] for d in days if season(d, l) == s]).astype("f4")
        for r in range(3): out[s, r] = np.percentile(a[:, REGION == r].reshape(-1, len(cols)), LEVELS, axis=0)
    return out


def mapped(v, own, to):
    """By the quantiles; of several equal ones the first counts (np.interp takes the last), so that no rain stays no rain."""
    keep = np.r_[True, np.diff(own) > 0]
    return np.interp(v, own[keep], to[keep]) if keep.sum() > 1 else v


def raw(days, l, clim, cols=(), own=None, to=None):
    """logit of the frozen model's chances, run x point; with the columns mapped from their own quantiles to the reforecast's"""
    out = []
    for d in days:
        old = np.load(f"{FOLDER}/{d:%Y%m%d}_{l}.npy").astype("f4")
        k = (d + dt.timedelta(l - 1)).timetuple().tm_yday
        for j, c in enumerate(cols):
            for r in range(3):
                q = REGION == r
                old[q, c] = mapped(old[q, c], own[season(d, l), r][:, j], to[season(d, l), r][:, j])
        x = np.empty((N, len(ALL)), "f4")
        x[:, 0], x[:, 1:-4], x[:, -4], x[:, -3], x[:, -2], x[:, -1] = learn.logit(clim[k - 1]), old, lat, lon, np.sin(2 * np.pi * k / 366), np.cos(2 * np.pi * k / 366)
        out.append(x)
        if len(out) == 100: yield np.concatenate(out); out = []
    if out: yield np.concatenate(out)


def chances(l, rows):
    return logit(np.concatenate([np.mean([one_model(f, x) for f in files(F["version"], l)], 0) for x in rows]).reshape(-1, N))


def pooled(p, y):
    """days 3 to 5 as one: chance and truth, one row a run"""
    return over(np.concatenate(p, 1), np.concatenate(y, 1), np.tile(w, len(p)), 0.15, BLOCK)


def complete():
    """Before anything is scored. Runs that NOAA's archive itself doesn't have stand in results/repair-not-there.txt, one date a line: up to 5 of 100 of a year; of the others up to 2 of 100 of all."""
    f = f"{HERE}/results/repair-not-there.txt"
    gone = {dt.date.fromisoformat(x.split()[0]) for x in open(f) if x.strip()} if os.path.exists(f) else set()
    for l in LEADS:
        have = set(there(l, "y", 2021, 2025))
        lost = [d for d in REPAIR if d not in have]
        other = [d for d in lost if d not in gone]
        if len(other) > 0.02 * len(REPAIR): raise SystemExit(f"day {l}: {len(other)} of {len(REPAIR)} runs are missing, load again. Nothing was counted")
        for v in YEARS:
            n, all_ = sum(d.year == v for d in lost), sum(d.year == v for d in REPAIR)
            if n > 0.05 * all_: raise SystemExit(f"day {l}: {n} of {all_} runs of {v} are missing. Nothing was counted")
        print(f"day {l}: {len(have)} of {len(REPAIR)} runs; missing: {', '.join(str(d) + (' (not in the archive)' if d in gone else '') for d in lost) or 'none'}")


def count():
    clim = climate(final.T["any"], lat, lon, range(2000, 2015))
    truth, d0 = (final.T["any"], D0) if TRY else (np.load("truth-today.npz")["any"], dt.date(2021, 1, 1))
    move = {} if TRY else {int(k): v for k, v in json.load(open("shifted.json")).items()}
    if TRY: move = {l: ["near pwat"] for l in LEADS}  # only so that C runs, too
    names = ["A", "B"] + (["C"] if any(move.values()) else [])
    if not TRY: complete()
    P, Y, K, DAYS = {}, {}, {}, {}
    for l in LEADS:
        days = DAYS[l] = there(l, FOLDER, YEARS[0], YEARS[-1])
        year = np.array([d.year for d in days])
        i = np.array([(d - d0).days for d in days])
        y = Y[l] = truth[i + l - 1].astype("f4")
        K[l] = clim[np.array([(d + dt.timedelta(l - 1)).timetuple().tm_yday - 1 for d in days])]
        z = chances(l, raw(days, l, clim))
        P[l] = {"A": line(F["correction"][str(l)], [z]), "B": np.empty(z.shape, "f4"), "C": np.empty(z.shape, "f4")}
        cols = [learn.NAMES.index(n) for n in move[l]] if l in move else []
        to = quantiles([d for d in there(l, "x", 2015, 2019)], l, "x", cols) if cols else None
        for v in YEARS:
            out = year == v
            P[l]["B"][out] = line(fit_line([z[~out]], y[~out]), [z[out]])
            if not cols: P[l]["C"][out] = P[l]["B"][out]; continue
            own = quantiles([d for d, o in zip(days, out) if not o], l, FOLDER, cols)
            c = chances(l, raw(days, l, clim, cols, own, to))
            P[l]["C"][out] = line(fit_line([c[~out]], y[~out]), [c[out]])
        print(f"day {l}: {len(days)} runs, {100*np.average(y.mean(0), weights=w):.2f} % of the points with a report, {len(cols)} inputs mapped in C", flush=True)
    both = sorted(set.intersection(*(set(DAYS[l]) for l in MAIN)))
    at = {l: [DAYS[l].index(d) for d in both] for l in MAIN}
    total = lambda f: sum(f(l)[at[l]] for l in MAIN)
    ec = total(lambda l: err(K[l], Y[l]))
    e = {n: total(lambda l: err(P[l][n], Y[l])) for n in names}
    year = np.array([d.year for d in both])
    skill, by, ratio = {}, {}, {}
    print(f"\nDAYS 3, 4 AND 5 TOGETHER, {len(both)} runs: skill against the climate, 95 % ranges")
    for n in names:
        skill[n] = diff(e[n], ec, ec, None, BLOCK, 95)
        by[n] = {int(v): float(100 * (1 - e[n][year == v].sum() / ec[year == v].sum())) for v in YEARS}
        o = pooled([P[l][n][at[l]] for l in MAIN], [Y[l][at[l]] for l in MAIN])
        ratio[n] = o[1] / o[0] if o else 0
        print(f"  {n}: {say(skill[n])}; by year " + ", ".join(f"{v} {s:+.2f}" for v, s in by[n].items()) + (f"; 15 % or more: said {100*o[0]:.1f}, came true {100*o[1]:.1f}, {ratio[n]:.2f} times as said" if o else "; 15 % never said"))
    inside = [n for n in names if 0.8 <= ratio[n] <= 1.25]
    pool = inside or names
    take = pool[0]
    for n in pool[1:]:
        t = diff(e[n], e[take], ec, None, BLOCK, 95)
        print(f"  {n} minus {take}: {say(t)}")
        if t[1] > 0: take = n
    why = [x for x, bad in (("the skill isn't above 0 with its whole range", skill[take][1] <= 0), ("0 or less in more than one year", sum(v <= 0 for v in by[take].values()) > 1), ("15 % or more is outside 0.8 to 1.25", not 0.8 <= ratio[take] <= 1.25)) if bad]
    print(f"  TAKEN: {take}. " + ("IT ENDS HERE: " + "; ".join(why) if why else "It goes on"))
    keep = []
    for l in LEADS:
        print(f"\nDAY {l}")
        c = err(K[l], Y[l])
        for n in names:
            t, o = diff(err(P[l][n], Y[l]), c, c, None, BLOCK, 95), over(P[l][n], Y[l], w, 0.15, BLOCK)
            good = t[1] > 0 and o is not None and 0.8 <= o[1] / o[0] <= 1.25
            print(f"  {n}: {say(t)}; 15 % or more: " + (f"said {100*o[0]:.1f}, came true {100*o[1]:.1f} ({100*o[2]:.1f} to {100*o[3]:.1f}), {o[5]} days, {100*o[4]:.0f} % of the reports" if o else "never said") + (f": {'stays' if good else 'IS DROPPED'}" if n == take else ""))
            if n == take and good: keep.append(l)
        s = np.array([season(d, l) for d in DAYS[l]])
        a = err(P[l][take], Y[l])
        print("  by season: " + ", ".join(f"{m} {say(diff(a[s == q], c[s == q], c[s == q], None, BLOCK, 95))}" for q, m in enumerate(("winter", "spring", "summer", "fall"))))
    if not TRY: json.dump(dict(take=take, ends=bool(why), leads=keep, mapped=move if take == "C" else {}), open("repair.json", "w"))


if __name__ == "__main__":
    if sys.argv[1] in ("count", "try"):
        if not TRY and os.path.exists(f"{HERE}/results/repair.txt"): raise SystemExit("it was counted already: results/repair.txt")
        b = io.StringIO()
        class Two:
            def write(self, s): b.write(s); sys.__stdout__.write(s)
            def flush(self): sys.__stdout__.flush()
        with contextlib.redirect_stdout(Two()): count()
        if not TRY: open(f"{HERE}/results/repair.txt", "w").write(b.getvalue())
    elif sys.argv[1] == "freeze":
        J = json.load(open("repair.json"))
        if J["ends"]: raise SystemExit("it ended: nothing is frozen")
        clim, truth = climate(final.T["any"], lat, lon, range(2000, 2015)), np.load("truth-today.npz")["any"]
        out = dict(take=J["take"], leads=J["leads"], correction={}, models=F["models"], mapped={})
        for l in J["leads"]:
            days, cols = there(l, "y", 2021, 2025), [learn.NAMES.index(n) for n in J["mapped"].get(str(l), [])]
            own, to = (quantiles(days, l, "y", cols), quantiles(there(l, "x", 2015, 2019), l, "x", cols)) if cols else (None, None)
            if cols: out["mapped"][l] = dict(names=J["mapped"][str(l)], own={f"{s}{r}": q.tolist() for (s, r), q in own.items()}, to={f"{s}{r}": q.tolist() for (s, r), q in to.items()})
            y = truth[np.array([(d - dt.date(2021, 1, 1)).days for d in days]) + l - 1].astype("f4")
            out["correction"][l] = F["correction"][str(l)] if J["take"] == "A" else fit_line([chances(l, raw(days, l, clim, cols, own, to))], y)
        out["code"] = {f: hashlib.sha256(open(f"{HERE}/{f}", "rb").read()).hexdigest() for f in ("repair.py", "today.py", "truth_today.py", "shifted.py", "final.py", "learn.py", "get.py", "inputs.py", "score.py", "names.txt")}
        json.dump(out, open(f"{HERE}/today-frozen.json", "w"), indent=1)
        print("frozen", out["take"], out["leads"], {l: np.round(v, 3).tolist() for l, v in out["correction"].items()})
