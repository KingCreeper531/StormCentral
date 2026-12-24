"""The real shapes (cities, rivers and lakes, hills) around every radar, and their fake twins: the same shape, kept in its own
orientation, at the same distance from the same radar in another direction, where there is nothing of the kind.
Coordinates: km east and north of the radar. Writes shapes.pkl (data folder) and shapes.csv (repository)."""
import glob, pickle, math, shapefile, shapely
from shapely import geometry as G, affinity as A
from shapely.ops import unary_union, linemerge, substring
from common import *
from terrain import Terrain
KM = 111.195; T = Terrain(); geo = f"{RAW}/geo"
RMIN, RMAX = 30, 110
def read(path, keep):
    r = shapefile.Reader(path, encodingErrors="replace")
    return [(q.record.as_dict(), shapely.make_valid(G.shape(q.shape.__geo_interface__))) for q in r.iterShapeRecords() if keep(q.record.as_dict())]
sites = pd.concat([pd.read_csv(f) for f in glob.glob(f"{PREP}/sites-open-*.csv")]).groupby("WSR_ID").median()
nation = read(f"{geo}/cb_2020_us_nation_5m/cb_2020_us_nation_5m.shp", lambda r: True)[0][1]
box48 = G.box(-125, 24.4, -66.5, 49.5)
ua = read(f"{geo}/cb_2020_us_ua20_corrected_500k/cb_2020_us_ua20_corrected_500k.shp", lambda r: r["ALAND20"] > 15e6)
ua = [(r, g) for r, g in ua if box48.intersects(g)]
GL = {"Lake Superior","Lake Michigan","Lake Huron","Lake Erie","Lake Ontario","Lake Saint Clair"}
lakes = []
for f in ("ne_10m_lakes", "ne_10m_lakes_north_america"):
    lakes += [(r, g) for r, g in read(f"{geo}/{f}/{f}.shp", lambda r: True) if box48.intersects(g)]
def skm(g): return g.area*KM**2*math.cos(math.radians(g.centroid.y))
lakes = [(r, g, skm(g)) for r, g in lakes]
BIG = "Mississippi Missouri Ohio Arkansas Red Tennessee Illinois Wabash Platte Kansas Cumberland Brazos Colorado Alabama Tombigbee Savannah Susquehanna Potomac Hudson Connecticut Delaware Wisconsin Minnesota Des_Moines Iowa Cedar Neosho Canadian Cimarron Washita White Yazoo Pearl Chattahoochee Tallapoosa Coosa Black_Warrior Green Kentucky Kanawha James Roanoke Santee Yadkin Pee_Dee Trinity Sabine Neches Red_River_of_the_North".replace("_"," ")
names = set("Mississippi|Missouri|Ohio|Arkansas|Red|Tennessee|Illinois|Wabash|Platte|Kansas|Cumberland|Alabama|Tombigbee|Savannah|Susquehanna|Hudson|Connecticut|Delaware|Wisconsin|Minnesota|Des Moines|Neosho|Canadian|Cimarron|Ouachita|White|Chattahoochee|Brazos|Trinity|Sabine|Yellowstone|North Platte|South Platte".split("|"))
allriv = [(r, g) for r, g in read(f"{geo}/ne_10m_rivers_lake_centerlines/ne_10m_rivers_lake_centerlines.shp", lambda r: True) if box48.intersects(g)]
def base(n): return (n or "").replace(" River", "").strip()
big = [(base(r["name"]), g) for r, g in allriv if base(r["name"]) in names]
# hills: at least 75 m above their surroundings, as outlines on the elevation grid
def hills(la, lo, cut=75):
    from skimage import measure
    n = 2*RMAX+1; ax = np.arange(-RMAX, RMAX+1); xx, yy = np.meshgrid(ax, ax)
    rel = T.at(la+yy/KM, lo+xx/(KM*math.cos(math.radians(la))), "rel"); m = np.pad(rel, 1, constant_values=-99)
    out = []
    for c in measure.find_contours(m, cut):
        if len(c) < 4: continue
        p = G.Polygon(np.c_[c[:, 1]-1-RMAX, c[:, 0]-1-RMAX]).buffer(0)
        if p.area >= 15: out.append(p)
    return out
rows, store = [], {}
def local(g, la, lo):
    return shapely.transform(g, lambda c: np.c_[(c[:, 0]-lo)*KM*math.cos(math.radians(la)), (c[:, 1]-la)*KM])
for w, s in sites.iterrows():
    la, lo = s.la, s.lo
    if not (24 < la < 50 and -125.5 < lo < -66): continue
    dlo = RMAX/KM/math.cos(math.radians(la))+.6; bb = G.box(lo-dlo, la-1.6, lo+dlo, la+1.6); disc = G.Point(0, 0).buffer(RMAX+25)
    L = lambda gs: [local(g.intersection(bb), la, lo) for g in gs if g.intersects(bb)]
    land = local(nation.intersection(bb), la, lo)
    urb = unary_union(L([g for r, g in ua])); wat = unary_union(L([g for r, g, a in lakes if a > 15])+[x.buffer(2) for x in L([g for _, g in allriv])])
    here = []
    for r, g in ua:
        if r["ALAND20"] >= 100e6 and g.intersects(bb): here.append(("city", r["NAME20"], local(g, la, lo).buffer(2).buffer(-2)))
    for n, g in big:
        if not g.intersects(bb): continue
        q = local(g.intersection(bb), la, lo).intersection(disc)
        for part in getattr(q, "geoms", [q]):
            if part.geom_type != "LineString": continue
            for a in np.arange(0, part.length-9, 20): here.append(("river", n, substring(part, a, min(a+20, part.length)).buffer(2)))
    seen = set()
    for r, g, a in lakes:
        nm = r["name"] or ""
        k = (nm, round(g.centroid.x, 1), round(g.centroid.y, 1))
        if a >= 40 and g.intersects(bb) and nm not in GL and k not in seen: seen.add(k); here.append(("lake", nm, local(g, la, lo)))
        if nm in GL and g.intersects(bb): pass
    relgrid = lambda p: T.at(la+p[:, 1]/KM, lo+p[:, 0]/(KM*math.cos(math.radians(la))), "rel")
    for p in hills(la, lo): here.append(("hill", "", p))
    for kind, name, g in here:
        c = g.centroid; r = math.hypot(c.x, c.y)
        if not RMIN <= r <= RMAX or g.is_empty: continue
        fid = f"{w}-{len(rows)}"; k0 = 0; store[(w, fid, 0)] = (kind, g)
        for k in range(1, 24):
            th = -math.radians(15*k); X, Y = c.x*math.cos(th)-c.y*math.sin(th), c.x*math.sin(th)+c.y*math.cos(th)
            f = A.translate(g, X-c.x, Y-c.y); big_f = f.buffer(3)
            if not land.contains(f): continue
            if kind == "city" and (urb.intersection(big_f).area > .05*big_f.area): continue
            if kind in ("river", "lake") and wat.intersection(big_f).area > .10*big_f.area: continue
            if kind == "hill":
                x0, y0, x1, y1 = big_f.bounds; P = np.stack(np.meshgrid(np.arange(x0, x1, 1.5), np.arange(y0, y1, 1.5)), -1).reshape(-1, 2)
                P = P[shapely.contains_xy(big_f, P)]
                if np.abs(relgrid(P)).max() > 40: continue
            store[(w, fid, k)] = (kind, f); k0 += 1
        rows.append((w, fid, kind, name, round(r, 1), round(g.area, 1), k0))
t = pd.DataFrame(rows, columns="radar shape kind name range_km area_km2 fakes".split())
pickle.dump((store, sites), open(f"{PREP}/shapes.pkl", "wb")); t.to_csv(f"{HERE}/shapes.csv", index=False)
print(t.groupby("kind").agg(n=("shape", "size"), names=("name", "nunique"), fakes=("fakes", "sum"), none=("fakes", lambda x: (x == 0).sum()), radars=("radar", "nunique")))
