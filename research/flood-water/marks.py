"""
Count 2a of PLAN.md: NOAA's automatic outlines and the engineers' pictures against outlines drawn from high-water marks (HighWaterFIM).

  python marks.py <list made by regions.py> <out.csv>
"""
import csv
import json
import math
import sys

import cv2
import numpy as np
import rasterio
import requests
from pyproj import Transformer
from rasterio.warp import Resampling, reproject

import compare as Q

WHEN = {"2010_Jul": ("2010-07-15", "2010-08-20"), "2010_MarApr": ("2010-03-12", "2010-04-15"), "2011_Trop": ("2011-09-05", "2011-09-15"), "201516": ("2015-12-23", "2016-01-15"), "2016_Jun": ("2016-06-22", "2016-06-30"), "2016_Mar": ("2016-03-07", "2016-03-31"), "2016_Matthew": ("2016-10-07", "2016-10-31"), "2017_Harvey": ("2017-08-25", "2017-09-15"), "2017_Maria": ("2017-09-19", "2017-09-30"), "2018_Florence": ("2018-09-13", "2018-10-05"), "2018_JunJul": ("2018-06-05", "2018-07-20"), "2022_Jun": ("2022-06-10", "2022-06-25"), "2023_East": ("2023-12-15", "2024-01-15"), "2025_Jul": ("2025-07-03", "2025-07-15")}
STEPS = {"action": 2, "minor": 5, "moderate": 8, "major": 11}
FIXED = {"action": 3, "minor": 6, "moderate": 9, "major": 12}


def outlines(lid):
    """Every stage that has an automatic outline: {feet: (layer, name of its field)}."""
    out = {}
    for layers, field in ((FIXED, "stage"), (STEPS, "interval_stage")):
        for i in layers.values():
            for f in Q.get(f"{Q.AUTO}/{i}/query", where=f"ahps_lid='{lid}'", outFields=field, returnGeometry="false", f="json").json()["features"]:
                out.setdefault(float(f["attributes"][field]), (i, field))
    return out


def shape(lid, ft, where):
    i, field = where
    return Q.rings(Q.get(f"{Q.AUTO}/{i}/query", where=f"ahps_lid='{lid}' AND {field}={ft:g}", outFields=field, outSR=3857, f="geojson").json()["features"])


def one(name, file, lid, lon, lat):
    row = dict(flood=name, lid=lid, why="")
    g = requests.get(f"https://api.water.noaa.gov/nwps/v1/gauges/{lid.upper()}", timeout=60).json()
    a, b = next(v for k, v in WHEN.items() if name.startswith(k))
    c = g["flood"].get("crests") or {}
    tops = [x["stage"] for k in ("historic", "recent") for x in c.get(k) or [] if a <= x["occurredTime"][:10] <= b and x["stage"] > 0]
    if not tops:
        return row | dict(why="no crest listed")
    row["crest"], have = max(tops), outlines(lid)
    if not have or math.ceil(row["crest"]) > max(have) and row["crest"] > max(have):
        return row | dict(why=f"higher than any outline ({max(have, default=0):g})")
    ft = min(k for k in have if k >= row["crest"])
    row["ft"], low = ft, min(have)
    if ft == low or ft - row["crest"] >= 1.01:
        return row | dict(why="below the lowest outline" if ft == low else "no outline within a foot")
    row["stage"] = next((k for k in ("major", "moderate", "minor", "action") if ft >= ((g["flood"]["categories"].get(k) or {}).get("stage") or 9e9)), "")
    x, y = Transformer.from_crs(4326, 3857, always_xy=True).transform(lon, lat)
    r = 3 * 1609.344 / math.cos(math.radians(lat))
    F = Q.Frame((x - r, y - r, x + r, y + r), lat)
    to = rasterio.transform.from_origin(F.x, F.y, F.s, F.s)
    with rasterio.open(file) as s:
        T = np.full((F.h, F.w), 255, np.uint8)  # 255: the marks' outline says nothing there
        reproject(s.read(1).astype(np.uint8), T, src_transform=s.transform, src_crs=s.crs, src_nodata=255, dst_transform=to, dst_crs="EPSG:3857", dst_nodata=255, resampling=Resampling.nearest)
    yy, xx = np.mgrid[: F.h, : F.w]
    A, river = F.paint(shape(lid, ft, have[ft])), F.paint(shape(lid, low, have[low]))
    where = (T < 255) & (np.hypot(yy - F.h / 2, xx - F.w / 2) * Q.CELL <= 3 * 1609.344) & (Q.away(A) <= 1000)
    W, c = T == 1, Q.CELL**2 / 1e4

    def count(M, tag):
        wet, own = W & where & ~river, M & where & ~river
        return {tag + "missed": round((wet & (Q.away(M) > Q.NEAR)).sum() * c, 2), tag + "own": round(own.sum() * c, 2), tag + "much": round((own & (Q.away(W) > Q.NEAR)).sum() * c, 2)}

    row |= dict(land=round((W & where & ~river).sum() * c, 2)) | count(A, "")
    try:
        url = f"{Q.ENGINEERS}/FIM_{lid}/MapServer"
        d = requests.get(url, params={"f": "json"}, timeout=60).json()
        group = next(l["id"] for l in d["layers"] if l["name"].lower().startswith("depth"))
        pics = {float(l["name"]) - float(g["inundation"]["zeroDatum"]["value"]): l["id"] for l in d["layers"] if l["parentLayerId"] == group}
        up = min(k for k in pics if k >= row["crest"] - 0.05)
        row |= dict(eft=round(up, 2)) | count(F.wet(url, pics[up]), "e_")
    except (KeyError, StopIteration, TypeError):
        pass
    except ValueError:
        row["eft"] = "higher than any picture"
    return row


if __name__ == "__main__":
    with open(sys.argv[2], "w", newline="") as o:
        w = csv.DictWriter(o, ["flood", "lid", "why", "crest", "ft", "stage", "land", "missed", "own", "much", "eft", "e_missed", "e_own", "e_much"])
        w.writeheader()
        for q in json.load(open(sys.argv[1])):
            for g in q["gauges"]:
                x = one(q["name"], q["file"], *g)
                w.writerow(x)
                o.flush()
                print(*(f"{k}={v}" for k, v in x.items()), flush=True)
