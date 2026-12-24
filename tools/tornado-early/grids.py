"""Files of NOAA's bucket: listing them with their upload times, and getting them."""
import datetime as dt
import re
import time

import requests

BUCKET = "https://noaa-mrms-pds.s3.amazonaws.com"
UTC = dt.timezone.utc
USUAL_DELAY, REAL_WITHIN = 120, 86400  # an upload more than a day later is a copy: then the usual delay. Files do come an hour or two late
S = requests.Session()
S.mount("https://", requests.adapters.HTTPAdapter(pool_maxsize=16, max_retries=3))


def get(url, **kw):
    for k in range(5):
        try:
            r = S.get(url, timeout=60, **kw)
            if r.status_code == 200:
                return r
            if r.status_code in (403, 404):
                return None
        except requests.RequestException:
            pass
        time.sleep(2**k)
    raise RuntimeError(url)


def listing(prefix):
    out, token = [], None
    while True:
        q = {"list-type": 2, "prefix": prefix, **({"continuation-token": token} if token else {})}
        x = get(BUCKET + "/", params=q).text
        for k, u in zip(re.findall("<Key>([^<]*)", x), re.findall("<LastModified>([^<]*)", x)):
            m = re.search(r"(\d{8})[_-](\d{6})\.", k)
            if m:
                t = dt.datetime.strptime(m[1] + m[2], "%Y%m%d%H%M%S").replace(tzinfo=UTC).timestamp()
                up = dt.datetime.fromisoformat(u.replace("Z", "+00:00")).timestamp()
                out.append((t, up if t < up < t + REAL_WITHIN else t + USUAL_DELAY, k))
        m = re.search("<NextContinuationToken>([^<]*)", x)
        if not m:
            return sorted(out)
        token = m[1]
