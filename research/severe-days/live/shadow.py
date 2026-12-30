"""The shadow run (paper/DESIGN.md, WINTER.md): works out each day's chances with the very programs that were counted, and keeps whether that went well. Nothing of it is in the app.
  shadow.py day DATA            today's 00 UTC run, and yesterday's once more from the start; DATA: the checked-out data branch. Not before START
  shadow.py try DATE ...        runs of March 1 to August 24, 2026, that were counted: whether they come out as in the count. Keeps nothing and prints no chance

What is kept goes by the forecast day (WINTER.md): before February 1, 2027, nothing. In February only a checksum. From March 1 on the chances too."""
import contextlib, datetime as dt, hashlib, io, json, lzma, os, shutil, sys, tempfile, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__)); CODE = os.path.dirname(HERE)
START, OPEN, SHUT = dt.date(2027, 2, 1), (dt.date(2027, 3, 1), dt.date(2027, 8, 31)), 8  # SHUT: from this UTC hour on a run that isn't there is missing, not late
VERSION = {"generatingProcessIdentifier": 107, "numberOfForecastsInEnsemble": 30}  # as in 2021, 2025 and 2026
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


def version(day):
    """Whether the ensemble still names itself as it did. A new version might not say so: NOAA's notices have to be read as well."""
    import eccodes as E
    u = f"https://noaa-gefs-pds.s3.amazonaws.com/gefs.{day:%Y%m%d}/00/atmos/pgrb2sp25/gep01.t00z.pgrb2s.0p25.f036"
    x = [l.split(":") for l in urllib.request.urlopen(u + ".idx", timeout=60).read().decode().split("\n") if l]
    k = next(i for i, r in enumerate(x) if r[3] == "TMP" and r[4] == "2 m above ground")
    g = E.codes_new_from_message(urllib.request.urlopen(urllib.request.Request(u, headers={"Range": f"bytes={x[k][1]}-{int(x[k + 1][1]) - 1}"}), timeout=60).read())
    return all(E.codes_get(g, q) == v for q, v in VERSION.items())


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


def seal(p):
    """A checksum of the chances to the millionth: the same on every machine, and nothing can be read from it."""
    import numpy as np
    return sha(np.round(p * 1e6).astype("<i4").tobytes())


def attempt(day, J):
    try: return chances(day, J)
    except Exception as e: return None, repr(e)[:200]


def daily(data, J, now):
    today = now.date()
    if today < START: raise SystemExit(f"not before {START}")
    os.makedirs(f"{data}/runs", exist_ok=True); os.makedirs(f"{data}/chances", exist_ok=True)
    at = lambda d: f"{data}/runs/{d}.json"
    ahead = lambda d, l: d + dt.timedelta(l - 1)
    kept = lambda d, l: ahead(d, l) >= START
    trouble = []
    # yesterday's once more, loaded again from the archive
    y = today - dt.timedelta(1)
    if y >= START and not (os.path.exists(at(y)) and "again" in json.load(open(at(y)))):
        p, more = attempt(y, J)
        if not os.path.exists(at(y)): trouble.append(f"Nothing was tried for the run of {y}: no job was started that day")
        r = json.load(open(at(y))) if os.path.exists(at(y)) else dict(run=str(y), complete=False)
        if p is None: r["again"] = dict(complete=False, why=more)
        else: r["again"] = dict(complete=True, broken=more, same={l: seal(v) == r["seal"][str(l)] for l, v in p.items() if str(l) in r["seal"]} if r["complete"] else None)
        if r["again"].get("same") and not all(r["again"]["same"].values()): trouble.append(f"{y} came out differently the second time: days {[l for l, s in r['again']['same'].items() if not s]}")
        json.dump(r, open(at(y), "w"), indent=1)
        print(f"{y} again: {'complete' if p else 'not complete'}, the same: {r['again'].get('same')}")
    r = json.load(open(at(today))) if os.path.exists(at(today)) else None
    if not (r and r["complete"]):
        tries = (r or {}).get("tries", 0) + 1
        p, more = attempt(today, J)
        made = dt.datetime.now(dt.timezone.utc)
        r = dict(run=str(today), complete=bool(p), tries=tries, made=f"{made:%Y-%m-%dT%H:%MZ}", **(dict(broken=more, seal={l: seal(v) for l, v in p.items() if kept(today, l)}) if p else dict(why=more)))
        if p:
            try: r["version"] = version(today)
            except Exception as e: r["version"] = None; print("the ensemble's version couldn't be read:", repr(e)[:100])
            if r["version"] is False: trouble.append("The ensemble names itself differently: has NOAA changed it? Then this comes down until it's counted again")
            late = {l: [round(float(x), 3) for x in v] for l, v in p.items() if OPEN[0] <= ahead(today, l) <= OPEN[1]}
            if late: json.dump(dict(run=str(today), days={l: str(ahead(today, l)) for l in late}, chances=late), open(f"{data}/chances/{today}.json", "w"), separators=(",", ":"))
        elif made.hour >= SHUT: trouble.append(f"The run of {today} is missing: {more}")
        json.dump(r, open(at(today), "w"), indent=1)
        print(f"{today}: {'complete, ' + str(more) + ' broken maps replaced' if p else 'not complete'}, try {tries}")
    for t in trouble: print(f"::error::{t}")
    return 1 if trouble else 0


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
    if what == "day": rest = [os.path.abspath(rest[0])]
    with tempfile.TemporaryDirectory() as at:
        J = ready(at)
        end = daily(rest[0], J, dt.datetime.now(dt.timezone.utc)) if what == "day" else tried(rest, J)
        os.chdir("/")
    sys.exit(end)
