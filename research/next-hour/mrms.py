"""Read MRMS mosaics from NOAA's public S3 bucket, without a GRIB library."""
import gzip, re, struct, time, urllib.request
import cv2, numpy as np

S3 = "https://noaa-mrms-pds.s3.amazonaws.com/"

def get(url, tries=5):
    for k in range(tries):
        try:
            with urllib.request.urlopen(url, timeout=60) as r: return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404: raise
            err = e
        except Exception as e: err = e
        time.sleep(2 ** k)
    raise err

def listing(day, product="MergedReflectivityQCComposite_00.50"):
    """{seconds of the day: key} for a day 'YYYYMMDD'."""
    out, token = {}, ""
    while True:
        x = get(f"{S3}?list-type=2&prefix=CONUS/{product}/{day}/" + (f"&continuation-token={urllib.request.quote(token, safe='')}" if token else "")).decode()
        for k in re.findall(r"<Key>([^<]+)</Key>", x):
            m = re.search(r"-(\d\d)(\d\d)(\d\d)\.grib2", k)
            if m: out[int(m[1]) * 3600 + int(m[2]) * 60 + int(m[3])] = k
        t = re.search(r"<NextContinuationToken>([^<]+)<", x)
        if not t: return out
        token = t[1]

def signed(raw, n):
    v = int.from_bytes(raw, "big"); top = 1 << (8 * n - 1)
    return -(v & (top - 1)) if v & top else v

def packed(blob):
    """An MRMS GRIB2 message (PNG packing), north to south, west to east: whole numbers, and a, b with value = a + b * number."""
    b = gzip.decompress(blob); p = 16; shape = None
    while b[p:p + 4] != b"7777":
        n, s = struct.unpack(">IB", b[p:p + 5])
        if s == 3: shape = struct.unpack(">II", b[p + 30:p + 38])[::-1]
        elif s == 5:
            tpl = struct.unpack(">H", b[p + 9:p + 11])[0]
            assert tpl == 41, tpl
            R = struct.unpack(">f", b[p + 11:p + 15])[0]; E = signed(b[p + 15:p + 17], 2); D = signed(b[p + 17:p + 19], 2)
        elif s == 7:
            if n == 5: return np.zeros(shape, np.uint16), R * 10.0 ** -D, 2.0 ** E * 10.0 ** -D  # the same value everywhere: nothing is packed
            img = cv2.imdecode(np.frombuffer(b, np.uint8, n - 5, p + 5), cv2.IMREAD_UNCHANGED)
            if img.ndim == 3: img = img[..., 2].astype(np.int32) << 16 | img[..., 1].astype(np.int32) << 8 | img[..., 0]  # numbers of 24 bits, as colors
            assert img.shape == shape, (img.shape, shape)
            return img, R * 10.0 ** -D, 2.0 ** E * 10.0 ** -D
        p += n

def decode(blob):
    """The same as values."""
    img, a, b = packed(blob)
    return a + b * img.astype(np.float32)
