"""Can the method find an effect that's there? Storms are known to weaken over the cold Great Lakes. Circles of 15 km radius on
open water, fakes on land, same calculation, open days only. Not one of the four ideas; nothing is decided from it. """
import sys, math, pickle, shapefile, shapely
from shapely.geometry import shape, Point
from shapely.ops import unary_union
from common import *
os.environ["SHAPES"] = "greatlakes"; KM = 111.195; geo = f"{RAW}/geo"
import crossings as C
GL = {"Lake Superior","Lake Michigan","Lake Huron","Lake Erie","Lake Ontario"}
def build():
    _, sites = pickle.load(open(f"{PREP}/shapes.pkl", "rb")); lk = [shapely.make_valid(shape(q.shape.__geo_interface__)) for q in shapefile.Reader(f"{geo}/ne_10m_lakes/ne_10m_lakes.shp", encodingErrors="replace").iterShapeRecords() if q.record["name"] in GL]
    print("lakes", len(lk)); L = unary_union(lk); nation = shapely.make_valid(shape(next(shapefile.Reader(f"{geo}/cb_2020_us_nation_5m/cb_2020_us_nation_5m.shp").iterShapes()).__geo_interface__)); land = nation.difference(L.buffer(.03)); st, rows = {}, []
    for w, s in sites.iterrows():
        if not (L.distance(Point(s.lo, s.la)) < 1 and 40 < s.la < 49): continue
        cx = KM*math.cos(math.radians(s.la)); T = lambda g: shapely.transform(g, lambda c: np.c_[(c[:, 0]-s.lo)*cx, (c[:, 1]-s.la)*KM])
        bb = shapely.box(s.lo-2.2, s.la-1.6, s.lo+2.2, s.la+1.6); l, d = T(L.intersection(bb)), T(land.intersection(bb))
        for X in range(-105, 106, 30):
            for Y in range(-105, 106, 30):
                r = math.hypot(X, Y); g = Point(X, Y).buffer(15)
                if not 30 <= r <= 110 or l.intersection(g).area < .95*g.area: continue
                fid, n = f"GL{len(rows)}", 0; keep = {}
                for k in range(1, 24):
                    a = math.atan2(Y, X)+math.radians(15*k); f = Point(r*math.cos(a), r*math.sin(a)).buffer(15)
                    if d.contains(f): keep[(w, fid, k)] = ("lake", f); n += 1
                if n: st[(w, fid, 0)] = ("lake", g); st.update(keep); rows.append((w, fid, n))
    pickle.dump((st, sites), open(f"{PREP}/greatlakes.pkl", "wb")); return pd.DataFrame(rows, columns="radar shape fakes".split())
if __name__ == "__main__":
    import analyze as A; from multiprocessing import Pool
    S = build(); print("circles", len(S), "radars", S.radar.nunique()); A.FAKES = S.set_index("shape").fakes
    def get(mode):
        with Pool(4) as P: o = pd.concat([x for x in P.map(C.work, [("open", mode, w) for w in sorted(S.radar.unique())]) if x is not None])
        o["month"], o["hour"], o["year"], o["week"], o["place"] = o.t.dt.month, o.t.dt.hour, o.t.dt.year, o.day//7, o.fid
        o["low_topped"] = o.low_topped.astype(int); o["LL_ROT_VEL"] = o.LL_ROT_VEL.clip(0, 120); o["alive"] = (o.rk >= 5).astype(float); return o.reset_index(drop=True)
    a, b = get("real"), get("fake"); an = A.load("open", "any"); A.expect(an, [a, b])
    for nm, m in (("all year", range(1, 13)), ("April-June, cold water", (4, 5, 6)), ("July-October, warm water", (7, 8, 9, 10))):
        x, y = a[a.month.isin(m)], b[b.month.isin(m)]
        for v in ("rot", "alive"): e, lo, hi, q = A.compare(x, y, v); print(f"{nm:26s} {v:6s} n {len(x):5d} days {x.day.nunique():4d}  {e:6.1f} ({lo:.1f} to {hi:.1f})")
