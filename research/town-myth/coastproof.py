"""Proof on a real loss: storms leaving the land (PLAN.md, point E). Open days only. One run."""
import math, pickle, shapefile, shapely
from shapely.geometry import shape, Point
from shapely.ops import unary_union
from common import *
os.environ["SHAPES"] = "coast"; KM = 111.195; geo = f"{RAW}/geo"
import crossings as C
GL = {"Lake Superior","Lake Michigan","Lake Huron","Lake Erie","Lake Ontario"}
def world():
    box = shapely.box(-100, 24, -66, 49.5); rd = lambda f: shapefile.Reader(f, encodingErrors="replace")
    sea = unary_union([shapely.make_valid(shape(s.__geo_interface__)).intersection(box) for s in rd(f"{geo}/ne_10m_ocean/ne_10m_ocean.shp").iterShapes()])
    lk = unary_union([shapely.make_valid(shape(q.shape.__geo_interface__)) for q in rd(f"{geo}/ne_10m_lakes/ne_10m_lakes.shp").iterShapeRecords() if q.record["name"] in GL])
    wat = unary_union([sea, lk]); nation = shapely.make_valid(shape(next(rd(f"{geo}/cb_2020_us_nation_5m/cb_2020_us_nation_5m.shp").iterShapes()).__geo_interface__)).intersection(box)
    return wat, nation.difference(wat)
def build(wat, land):
    _, sites = pickle.load(open(f"{PREP}/shapes.pkl", "rb")); st, rows = {}, []
    for w, s in sites.iterrows():
        if not (24 < s.la < 49.5 and -100 < s.lo < -66) or wat.distance(Point(s.lo, s.la)) > 1.1: continue
        cx = KM*math.cos(math.radians(s.la)); T = lambda g: shapely.transform(g, lambda c: np.c_[(c[:, 0]-s.lo)*cx, (c[:, 1]-s.la)*KM]); bb = shapely.box(s.lo-2.3, s.la-1.7, s.lo+2.3, s.la+1.7)
        l, d = T(wat.intersection(bb)), T(land.intersection(bb)); shapely.prepare(d)
        for X in range(-105, 106, 15):
            for Y in range(-105, 106, 15):
                r = math.hypot(X, Y); g = Point(X, Y).buffer(15)
                if not 30 <= r <= 110 or l.intersection(g).area < .95*g.area: continue
                keep = {}
                for k in range(1, 24):
                    a = math.atan2(Y, X)+math.radians(15*k); f = Point(r*math.cos(a), r*math.sin(a)).buffer(15)
                    if d.contains(f): keep[(w, f"C{len(rows)}", k)] = ("lake", f)
                if keep: st[(w, f"C{len(rows)}", 0)] = ("lake", g); st.update(keep); rows.append((w, f"C{len(rows)}", len(keep)))
    pickle.dump((st, sites), open(f"{PREP}/coast.pkl", "wb")); return pd.DataFrame(rows, columns="radar shape fakes".split())
if __name__ == "__main__":
    import analyze as A; from multiprocessing import Pool
    wat, land = world(); S = build(wat, land); print("circles", len(S), "radars", S.radar.nunique()); A.FAKES = S.set_index("shape").fakes; shapely.prepare(land)
    def get(mode):
        with Pool(4) as P: o = pd.concat([x for x in P.map(C.work, [("open", mode, w) for w in sorted(S.radar.unique())], chunksize=1) if x is not None])
        o = o[shapely.contains_xy(land, o.LON, o.LAT)].copy()
        o["month"], o["hour"], o["year"], o["week"], o["place"] = o.t.dt.month, o.t.dt.hour, o.t.dt.year, o.day//7, o.WSR_ID
        o["low_topped"] = o.low_topped.astype(int); o["LL_ROT_VEL"] = o.LL_ROT_VEL.clip(0, 120); o["alive"] = (o.rk >= 5).astype(float); return o.reset_index(drop=True)
    a, b = get("real"), get("fake"); an = A.load("open", "any"); A.expect(an, [a, b])
    for v in ("rot", "alive"):
        e, lo, hi, q = A.compare(a, b, v); print(f"{v} crossings {len(a)} tracks {len(a[['WSR_ID','day','track']].drop_duplicates())} weeks {a.week.nunique()} days {a.day.nunique()}: {e:.1f} ({lo:.1f} to {hi:.1f})", "MAIN: "+("PASSED" if hi < 0 else "FAILED") if v == "rot" else "")
