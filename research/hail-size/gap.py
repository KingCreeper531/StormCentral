"""Large hail reports with no listed cell within 30 km in NOAA's archive: does Iowa State's list have one?   python gap.py <folder> <day>…   (first half's days)"""
import io, sys, time
import numpy as np, pandas as pd, requests
import table as T
folder, *days = sys.argv[1:]
for d in days:
    assert d in open("days-first.txt").read().split()
    l = pd.read_parquet(f"{folder}/lost-{d[:4]}.parquet")
    l = l[(l.day == d) & (l["size"] >= 1.5)]
    n = pd.Timestamp(d) + pd.Timedelta(days=1)
    f = f"{folder}/iowa-{d}.csv"
    try:
        x = open(f).read()
    except FileNotFoundError:
        x = requests.get(f"https://mesonet.agron.iastate.edu/cgi-bin/request/gis/nexrad_storm_attrs.py?fmt=csv&sts={d}T12:00Z&ets={n:%Y-%m-%d}T12:00Z", timeout=300).text
        open(f, "w").write(x); time.sleep(1.5)
    a = pd.read_csv(io.StringIO(x), low_memory=False)
    a = a.assign(t=(pd.to_datetime(a.VALID.astype(str), format="%Y%m%d%H%M") - pd.Timestamp(0)).dt.total_seconds(), size=pd.to_numeric(a.MAX_SIZE, errors="coerce"))
    got = []
    for q in l.itertuples():
        w = a[a.t.between(q.t - 1200, q.t + 300) & (np.hypot((a.LAT - q.lat) * T.KM, (a.LON - q.lon) * T.KM * np.cos(np.radians(q.lat))) <= 10)]
        got.append(float(w["size"].max()) if len(w) else -1)
    g = pd.Series(got)
    print(d, len(l), "reports without a listed storm in NOAA's archive; in Iowa State's list within 10 km:", {"no cell": int((g < 0).sum()), "a cell without a size": int((g == 0).sum()), "up to 0.75": int(g.between(0.001, 0.8).sum()), "1.00 to 1.50": int(g.between(0.9, 1.6).sum()), "1.75 and more": int((g > 1.6).sum())})
