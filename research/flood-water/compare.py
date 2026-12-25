"""
Count 1 of PLAN.md: NOAA's automatic flood outlines against the engineers' maps of the same gauge and stage.

  python compare.py <out.csv> [gauges…]     all gauges that have both; one line per gauge and stage
"""
import csv
import io
import sys
import time
from concurrent.futures import ThreadPoolExecutor

import cv2
import numpy as np
import requests
from PIL import Image

AUTO = "https://maps.water.noaa.gov/server/rest/services/fim_libs/static_stage_based_catfim/MapServer"
ENGINEERS = "https://mapservices.weather.noaa.gov/static/rest/services/NWS_FIM"
LAYER = {"minor": 6, "moderate": 9, "major": 12}
CELL, NEAR, MOST = 5.0, 30.0, 2048  # metres; the largest picture asked for at once


def get(u, **p):
    for n in range(4):
        try:
            r = requests.post(u, data=p, timeout=120)
            if r.status_code == 200 and (p.get("f") == "image" or "error" not in r.json()):
                return r
        except (requests.RequestException, ValueError):
            pass
        time.sleep(3 * n + 2)
    raise OSError(u)


def rings(features):
    out = []
    for f in features:
        g = f["geometry"]
        for poly in [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]:
            out += [np.asarray(r)[:, :2] for r in poly]
    return out


class Frame:
    """A grid of square cells over a box in web mercator."""

    def __init__(self, box, lat):
        self.s = CELL / np.cos(np.radians(lat))
        self.x, self.y = box[0], box[3]
        self.w, self.h = int((box[2] - box[0]) / self.s) + 1, int((box[3] - box[1]) / self.s) + 1

    def paint(self, rs):
        m = np.zeros((self.h, self.w), np.uint8)
        if rs:
            cv2.fillPoly(m, [np.rint(np.c_[(r[:, 0] - self.x) / self.s - 0.5, (self.y - r[:, 1]) / self.s - 0.5]).astype(np.int32) for r in rs], 1)
        return m > 0

    def wet(self, url, layer):
        """Where a depth picture of the engineers holds water."""
        m = np.zeros((self.h, self.w), bool)
        for a in range(0, self.h, MOST):
            for b in range(0, self.w, MOST):
                h, w = min(MOST, self.h - a), min(MOST, self.w - b)
                box = (self.x + b * self.s, self.y - (a + h) * self.s, self.x + (b + w) * self.s, self.y - a * self.s)
                r = get(url + "/export", bbox=",".join(map(str, box)), bboxSR=3857, imageSR=3857, size=f"{w},{h}", format="png32", transparent="true", layers=f"show:{layer}", f="image")
                m[a : a + h, b : b + w] = np.asarray(Image.open(io.BytesIO(r.content)).convert("RGBA"))[..., 3] > 0
        return m


def away(mask):
    """Metres to the nearest cell of the mask."""
    return cv2.distanceTransform((~mask).astype(np.uint8), cv2.DIST_L2, 5) * CELL if mask.any() else np.full(mask.shape, 1e9, np.float32)


def gauge(lid):
    rows, url = [], f"{ENGINEERS}/FIM_{lid}/MapServer"
    try:
        zero = float(requests.get(f"https://api.water.noaa.gov/nwps/v1/gauges/{lid.upper()}", timeout=60).json()["inundation"]["zeroDatum"]["value"])
        d = get(url, f="json").json()
        pics = {}
        group = next(l["id"] for l in d["layers"] if l["name"].lower().startswith("depth"))
        for l in d["layers"]:
            if l["parentLayerId"] == group:
                pics[float(l["name"])] = l["id"]
        area = next(l["id"] for l in d["layers"] if "stud" in l["name"].lower() and l["type"] == "Feature Layer")
        study = get(f"{url}/{area}/query", where="1=1", outSR=3857, f="geojson").json()["features"]
        ends = [np.asarray(c)[:, :2] for f in study for c in ([f["geometry"]["coordinates"]] if f["geometry"]["type"] == "LineString" else f["geometry"]["coordinates"] if f["geometry"]["type"] == "MultiLineString" else [])]
        study = rings([f for f in study if "Polygon" in f["geometry"]["type"]])
        e = d["fullExtent"]
        auto = {k: get(f"{AUTO}/{i}/query", where=f"ahps_lid='{lid}'", outFields="stage", outSR=3857, f="geojson").json()["features"] for k, i in LAYER.items()}
    except Exception as e:
        return [dict(lid=lid, stage="", why=f"{type(e).__name__} {str(e)[:60]}")]
    pts = np.concatenate(study) if study else np.array([[e["xmin"], e["ymin"]], [e["xmax"], e["ymax"]]])
    lat = np.degrees(2 * np.arctan(np.exp(pts[:, 1].mean() / 6378137)) - np.pi / 2)
    F = Frame((*pts.min(0), *pts.max(0)), lat)
    if F.w * F.h > 1.2e8:
        return [dict(lid=lid, stage="", why=f"too large {F.w}x{F.h}")]
    inside, low = F.paint(study) if study else np.ones((F.h, F.w), bool), min(pics)
    river = F.wet(url, pics[low])
    biggest = [f for f in (auto["major"], auto["moderate"], auto["minor"]) if f]
    if not river.any() or not biggest:
        return [dict(lid=lid, stage="", why="no river picture" if biggest else "no automatic outline")]
    # Only the reach both cover: ground whose nearest river water of the engineers lies at most 100 m from the largest automatic outline.
    _, label = cv2.distanceTransformWithLabels((~river).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    end = np.ones((F.h, F.w), np.uint8)
    for r in ends:  # often the boundary is a line across the river at each end of the stretch
        cv2.polylines(end, [np.rint(np.c_[(r[:, 0] - F.x) / F.s, (F.y - r[:, 1]) / F.s]).astype(np.int32)], False, 0)
    use = river & (away(F.paint(rings(biggest[0]))) <= 100)
    if ends:
        use &= cv2.distanceTransform(end, cv2.DIST_L2, 5) * CELL > 100
    shared = np.zeros(label.max() + 1, bool)
    shared[label[use]] = True
    reach = shared[label] & inside
    for k, f in auto.items():
        if not f:
            rows.append(dict(lid=lid, stage=k, why="no automatic outline"))
            continue
        ft = float(f[0]["properties"]["stage"])
        level = min(pics, key=lambda p: abs(p - zero - ft))
        if abs(level - zero - ft) > 0.5 or level == low:
            rows.append(dict(lid=lid, stage=k, ft=ft, why=f"nearest picture {level - zero - ft:+.1f} ft" if level != low else "only the lowest picture"))
            continue
        A, E = F.paint(rings(f)) & reach, F.wet(url, pics[level]) & reach
        land, extra = E & ~river, A & ~river
        c = CELL * CELL / 1e4
        rows.append(dict(lid=lid, stage=k, ft=ft, off=round(level - zero - ft, 2), why="", land=round(land.sum() * c, 2), missed=round((land & (away(A) > NEAR)).sum() * c, 2), missed0=round((land & ~A).sum() * c, 2),
                         auto=round(extra.sum() * c, 2), much=round((extra & (away(E) > NEAR)).sum() * c, 2), much0=round((extra & ~E).sum() * c, 2)))  # fmt: skip
    return rows


if __name__ == "__main__":
    lids = sys.argv[2:]
    if not lids:
        have = [s["name"].split("FIM_")[1] for s in requests.get(ENGINEERS, params={"f": "json"}, timeout=60).json()["services"] if "FIM_" in s["name"]]
        r = get(f"{AUTO}/0/query", where="mapped='yes' AND ahps_lid IN (%s)" % ",".join(f"'{a}'" for a in have), outFields="ahps_lid", returnGeometry="false", f="json").json()
        lids = sorted(f["attributes"]["ahps_lid"] for f in r["features"])
    with open(sys.argv[1], "w", newline="") as o, ThreadPoolExecutor(3) as ex:
        w = csv.DictWriter(o, ["lid", "stage", "ft", "off", "why", "land", "missed", "missed0", "auto", "much", "much0"])
        w.writeheader()
        for rows in ex.map(gauge, lids):
            w.writerows(rows)
            o.flush()
            print(*(tuple(r.values()) for r in rows), flush=True)
