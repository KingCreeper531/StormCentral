"""Elevation of the lower 48 from the open terrain tiles (zoom 8, about 450 m), and what the lowest radar beam can't see."""
import os, math, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from common import RAW, PREP
Z = 8; N = 256*2**Z
def px(lat, lon):
    lat = np.radians(lat); return (1-np.log(np.tan(lat)+1/np.cos(lat))/np.pi)/2*N, (np.asarray(lon)+180)/360*N
def load():
    f = f"{PREP}/dem.npz"
    if not os.path.exists(f):
        k = [tuple(map(int, p[:-4].split("_")[-2:])) for p in os.listdir(f"{RAW}/terr") if p.endswith(".png")]
        x0, y0 = min(a for a, _ in k), min(b for _, b in k); x1, y1 = max(a for a, _ in k), max(b for _, b in k)
        D = np.zeros(((y1-y0+1)*256, (x1-x0+1)*256), "f4")
        for p in os.listdir(f"{RAW}/terr"):
            if not p.endswith(".png"): continue
            x, y = map(int, p[:-4].split("_")[-2:]); a = np.asarray(Image.open(f"{RAW}/terr/{p}").convert("RGB")).astype("f4")
            D[(y-y0)*256:(y-y0+1)*256, (x-x0)*256:(x-x0+1)*256] = a[..., 0]*256+a[..., 1]+a[..., 2]/256-32768
        D = np.maximum(D, -50)
        sm = gaussian_filter(D, 3)                       # about 1.5 km: the hill itself
        rel = sm - gaussian_filter(D, 40)                # minus its surroundings, about 20 km
        np.savez(f, D=D.astype("f4"), rel=rel.astype("f4"), o=np.array([y0*256, x0*256]))
    z = np.load(f); return z["D"], z["rel"], z["o"]
class Terrain:
    def __init__(s): s.D, s.rel, s.o = load()
    def at(s, lat, lon, what="D"):
        r, c = px(lat, lon); A = getattr(s, what)
        return A[np.clip((r-s.o[0]).astype(int), 0, A.shape[0]-1), np.clip((c-s.o[1]).astype(int), 0, A.shape[1]-1)]
    def horizon(s, la, lo, rmax=160):
        """[azimuth 0-359][range km]: the highest terrain angle in degrees up to there, with the usual 4/3 earth."""
        az = np.radians(np.arange(360))[:, None]; r = np.arange(1, rmax+1)[None]
        lat = la+r*np.cos(az)/111.195; lon = lo+r*np.sin(az)/(111.195*math.cos(math.radians(la)))
        h0 = float(s.at(np.array([la]), np.array([lo]))[0])+25
        ang = np.degrees((s.at(lat, lon)-h0)/1000/r - r/(2*6371*4/3))
        return np.maximum.accumulate(ang, 1)
