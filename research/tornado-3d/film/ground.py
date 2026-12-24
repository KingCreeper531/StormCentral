"""Ground for the film: heights, aerial pictures (near and far), and trees and houses guessed from the aerial picture. ground.py lat lon folder"""
import io, math, sys, urllib.request as u
import cv2
import numpy as np
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
from scipy import ndimage as nd
LAT, LON, D = float(sys.argv[1]), float(sys.argv[2]), sys.argv[3]
K = 111320 * math.cos(math.radians(LAT))
def get(url):
    for i in range(4):
        try: return Image.open(io.BytesIO(u.urlopen(url, timeout=40).read())).convert("RGB")
        except Exception as e: err = e
    raise err
def mosaic(url, z, half, n):  # an n x n picture, half metres each way, north up
    N = 2 ** z; X = lambda lo: (lo + 180) / 360 * N; Y = lambda la: (1 - np.arcsinh(np.tan(np.radians(la))) / np.pi) / 2 * N
    x0, x1, y0, y1 = int(X(LON - half / K)), int(X(LON + half / K)), int(Y(LAT + half / 111200)), int(Y(LAT - half / 111200))
    T = [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]
    with ThreadPoolExecutor(6) as p: P = list(p.map(lambda t: np.asarray(get(url.format(z=z, x=t[0], y=t[1])), np.float32), T))
    M = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256, 3), np.float32)
    for (x, y), a in zip(T, P): M[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = a
    g = (np.arange(n) + .5) / n * 2 * half - half
    r = (Y(LAT - g / 111200) - y0) * 256 - .5; c = (X(LON + g / K) - x0) * 256 - .5
    R, C = np.meshgrid(r, c, indexing="ij")
    return np.stack([nd.map_coordinates(M[..., i], [R, C], order=1, mode="nearest") for i in range(3)], -1)
AER = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}"
near = mosaic(AER, 16, 4096, 4096); far = mosaic(AER, 12, 24576, 1536)
h = mosaic("https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png", 12, 24576, 1536)
H = nd.gaussian_filter(h[..., 0] * 256 + h[..., 1] + h[..., 2] / 256 - 32768, 1.5)
hn = mosaic("https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png", 13, 4096, 1024)
HN = nd.gaussian_filter(hn[..., 0] * 256 + hn[..., 1] + hn[..., 2] / 256 - 32768, 2)
z0 = HN[512, 512]; H -= z0; HN -= z0
Image.fromarray(near.astype(np.uint8)).save(D + "/near.png"); Image.fromarray(far.astype(np.uint8)).save(D + "/far.png")
near.astype(np.uint8).tofile(D + "/near.rgb"); far.astype(np.uint8).tofile(D + "/far.rgb"); H.astype(np.float32).tofile(D + "/far.hgt"); HN.astype(np.float32).tofile(D + "/near.hgt")
print("heights near", HN.min(), HN.max(), "far", H.min(), H.max())
# trees: dark, green and uneven. Every crown is a dome of its own.
rng = np.random.default_rng(4); a = nd.gaussian_filter(near, (.6, .6, 0)); lum = a.mean(-1); green = a[..., 1] - (a[..., 0] + a[..., 2]) / 2
tree = nd.binary_opening((lum < 75) & (green > -4), iterations=1)
lab, n = nd.label(tree); size = nd.sum(tree, lab, range(n + 1)); tree &= size[lab] > 3
can = np.zeros((4096, 4096), np.float32)
ys, xs = np.nonzero(tree); o = rng.permutation(len(ys)); taken = np.zeros((4096, 4096), bool); k = 0
yy, xx = np.mgrid[-4:5, -4:5]
for i in o:
    y, x = ys[i], xs[i]
    if taken[y, x] or not (5 < y < 4090 and 5 < x < 4090): continue
    R = rng.uniform(1.5, 3.2); ht = rng.uniform(6, 12.5); d = np.hypot(yy + rng.uniform(-.4, .4), xx + rng.uniform(-.4, .4)) / R
    dome = np.where(d < 1, ht * (.45 + .55 * np.sqrt(np.maximum(0, 1 - d * d))), 0); s = np.s_[y - 4:y + 5, x - 4:x + 5]
    can[s] = np.maximum(can[s], dome); taken[s] |= d < .8; k += 1
# houses: roof-coloured blobs of the size of a house, with a sloping roof
sat = a.max(-1) - a.min(-1); roof = (sat < 34) & (lum > 84) & (lum < 168) & ~tree
# Houses often touch their driveways, so each middle of a roof-coloured patch gets a house, unless the patch is as big as a car park or a field.
dt = nd.distance_transform_edt(nd.binary_closing(roof)); peak = (dt == nd.maximum_filter(dt, 5)) & (dt >= 1.9) & (dt <= 7) & (nd.maximum_filter(dt, 41) < 16)
P = np.argwhere(peak)[rng.permutation(peak.sum())]; hs = np.zeros((4096, 4096), np.float32); busy = np.zeros((4096, 4096), bool); m = 0
yy2, xx2 = np.mgrid[-6:7, -6:7]
for y, x in P:
    if busy[y, x] or not (8 < y < 4087 and 8 < x < 4087): continue
    q = np.argwhere(roof[y - 5:y + 6, x - 5:x + 6]) - 5.0; w, v = np.linalg.eigh(np.cov(q.T) + np.eye(2) * 1e-3); t = np.arctan2(v[0, 1], v[1, 1]) if w[1] > 1.25 * w[0] else rng.choice([0, np.pi / 2])
    L, B2 = rng.uniform(3.6, 5.2), rng.uniform(2.6, 3.4); e = xx2 * np.cos(t) + yy2 * np.sin(t); f = -xx2 * np.sin(t) + yy2 * np.cos(t); s = np.s_[y - 6:y + 7, x - 6:x + 7]
    hs[s] = np.maximum(hs[s], np.where((abs(e) < L) & (abs(f) < B2), 3.0 + np.minimum(1 - abs(f) / B2, (1 - abs(e) / L) * 1.6) * 3.4, 0)); busy[y - 7:y + 8, x - 7:x + 8] = True; m += 1
can[nd.binary_dilation(hs > 0, iterations=1)] = 0  # no tree in a roof
print("trees", k, "houses", m)
np.where(can > hs, can, hs).astype(np.float32).tofile(D + "/top.hgt"); (np.where((hs > 0) & (hs >= can), 2, np.where(can > 0, 1, 0))).astype(np.uint8).tofile(D + "/kind.u8")
v = near.copy(); v[can > 0] = (0, 90, 0); v[hs > 0] = (255, 60, 60); Image.fromarray(v[::4, ::4].astype(np.uint8)).save(D + "/check.png")
