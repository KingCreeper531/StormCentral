"""Lists and fetches radar files (from ../../tools/tornado-look on branch tornado-look-test, shortened)."""
import datetime as dt
import re
import threading
import time

import requests

L2 = "https://unidata-nexrad-level2.s3.amazonaws.com"
L3 = "https://unidata-nexrad-level3.s3.amazonaws.com"
UTC = dt.timezone.utc
FIRST, MORE = 5_600_000, 1_500_000

_local = threading.local()


def session():
    if not hasattr(_local, "s"):
        _local.s = requests.Session()
    return _local.s


def get(url, headers=None, ok=(200, 206), tries=6):
    """The bytes, or None when the file isn't there."""
    for k in range(tries):
        try:
            r = session().get(url, headers=headers, timeout=60)
            if r.status_code in ok:
                return r
            if r.status_code in (404, 416):
                return None
        except requests.RequestException:
            pass
        time.sleep(1.5 * (k + 1))
    raise RuntimeError(f"gave up on {url}")


def listing(bucket, prefix):
    """[(key, uploaded, size)] of an S3 bucket."""
    out, token = [], ""
    while True:
        r = get(f"{bucket}/?list-type=2&prefix={prefix}" + (f"&continuation-token={requests.utils.quote(token, safe='')}" if token else ""))
        for k, m, s in re.findall(r"<Key>([^<]+)</Key><LastModified>([^<]+)</LastModified>.*?<Size>(\d+)</Size>", r.text):
            out.append((k, dt.datetime.fromisoformat(m.replace("Z", "+00:00")).timestamp(), int(s)))
        t = re.search(r"<NextContinuationToken>([^<]+)<", r.text)
        if not t:
            return out
        token = t[1]


def volumes(icao, day):
    """Start time (epoch s) → key, for a UTC day."""
    out = {}
    for k, _, size in listing(L2, f"{day:%Y/%m/%d}/{icao}/"):
        m = re.search(r"(\d{8})_(\d{6})(?:_V\d\d)?(?:\.gz)?$", k)
        if m and size > 200_000:
            out[int(dt.datetime.strptime(m[1] + m[2], "%Y%m%d%H%M%S").replace(tzinfo=UTC).timestamp())] = k
    return out


def level3_files(site3, code, day):
    """A Level III product's files for a UTC day: start time → (key, uploaded)."""
    out = {}
    for k, up, _ in listing(L3, f"{site3}_{code}_{day:%Y_%m_%d}"):
        out[int(dt.datetime.strptime(k[-19:], "%Y_%m_%d_%H_%M_%S").replace(tzinfo=UTC).timestamp())] = (k, up)
    return out
