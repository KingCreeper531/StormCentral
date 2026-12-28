#!/usr/bin/env python3
"""
A stop for days to come: have NOAA's files changed since the models were taught? If so, no chances are given.

  python guard.py headers <taught.json> <list of taught days> [how many]      what the files said about themselves on the taught days
  python guard.py values  <taught.json> <tables> <list of taught days>        where the values of a day lay on the taught days
  python guard.py files   <taught.json> <day> [probsevere]                    only what the files say; needs no tables and shows nothing of the weather
  python guard.py check   <taught.json> <tables> <day> [probsevere]           says what is wrong; ends with 0 (fine) or 3 (stop)
  python guard.py score   <taught.json> <models> <fields> <tables> <day> <out folder>   check, and score.py's chances only if all is fine

The folder env (surroundings.py) lies beside the tables, as score.py wants it. No truth is read.
Three kinds of answer: STOP (changed, or too much is missing; a person has to look), GAP (told, the day goes on), and nothing.
KEEP=<folder>: the numbers of the days are kept there for the check over 28 days; without it that check doesn't run.
LOOKED="who, when, why": lets a stop by the values alone pass after somebody has looked. A stop by the files can't be waved through.
What the files say: HRRR's index (which fields, in which order, how many) and the heads of the fields used; MRMS's heads; ProbSevere's name,
version and list of numbers. What the values say: README-GUARD.md.
"""
import datetime as dt
import gzip, hashlib, json, os, struct, sys

import eccodes as ec
import numpy as np
import pandas as pd
import pyarrow.parquet as pq

import fields as F
import grids
import surroundings as U

STEPS, MANY_GONE, FEW_GONE, AIR = 381, 0.2, 0.02, 0.8
HEAD = ("discipline", "centre", "subCentre", "tablesVersion", "localTablesVersion", "productionStatusOfProcessedData", "typeOfGeneratingProcess", "backgroundProcess", "generatingProcessIdentifier", "parameterCategory", "parameterNumber", "typeOfFirstFixedSurface", "Ni", "Nj", "latitudeOfFirstGridPointInDegrees", "longitudeOfFirstGridPointInDegrees", "gridDefinitionTemplateNumber", "shapeOfTheEarth", "scanningMode")
LAMBERT = ("DxInMetres", "DyInMetres", "LoVInDegrees", "Latin1InDegrees", "Latin2InDegrees")
short = lambda x: hashlib.sha256(json.dumps(x, sort_keys=True).encode()).hexdigest()[:12]


def head(message, names):
    g = ec.codes_new_from_message(message)
    try:
        return [str(ec.codes_get(g, n)) if ec.codes_is_defined(g, n) else "none" for n in names]
    finally:
        ec.codes_release(g)


def air_index(key):
    """How the file's index looks: every field, level and hour in order; and what is there of the fields used."""
    r = grids.get(f"{U.BUCKET}/{key}.idx")
    if r is None:
        return None
    ix = [x.split(":") for x in r.text.strip().split("\n")]
    at = {n: next((i for i, q in enumerate(ix) if q[3] == a and q[4].startswith(l)), None) for n, (a, l) in U.WANT.items()}
    return dict(count=len(ix), all=short([q[3:6] for q in ix]), used={n: None if i is None else ":".join(ix[i][3:6]) for n, i in at.items()}), ix, at


def air_heads(key, ix, at):
    out = {}
    for n, i in at.items():
        if i is not None:
            end = str(int(ix[i + 1][1]) - 1) if i + 1 < len(ix) else ""
            b = grids.S.get(f"{U.BUCKET}/{key}", headers={"Range": f"bytes={ix[i][1]}-{end}"}, timeout=60).content
            out[n] = head(b, HEAD + LAMBERT)
    return out


def radar_head(key):
    g = gzip.decompress(grids.get(f"{grids.BUCKET}/{key}").content)
    i, s = 16, {}
    while g[i : i + 4] != b"7777":
        n = struct.unpack(">I", g[i : i + 4])[0]
        s[g[i + 4]] = g[i : i + n]
        i += n
    e, d = struct.unpack(">HH", s[5][15:19])
    return head(g, HEAD) + [str(struct.unpack(">H", s[5][9:11])[0]), str(e), str(d)]


def storms_head(key):
    j = json.loads(grids.get(f"{grids.BUCKET}/{key}").content)
    f = j["features"][0] if j["features"] else None
    return dict(product=j.get("product"), source=j.get("source"), numbers=sorted(f["properties"]) if f else None, models={k: sorted(v) for k, v in sorted(f["models"].items())} if f else None)


def spread(x, n):
    return [x[i] for i in sorted({round(i) for i in np.linspace(0, len(x) - 1, n)})] if x else []


def looks(day, radar=4, air=3, storms=False):
    """What the day's files say about themselves. Only files of the day's own 12 to 12 UTC."""
    b = dt.datetime.fromisoformat(day + "T12:00+00:00").timestamp()
    days = [dt.datetime.fromtimestamp(b + k, dt.timezone.utc).strftime("%Y%m%d") for k in (0, 86399)]
    mine = lambda prefix: [x[2] for d in days for x in grids.listing(prefix.format(d)) if b <= x[0] < b + 86400]
    out = {"air": [], "heads": [], "radar": {}, "storms": [], "gone": []}
    runs = [k for _, t, k in U.run_files(day) if b - 4 * 3600 <= t < b + 86400]
    full = set(spread(runs, air))
    for k in runs:
        q = air_index(k)
        if q is None:
            out["gone"].append(k)
            continue
        out["air"].append(q[0])
        if k in full:
            out["heads"].append(air_heads(k, *q[1:]))
    out["runs"] = len(runs)
    for f, p in F.FIELDS.items():
        k = mine(f"CONUS/{p}/{{}}/")
        out["radar"][f] = dict(files=len(k), heads=[radar_head(x) for x in spread(k, radar)])
    if storms:
        k = mine("ProbSevere/{}/MRMS_PROBSEVERE_")
        out["storms"] = dict(files=len(k), heads=[storms_head(x) for x in spread(k, radar)])
    return out


def words(l):
    """The looks of a day as a set of short texts that can be compared."""
    o = {f"HRRR's index: {a['count']} fields, {a['all']}" for a in l["air"]}
    o |= {f"HRRR {n}: {v}" for a in l["air"] for n, v in a["used"].items()}
    o |= {f"HRRR's head of {n}: {' '.join(v)}" for h in l["heads"] for n, v in h.items()}
    o |= {f"MRMS's head of {f}: {' '.join(v)}" for f, q in l["radar"].items() for v in q["heads"]}
    if l["storms"]:
        o |= {f"ProbSevere: {h['product']}, {h['source']}" for h in l["storms"]["heads"]}
        o |= {f"ProbSevere's {k}: {short(h[k])}" for h in l["storms"]["heads"] for k in ("numbers", "models") if h[k]}
    return o


# --- what the values say -------------------------------------------------------------------------------------------------------

RADAR = ("lls_max3", "ll_top", "ll_n4", "mls_max3", "ml_top", "ref_max12", "vil_max12", "et18_max12", "mesh_max12", "sm_8", "u", "v")
AIRS = ("e_mlcape", "e_mlcin", "e_cape3", "e_sbcape", "e_mucape", "e_srh1", "e_srh3", "e_us", "e_vs", "e_t2", "e_td2", "e_pwat", "e_u10", "e_v10", "e_uh25_top", "e_uh02_top", "e_refc", "e_sh1", "e_sh6", "e_lcl", "e_stp_avg", "_age")
ENOUGH, PLENTY, SOME, WINDOW, LEAST = 3000, 15000, 100, 28, 6
# Places a day for the day's own check, and for the window (quiet days scatter); places for a number that only looks at a part;
# days of a window, and how many of them must have been read.


def numbers(tables, day, change=None):
    """A few numbers about the day's places: where the middle and the upper end lie, and how the numbers go together."""
    t = pq.read_table(f"{tables}/{day}.parquet", columns=[*RADAR, "_seen", "_t"]).to_pandas()
    e = f"{os.path.dirname(os.path.abspath(tables))}/env/{day}.parquet"
    have = [c for c in AIRS if c in pq.read_schema(e).names] if os.path.exists(e) else []
    e = (pq.read_table(e, columns=have).to_pandas() if have else pd.DataFrame(index=t.index)).reindex(columns=list(AIRS)).astype(float)
    if change:
        t, e = change(t, e)
    meta = pq.read_schema(f"{tables}/{day}.parquet").metadata
    out = {"rows": len(t), "steps": float(meta[b"there"]), "seen": float(meta[b"seen"]), "air": float(e.e_t2.notna().mean()) if len(t) else 1.0}
    if len(t) < ENOUGH:
        return out
    q = lambda x, p: float(np.nanpercentile(x, p)) if np.isfinite(x).sum() >= SOME else np.nan
    root = lambda x: np.sqrt(np.clip(x, 0, None))
    out |= {f"{c} 50": q(t[c], 50) for c in ("lls_max3", "ll_top", "mls_max3", "ml_top", "ref_max12", "vil_max12", "et18_max12")}
    out |= {"lls_max3 99": q(t.lls_max3, 99), "mls_max3 99": q(t.mls_max3, 99), "ref_max12 99": q(t.ref_max12, 99), "hail share": float((t.mesh_max12 > 1).mean())}
    out |= {"top to smooth": q(t.ll_top / t.lls_max3, 50), "size to smooth": q(root(t.ll_n4) / t.lls_max3, 50), "mid top to smooth": q(t.ml_top / t.mls_max3.clip(lower=0.5), 50)}
    out |= {"vil at 50 dBZ": q(t.vil_max12[t.ref_max12.between(48, 52)], 50), "tops at 50 dBZ": q(t.et18_max12[t.ref_max12.between(48, 52)], 50), "scan's delay": q(t._seen - t._t, 50), "motion": q(np.hypot(t.u, t.v) * 1000, 50)}
    if out["air"] >= AIR:
        out |= {f"{c} 50": q(e[c], 50) for c in ("e_t2", "e_td2", "e_pwat", "e_lcl", "e_sh1", "e_sh6", "e_srh1", "e_srh3", "_age")}
        out |= {"e_sbcape 90": float(root(q(e.e_sbcape, 90))), "e_cape3 90": float(root(q(e.e_cape3, 90))), "e_mlcin 10": q(e.e_mlcin, 10), "uh25 share": float((e.e_uh25_top > 10).mean()), "model rain share": float((e.e_refc > 30).mean())}
        out |= {"srh1 to srh3": q((e.e_srh1 / e.e_srh3)[e.e_srh3 > 50], 50), "sh1 to sh6": q((e.e_sh1 / e.e_sh6)[e.e_sh6 > 5], 50), "ml to mu cape": q((e.e_mlcape / e.e_mucape)[e.e_mucape > 200], 50), "motion to the model's": q(np.hypot(t.u, t.v)[np.hypot(e.e_us, e.e_vs) > 5] * 1000 / np.hypot(e.e_us, e.e_vs)[np.hypot(e.e_us, e.e_vs) > 5], 50), "wind at 10 m": q(np.hypot(e.e_u10, e.e_v10), 50)}
    return {k: (None if isinstance(v, float) and v != v else v) for k, v in out.items()}


when = lambda d: dt.date.fromisoformat(d)


def season(days):
    a = np.array([2 * np.pi * when(d).timetuple().tm_yday / 365.25 for d in days])
    return np.stack([np.ones(len(a)), np.cos(a), np.sin(a)], 1)


def windows(days, z):  # z: empty on days without PLENTY of places
    """The middle of every run of WINDOW days that holds enough days read."""
    o = np.array([when(d).toordinal() for d in days])
    return [float(np.nanmedian(z[(o > k - WINDOW) & (o <= k)])) for k in o if np.isfinite(z[(o > k - WINDOW) & (o <= k)]).sum() >= LEAST]


def teach(N, days):
    """Per number: its middle by season, its usual width, and the farthest a day and a window ever lay from it, in widths."""
    names, out = sorted({k for d in days for k in N[d]} - {"rows", "steps", "seen", "air"}), {}
    for c in names:
        v = np.array([np.nan if N[d].get(c) is None else N[d][c] for d in days], float)
        ok = np.isfinite(v)
        if ok.sum() < 100:
            continue
        x, w = season(days), np.ones(len(v))
        for _ in range(10):  # a line through the year that a few odd days don't pull along
            b = np.linalg.lstsq(x[ok] * w[ok, None], v[ok] * w[ok], rcond=None)[0]
            r = v - x @ b
            s = 1.4826 * np.nanmedian(abs(r)) + 1e-6
            w = 1 / np.sqrt(np.maximum(1, abs(r) / (1.5 * s)))
            w[~ok] = 0
        z = r / s
        g = windows(days, np.where([N[d]["rows"] >= PLENTY for d in days], z, np.nan)) or [0.0]
        out[c] = dict(line=[float(i) for i in b], width=float(s), day=[float(np.nanmin(z)), float(np.nanmax(z))], window=[min(g), max(g)])
    return out


def far(t, day, v):
    return float((v - season([day])[0] @ np.array(t["line"])) / t["width"])


# So much of half the taught width a number may lie farther out than on any taught day: the weather's own ones, those below, and those over a window.
ROOM, ROOM_TOGETHER, ROOM_WINDOW = 1.0, 0.5, 0.75
# How numbers go together hangs on NOAA's way of making them far more than on the weather. Only these are followed over a window.
TOGETHER = ("top to smooth", "size to smooth", "mid top to smooth", "vil at 50 dBZ", "tops at 50 dBZ", "srh1 to srh3", "sh1 to sh6", "ml to mu cape")


def judge(T, tables, day, before={}, change=None, N=None):
    """→ (stops, gaps, the numbers). before: the numbers of earlier days to come, for the window."""
    N = N or numbers(tables, day, change)
    stops, gaps = [], []
    gone = 1 - N["steps"]
    if gone > MANY_GONE:
        stops.append("more than a fifth of the radar scans are missing or can't be read")
    elif gone > FEW_GONE:
        gaps.append(f"{100 * gone:.0f} of 100 radar scans missing")
    if N["rows"] and N["air"] < AIR:
        stops.append("the hourly air is missing for more than a fifth of the places")
    elif N["rows"] and N["air"] < 0.98:
        gaps.append("the hourly air is missing for some places")
    if N["rows"] < ENOUGH:
        return stops, gaps + ["too few places to check their values"], N
    out = lambda z, lim, room: abs(z - sum(lim) / 2) > (1 + room) * (lim[1] - lim[0]) / 2
    o = when(day).toordinal()
    near = {d: n for d, n in before.items() if o - WINDOW < when(d).toordinal() < o} | {day: N}
    for c, t in T["values"].items():
        z = {d: far(t, d, n[c]) for d, n in near.items() if n.get(c) is not None}
        if day not in z:
            if N["air"] >= AIR or not c.startswith("e_"):
                gaps.append(f"{c} can't be worked out")
            continue
        if out(z[day], t["day"], ROOM_TOGETHER if c in TOGETHER else ROOM):
            stops.append(f"{c}: farther out than on any taught day")
            continue
        z = [v for d, v in z.items() if near[d]["rows"] >= PLENTY]
        if c in TOGETHER and N["rows"] >= PLENTY and len(z) >= LEAST and out(float(np.median(z)), t["window"], ROOM_WINDOW):
            stops.append(f"{c}: the last {WINDOW} days together lie farther out than any taught ones")
    return stops, gaps, N


def changed(T, l):
    """What the files say now and never said on the taught days since T["since"]."""
    stops, gaps = [], []
    for x in sorted(words(l) - set(T["words"])):
        a, order = x.split(": ")[0], x.split(", ")[0]
        if x.startswith("HRRR's index") and any(k.startswith(order + ",") for k in T["words"]):
            gaps.append("HRRR's fields stand in another order than on the taught days")
        else:
            stops.append(f"{a} isn't as on the taught days")
    if l["runs"] < 28 * AIR or len(l["gone"]) > 28 * (1 - AIR):
        stops.append("more than a fifth of the HRRR runs are missing")
    elif l["runs"] < 28 or l["gone"]:
        gaps.append(f"{28 - l['runs'] + len(l['gone'])} of 28 HRRR runs missing")
    for f, q in [*l["radar"].items(), *([("ProbSevere", l["storms"])] if l["storms"] else [])]:
        if q["files"] < 720 * (1 - MANY_GONE):
            stops.append(f"{f}: more than a fifth of the files are missing")
        elif q["files"] < 720 * (1 - FEW_GONE):
            gaps.append(f"{f}: {720 - q['files']} of 720 files missing")
    return stops, gaps


def check(T, tables, day, storms=False, keep=None):
    """keep: a folder for the numbers of the days to come. They say something about the weather, so nobody reads them before the count."""
    l = looks(day, storms=storms)
    a, b = changed(T, l)
    before = {f[:10]: json.load(open(f"{keep}/{f}")) for f in os.listdir(keep) if f.endswith(".json")} if keep and os.path.isdir(keep) else {}
    c, d, N = judge(T, tables, day, {k: v for k, v in before.items() if k < day})
    if keep:
        os.makedirs(keep, exist_ok=True)
        json.dump(N, open(f"{keep}/{day}.json", "w"))
    return sorted(set(a)), sorted(set(c)), sorted(set(b + d))


if __name__ == "__main__":
    what, taught = sys.argv[1:3]
    T = json.load(open(taught)) if os.path.exists(taught) else {}
    if what == "headers":
        from concurrent.futures import ThreadPoolExecutor

        days, seen = sorted(open(sys.argv[3]).read().split()), {}
        with ThreadPoolExecutor(6) as ex:
            for d, l in zip(days, ex.map(lambda d: looks(d, radar=2, air=2, storms=True), days)):
                for x in words(l):
                    seen.setdefault(x, []).append(d)
        T["words"], T["since"] = {k: [len(v), v[0], v[-1]] for k, v in sorted(seen.items())}, days[0]
        json.dump(T, open(taught, "w"), indent=1)
        print(len(days), "days,", len(seen), "different things said")
    elif what == "values":
        tables, days = sys.argv[3], sorted(open(sys.argv[4]).read().split())
        T["values"] = teach({d: numbers(tables, d) for d in days}, days)
        json.dump(T, open(taught, "w"), indent=1)
        print(len(days), "days,", len(T["values"]), "numbers")
    elif what == "files":
        day = sys.argv[3]
        stops, gaps = changed(T, looks(day, storms="probsevere" in sys.argv))
        for k, x in [*(("GAP", x) for x in gaps), *(("STOP", x) for x in stops)]:
            print(f"{day} {k} {x}")
        print(f"{day}: {'CHANGED or missing' if stops else 'the files are as on the taught days'}")
        sys.exit(3 if stops else 0)
    else:
        tables, day = (sys.argv[3], sys.argv[4]) if what == "check" else (sys.argv[5], sys.argv[6])
        files, values, gaps = check(T, tables, day, storms="probsevere" in sys.argv, keep=os.environ.get("KEEP"))
        if values and not files and os.environ.get("LOOKED"):  # somebody looked: the files are the same, it was the weather
            gaps += [f"{x} (looked at: {os.environ['LOOKED']})" for x in values]
            values = []
        stops = files + values
        for x in gaps:
            print(f"{day} GAP {x}")
        for x in stops:
            print(f"{day} STOP {x}")
        if stops:
            print(f"{day}: no chances. Somebody has to look at it (README-GUARD.md).")
            sys.exit(3)
        print(f"{day}: as on the taught days")
        if what == "score":
            import subprocess, tempfile

            with tempfile.NamedTemporaryFile("w", suffix=".txt") as f:  # score.py itself, unchanged
                f.write(day + "\n")
                f.flush()
                sys.exit(subprocess.run([sys.executable, "-W", "ignore", os.path.join(os.path.dirname(os.path.abspath(__file__)), "score.py"), sys.argv[3], sys.argv[4], tables, f.name, sys.argv[7]]).returncode)
