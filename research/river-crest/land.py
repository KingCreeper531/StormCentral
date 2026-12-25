"""The land above each gauge on the rain's grid: which cells, and how much of each (by 9 points in it). Also a circle of the same area around its middle."""
import json, os, sys
import numpy as np
import shapefile
import shapely
from shapely.geometry import shape

import rain

RC = os.environ["RC"]


def cells(polygon, lat, lon):
    w, s, e, n = polygon.bounds
    d = 1 / 120
    y0, y1 = np.searchsorted(lat, s - d), np.searchsorted(lat, n + d)
    x0, x1 = np.searchsorted(lon, w - d), np.searchsorted(lon, e + d)
    off = np.array([-d / 3, 0, d / 3])
    Y = (lat[y0:y1, None] + off).ravel()
    X = (lon[x0:x1, None] + off).ravel()
    gx, gy = np.meshgrid(X, Y)
    inside = shapely.contains_xy(polygon, gx, gy).reshape(y1 - y0, 3, x1 - x0, 3).mean(axis=(1, 3))
    a, b = np.nonzero(inside)
    if not len(a):
        c = polygon.representative_point()
        return np.array([[np.abs(lat - c.y).argmin(), np.abs(lon - c.x).argmin(), 1.0]])
    return np.stack([a + y0, b + x0, inside[a, b]], 1)


def main(ids):
    lat, lon = rain.axis("latitude", 4201, 128), rain.axis("longitude", 8401, 256)
    prj = os.path.exists(f"{RC}/shp/shapefiles/CAMELSH_shapefile.prj") and open(f"{RC}/shp/shapefiles/CAMELSH_shapefile.prj").read()
    r = shapefile.Reader(f"{RC}/shp/shapefiles/CAMELSH_shapefile")
    names = [f[0] for f in r.fields[1:]]
    print(names, r.bbox, str(prj)[:80])
    key = next(i for i, f in enumerate(names) if f.upper() in ("GAGE_ID", "STAID", "GAGEID"))
    out, info = {}, {}
    ids = set(ids)
    for i in range(len(r)):
        sid = str(r.record(i)[key]).zfill(8)
        if sid not in ids:
            continue
        p = shape(r.shape(i).__geo_interface__)
        if not p.is_valid:
            p = shapely.make_valid(p)
        c = p.centroid
        k = np.cos(np.radians(c.y))
        km2 = p.area * 111.2**2 * k
        rad = np.sqrt(km2 / np.pi) / 111.2
        ang = np.linspace(0, 2 * np.pi, 73)[:-1]
        circle = shapely.Polygon(np.stack([c.x + rad / k * np.cos(ang), c.y + rad * np.sin(ang)], 1))
        out[sid], out["o" + sid] = cells(p, lat, lon), cells(circle, lat, lon)
        info[sid] = km2
    np.savez_compressed(f"{RC}/land.npz", **out)
    print(len(info), "of", len(ids))
    return info


if __name__ == "__main__":
    st = json.load(open(f"{RC}/stages.json"))
    info = main([s for s, v in st.items() if v and v["minor"] and v["minor"] > 0 and v["unit"] == "ft"])
    q = np.array([info[s] / st[s]["km2"] for s in info])
    print("area of the outline as a share of the record's: ", np.quantile(q, [0, 0.01, 0.1, 0.5, 0.9, 0.99, 1]).round(2))
