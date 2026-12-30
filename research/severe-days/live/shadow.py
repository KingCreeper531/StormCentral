"""The shadow run (paper/DESIGN.md, WINTER.md): works out each day's chances with the very programs that were counted, and keeps whether that went well. Nothing of it is in the app.
  shadow.py day DATA            today's 00 UTC run, and those of the days before once more from the start; DATA: the checked-out data branch. Not before START
  shadow.py clean DATA          how many clean days in a row, by the rules of WINTER.md
  shadow.py try DATE ...        runs of March 1 to August 24, 2026, that were counted: whether they come out as in the count. Keeps nothing and prints no chance

What is kept goes by the forecast day (WINTER.md): before February 1, 2027, nothing. In February only a checksum. From March 1 on the chances too."""
import contextlib, datetime as dt, hashlib, io, json, lzma, os, shutil, sys, tempfile, urllib.error, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__)); CODE = os.path.dirname(HERE)
START, OPEN, SHUT = dt.date(2027, 2, 1), (dt.date(2027, 3, 1), dt.date(2027, 8, 31)), 8  # SHUT: from this UTC hour on a run that isn't there is missing, not late
VERSION = {"generatingProcessIdentifier": 107, "numberOfForecastsInEnsemble": 30}  # as in 2021, 2025 and 2026
BACK = 10  # days: a run that couldn't be worked out a second time is tried for as long
LEADS = [2, 3, 4, 5, 6, 7]
sha = lambda b: hashlib.sha256(b).hexdigest()


def ready(at):
    """The models and the truth's grid as they were frozen, in a folder of its own. Stops when anything differs."""
    J, F = (json.load(open(f"{CODE}/{f}")) for f in ("today-frozen.json", "frozen.json"))
    for f, s in J["code"].items():
        if sha(open(f"{CODE}/{f}", "rb").read()) != s: raise SystemExit(f"{f} isn't the program that was frozen")
    os.makedirs(f"{at}/m")
    for f in os.listdir(f"{HERE}/models"):
        b = lzma.decompress(open(f"{HERE}/models/{f}", "rb").read())
        if sha(b) != F["models"][f[:-3]]: raise SystemExit(f"the model {f} isn't the frozen one")
        open(f"{at}/m/{f[:-3]}", "wb").write(b)
    if sha(open(f"{HERE}/truth.npz", "rb").read()) != F["truth"]: raise SystemExit("truth.npz isn't the frozen one")
    shutil.copy(f"{HERE}/truth.npz", at)
    os.chdir(at); sys.path.insert(0, CODE); sys.argv = [sys.argv[0], "shadow"]  # the counted programs read their data from the folder they run in
    return J


def ask(url, headers={}):
    return urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=60).read()


def fields(day):
    """Which fields each kind of file holds: names, levels and hours, nothing of the weather."""
    at = f"https://noaa-gefs-pds.s3.amazonaws.com/gefs.{day:%Y%m%d}/00/atmos/"
    out = {}
    for k, f in (("s", "pgrb2sp25/gep01.t00z.pgrb2s.0p25.f036"), ("a", "pgrb2ap5/gep01.t00z.pgrb2a.0p50.f036"), ("b", "pgrb2bp5/gep01.t00z.pgrb2b.0p50.f036")):
        out[k] = sorted(":".join(l.split(":")[3:6]) for l in ask(at + f + ".idx").decode().split("\n") if l)
    return out


def version(day):
    """What about the ensemble isn't as it was, in words; empty when all is. The list of fields is that of December 29, 2026 (fields.json), and the same since December 19, 2025; before that only cloud water had another name (CLWMR)."""
    import eccodes as E
    u = f"https://noaa-gefs-pds.s3.amazonaws.com/gefs.{day:%Y%m%d}/00/atmos/pgrb2sp25/gep01.t00z.pgrb2s.0p25.f036"
    x = [l.split(":") for l in ask(u + ".idx").decode().split("\n") if l]
    k = next(i for i, r in enumerate(x) if r[3] == "TMP" and r[4] == "2 m above ground")
    g = E.codes_new_from_message(ask(u, {"Range": f"bytes={x[k][1]}-{int(x[k + 1][1]) - 1}"}))
    was, now = json.load(open(f"{HERE}/fields.json")), fields(day)
    out = [f"{q} is {E.codes_get(g, q)}, not {v}" for q, v in VERSION.items() if E.codes_get(g, q) != v]
    for f, n in (("s", "quarter-degree"), ("a", "half-degree a"), ("b", "half-degree b")):
        gone, new = sorted(set(was[f]) - set(now[f])), sorted(set(now[f]) - set(was[f]))
        if gone or new: out.append(f"in the {n} files {len(gone)} fields are gone ({', '.join(gone[:3])}) and {len(new)} new ({', '.join(new[:3])})")
    return out


def chances(day, J):
    """{day ahead: a chance for each point}, how many broken maps were replaced; or None and why"""
    import numpy as np, final, repair, today
    from learn import lat, lon
    from score import climate
    folder = tempfile.mkdtemp(dir=".")
    said = io.StringIO()
    with contextlib.redirect_stdout(said): today.part(0, 1, np.load("truth.npz")["on"], [day], folder)
    said = said.getvalue().strip()
    if any(not os.path.exists(f"{folder}/{day:%Y%m%d}_{l}.npy") for l in LEADS): return None, said[-200:]
    clim, out, was = climate(final.T["any"], lat, lon, range(2000, 2015)), {}, repair.FOLDER
    repair.FOLDER = folder
    for l in J["leads"]:
        m, cols, own, to = J["mapped"].get(str(l)), [], None, None
        if m:
            cols = [repair.learn.NAMES.index(n) for n in m["names"]]
            own, to = ({(int(k[0]), int(k[1])): np.array(v) for k, v in m[x].items()} for x in ("own", "to"))
        out[l] = final.line(J["correction"][str(l)], [repair.chances(l, repair.raw([day], l, clim, cols, own, to))])[0]
    repair.FOLDER = was
    shutil.rmtree(folder)
    return out, int(said.split("broken maps ")[1].split()[0])


def whole(p):
    """The chances in millionths, as whole numbers: what is kept, and what the checksum is made of."""
    import numpy as np
    return np.round(np.asarray(p) * 1e6).astype("<i4")


def seal(p):
    """A checksum of the chances to the millionth: the same on every machine, and nothing can be read from it."""
    return sha(whole(p).tobytes())


def attempt(day, J):
    try: return chances(day, J)
    except Exception as e: return None, repr(e)[:200]


def there(day):
    """Whether NOAA's archive has the run: False only when it answers that a file isn't there. True, or None when it doesn't answer, is ours."""
    try:
        for m in ("gec00", "gep01", "gep02", "gep03", "gep04"):
            for p in ("pgrb2sp25/{}.t00z.pgrb2s.0p25", "pgrb2ap5/{}.t00z.pgrb2a.0p50", "pgrb2bp5/{}.t00z.pgrb2b.0p50"):
                for h in range(42, 181, 6):
                    if h % 24 != 12: ask(f"https://noaa-gefs-pds.s3.amazonaws.com/gefs.{day:%Y%m%d}/00/atmos/{p.format(m)}.f{h:03}.idx")
        return True
    except urllib.error.HTTPError as e: return False if e.code == 404 else None
    except Exception: return None


def again(r, day, J):
    """The run once more from the start. If it differs a third time, as two checksums alone don't say which of them was wrong."""
    p, more = attempt(day, J)
    if p is None: return dict(complete=False, why=more, archive=there(day)), None
    if not r["complete"]: return dict(complete=True, broken=more, same=None), None
    second = {str(l): seal(v) for l, v in p.items() if str(l) in r["seal"]}
    out = dict(complete=True, broken=more, same={l: s == r["seal"][l] for l, s in second.items()})
    other = [l for l, s in out["same"].items() if not s]
    if not other: return out, None
    q, _ = attempt(day, J)
    if q is None: out["third"] = None; told = "the third time couldn't be worked out"
    else:
        third = {l: seal(q[int(l)]) for l in other}
        out["third"] = {l: "as the first" if third[l] == r["seal"][l] else "as the second" if third[l] == second[l] else "like neither" for l in other}
        out["apart"] = {l: int(abs(whole(p[int(l)]) - whole(q[int(l)])).max()) for l in other}  # second and third, millionths
        told = f"the third time: {out['third']}, at most {max(out['apart'].values())} millionths from the second"
    return out, f"{day} came out differently the second time, days {', '.join(other)}; {told}"


def daily(data, J, now):
    today = now.date()
    if today < START: raise SystemExit(f"not before {START}")
    for f in ("runs", "chances"): os.makedirs(f"{data}/{f}", exist_ok=True)
    at = lambda d: f"{data}/runs/{d}.json"
    ahead = lambda d, l: d + dt.timedelta(l - 1)
    def read(d):
        if not os.path.exists(at(d)): return None
        with open(at(d)) as f: return json.load(f)
    def write(d, r):
        with open(at(d), "w") as f: json.dump(r, f, indent=1)
    trouble, days = [], sorted(dt.date.fromisoformat(f[:10]) for f in os.listdir(f"{data}/runs"))
    # every day since the last one with a file on which nothing was started
    d = days[-1] + dt.timedelta(1) if days else today
    while d < today:
        write(d, dict(run=str(d), complete=False, tries=0, why="no job was started that day"))
        trouble.append(f"{d}: no job was started")
        d += dt.timedelta(1)
    # today's first: the others can wait
    r = read(today)
    if not (r and r["complete"]):
        tries = (r or {}).get("tries", 0) + 1
        p, more = attempt(today, J)
        made = dt.datetime.now(dt.timezone.utc)
        r = dict(run=str(today), complete=bool(p), tries=tries, made=f"{made:%Y-%m-%dT%H:%MZ}", **(dict(broken=more, seal={str(l): seal(v) for l, v in p.items() if ahead(today, l) >= START}) if p else dict(why=more)))
        if p:
            try: r["version"] = version(today)
            except Exception as e: r["version"] = None; print("what the ensemble says of itself couldn't be read:", repr(e)[:100])
            if r["version"]: trouble.append(f"The ensemble isn't as it was: {'; '.join(r['version'])}. Has NOAA changed it? Then this comes down until it's counted again")
            late = {str(l): whole(v).tolist() for l, v in p.items() if OPEN[0] <= ahead(today, l) <= OPEN[1]}
            if late:
                with open(f"{data}/chances/{today}.json", "w") as f: json.dump(dict(run=str(today), unit="millionths", days={l: str(ahead(today, int(l))) for l in late}, chances=late), f, separators=(",", ":"))
        elif made.hour >= SHUT: trouble.append(f"The run of {today} is missing: {more}")
        write(today, r)
        print(f"{today}: {'complete, ' + str(more) + ' broken maps replaced' if p else 'not complete'}, try {tries}")
    # and those of the days before that haven't been worked out a second time yet
    for k in range(BACK, 0, -1):
        d = today - dt.timedelta(k)
        r = read(d)
        if r is None or r.get("again", {}).get("complete"): continue
        r["again"], said = again(r, d, J)
        if said: trouble.append(said)
        if not r["again"]["complete"] and dt.datetime.now(dt.timezone.utc).hour >= SHUT: trouble.append(f"{d} still couldn't be worked out a second time: {r['again']['why']}")
        write(d, r)
        print(f"{d} again: {'complete' if r['again']['complete'] else 'not complete'}, the same: {r['again'].get('same')}")
    for t in trouble: print(f"::error::{t}")
    return 1 if trouble else 0


def clean(data):
    """The 28 clean days of WINTER.md, always the last 28: a day is clean when it was complete and came out the same the second time. One that NOAA's archive doesn't have the next day either is allowed,
    of those that were ours or came late at most two, and at least 24 have to be clean, whatever the reason for the others."""
    kinds, files = [], sorted(os.listdir(f"{data}/runs"))
    for f in files:
        with open(f"{data}/runs/{f}") as g: r = json.load(g)
        a = r.get("again", {})
        if a.get("complete"): kind = "ours or late" if not r["complete"] else "clean" if all(a["same"].values()) else "DIFFERENT"
        elif f == files[-1]: continue  # its second time comes tomorrow
        elif r["complete"]: kind = "without its second time"
        else: kind = "not in the archive" if a.get("archive") is False else "ours or late"
        kinds.append((r["run"], kind))
    last = kinds[-28:]
    n = lambda k: sum(x == k for _, x in last)
    whole_row = all((dt.date.fromisoformat(b[0]) - dt.date.fromisoformat(a[0])).days == 1 for a, b in zip(last, last[1:]))
    good = len(last) == 28 and whole_row and not n("DIFFERENT") and not n("without its second time") and n("ours or late") <= 2 and n("clean") >= 24
    print(f"the last {len(last)} days" + (f", {last[0][0]} to {last[-1][0]}" if last else "") + f": {n('clean')} clean (at least 24 of 28), {n('ours or late')} ours or late (at most 2), {n('not in the archive')} not in the archive, {n('without its second time')} without a second time, {n('DIFFERENT')} different: {'ENOUGH' if good else 'not enough'}")
    for d, k in kinds:
        if k != "clean": print(f"  {d} {k}")
    return 0 if good else 1


def tried(dates, J):
    C, bad = json.load(open(f"{HERE}/counted.json")), 0
    for d in map(dt.date.fromisoformat, dates):
        if not dt.date(2026, 3, 1) <= d <= dt.date(2026, 8, 24): raise SystemExit("only runs of March 1 to August 24, 2026 (WINTER.md)")
        if str(d) not in C: raise SystemExit(f"no checksum of the count for {d}; there are {', '.join(C)}")
        p, more = attempt(d, J)
        same = {l: seal(v) == C[str(d)][str(l)] for l, v in p.items()} if p else None
        bad += not (same and all(same.values()))
        print(f"{d}: {'complete' if p else 'not complete, ' + str(more)}; as in the count: {same}", flush=True)
    return 1 if bad else 0


if __name__ == "__main__":
    what, rest = sys.argv[1], sys.argv[2:]
    if what == "clean": sys.exit(clean(rest[0]))
    if what == "day": rest = [os.path.abspath(rest[0])]
    with tempfile.TemporaryDirectory() as at:
        J = ready(at)
        end = daily(rest[0], J, dt.datetime.now(dt.timezone.utc)) if what == "day" else tried(rest, J)
        os.chdir("/")
    sys.exit(end)
