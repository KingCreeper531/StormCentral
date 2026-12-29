"""Downloads for V's moments (RULE.md): `load.py <data> before|after|wind`. Amazon's open data 4 at a time, Iowa State one by one with a pause; what is there isn't asked again."""
import io, os, re, sys, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../cold-rain-lead"))
import numpy as np, pandas as pd
import get
F, what = sys.argv[1:3]
def looks():
    A = pd.concat([pd.read_pickle(f"{F}/over.pkl"), pd.read_pickle(f"{F}/more.pkl")], ignore_index=True)
    A = A[A.t.isin(A.t[A.case == "V"])]; A["west"] = A.lo < -106; return A
def level(F, t):
    """HRRR: how high 0 °C lies, and the ground, m above the sea."""
    t = pd.Timestamp(t); p = f"{F}/level/{t:%Y%m%d%H}.grib2"
    if os.path.exists(p): return
    base = f"https://noaa-hrrr-bdp-pds.s3.amazonaws.com/hrrr.{t:%Y%m%d}/conus/hrrr.t{t:%H}z.wrfsfcf00.grib2"
    idx = get.ask(base + ".idx").decode().strip().split("\n"); at = [int(x.split(":")[1]) for x in idx]; b = b""
    for name in (":HGT:0C isotherm", ":HGT:surface"):
        i = next(i for i, x in enumerate(idx) if name in x); b += get.ask(base, {"Range": f"bytes={at[i]}-{at[i + 1] - 1}"})
    open(p + ".part", "wb").write(b); os.replace(p + ".part", p)
def after(F, job):
    """The flashes of the hour after: four quarters as get.glm has them, kept as one file each."""
    t, west = job
    for k in (15, 30, 45, 60): get.glm(F, (pd.Timestamp(t) + pd.Timedelta(minutes=k), west))
if __name__ == "__main__":
    A = looks()
    if what == "before":
        os.makedirs(f"{F}/level", exist_ok=True); V = A[A.case != "X"]
        get.many(level, F, sorted({f"{t.round('h')}" for t in V.t})); get.many(get.glm, F, sorted({(f"{t}", bool(w)) for t, w in zip(V.t, V.west)}))
    if what == "after": get.many(after, F, [tuple(x) for x in __import__("json").load(open(f"{F}/after-needed.json"))])
    if what == "wind":
        import json; W = json.load(open(f"{F}/wind-needed.json")); W.update({t: [] for t, _ in json.load(open(f"{F}/after-needed.json")) if t not in W}); os.makedirs(f"{F}/wind", exist_ok=True); os.makedirs(f"{F}/lsr", exist_ok=True)
        for t, st in sorted(W.items()):
            a = pd.Timestamp(t); p, q = f"{F}/wind/{a:%Y%m%d%H%M}.csv", f"{F}/lsr/{a:%Y%m%d%H%M}.json"
            if not os.path.exists(p):
                out = []
                for k in range(0, len(st), 200):
                    x = get.ask(f"{get.IEM}/cgi-bin/request/asos.py?data=metar" + "".join(f"&station={s}" for s in st[k:k + 200]) + f"&sts={a - pd.Timedelta(minutes=80):%Y-%m-%dT%H:%M}Z&ets={a + pd.Timedelta(minutes=130):%Y-%m-%dT%H:%M}Z&tz=Etc/UTC&format=onlycomma&latlon=no&missing=empty&report_type=3&report_type=4").decode()
                    out.append(x if not out else x.split("\n", 1)[1]); time.sleep(6)
                open(p, "w").write("".join(out))
            if not os.path.exists(q): b = get.ask(f"{get.IEM}/geojson/lsr.geojson?sts={a - pd.Timedelta(minutes=60):%Y%m%d%H%M}&ets={a + pd.Timedelta(minutes=60):%Y%m%d%H%M}"); open(q, "wb").write(b); time.sleep(3)
    print(what, "done", flush=True)
