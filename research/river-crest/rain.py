"""NOAA's hourly rain (AORC 1.1, about 1 km) over a piece of land, from Amazon: only the blocks that are needed, at most 4 at a time."""
import calendar, json, os, sys, time, urllib.error, urllib.request
import numpy as np

sys.path.insert(0, os.environ["RC"] + "/pylib")
import zstandard

B = "https://noaa-nws-aorc-v1-1-1km.s3.amazonaws.com"
T, Y, X = 144, 128, 256


def get(path):
    for k in range(6):
        try:
            return urllib.request.urlopen(f"{B}/{path}", timeout=120).read()
        except urllib.error.HTTPError as e:
            if e.code in (403, 404):
                raise
            time.sleep(4 * (k + 1))
        except Exception:
            time.sleep(4 * (k + 1))
    raise RuntimeError(path)


def axis(name, n, size):
    keep = f"{os.environ['RC']}/axis-{name}.npy"
    if not os.path.exists(keep):
        out = [np.frombuffer(zstandard.ZstdDecompressor().decompressobj().decompress(get(f"2021.zarr/{name}/{i}")), "<f8") for i in range(-(-n // size))]
        np.save(keep, np.concatenate(out)[:n])
    return np.load(keep)


def block(year, t, y, x):
    """144 hours of 128 by 256 cells, in mm; NaN where missing."""
    raw = zstandard.ZstdDecompressor().decompressobj().decompress(get(f"{year}.zarr/APCP_surface/{t}.{y}.{x}"))
    v = np.frombuffer(raw, "<i2").reshape(T, Y, X)
    return np.where(v == -32767, np.nan, v * np.float32(0.1)).astype("f4")


def hours_of(year):
    return 8784 if calendar.isleap(year) else 8760


HOUR0 = np.datetime64("1980-01-01T00")


def where_in_time(hour):
    """(year, block, place in it) of an hour since 1980."""
    when = HOUR0 + int(hour)
    year = when.astype("datetime64[Y]").astype(int) + 1970
    k = int((when - np.datetime64(f"{year}-01-01T00")).astype(int))
    return int(year), k // T, k % T


COUNT = ("shape", "chunks", "dtype", "scale_factor", "add_offset", "missing", "units", "order", "filters", "dimension_separator")


def same_files(years):
    """Are the rain files of these years built like those of 2021? Stops at another size, block, number type, factor, missing value, unit or number of hours; prints any other difference."""
    def of(yr):
        d = {}
        for f in (".zarray", ".zattrs"):
            d.update(json.loads(get(f"{yr}.zarr/APCP_surface/{f}")))
        assert d["shape"][0] == hours_of(yr), (yr, d["shape"])
        d["shape"] = d["shape"][1:]
        # The missing value is noted in up to three fields, not the same ones in every year: what counts is the value.
        d["missing"] = sorted({d[k] for k in ("fill_value", "_FillValue", "missing_value") if d.get(k) is not None})
        return d
    want = of(2021)
    for yr in years:
        have = of(yr)
        off = {k: (have.get(k), want.get(k)) for k in {*have, *want} if have.get(k) != want.get(k)}
        assert not set(off) & set(COUNT), (yr, off)
        print(f"rain files of {yr} built like those of 2021", "" if not off else f"but for {off}", flush=True)


if __name__ == "__main__":
    same_files([int(y) for y in sys.argv[1:]])
