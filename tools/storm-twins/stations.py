"""
The cold air behind a storm, at weather stations it has passed (Iowa State's archive, one request at a time).

  python stations.py list <stations.csv>
  python stations.py get <storms.parquet> <stations.csv> <out.parquet>

A station counts when the storm's path in the 60 minutes before the moment came within 30 km of it and the storm is 3 to
45 km past it at the moment. Drop: warmest reading of the hour before the storm was nearest, less the coldest from then
to the moment; for temperature and for equivalent potential temperature.
"""
import io
import os
import sys
import time

import numpy as np
import pandas as pd
import requests

from truth import km, moved

IEM = "https://mesonet.agron.iastate.edu"


def theta_e(t, d, p=980.0):
    t, d = (t - 32) / 1.8 + 273.15, (d - 32) / 1.8 + 273.15
    e = 6.112 * np.exp(17.67 * (d - 273.15) / (d - 29.65))
    r = 0.622 * e / (p - e)
    tl = 56 + 1 / (1 / (d - 56) + np.log(t / d) / 800)
    return t * (1000 / p) ** 0.2854 * np.exp((3376 / tl - 2.54) * r * (1 + 0.81 * r))


def passed(s, st):
    """[(station, minutes since nearest, km then)] for one storm."""
    x = s["t"] + np.arange(-60, 1, 2) * 60
    la, lo = moved(s["lat"], s["lon"], s["u"] / 1000 * (x - s["t"]), s["v"] / 1000 * (x - s["t"]))
    k = (abs(st.lat - s["lat"]) < 1.5) & (abs(st.lon - s["lon"]) < 2)
    out = []
    sp = max(np.hypot(s["u"], s["v"]), 1e-3)
    for q in st[k].itertuples():
        d = km(la, lo, q.lat, q.lon)
        dx, dy = (q.lon - s["lon"]) * 111.195 * np.cos(np.radians(s["lat"])), (q.lat - s["lat"]) * 111.195
        behind = -(dx * s["u"] + dy * s["v"]) / sp
        if d.min() <= 30 and 3 <= behind <= 45:
            i = int(np.argmin(d))
            out.append((q.id, float(x[i]), float(d[i]), float(behind)))
    return sorted(out, key=lambda z: z[2])[:3]


def get(s, st):
    rows = []
    for r in s.to_dict("records"):
        p = passed(r, st)
        if not p:
            continue
        a, b = pd.Timestamp(r["t"] - 7800, unit="s"), pd.Timestamp(r["t"], unit="s")
        q = "&".join(f"station={i}" for i, *_ in p)
        url = f"{IEM}/cgi-bin/request/asos.py?{q}&data=tmpf&data=dwpf&data=drct&data=sknt&data=gust&sts={a:%Y-%m-%dT%H:%MZ}&ets={b:%Y-%m-%dT%H:%MZ}&tz=UTC&format=onlycomma&latlon=no&missing=M&trace=T&report_type=1&report_type=3&report_type=4"
        for n in range(4):
            try:
                g = requests.get(url, timeout=90)
                if g.status_code == 200:
                    break
            except requests.RequestException:
                pass
            time.sleep(10 * (n + 1))
        else:
            continue
        time.sleep(0.6)
        try:
            d = pd.read_csv(io.StringIO(g.text), na_values="M")
        except Exception:
            continue
        if not len(d):
            continue
        d["t"] = (pd.to_datetime(d.valid) - pd.Timestamp(0)).dt.total_seconds()
        for i, near, dist, behind in p:
            e = d[(d.station == i) & d.tmpf.notna() & d.dwpf.notna()]
            one, two = e[(e.t >= near - 3600) & (e.t <= near - 300)], e[(e.t > near - 300) & (e.t <= r["t"])]
            if len(one) and len(two):
                te1, te2 = theta_e(one.tmpf, one.dwpf), theta_e(two.tmpf, two.dwpf)
                rows.append(dict(name=r["name"], station=i, dist=dist, behind=behind, n=len(two), drop=(one.tmpf.max() - two.tmpf.min()) / 1.8, drop_e=float(te1.max() - te2.min())))
    return pd.DataFrame(rows)


if __name__ == "__main__":
    if sys.argv[1] == "list":
        j = requests.get(f"{IEM}/geojson/network/AZOS.geojson", timeout=120).json()
        rows = [(f["properties"]["sid"], f["geometry"]["coordinates"][1], f["geometry"]["coordinates"][0]) for f in j["features"]]
        d = pd.DataFrame(rows, columns=["id", "lat", "lon"])
        d = d[d.lat.between(23, 51) & d.lon.between(-126, -65)].drop_duplicates("id")
        d.to_csv(sys.argv[2], index=False)
        print(len(d))
    else:
        s, st = pd.read_parquet(sys.argv[2]), pd.read_csv(sys.argv[3])
        o = get(s, st)
        o.to_parquet(sys.argv[4])
        print(len(s), "storms,", o.name.nunique() if len(o) else 0, "with a station")
