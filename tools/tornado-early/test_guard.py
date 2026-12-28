#!/usr/bin/env python3
"""
Are wrong versions caught? With real files of other versions, and with made-up ones.   python test_guard.py <tables of some taught days> <scratch folder>

Real: HRRR's version 3 (October 2020), ProbSevere 2 (April 2025), and a sample of RRFS, the planned successor of HRRR. All days are taught ones.
"""
import copy, json, os, subprocess, sys

import eccodes as ec
import numpy as np

import grids
import guard as G

HERE, tables, scratch = os.path.dirname(os.path.abspath(__file__)), sys.argv[1], sys.argv[2]
T = json.load(open(f"{HERE}/guard-taught.json"))
OLD, BEFORE, NOW = "2020-10-16", "2025-04-02", "2025-11-24"
bad = 0


def case(name, stops, wanted):
    global bad
    ok = bool(stops) == wanted if isinstance(wanted, bool) else any(wanted in s for s in stops)
    bad += not ok
    print("good" if ok else "WRONG", "|", name, "|", "; ".join(stops[:3]) + (f" and {len(stops) - 3} more" if len(stops) > 3 else "") or "no stop", flush=True)


# --- real files
now = G.looks(NOW, storms=True)
case(f"{NOW}, as taught, with ProbSevere", G.changed(T, now)[0], False)
case(f"{BEFORE}, ProbSevere left out", G.changed(T, G.looks(BEFORE))[0], False)
case(f"{BEFORE}, ProbSevere 2 where 3.0 is expected", G.changed(T, G.looks(BEFORE, radar=1, air=1, storms=True))[0], "ProbSevere isn't")
case(f"{OLD}, HRRR's version 3", G.changed(T, G.looks(OLD, radar=1, air=1))[0], "HRRR's index isn't")

f = f"{scratch}/rrfs.grib2"
if not os.path.exists(f):
    open(f, "wb").write(grids.S.get("https://noaa-rrfs-pds.s3.amazonaws.com/sample_rotlat_awips/grib2.rrfs.t00z.13km.f003.na", timeout=300).content)
with open(f, "rb") as i:  # the sample only has pressure levels: its dew point stands in for the one at 2 m
    g = ec.codes_grib_new_from_file(i)
    heads = {"td2": [str(ec.codes_get(g, c)) if ec.codes_is_defined(g, c) else "none" for c in G.HEAD + G.LAMBERT]}
    ec.codes_release(g)
x = copy.deepcopy(now)
x["heads"] = [heads]  # as if NOAA put RRFS under HRRR's name, with an index that looks the same
print("   RRFS says: process", heads["td2"][8], "grid", *heads["td2"][12:14], "template", heads["td2"][16], "| HRRR: process 83, grid 1799 1059, template 30")
case("RRFS's fields under HRRR's name and index", G.changed(T, x)[0], "HRRR's head of")

# --- made up
x = copy.deepcopy(now)
for h in x["heads"]:
    for v in h.values():
        v[8] = "84"
case("another process number in HRRR's heads", G.changed(T, x)[0], "HRRR's head of")
x = copy.deepcopy(now)
for a in x["air"]:
    a["used"]["mlcape"] = "CAPE:100-0 mb above ground:2 hour fcst"
case("CAPE from another layer in the index", G.changed(T, x)[0], "HRRR mlcape")
x = copy.deepcopy(now)
for a in x["air"]:
    a["count"], a["all"] = 180, "other"
case("seven more fields in HRRR", G.changed(T, x)[0], "HRRR's index")
x = copy.deepcopy(now)
for a in x["air"]:
    a["all"] = "other"
case("only another order: told, no stop", G.changed(T, x)[0], False)
x = copy.deepcopy(now)
x["air"], x["heads"], x["runs"] = [], [], 0
case("no HRRR at all", G.changed(T, x)[0], "HRRR runs are missing")
x = copy.deepcopy(now)
x["radar"]["ll"]["heads"][0][12:14] = ["7000", "3500"]
case("MRMS's rotation on a coarser grid", G.changed(T, x)[0], "MRMS's head of ll")
x = copy.deepcopy(now)
x["radar"]["ref"] = dict(files=0, heads=[])
case("no rain picture", G.changed(T, x)[0], "ref: more than a fifth")

# --- values
day = "2024-05-26"
case(f"values of {day}, as taught", G.judge(T, tables, day)[0], False)
case("temperature in Celsius", G.judge(T, tables, day, change=lambda t, e: (t, e.assign(e_t2=e.e_t2 - 273.15)))[0], "e_t2")
case("the core's top 0.8 times", G.judge(T, tables, day, change=lambda t, e: (t.assign(ll_top=0.8 * t.ll_top), e))[0], "top to smooth")
case("no air for three of ten places", G.judge(T, tables, day, change=lambda t, e: (t, e.mask(np.repeat((np.arange(len(e)) % 10 < 3)[:, None], e.shape[1], 1))))[0], "hourly air is missing")
N = G.numbers(tables, day)
case("a quarter of the radar scans gone", G.judge(T, tables, day, N=N | {"steps": 0.75})[0], "radar scans are missing")
# --- the whole way: a stop ends with 3 and leaves no chances
os.makedirs(f"{scratch}/gt/env", exist_ok=True)
os.makedirs(f"{scratch}/gt/tables", exist_ok=True)
import pandas as pd

small = "2025-04-17"
pd.read_parquet(f"{tables}/../env/{small}.parquet").assign(e_t2=lambda e: e.e_t2 - 273.15).to_parquet(f"{scratch}/gt/env/{small}.parquet")
if not os.path.exists(f"{scratch}/gt/tables/{small}.parquet"):
    os.symlink(os.path.abspath(f"{tables}/{small}.parquet"), f"{scratch}/gt/tables/{small}.parquet")
r = subprocess.run([sys.executable, "-W", "ignore", f"{HERE}/guard.py", "score", f"{HERE}/guard-taught.json", "no-models", "no-fields", f"{scratch}/gt/tables", small, f"{scratch}/gt/out"], capture_output=True, text=True)
print(r.stdout.strip())
case("guard.py score with a wrong temperature", [f"ends with {r.returncode}"] if r.returncode == 3 and not os.path.exists(f"{scratch}/gt/out") else [], "ends with 3")
r = subprocess.run([sys.executable, "-W", "ignore", f"{HERE}/guard.py", "check", f"{HERE}/guard-taught.json", f"{scratch}/gt/tables", small], capture_output=True, text=True, env=os.environ | {"LOOKED": "test"})
case("the same, waved through by hand after a look", [] if r.returncode == 0 and "looked at: test" in r.stdout else [r.stdout], False)
r = subprocess.run([sys.executable, "-W", "ignore", f"{HERE}/guard.py", "check", f"{HERE}/guard-taught.json", tables, OLD], capture_output=True, text=True, env=os.environ | {"LOOKED": "test"})
case("HRRR's version 3 can't be waved through", ["ends with 3"] if r.returncode == 3 else [], "ends with 3")
print("all good" if not bad else f"{bad} WRONG")
sys.exit(bool(bad))
