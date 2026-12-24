"""Shared pieces: polite downloads from Amazon's open data, HRRR fields on 24 km blocks, the day list."""
import contextlib, fcntl, gzip, os, re, time, datetime as dt, urllib.parse, urllib3
import numpy as np, eccodes as ec

WORK = os.environ.get("SMOKE_WORK", "/tmp/smoke-work")   # raw and middle data, never in the repository
HRRR = "https://noaa-hrrr-bdp-pds.s3.amazonaws.com"
MRMS = "https://noaa-mrms-pds.s3.amazonaws.com"
YEARS = range(2021, 2027)
BLK = 8                                                    # 8 x 3 km
NY, NX = 1059 // BLK, 1799 // BLK


def days():
    for y in YEARS:
        d = dt.date(y, 5, 1)
        while d <= dt.date(y, 9, 30):
            yield d
            d += dt.timedelta(1)


_pool = None


@contextlib.contextmanager
def slot():
    """One of four places, shared by every process here: never more than 4 downloads at a time."""
    os.makedirs(WORK, exist_ok=True)
    k = os.getpid()
    while True:
        for i in range(4):
            f = open(f"{WORK}/slot{(k + i) % 4}", "w")
            try:
                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except OSError:
                f.close()
                continue
            try:
                yield
            finally:
                f.close()
            return
        time.sleep(.004)


def get(url, rng=None, tries=5):
    """Bytes, or None when it isn't there. Keeps its connection open between files."""
    global _pool
    if _pool is None or _pool[0] != os.getpid():
        ca = os.environ.get("SSL_CERT_FILE")
        kw = dict(maxsize=2, ca_certs=ca, timeout=60, retries=False)
        px = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
        _pool = (os.getpid(), urllib3.ProxyManager(px, **kw) if px else urllib3.PoolManager(**kw))
    for k in range(tries):
        try:
            with slot():
                r = _pool[1].request("GET", url, headers={"Range": f"bytes={rng}"} if rng else {})
            if r.status in (200, 206):
                return r.data
            if r.status in (403, 404, 416):
                return None
        except urllib3.exceptions.HTTPError:
            pass
        time.sleep(1 + 2 * k)
    with open(f"{WORK}/network-failed.txt", "a") as f:         # not "isn't there" but "couldn't get it"
        f.write(url + "\n")
    return None


def closed_door(part):
    """Nothing of a closed day is fetched or calculated before the final rules are approved."""
    if part != "open" and not os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), "OPENED.md")):
        raise SystemExit("The closed days stay closed until the final rules are pushed and approved (OPENED.md).")


def ls(base, prefix):
    out, tok = [], ""
    while True:
        b = get(f"{base}/?list-type=2&prefix={prefix}{tok}")
        if b is None:
            return out
        s = b.decode()
        out += re.findall(r"<Key>([^<]*)", s)
        m = re.search(r"<NextContinuationToken>([^<]*)", s)
        if not m:
            return out
        tok = "&continuation-token=" + urllib.parse.quote(m[1])


def grib(b):
    h = ec.codes_new_from_message(b)
    try:
        ec.codes_set(h, "missingValue", -9e33)
        v = ec.codes_get_values(h)
        nx, ny = ec.codes_get(h, "Nx"), ec.codes_get(h, "Ny")
    finally:
        ec.codes_release(h)
    v = v.reshape(ny, nx).astype("f4")
    v[v < -8e33] = np.nan
    return v


def hrrr(when, wanted, fxx=0):
    """{name: 2-D field}; wanted = {name: 'VAR:level:'}. Fetches only those records."""
    u = f"{HRRR}/hrrr.{when:%Y%m%d}/conus/hrrr.t{when:%H}z.wrfsfcf{fxx:02d}.grib2"
    idx = get(u + ".idx")
    if idx is None:
        return None
    L = [x.split(":", 3) for x in idx.decode().strip().split("\n")]
    rec = {}
    for name, key in wanted.items():
        hit = [i for i, x in enumerate(L) if x[3].startswith(key)]
        if hit:
            rec.setdefault(hit[0], []).append(name)
    I = sorted(rec)
    runs = []
    for i in I:                                            # records at most two apart come in one request
        if runs and i - runs[-1][-1] <= 3:
            runs[-1].append(i)
        else:
            runs.append([i])
    out = {}
    at = [int(x[1]) for x in L]
    for w in runs:
        end = at[w[-1] + 1] - 1 if w[-1] + 1 < len(L) else ""
        b = get(u, f"{at[w[0]]}-{end}")
        if not b:
            continue
        for i in w:
            a = at[i] - at[w[0]]
            f = grib(b[a: at[i + 1] - at[w[0]]] if i + 1 < len(L) else b[a:])
            for name in rec[i]:
                out[name] = f
    return out


def block(a, how=np.nanmean):
    a = a[: NY * BLK, : NX * BLK].reshape(NY, BLK, NX, BLK).swapaxes(1, 2).reshape(NY, NX, -1)
    return how(a, axis=2).astype("f4")


# HRRR's map projection (Lambert, 38.5N 97.5W, sphere 6371.229 km, 3 km)
R, L0, P0 = 6371.229, np.radians(-97.5), np.radians(38.5)
_n = np.sin(P0)
_F = np.cos(P0) * np.tan(np.pi / 4 + P0 / 2) ** _n / _n


def _xy(lat, lon):
    r = R * _F / np.tan(np.pi / 4 + np.radians(lat) / 2) ** _n
    t = _n * (np.radians(lon) - L0)
    return r * np.sin(t), R * _F / np.tan(np.pi / 4 + P0 / 2) ** _n - r * np.cos(t)


X0, Y0 = _xy(21.138123, -122.719528)


def ll2ij(lat, lon):
    """Row and column (as floats) on HRRR's 3 km grid."""
    x, y = _xy(np.asarray(lat, "f8"), np.asarray(lon, "f8"))
    return (y - Y0) / 3, (x - X0) / 3


def ij2ll(i, j):
    x, y = X0 + 3 * np.asarray(j, "f8"), Y0 + 3 * np.asarray(i, "f8")
    r0 = R * _F / np.tan(np.pi / 4 + P0 / 2) ** _n
    r = np.hypot(x, r0 - y)
    return (np.degrees(2 * np.arctan((R * _F / r) ** (1 / _n)) - np.pi / 2),
            np.degrees(L0 + np.arctan2(x, r0 - y) / _n))


def block_ll():
    j, i = np.meshgrid(np.arange(NX) * BLK + (BLK - 1) / 2, np.arange(NY) * BLK + (BLK - 1) / 2)
    return ij2ll(i, j)
